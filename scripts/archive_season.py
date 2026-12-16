#!/usr/bin/env python3
"""
Season-end archival pipeline: merge a completed live season (e.g. 2026) into
the historical CSV sources under storage/csv/ and optionally rebuild storage/f1.db.

Default safety gate:
  - Waits `delay_days` (default 7 days) after the final race start time so
    post-race FIA stewards' decisions/DSQs have settled.
  - Requires all non-cancelled, non-test rounds in schedule_<season>.json to
    be present in results_<season>.json with valid driver identities.
  - Idempotent: if <season> is already archived in storage/csv/race_results.csv
    and --force is not set, exits cleanly with status 0 without modifying files.
"""
from __future__ import annotations

import argparse
import csv
import datetime
import io
import json
import subprocess
import sys
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]


def load_json(path: Path):
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def parse_iso_utc(value: str) -> datetime.datetime:
    text = str(value).strip().replace("Z", "+00:00")
    dt = datetime.datetime.fromisoformat(text)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def get_active_schedule_rounds(schedule: list[dict]) -> list[dict]:
    active = []
    for event in schedule:
        if event.get("isTest"):
            continue
        if str(event.get("status") or "").upper() == "CANCELLED":
            continue
        active.append(event)
    return active


def get_last_race_utc(schedule: list[dict]) -> datetime.datetime | None:
    latest = None
    for event in get_active_schedule_rounds(schedule):
        for session in event.get("sessions") or []:
            if str(session.get("name") or "").upper() == "RACE" and session.get("time"):
                race_dt = parse_iso_utc(session["time"])
                if latest is None or race_dt > latest:
                    latest = race_dt
                break
    return latest


def csv_contains_season(csv_path: Path, season: int) -> bool:
    if not csv_path.exists():
        return False
    target = str(season)
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            if str(row.get("year") or "").strip() == target:
                return True
    return False


def evaluate_archive_readiness(
    *,
    season: int,
    schedule: list[dict],
    results: list[dict],
    csv_dir: Path,
    now_utc: datetime.datetime | None = None,
    delay_days: int = 7,
    force: bool = False,
) -> dict:
    now = now_utc or datetime.datetime.now(datetime.timezone.utc)
    already_archived = csv_contains_season(csv_dir / "race_results.csv", season)
    if already_archived and not force:
        return {
            "ready": False,
            "status": "already_archived",
            "message": f"Season {season} is already archived in {csv_dir / 'race_results.csv'}.",
        }

    last_race_utc = get_last_race_utc(schedule)
    if last_race_utc is None:
        return {
            "ready": False,
            "status": "missing_schedule_times",
            "message": f"Could not determine final race timestamp for season {season}.",
        }

    archive_after_utc = last_race_utc + datetime.timedelta(days=delay_days)
    if now < archive_after_utc and not force:
        remaining = archive_after_utc - now
        if now < last_race_utc:
            return {
                "ready": False,
                "status": "season_in_progress",
                "lastRaceUtc": last_race_utc.isoformat(),
                "archiveAfterUtc": archive_after_utc.isoformat(),
                "message": (
                    f"Season {season} has not finished yet (final race at {last_race_utc.isoformat()}); "
                    f"auto-archive unlocks at {archive_after_utc.isoformat()}."
                ),
            }
        return {
            "ready": False,
            "status": "waiting_cooldown",
            "lastRaceUtc": last_race_utc.isoformat(),
            "archiveAfterUtc": archive_after_utc.isoformat(),
            "remainingHours": round(remaining.total_seconds() / 3600, 1),
            "message": (
                f"Season {season} finished at {last_race_utc.isoformat()}; "
                f"scheduled auto-archive unlocks at {archive_after_utc.isoformat()} "
                f"({remaining.days}d {remaining.seconds // 3600}h remaining)."
            ),
        }

    active_rounds = get_active_schedule_rounds(schedule)
    expected_slugs = [str(item.get("slug") or "") for item in active_rounds if item.get("slug")]
    results_by_slug = {str(item.get("slug") or ""): item for item in results if item.get("slug")}
    missing_slugs = [
        slug for slug in expected_slugs if slug not in results_by_slug or not results_by_slug[slug].get("results")
    ]
    if missing_slugs:
        return {
            "ready": False,
            "status": "incomplete_results",
            "missingSlugs": missing_slugs,
            "message": f"Season {season} is missing results for {len(missing_slugs)} round(s): {', '.join(missing_slugs)}",
        }

    # Verify scored/finished rows have non-empty driver identities.
    empty_identity_rows = []
    for race in results:
        for row in race.get("results") or []:
            pos = row.get("pos")
            if (isinstance(pos, int) and 1 <= pos <= 22) or row.get("points"):
                if not str(row.get("firstName") or "").strip() or not str(row.get("lastName") or "").strip() or not str(row.get("team") or "").strip():
                    empty_identity_rows.append(f"R{race.get('round')} {race.get('slug')} pos={pos}")
    if empty_identity_rows:
        return {
            "ready": False,
            "status": "invalid_results",
            "issues": empty_identity_rows,
            "message": f"Found {len(empty_identity_rows)} row(s) with empty driver/team identity.",
        }

    return {
        "ready": True,
        "status": "ready",
        "roundCount": len(expected_slugs),
        "lastRaceUtc": last_race_utc.isoformat(),
        "archiveAfterUtc": archive_after_utc.isoformat(),
        "message": f"Season {season} ({len(expected_slugs)} rounds) is ready for archival.",
    }


def _rewrite_csv_prepend_season(
    csv_path: Path,
    fieldnames: list[str],
    season: int,
    new_rows: list[dict],
) -> tuple[int, int]:
    """Replace any existing rows for `season` and prepend `new_rows`."""
    existing_rows: list[dict] = []
    if csv_path.exists():
        with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                if str(row.get("year") or "").strip() != str(season):
                    existing_rows.append(row)

    merged = new_rows + existing_rows
    tmp_path = csv_path.with_suffix(".csv.tmp")
    with tmp_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(merged)
    tmp_path.replace(csv_path)
    return len(new_rows), len(merged)


def _rewrite_csv_append_season(
    csv_path: Path,
    fieldnames: list[str],
    season: int,
    new_rows: list[dict],
) -> tuple[int, int]:
    """Replace any existing rows for `season` and append `new_rows` (ascending order, e.g. sprint_results.csv)."""
    existing_rows: list[dict] = []
    if csv_path.exists():
        with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                if str(row.get("year") or "").strip() != str(season):
                    existing_rows.append(row)

    merged = existing_rows + new_rows
    tmp_path = csv_path.with_suffix(".csv.tmp")
    with tmp_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(merged)
    tmp_path.replace(csv_path)
    return len(new_rows), len(merged)


def build_archive_rows(season: int, schedule: list[dict], results: list[dict]) -> dict[str, list[dict]]:
    schedule_by_slug = {str(item.get("slug") or ""): item for item in schedule if item.get("slug")}
    ordered_results = sorted(results, key=lambda r: int(r.get("round") or 0))

    race_result_rows: list[dict] = []
    races_meta_rows: list[dict] = []
    qualifying_rows: list[dict] = []
    sprint_rows: list[dict] = []

    row_index = 1
    for race in ordered_results:
        round_num = int(race.get("round") or 0)
        event_id = race.get("eventId") or ""
        slug = str(race.get("slug") or "")
        sched = schedule_by_slug.get(slug, {})

        country = sched.get("country") or race.get("country") or slug
        location = sched.get("location") or ""
        gp_name = sched.get("gpName") or f"{country} Grand Prix"
        circuit = f"{location}, {country}" if location else str(country)
        race_date = str(race.get("date") or "")
        dates_text = f"{race_date} - {race_date}" if race_date else str(sched.get("dates") or "")

        races_meta_rows.append({
            "year": season,
            "round": round_num,
            "event_id": event_id,
            "circuit": circuit,
            "gp_name": gp_name,
            "country": country,
            "location": location,
            "dates": dates_text,
            "slug": slug,
            "url": sched.get("url") or "",
            "status": "Finished",
        })

        for item in race.get("results") or []:
            pos = item.get("pos")
            pos_val = str(pos) if pos is not None else "NC"
            laps_raw = item.get("laps")
            laps_val = f"{float(laps_raw):.1f}" if str(laps_raw or "").replace(".", "", 1).isdigit() else ""
            num_raw = item.get("number")
            num_val = f"{float(num_raw):.1f}" if num_raw else ""
            pts_val = f"{float(item.get('points') or 0):.1f}"

            race_result_rows.append({
                "position": pos_val,
                "number": num_val,
                "first_name": item.get("firstName", ""),
                "last_name": item.get("lastName", ""),
                "code": item.get("code", ""),
                "team": item.get("team", ""),
                "laps": laps_val,
                "time": item.get("time") or "",
                "points": pts_val,
                "year": season,
                "round": round_num,
                "event_id": event_id,
                "index": row_index,
            })
            row_index += 1

        quali_items = race.get("qualifyingResults") or []
        if quali_items:
            for q in quali_items:
                qualifying_rows.append({
                    "year": season,
                    "round": round_num,
                    "event_id": event_id,
                    "position": q.get("position") or 1,
                    "first_name": q.get("firstName", ""),
                    "last_name": q.get("lastName", ""),
                    "code": q.get("code", ""),
                    "pole_time": q.get("time") or "",
                })
        elif race.get("polePosition"):
            pole = race["polePosition"]
            qualifying_rows.append({
                "year": season,
                "round": round_num,
                "event_id": event_id,
                "position": 1,
                "first_name": pole.get("firstName", ""),
                "last_name": pole.get("lastName", ""),
                "code": pole.get("code", ""),
                "pole_time": pole.get("time") or "",
            })

        for sp in race.get("sprintResults") or []:
            pos = sp.get("pos")
            sprint_rows.append({
                "year": season,
                "round": round_num,
                "position": str(pos) if pos is not None else "NC",
                "number": sp.get("number") or "",
                "first_name": sp.get("firstName", ""),
                "last_name": sp.get("lastName", ""),
                "code": sp.get("code", ""),
                "team": sp.get("team", ""),
                "points": sp.get("points") or 0,
                "status": sp.get("status") or ("Finished" if pos is not None else "DNF"),
            })

    return {
        "race_results": race_result_rows,
        "races_meta": races_meta_rows,
        "qualifying_results": qualifying_rows,
        "sprint_results": sprint_rows,
    }


def archive_season_to_csv(season: int, schedule: list[dict], results: list[dict], csv_dir: Path) -> dict:
    rows = build_archive_rows(season, schedule, results)

    rr_added, rr_total = _rewrite_csv_prepend_season(
        csv_dir / "race_results.csv",
        ["position", "number", "first_name", "last_name", "code", "team", "laps", "time", "points", "year", "round", "event_id", "index"],
        season,
        rows["race_results"],
    )
    meta_added, meta_total = _rewrite_csv_prepend_season(
        csv_dir / "races_meta.csv",
        ["year", "round", "event_id", "circuit", "gp_name", "country", "location", "dates", "slug", "url", "status"],
        season,
        rows["races_meta"],
    )
    quali_added, quali_total = _rewrite_csv_prepend_season(
        csv_dir / "qualifying_results.csv",
        ["year", "round", "event_id", "position", "first_name", "last_name", "code", "pole_time"],
        season,
        rows["qualifying_results"],
    )
    sprint_added, sprint_total = _rewrite_csv_append_season(
        csv_dir / "sprint_results.csv",
        ["year", "round", "position", "number", "first_name", "last_name", "code", "team", "points", "status"],
        season,
        rows["sprint_results"],
    )

    return {
        "race_results": {"added": rr_added, "total": rr_total},
        "races_meta": {"added": meta_added, "total": meta_total},
        "qualifying_results": {"added": quali_added, "total": quali_total},
        "sprint_results": {"added": sprint_added, "total": sprint_total},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Archive a completed F1 season into historical CSVs and rebuild f1.db")
    parser.add_argument("--season", type=int, default=2026, help="Season year to archive (default: 2026)")
    parser.add_argument("--delay-days", type=int, default=7, help="Days to wait after final race before auto-archiving (default: 7)")
    parser.add_argument("--check-only", action="store_true", help="Check readiness without writing CSVs or rebuilding DB")
    parser.add_argument("--force", action="store_true", help="Bypass cooldown timer and already-archived check")
    parser.add_argument("--run-pipeline", action="store_true", help="Rebuild storage/f1.db via sync_f1_data.py after archiving")
    args = parser.parse_args()

    collector_data = REPO_ROOT / "collector" / "data"
    csv_dir = REPO_ROOT / "storage" / "csv"
    schedule_path = collector_data / f"schedule_{args.season}.json"
    results_path = collector_data / f"results_{args.season}.json"

    if not schedule_path.exists() or not results_path.exists():
        print(f"[!] Missing season data files: {schedule_path} / {results_path}")
        return 1

    schedule = load_json(schedule_path)
    results = load_json(results_path)

    report = evaluate_archive_readiness(
        season=args.season,
        schedule=schedule,
        results=results,
        csv_dir=csv_dir,
        delay_days=args.delay_days,
        force=args.force,
    )
    print(f"[Season Archive] status={report['status']} | {report['message']}")

    if not report["ready"]:
        return 0 if report["status"] in {"already_archived", "waiting_cooldown", "season_in_progress"} else 1

    if args.check_only:
        print("[Season Archive] --check-only set; skipping CSV write and DB rebuild.")
        return 0

    summary = archive_season_to_csv(args.season, schedule, results, csv_dir)
    print("[Season Archive] Merged into storage/csv:")
    for name, counts in summary.items():
        print(f"  - {name}.csv: +{counts['added']} rows (total {counts['total']})")

    if args.run_pipeline:
        print("[Season Archive] Running full DB rebuild pipeline...")
        cmd = [sys.executable, str(REPO_ROOT / "scripts" / "sync_f1_data.py"), "--force", "--skip-backup"]
        result = subprocess.run(cmd, cwd=str(REPO_ROOT))
        if result.returncode != 0:
            print(f"[!] sync_f1_data.py failed with exit code {result.returncode}")
            return result.returncode

    return 0


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8")
    raise SystemExit(main())
