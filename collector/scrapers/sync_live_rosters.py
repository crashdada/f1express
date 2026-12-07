#!/usr/bin/env python3
"""
Sync live season drivers & teams rosters (and official photos/cars/logos) from
https://www.formula1.com/en/drivers and https://www.formula1.com/en/teams.

Safety gate:
  - Inspects the CDN asset year (`common/f1/<YEAR>/`) embedded in the live pages.
  - Only updates `drivers_<season>.json` and `teams_<season>.json` when the
    official site has actually switched to `season` (unless `--force` is passed).
  - Preserves existing Chinese translations, driver codes, numbers, colors,
    engines, and bases from the previous roster or historical SQLite database,
    while applying transfers, new rookies, and new official media URLs.
"""
from __future__ import annotations

import argparse
import io
import json
import re
import sqlite3
import subprocess
import sys
import unicodedata
from pathlib import Path

import requests
from bs4 import BeautifulSoup

COLLECTOR_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = COLLECTOR_DIR.parent
DATA_DIR = COLLECTOR_DIR / "data"
STORAGE_DB = REPO_ROOT / "storage" / "f1.db"

if str(COLLECTOR_DIR) not in sys.path:
    sys.path.insert(0, str(COLLECTOR_DIR))

from config.season_loader import get_current_season

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}

TEAM_CANONICAL_MAP = {
    "Red Bull Racing": ("red_bull", "Red Bull", "红牛", "redbullracing"),
    "Red Bull": ("red_bull", "Red Bull", "红牛", "redbullracing"),
    "Mercedes": ("mercedes", "Mercedes", "梅赛德斯", "mercedes"),
    "Mercedes-AMG": ("mercedes", "Mercedes", "梅赛德斯", "mercedes"),
    "Ferrari": ("ferrari", "Ferrari", "法拉利", "ferrari"),
    "McLaren": ("mclaren", "McLaren", "迈凯伦", "mclaren"),
    "Aston Martin": ("aston_martin", "Aston Martin", "阿斯顿马丁", "astonmartin"),
    "Alpine": ("alpine", "Alpine", "Alpine", "alpine"),
    "Williams": ("williams", "Williams", "威廉姆斯", "williams"),
    "Haas": ("haas", "Haas", "哈斯", "haas"),
    "Haas F1 Team": ("haas", "Haas", "哈斯", "haas"),
    "Racing Bulls": ("rb", "Racing Bulls", "RB", "racingbulls"),
    "Audi": ("audi", "Audi", "奥迪", "audi"),
    "Audi F1 Team": ("audi", "Audi", "奥迪", "audi"),
    "Cadillac": ("cadillac", "Cadillac", "凯迪拉克", "cadillac"),
    "Cadillac F1 Team": ("cadillac", "Cadillac", "凯迪拉克", "cadillac"),
}


def _norm(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", str(text or ""))
    ascii_only = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", " ", ascii_only.lower()).strip()


def detect_cdn_years(html: str) -> list[int]:
    return sorted({int(y) for y in re.findall(r"common/f1/(20\d{2})/", html or "")})


def parse_drivers_page(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    seen: set[str] = set()
    drivers: list[dict] = []

    for anchor in soup.find_all("a", href=re.compile(r"^/en/drivers/[a-z0-9-]+$")):
        slug = anchor["href"].split("/")[-1]
        if slug == "hall-of-fame" or slug in seen:
            continue
        texts = [t.strip() for t in anchor.stripped_strings if t.strip()]
        if len(texts) < 3:
            continue

        seen.add(slug)
        first_name = texts[0]
        last_name = texts[1]
        raw_team = texts[2]

        country = ""
        for text in texts[3:]:
            if text.lower().startswith("flag of "):
                country = text[8:].strip()
                break

        official_img = ""
        driver_cdn_id = ""
        for img in anchor.find_all("img"):
            src = img.get("src") or ""
            if "common/f1/" in src and "right.webp" in src:
                official_img = src
                m = re.search(r"/([a-z0-9]+)/(20\d{2}[a-z0-9]+?)right\.webp", src)
                if m:
                    driver_cdn_id = m.group(1)
                break

        drivers.append({
            "slug": slug,
            "driverCdnId": driver_cdn_id,
            "firstName": first_name,
            "lastName": last_name,
            "teamRaw": raw_team,
            "country": country,
            "officialImage": official_img,
        })

    return drivers


def parse_teams_page(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    seen: set[str] = set()
    teams: list[dict] = []

    for anchor in soup.find_all("a", href=re.compile(r"^/en/teams/[a-z0-9-]+$")):
        slug = anchor["href"].split("/")[-1]
        if slug in seen:
            continue
        texts = [t.strip() for t in anchor.stripped_strings if t.strip()]
        if not texts:
            continue
        seen.add(slug)
        team_name = texts[0]

        driver_names: list[tuple[str, str]] = []
        # Pair remaining tokens as (firstName, lastName) when present
        rest = texts[1:]
        for idx in range(0, len(rest) - 1, 2):
            driver_names.append((rest[idx], rest[idx + 1]))

        car_img = ""
        logo_img = ""
        for img in anchor.find_all("img"):
            src = img.get("src") or ""
            if "carright.webp" in src and not car_img:
                car_img = src
            elif "logo.webp" in src and not logo_img:
                logo_img = src

        teams.append({
            "slug": slug,
            "name": team_name,
            "driverPairs": driver_names,
            "officialCar": car_img,
            "officialLogo": logo_img,
        })

    return teams


def _load_history_driver_lookup(db_path: Path) -> dict[str, dict]:
    lookup: dict[str, dict] = {}
    if not db_path.exists():
        return lookup
    try:
        conn = sqlite3.connect(str(db_path))
        cur = conn.cursor()
        cur.execute(
            "SELECT first_name, last_name, first_name_cn, last_name_cn, code, number, nationality FROM drivers"
        )
        for first, last, first_cn, last_cn, code, number, nationality in cur.fetchall():
            key = _norm(f"{first} {last}")
            if key and key not in lookup:
                lookup[key] = {
                    "firstNameCn": first_cn or "",
                    "lastNameCn": last_cn or "",
                    "code": (code or "").upper(),
                    "number": int(number) if number else 0,
                    "country": nationality or "",
                }
        conn.close()
    except sqlite3.Error:
        pass
    return lookup


def _load_existing_json(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return []


def merge_driver_rosters(
    scraped_drivers: list[dict],
    existing_drivers: list[dict],
    history_lookup: dict[str, dict],
    season: int,
) -> list[dict]:
    existing_by_name = {
        _norm(f"{d.get('firstName', '')} {d.get('lastName', '')}"): d for d in existing_drivers
    }
    merged: list[dict] = []

    for item in scraped_drivers:
        key = _norm(f"{item['firstName']} {item['lastName']}")
        prev = existing_by_name.get(key) or {}
        hist = history_lookup.get(key) or {}

        team_info = TEAM_CANONICAL_MAP.get(item["teamRaw"])
        team_en = team_info[1] if team_info else item["teamRaw"]
        team_cn = team_info[2] if team_info else prev.get("teamCn", item["teamRaw"])

        code = (prev.get("code") or hist.get("code") or item["lastName"][:3]).upper()
        first_slug = item["firstName"].lower().replace(" ", "_")
        last_slug = item["lastName"].lower().replace(" ", "_")
        driver_id = prev.get("id") or (item["driverCdnId"].replace("01", "") if item["driverCdnId"] else item["slug"])

        record = {
            **prev,
            "id": driver_id,
            "firstName": item["firstName"],
            "lastName": item["lastName"],
            "firstNameCn": prev.get("firstNameCn") or hist.get("firstNameCn") or "",
            "lastNameCn": prev.get("lastNameCn") or hist.get("lastNameCn") or "",
            "code": code,
            "number": prev.get("number") or hist.get("number") or 0,
            "team": team_en,
            "teamCn": team_cn,
            "country": item["country"] or prev.get("country") or hist.get("country") or "",
            "image": f"/photos/seasons/{season}/drivers/{first_slug}_{last_slug}.webp",
            "officialImage": item["officialImage"] or prev.get("officialImage", ""),
        }
        merged.append(record)

    return merged


def merge_team_rosters(
    scraped_teams: list[dict],
    merged_drivers: list[dict],
    existing_teams: list[dict],
    season: int,
) -> list[dict]:
    existing_by_id = {t.get("id"): t for t in existing_teams if t.get("id")}
    driver_code_by_name = {
        _norm(f"{d['firstName']} {d['lastName']}"): d["code"] for d in merged_drivers
    }
    merged: list[dict] = []

    for item in scraped_teams:
        mapped = TEAM_CANONICAL_MAP.get(item["name"])
        tid = mapped[0] if mapped else item["slug"].replace("-", "_")
        team_cn = mapped[2] if mapped else item["name"]
        cdn_slug = mapped[3] if mapped else item["slug"].replace("-", "")
        prev = existing_by_id.get(tid) or {}

        driver_codes = []
        for first, last in item["driverPairs"]:
            code = driver_code_by_name.get(_norm(f"{first} {last}"))
            if code:
                driver_codes.append(code)
        if not driver_codes:
            driver_codes = [d["code"] for d in merged_drivers if TEAM_CANONICAL_MAP.get(d["team"], (None,))[0] == tid]

        official_logo = item["officialLogo"] or (
            f"https://media.formula1.com/image/upload/c_lfill,w_48/q_auto/v1740000000/common/f1/{season}/{cdn_slug}/{season}{cdn_slug}logo.webp"
        )
        official_car = item["officialCar"] or (
            f"https://media.formula1.com/image/upload/c_lfill,h_224/q_auto/d_common:f1:{season}:fallback:car:{season}fallbackcarright.webp/v1740000000/common/f1/{season}/{cdn_slug}/{season}{cdn_slug}carright.webp"
        )

        record = {
            **prev,
            "id": tid,
            "name": prev.get("name") or item["name"],
            "nameCn": prev.get("nameCn") or team_cn,
            "slug": cdn_slug,
            "color": prev.get("color", "#e10600"),
            "drivers": driver_codes or prev.get("drivers", []),
            "logo": f"/photos/seasons/{season}/teams/{tid}_logo.webp",
            "carImage": f"/photos/seasons/{season}/teams/{tid}_car.webp",
            "officialLogo": official_logo,
            "officialCar": official_car,
        }
        merged.append(record)

    return merged


def sync_live_rosters(
    *,
    season: int | None = None,
    force: bool = False,
    dry_run: bool = False,
    download_media: bool = True,
) -> dict:
    target_season = season or get_current_season()
    drivers_html = requests.get("https://www.formula1.com/en/drivers", headers=HEADERS, timeout=20).text
    teams_html = requests.get("https://www.formula1.com/en/teams", headers=HEADERS, timeout=20).text

    cdn_years = sorted(set(detect_cdn_years(drivers_html) + detect_cdn_years(teams_html)))
    latest_site_year = max(cdn_years) if cdn_years else 0
    if latest_site_year < target_season and not force:
        return {
            "updated": False,
            "status": "site_not_updated_yet",
            "siteYears": cdn_years,
            "targetSeason": target_season,
            "message": f"Official formula1.com drivers/teams pages are still on {cdn_years} (< {target_season}); skipping.",
        }

    scraped_drivers = parse_drivers_page(drivers_html)
    scraped_teams = parse_teams_page(teams_html)
    if len(scraped_drivers) < 15 or len(scraped_teams) < 8:
        return {
            "updated": False,
            "status": "incomplete_scrape",
            "message": f"Parsed too few entries (drivers={len(scraped_drivers)}, teams={len(scraped_teams)}); aborting.",
        }

    drivers_path = DATA_DIR / f"drivers_{target_season}.json"
    teams_path = DATA_DIR / f"teams_{target_season}.json"
    prev_drivers = _load_existing_json(drivers_path) or _load_existing_json(DATA_DIR / f"drivers_{target_season - 1}.json")
    prev_teams = _load_existing_json(teams_path) or _load_existing_json(DATA_DIR / f"teams_{target_season - 1}.json")
    history_lookup = _load_history_driver_lookup(STORAGE_DB)

    new_drivers = merge_driver_rosters(scraped_drivers, prev_drivers, history_lookup, target_season)
    new_teams = merge_team_rosters(scraped_teams, new_drivers, prev_teams, target_season)

    if dry_run:
        return {
            "updated": False,
            "status": "dry_run_ready",
            "driversCount": len(new_drivers),
            "teamsCount": len(new_teams),
            "message": f"Dry run OK: parsed {len(new_drivers)} drivers and {len(new_teams)} teams for {target_season}.",
        }

    drivers_path.write_text(json.dumps(new_drivers, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    teams_path.write_text(json.dumps(new_teams, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if download_media:
        subprocess.run(
            [sys.executable, str(COLLECTOR_DIR / "download_assets.py"), "--year", str(target_season), "--all", "--force"],
            cwd=str(REPO_ROOT),
            check=False,
        )

    return {
        "updated": True,
        "status": "updated",
        "driversCount": len(new_drivers),
        "teamsCount": len(new_teams),
        "message": f"Synced {len(new_drivers)} drivers and {len(new_teams)} teams for {target_season}.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync live F1 drivers & teams rosters from formula1.com")
    parser.add_argument("--season", type=int, default=None, help="Target season (defaults to collector/config/season.json)")
    parser.add_argument("--force", action="store_true", help="Sync even if site CDN year < target season")
    parser.add_argument("--dry-run", action="store_true", help="Parse and validate without writing files")
    parser.add_argument("--no-media", action="store_true", help="Skip downloading driver/team images")
    args = parser.parse_args()

    report = sync_live_rosters(
        season=args.season,
        force=args.force,
        dry_run=args.dry_run,
        download_media=not args.no_media,
    )
    print(f"[Roster Sync] status={report['status']} | {report['message']}")
    return 0 if report["status"] in {"updated", "site_not_updated_yet", "dry_run_ready"} else 1


if __name__ == "__main__":
    if sys.platform == "win32":
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
        sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8")
    raise SystemExit(main())
