import pathlib
import sys

PROJECT_ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRAPERS_DIR = PROJECT_ROOT / "collector" / "scrapers"
if str(SCRAPERS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRAPERS_DIR))

from sync_live_rosters import (
    detect_cdn_years,
    merge_driver_rosters,
    merge_team_rosters,
    parse_drivers_page,
    parse_teams_page,
)


def test_detect_cdn_years_and_parse_pages():
    drivers_html = """
    <html><body>
      <a href="/en/drivers/hall-of-fame"><span>Hall of Fame</span></a>
      <a href="/en/drivers/charles-leclerc">
        <span>Charles</span><span>Leclerc</span><span>Ferrari</span><span>Flag of Monaco</span>
        <img src="https://media.formula1.com/image/upload/c_lfill,w_440/v1740000001/common/f1/2027/ferrari/chalec01/2027ferrarichalec01right.webp" />
      </a>
    </body></html>
    """
    teams_html = """
    <html><body>
      <a href="/en/teams/ferrari">
        <span>Ferrari</span><span>Charles</span><span>Leclerc</span>
        <img src="https://media.formula1.com/image/upload/v1740000001/common/f1/2027/ferrari/2027ferrarilogo.webp" />
        <img src="https://media.formula1.com/image/upload/v1740000001/common/f1/2027/ferrari/2027ferraricarright.webp" />
      </a>
    </body></html>
    """
    assert detect_cdn_years(drivers_html) == [2027]
    drivers = parse_drivers_page(drivers_html)
    assert len(drivers) == 1
    assert drivers[0]["firstName"] == "Charles"
    assert drivers[0]["lastName"] == "Leclerc"
    assert drivers[0]["country"] == "Monaco"
    assert drivers[0]["driverCdnId"] == "chalec01"

    teams = parse_teams_page(teams_html)
    assert len(teams) == 1
    assert teams[0]["name"] == "Ferrari"
    assert teams[0]["driverPairs"] == [("Charles", "Leclerc")]

    merged_drivers = merge_driver_rosters(
        drivers,
        [{"firstName": "Charles", "lastName": "Leclerc", "firstNameCn": "夏尔", "lastNameCn": "勒克莱尔", "code": "LEC", "number": 16}],
        {},
        2027,
    )
    assert merged_drivers[0]["code"] == "LEC"
    assert merged_drivers[0]["firstNameCn"] == "夏尔"
    assert merged_drivers[0]["image"] == "/photos/seasons/2027/drivers/charles_leclerc.webp"

    merged_teams = merge_team_rosters(
        teams,
        merged_drivers,
        [{"id": "ferrari", "name": "Ferrari", "nameCn": "法拉利", "color": "#e10600"}],
        2027,
    )
    assert merged_teams[0]["drivers"] == ["LEC"]
    assert merged_teams[0]["carImage"] == "/photos/seasons/2027/teams/ferrari_car.webp"
