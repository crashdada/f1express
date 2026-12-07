from __future__ import annotations

import datetime
import json
from pathlib import Path

SEASON_CONFIG_PATH = Path(__file__).resolve().parent / "season.json"


def get_current_season(default: int | None = None) -> int:
    """Return the active live season year from collector/config/season.json."""
    if SEASON_CONFIG_PATH.exists():
        try:
            data = json.loads(SEASON_CONFIG_PATH.read_text(encoding="utf-8"))
            value = int(data.get("currentSeason", 0))
            if value >= 2026:
                return value
        except Exception:
            pass
    return default or datetime.datetime.now().year


def set_current_season(season: int) -> None:
    SEASON_CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    SEASON_CONFIG_PATH.write_text(
        json.dumps({"currentSeason": int(season)}, indent=2) + "\n",
        encoding="utf-8",
    )
