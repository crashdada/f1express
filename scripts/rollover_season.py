#!/usr/bin/env python3
"""
Automated new-season rollover script (run right after the +7d season archive).

Responsibilities:
  1. Scrape the upcoming season calendar from https://www.formula1.com/en/racing/<to_season>
     into collector/data/schedule_<to_season>.json.
  2. Download official track assets for <to_season> (falling back to <from_season> CDN
     when the upcoming year's track media is not yet published).
  3. Bootstrap drivers_<to_season>.json & teams_<to_season>.json (inheriting baseline
     rosters/assets from <from_season> when official upcoming rosters are not published yet)
     and initialize empty results_<to_season>.json / substitutes_<to_season>.json /
     collector/results_<to_season>/.
  4. Advance collector/config/season.json -> {"currentSeason": <to_season>} so the
     collector, Express server, Vite build, and frontend all switch cleanly to <to_season>.
"""
from __future__ import annotations

import argparse
import io
import json
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
COLLECTOR_DIR = REPO_ROOT / "collector"
if str(COLLECTOR_DIR) not in sys.path:
    sys.path.insert(0, str(COLLECTOR_DIR))
if str(COLLECTOR_DIR / "scrapers") not in sys.path:
    sys.path.insert(0, str(COLLECTOR_DIR / "scrapers"))

from config.season_loader import get_current_season, set_current_season


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _seed_roster_file(src: Path, dst: Path, from_season: int, to_season: int, *, is_teams: bool = False) -> bool:
    """Copy previous season roster as initial baseline for the new season with zeroed live stats."""
    if dst.exists() or not src.exists():
        return False
    items = json.loads(src.read_text(encoding="utf-8"))
    old_prefix = f"/photos/seasons/{from_season}/"
    new_prefix = f"/photos/seasons/{to_season}/"
    for item in items:
        for key in ("image", "logo", "carImage"):
            val = item.get(key)
            if isinstance(val, str) and old_prefix in val:
                item[key] = val.replace(old_prefix, new_prefix)
        if is_teams and isinstance(item.get("stats"), dict):
            item["stats"]["rank"] = 0
            item["stats"]["wins"] = 0
            item["stats"]["podiums"] = 0
    _write_json(dst, items)
    return True


def _copy_fallback_photos(photos_seasons_dir: Path, from_season: int, to_season: int) -> None:
    """Seed drivers/teams photos from previous season so UI has no broken images before official launch."""
    for sub in ("drivers", "teams"):
        src_dir = photos_seasons_dir / str(from_season) / sub
        dst_dir = photos_seasons_dir / str(to_season) / sub
        if src_dir.exists():
            dst_dir.mkdir(parents=True, exist_ok=True)
            for item in src_dir.iterdir():
                if item.is_file():
                    target = dst_dir / item.name
                    if not target.exists():
                        shutil.copy2(item, target)


def rollover_season(
    *,
    from_season: int,
    to_season: int,
    collector_data_dir: Path | None = None,
    photos_seasons_dir: Path | None = None,
    skip_scrape: bool = False,
    force: bool = False,
) -> dict:
    data_dir = collector_data_dir or (COLLECTOR_DIR / "data")
    photos_dir = photos_seasons_dir or (REPO_ROOT / "storage" / "photos" / "seasons")
    schedule_path = data_dir / f"schedule_{to_season}.json"

    current = get_current_season()
    if current >= to_season and schedule_path.exists() and not force:
        return {
            "rolledOver": False,
            "status": "already_rolled_over",
            "message": f"Active season is already {current} and {schedule_path.name} exists.",
        }

    # 1. Scrape upcoming season calendar from formula1.com/en/racing/<to_season>
    if not skip_scrape:
        from scraper import F1DataCollector

        collector = F1DataCollector(season=to_season)
        schedule = collector.get_schedule()
        if not schedule or len(schedule) < 10:
            return {
                "rolledOver": False,
                "status": "schedule_unavailable",
                "message": f"Official {to_season} calendar at formula1.com/en/racing/{to_season} returned {len(schedule or [])} events; aborting rollover.",
            }
        _write_json(schedule_path, schedule)

        # Download official track outlines/detailed images for the new season
        subprocess.run(
            [sys.executable, str(COLLECTOR_DIR / "download_assets.py"), "--year", str(to_season)],
            cwd=str(REPO_ROOT),
            check=False,
        )

    # 2. Seed drivers & teams baseline + fallback photos
    _copy_fallback_photos(photos_dir, from_season, to_season)
    _seed_roster_file(
        data_dir / f"drivers_{from_season}.json",
        data_dir / f"drivers_{to_season}.json",
        from_season,
        to_season,
    )
    _seed_roster_file(
        data_dir / f"teams_{from_season}.json",
        data_dir / f"teams_{to_season}.json",
        from_season,
        to_season,
        is_teams=True,
    )

    # 3. Initialize empty live results & substitutes for the new season
    results_json = data_dir / f"results_{to_season}.json"
    if not results_json.exists() or force:
        _write_json(results_json, [])

    subs_json = data_dir / f"substitutes_{to_season}.json"
    if not subs_json.exists() or force:
        _write_json(subs_json, [])

    (COLLECTOR_DIR / f"results_{to_season}").mkdir(parents=True, exist_ok=True)

    # 4. Advance single-source season config and mirror to storage/season.json
    set_current_season(to_season)
    storage_season_path = REPO_ROOT / "storage" / "season.json"
    if (REPO_ROOT / "storage").exists() and collector_data_dir is None:
        _write_json(storage_season_path, {"currentSeason": int(to_season)})

    return {
        "rolledOver": True,
        "status": "rolled_over",
        "fromSeason": from_season,
        "toSeason": to_season,
        "message": f"Rolled over live season from {from_season} to {to_season}.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Roll over F1 Express to the upcoming live season")
    parser.add_argument("--from-season", type=int, default=get_current_season(), help="Previous season year")
    parser.add_argument("--to-season", type=int, default=None, help="Target new season year (default: from_season + 1)")
    parser.add_argument("--skip-scrape", action="store_true", help="Skip live scraping (for offline testing)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing target season files")
    args = parser.parse_args()

    to_season = args.to_season or (args.from_season + 1)
    report = rollover_season(
        from_season=args.from_season,
        to_season=to_season,
        skip_scrape=args.skip_scrape,
        force=args.force,
    )
    print(f"[Season Rollover] status={report['status']} | {report['message']}")
    return 0 if report["status"] in {"rolled_over", "already_rolled_over"} else 1


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8")
    raise SystemExit(main())
