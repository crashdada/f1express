import datetime
import pathlib
import sys

import pytest

PROJECT_ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRAPERS_DIR = PROJECT_ROOT / "collector" / "scrapers"

if str(SCRAPERS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRAPERS_DIR))

from scraper_results import find_recent_race, resolve_race_result_url

def test_find_recent_race_within_window():
    # Setup a race that ended 10 hours ago (within the post-race scrape window)
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    # Race started 15 hours ago, ended 10 hours ago (assuming 5h post-start is end marker)
    race_start = now_utc - datetime.timedelta(hours=15)
    
    schedule = [{
        "round": "Round 1",
        "slug": "australia",
        "sessions": [
            {"name": "RACE", "time": race_start.strftime('%Y-%m-%dT%H:%M:%SZ')}
        ]
    }]
    
    race = find_recent_race(schedule, 2026)
    assert race is not None
    assert race['slug'] == 'australia'

def test_find_recent_race_too_early():
    # Race just started 1 hour ago (not yet ended + 3h grace)
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    race_start = now_utc - datetime.timedelta(hours=1)
    
    schedule = [{
        "round": "Round 1",
        "slug": "australia",
        "sessions": [
            {"name": "RACE", "time": race_start.strftime('%Y-%m-%dT%H:%M:%SZ')}
        ]
    }]
    
    race = find_recent_race(schedule, 2026)
    assert race is None


def test_resolve_race_result_url_handles_abu_dhabi_alias():
    race_urls = {
        "qatar": "https://www.formula1.com/en/results/2026/races/1301/qatar/race-result",
        "abu-dhabi": "https://www.formula1.com/en/results/2026/races/1302/abu-dhabi/race-result",
    }
    race = {
        "slug": "united-arab-emirates",
        "gpName": "Abu Dhabi Grand Prix",
    }
    url = resolve_race_result_url(race, race_urls, "https://www.formula1.com", 2026)
    assert url == race_urls["abu-dhabi"]


def test_find_recent_race_outside_24_hour_window():
    # Race ended 25 hours ago, which should now be outside the auto-scrape window.
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    race_start = now_utc - datetime.timedelta(hours=30)
    
    schedule = [{
        "round": "Round 1",
        "slug": "australia",
        "sessions": [
            {"name": "RACE", "time": race_start.strftime('%Y-%m-%dT%H:%M:%SZ')}
        ]
    }]
    
    race = find_recent_race(schedule, 2026)
    assert race is None


def test_resolve_race_result_url_handles_abu_dhabi_alias():
    race_urls = {
        "qatar": "https://www.formula1.com/en/results/2026/races/1301/qatar/race-result",
        "abu-dhabi": "https://www.formula1.com/en/results/2026/races/1302/abu-dhabi/race-result",
    }
    race = {
        "slug": "united-arab-emirates",
        "gpName": "Abu Dhabi Grand Prix",
    }
    url = resolve_race_result_url(race, race_urls, "https://www.formula1.com", 2026)
    assert url == race_urls["abu-dhabi"]

