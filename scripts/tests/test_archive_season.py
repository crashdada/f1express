import csv
import datetime
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from archive_season import archive_season_to_csv, evaluate_archive_readiness


def _sample_schedule():
    return [
        {
            "round": "ROUND 1",
            "roundNumber": 1,
            "country": "Australia",
            "gpName": "Australian Grand Prix",
            "location": "Melbourne",
            "dates": "06 - 08 Mar",
            "slug": "australia",
            "url": "https://www.formula1.com/en/racing/2026/australia",
            "sessions": [{"name": "Race", "time": "2026-03-08T04:00:00Z"}],
        },
        {
            "round": "ROUND 2",
            "roundNumber": 2,
            "country": "UAE",
            "gpName": "Abu Dhabi Grand Prix",
            "location": "Yas Marina",
            "dates": "04 - 06 Dec",
            "slug": "united-arab-emirates",
            "url": "https://www.formula1.com/en/racing/2026/united-arab-emirates",
            "sessions": [{"name": "Race", "time": "2026-12-06T13:00:00Z"}],
        },
    ]


def _sample_results():
    return [
        {
            "round": 1,
            "eventId": 1279,
            "country": "Australia",
            "slug": "australia",
            "date": "2026-03-08",
            "results": [
                {
                    "pos": 1,
                    "number": 63,
                    "firstName": "George",
                    "lastName": "Russell",
                    "code": "RUS",
                    "team": "Mercedes",
                    "laps": "58",
                    "time": "1:20:00.000",
                    "points": 25,
                    "status": "Finished",
                }
            ],
            "qualifyingResults": [
                {
                    "position": 1,
                    "number": 63,
                    "firstName": "George",
                    "lastName": "Russell",
                    "code": "RUS",
                    "time": "1:15.000",
                }
            ],
            "sprintResults": [
                {
                    "pos": 1,
                    "number": 63,
                    "firstName": "George",
                    "lastName": "Russell",
                    "code": "RUS",
                    "team": "Mercedes",
                    "points": 8,
                    "status": "Finished",
                }
            ],
        },
        {
            "round": 2,
            "eventId": 1302,
            "country": "UAE",
            "slug": "united-arab-emirates",
            "date": "2026-12-06",
            "results": [
                {
                    "pos": 1,
                    "number": 3,
                    "firstName": "Max",
                    "lastName": "Verstappen",
                    "code": "VER",
                    "team": "Red Bull",
                    "laps": "58",
                    "time": "1:23:00.000",
                    "points": 25,
                    "status": "Finished",
                }
            ],
            "polePosition": {
                "firstName": "Isack",
                "lastName": "Hadjar",
                "code": "HAD",
                "time": "1:23.956",
            },
        },
    ]


def test_skips_cleanly_while_season_is_in_progress_with_empty_results(tmp_path):
    report = evaluate_archive_readiness(
        season=2026,
        schedule=_sample_schedule(),
        results=[],
        csv_dir=tmp_path,
        now_utc=datetime.datetime(2026, 2, 1, 12, 0, tzinfo=datetime.timezone.utc),
        delay_days=7,
    )
    assert report["ready"] is False
    assert report["status"] == "season_in_progress"


def test_waits_for_seven_day_cooldown(tmp_path):
    report = evaluate_archive_readiness(
        season=2026,
        schedule=_sample_schedule(),
        results=_sample_results(),
        csv_dir=tmp_path,
        now_utc=datetime.datetime(2026, 12, 7, 12, 0, tzinfo=datetime.timezone.utc),
        delay_days=7,
    )
    assert report["ready"] is False
    assert report["status"] == "waiting_cooldown"


def test_archives_after_cooldown_and_is_idempotent(tmp_path):
    now = datetime.datetime(2026, 12, 13, 14, 0, tzinfo=datetime.timezone.utc)
    report = evaluate_archive_readiness(
        season=2026,
        schedule=_sample_schedule(),
        results=_sample_results(),
        csv_dir=tmp_path,
        now_utc=now,
        delay_days=7,
    )
    assert report["ready"] is True
    assert report["status"] == "ready"

    summary = archive_season_to_csv(2026, _sample_schedule(), _sample_results(), tmp_path)
    assert summary["race_results"]["added"] == 2
    assert summary["races_meta"]["added"] == 2
    assert summary["qualifying_results"]["added"] == 2
    assert summary["sprint_results"]["added"] == 1

    with (tmp_path / "race_results.csv").open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 2
    assert rows[0]["year"] == "2026"
    assert rows[1]["team"] == "Red Bull"

    # Second run without --force should report already_archived
    second = evaluate_archive_readiness(
        season=2026,
        schedule=_sample_schedule(),
        results=_sample_results(),
        csv_dir=tmp_path,
        now_utc=now,
        delay_days=7,
    )
    assert second["ready"] is False
    assert second["status"] == "already_archived"


def test_rollover_season_bootstraps_next_year(tmp_path, monkeypatch):
    import json
    import rollover_season as rs

    data_dir = tmp_path / "data"
    photos_dir = tmp_path / "photos" / "seasons"
    data_dir.mkdir(parents=True)
    (photos_dir / "2026" / "drivers").mkdir(parents=True)
    (photos_dir / "2026" / "drivers" / "lando_norris.webp").write_bytes(b"img")

    (data_dir / "drivers_2026.json").write_text(
        json.dumps([{"code": "NOR", "image": "/photos/seasons/2026/drivers/lando_norris.webp"}]),
        encoding="utf-8",
    )
    (data_dir / "teams_2026.json").write_text(
        json.dumps([{"id": "mclaren", "logo": "/photos/seasons/2026/teams/mclaren_logo.webp", "stats": {"points": 900, "rank": 1, "wins": 10, "podiums": 20}}]),
        encoding="utf-8",
    )

    state = {"season": 2026}
    monkeypatch.setattr(rs, "get_current_season", lambda default=None: state["season"])
    monkeypatch.setattr(rs, "set_current_season", lambda val: state.__setitem__("season", val))

    report = rs.rollover_season(
        from_season=2026,
        to_season=2027,
        collector_data_dir=data_dir,
        photos_seasons_dir=photos_dir,
        skip_scrape=True,
    )

    assert report["rolledOver"] is True
    assert state["season"] == 2027
    assert json.loads((data_dir / "results_2027.json").read_text(encoding="utf-8")) == []
    assert json.loads((data_dir / "substitutes_2027.json").read_text(encoding="utf-8")) == []

    drivers_2027 = json.loads((data_dir / "drivers_2027.json").read_text(encoding="utf-8"))
    assert drivers_2027[0]["image"] == "/photos/seasons/2027/drivers/lando_norris.webp"
    assert (photos_dir / "2027" / "drivers" / "lando_norris.webp").exists()

    teams_2027 = json.loads((data_dir / "teams_2027.json").read_text(encoding="utf-8"))
    assert teams_2027[0]["stats"]["wins"] == 0
    assert teams_2027[0]["logo"] == "/photos/seasons/2027/teams/mclaren_logo.webp"

