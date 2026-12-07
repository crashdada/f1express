import requests
import time
import json
import re
from bs4 import BeautifulSoup
import datetime
import os
from pathlib import Path

def load_configured_season(default=None):
    season_cfg = Path(__file__).resolve().parent.parent / "config" / "season.json"
    if season_cfg.exists():
        try:
            data = json.loads(season_cfg.read_text(encoding="utf-8"))
            value = int(data.get("currentSeason", 0))
            if value >= 2026:
                return value
        except Exception:
            pass
    return default or datetime.datetime.now().year


class F1DataCollector:
    def __init__(self, season=None):
        self.season = season or load_configured_season()
        self.base_url = "https://www.formula1.com"
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }
        
        # 2026 赛季元数据修正映射
        # 说明：本表用于把 formula1.com 的 meetingKey 修正为项目标准值。
        # 2026 官方赛历为 23 站：原 Round 4 (Bahrain/Sakhir) 与 Round 5
        # (Saudi/Jeddah) 已取消；Bahrain Grand Prix 改在马来西亚 Sepang 举办，
        # 因此 `bahrain` 的 country/location/flag 指向马来西亚。
        self.SEASON_2026_CONFIG = {
            "australia": {"country": "AUSTRALIA", "location": "Melbourne", "gp": "Australian Grand Prix", "flag": "Australia.svg"},
            "china": {"country": "CHINA", "location": "Shanghai", "gp": "Chinese Grand Prix", "flag": "China.svg"},
            "japan": {"country": "JAPAN", "location": "Suzuka", "gp": "Japanese Grand Prix", "flag": "Japan.svg"},
            # 官方赛事名仍为 Bahrain Grand Prix，但实际在马来西亚 Sepang 举办：
            # 本地素材用官方赛道 slug (kualalumpur)，slug 保留 bahrain 以兼容历史成绩索引。
            "bahrain": {"country": "MALAYSIA", "location": "Kuala Lumpur", "gp": "Bahrain Grand Prix", "flag": "Malaysia.svg", "file_slug": "kualalumpur"},
            "miami": {"country": "USA", "location": "Miami", "gp": "Miami Grand Prix", "flag": "USA.svg"},
            "monaco": {"country": "MONACO", "location": "Monaco", "gp": "Monaco Grand Prix", "flag": "Monaco.svg"},
            # Round 14 为马德里 Madring 新赛道（官方 meetingLocation=Madrid），
            # 与 Round 7 的 Barcelona-Catalunya 是两场不同的西班牙大奖赛。
            "spain": {"country": "SPAIN", "location": "Madrid", "gp": "Spanish Grand Prix", "flag": "Spain.svg"},
            "barcelona-catalunya": {"country": "SPAIN", "location": "Barcelona", "gp": "Spanish Grand Prix", "flag": "Spain.svg"},
            "canada": {"country": "CANADA", "location": "Montreal", "gp": "Canadian Grand Prix", "flag": "Canada.svg"},
            "austria": {"country": "AUSTRIA", "location": "Spielberg", "gp": "Austrian Grand Prix", "flag": "Austria.svg"},
            "great-britain": {"country": "UNITED KINGDOM", "location": "Silverstone", "gp": "British Grand Prix", "flag": "Great_Britain.svg"},
            "belgium": {"country": "BELGIUM", "location": "Spa-Francorchamps", "gp": "Belgian Grand Prix", "flag": "Belgium.svg"},
            "hungary": {"country": "HUNGARY", "location": "Budapest", "gp": "Hungarian Grand Prix", "flag": "Hungary.svg"},
            "netherlands": {"country": "NETHERLANDS", "location": "Zandvoort", "gp": "Dutch Grand Prix", "flag": "Netherlands.svg"},
            "italy": {"country": "ITALY", "location": "Monza", "gp": "Italian Grand Prix", "flag": "Italy.svg"},
            "azerbaijan": {"country": "AZERBAIJAN", "location": "Baku", "gp": "Azerbaijan Grand Prix", "flag": "Azerbaijan.svg"},
            "singapore": {"country": "SINGAPORE", "location": "Singapore", "gp": "Singapore Grand Prix", "flag": "Singapore.svg"},
            "united-states": {"country": "USA", "location": "Austin", "gp": "United States Grand Prix", "flag": "USA.svg"},
            "mexico": {"country": "MEXICO", "location": "Mexico City", "gp": "Mexico City Grand Prix", "flag": "Mexico.svg"},
            "brazil": {"country": "BRAZIL", "location": "Sao Paulo", "gp": "Sao Paulo Grand Prix", "flag": "Brazil.svg"},
            "las-vegas": {"country": "USA", "location": "Las Vegas", "gp": "Las Vegas Grand Prix", "flag": "USA.svg"},
            "qatar": {"country": "QATAR", "location": "Lusail", "gp": "Qatar Grand Prix", "flag": "Qatar.svg"},
            "united-arab-emirates": {"country": "UAE", "location": "Yas Marina", "gp": "Abu Dhabi Grand Prix", "file_slug": "abu-dhabi", "flag": "UAE.svg"},
            "saudi-arabia": {"country": "SAUDI ARABIA", "location": "Jeddah", "gp": "Saudi Arabian Grand Prix", "flag": "Saudi_Arabia.svg"},
            "portugal": {"country": "PORTUGAL", "location": "Portimao", "gp": "Portuguese Grand Prix", "flag": "Portugal.svg"},
            "turkey": {"country": "TURKEY", "location": "Istanbul", "gp": "Turkish Grand Prix", "flag": "Turkey.svg"},
        }

        if int(self.season) != 2026:
            # 非 2026 赛季，巴林大奖赛回归标准 Sakhir 赛道
            self.SEASON_2026_CONFIG["bahrain"] = {
                "country": "BAHRAIN",
                "location": "Sakhir",
                "gp": "Bahrain Grand Prix",
                "flag": "Bahrain.svg",
            }

        # 被官方取消的分站轮次（2026 为空；保留钩子供未来赛季使用）
        self.CANCELLED_ROUNDS: set[int] = set()

        # 加载静态赛道参数 metadata
        self.circuit_metadata = {}
        try:
            config_path = Path(__file__).resolve().parent.parent / 'config' / 'circuit_metadata.json'
            with open(config_path, 'r', encoding='utf-8') as f:
                self.circuit_metadata = json.load(f)
        except:
            print("Warning: circuit_metadata.json not found, using empty metadata")

    def save_data(self, data, filename):
        with open(filename, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=4)
        print(f"Data saved to {filename}")

    def _reconstruct_next_data(self, html):
        pattern = r'self\.__next_f\.push\(\[1,\"(.*?)\"\]\)'
        matches = re.findall(pattern, html)
        full_text = "".join(matches).replace('\\"', '"').replace('\\\\', '\\')
        return full_text

    def fetch_page(self, url, max_retries=3):
        for i in range(max_retries):
            try:
                print(f"Fetching: {url} (Attempt {i+1})")
                response = requests.get(url, headers=self.headers, timeout=15)
                response.raise_for_status()
                return response.text
            except Exception as e:
                print(f"Request failed: {e}")
                time.sleep(2)
        return None

    def get_schedule(self):
        url = f"{self.base_url}/en/racing/{self.season}"
        html = self.fetch_page(url)
        if not html: return []

        schedule = []
        
        try:
            full_text = self._reconstruct_next_data(html)
            start_tag = '"secondaryNavigationSchedule":['
            start_idx = full_text.find(start_tag)
            if start_idx != -1:
                content = full_text[start_idx + len(start_tag) - 1:]
                brace_count, end_idx = 0, 0
                for i, char in enumerate(content):
                    if char == '[': brace_count += 1
                    elif char == ']': brace_count -= 1
                    if brace_count == 0:
                        end_idx = i + 1
                        break
                data = json.loads(content[:end_idx])
                for item in data:
                    slug = item.get("meetingKey", "").lower()
                    if not slug: 
                        slug = item.get("url", "").split('/')[-1]
                    
                    config = self.SEASON_2026_CONFIG.get(slug, {})
                    file_slug = config.get("file_slug", slug)
                    flag_file = config.get("flag", f"{item.get('countryDescription', '').title()}.svg")
                    specs = self.circuit_metadata.get(file_slug) or self.circuit_metadata.get(slug) or {}

                    schedule.append({
                        "round": item.get("roundText"),
                        "roundNumber": int(item.get("roundNumber", 0)),
                        "country": item.get("countryDescription", "").upper(),
                        "gpName": item.get("meetingName", ""),
                        "location": item.get("circuitShortName", ""),
                        "dates": item.get("startAndEndDateForF1RD"),
                        "slug": slug,
                        "image": f"/photos/seasons/{self.season}/tracks/{file_slug}_outline.svg",
                        "detailedImage": f"/photos/seasons/{self.season}/tracks/{file_slug}_detailed.webp",
                        "flag": f"/photos/seasons/flags/{flag_file}",
                        "url": f"{self.base_url}{item.get('url')}" if item.get('url') else None,
                        "sessions": item.get("sessionTimes", []),
                        "circuitSpecs": specs
                    })
        except Exception as e:
            print(f"Level 1 sync failed: {e}")

        if len(schedule) < 20:
            print(f"Detected low count ({len(schedule)}), fallback to HTML scraping...")
            soup = BeautifulSoup(html, 'html.parser')
            cards = soup.find_all('a', href=re.compile(rf'/en/racing/{self.season}/'))
            
            html_schedule = []
            seen_slugs = set()
            
            for card in cards:
                href = card.get('href', '')
                slug = href.split('/')[-1]
                if slug in [str(self.season), 'Schedule', 'testing'] or 'testing' in slug or slug in seen_slugs:
                    continue
                
                text_parts = card.get_text(separator='|', strip=True).split('|')
                
                round_str = "ROUND 0"
                date_str = ""
                location_str = ""
                
                for p in text_parts:
                    if p.startswith('ROUND'): round_str = p
                    elif re.search(r'\d+\s+-\s+\d+\s+[A-Z]{3}', p): date_str = p
                    elif any(p == v['location'] for v in self.SEASON_2026_CONFIG.values()):
                        location_str = p
                
                config = self.SEASON_2026_CONFIG.get(slug, {})
                country = config.get("country", "")
                gp_name = config.get("gp", "")
                location = location_str or config.get("location", "")
                file_slug = config.get("file_slug", slug)
                flag_file = config.get("flag", f"{country.title() if country else 'Unknown'}.svg")
                
                specs = self.circuit_metadata.get(file_slug) or self.circuit_metadata.get(slug) or {}
                
                html_schedule.append({
                    "round": round_str,
                    "roundNumber": int(round_str.split()[-1]) if ' ' in round_str else 0,
                    "country": country,
                    "gpName": gp_name,
                    "location": location,
                    "dates": date_str,
                    "slug": slug,
                    "image": f"/photos/seasons/{self.season}/tracks/{file_slug}_outline.svg",
                    "detailedImage": f"/photos/seasons/{self.season}/tracks/{file_slug}_detailed.webp",
                    "flag": f"/photos/seasons/flags/{flag_file}",
                    "url": f"{self.base_url}{href}",
                    "sessions": [],
                    "circuitSpecs": specs
                })
                seen_slugs.add(slug)
            
                schedule = sorted(html_schedule, key=lambda x: x['roundNumber'])

        # 为列表中的每个比赛补充具体时刻表
        print(f"Enriching {len(schedule)} events with session timetables...")
        for i, event in enumerate(schedule):
            # 1. 获取详情页会话数据 + 官方赛道素材 slug
            if (not event.get("sessions") or not event.get("trackSlug")) and event.get("url"):
                print(f"[{i+1}/{len(schedule)}] Fetching sessions for {event['slug']}...")
                sessions, gmt_offset, track_slug = self.fetch_sessions_for_race(event["url"])
                if not event.get("sessions"):
                    event["sessions"] = sessions
                if gmt_offset and not event.get("gmtOffset"):
                    event["gmtOffset"] = gmt_offset
                if track_slug:
                    event["trackSlug"] = track_slug
                time.sleep(0.5)

            # 2. 自动补全缺失的 dates 字符串 (从 sessions 推导)
            if not event.get("dates") and event.get("sessions"):
                try:
                    s_times = [datetime.datetime.fromisoformat(s['time'].replace('Z', '+00:00')) for s in event["sessions"]]
                    if s_times:
                        s_times.sort()
                        start = s_times[0]
                        end = s_times[-1]
                        
                        months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
                        if start.month == end.month:
                            event["dates"] = f"{start.day:02d} - {end.day:02d} {months[start.month-1]}"
                        else:
                            event["dates"] = f"{start.day:02d} {months[start.month-1]} - {end.day:02d} {months[end.month-1]}"
                        print(f"  -> Generated dates for {event['slug']}: {event['dates']}")
                except Exception as e:
                    print(f"  -> Failed to generate dates for {event['slug']}: {e}")

            # 3. 处理赛季特殊变动：仅当分站被显式列入取消名单时才标记
            #    （2026 赛季没有取消站；早期版本曾硬编码 Round 4/5，
            #     但新赛历中 4/5 已是 Miami/Canada，硬编码会误伤。）
            if event.get("roundNumber") in self.CANCELLED_ROUNDS:
                event["status"] = "CANCELLED"
                if "CANCELLED" not in event["gpName"]:
                    event["gpName"] = f"[CANCELLED] {event['gpName']}"
                event["sessions"] = [] # 取消后清空会话

        # 统一 dates 月份大小写：会话推导路径生成 "Mar"，卡片文本可能是 "MAR"，
        # 混用会导致同份赛历内格式不一致。统一为 Title case（如 "08 Mar"）。
        for event in schedule:
            if event.get("dates"):
                event["dates"] = re.sub(
                    r"\b([A-Z]{3})\b",
                    lambda match: match.group(1).capitalize(),
                    event["dates"],
                )

        # 保证每个分站都有 trackSlug（官方赛道素材 slug）。
        # 正常情况下由详情页 circuitImage.public_id 解析得到；解析失败时回退到
        # 配置的 file_slug 或展示 slug，避免字段缺失。
        for event in schedule:
            if not event.get("trackSlug"):
                config = self.SEASON_2026_CONFIG.get(event.get("slug"), {})
                event["trackSlug"] = config.get("file_slug", event.get("slug"))

        return schedule

    @staticmethod
    def _extract_track_slug(full_text):
        """从赛事详情页内嵌 JSON 解析官方赛道素材 slug。

        官方数据形如：
          "circuitImage":{"public_id":"common/f1/2026/track/2026trackkualalumpurblackoutline"}
        去掉固定前后缀后得到赛道 slug（如 kualalumpur），供 CDN 素材下载使用，
        避免维护硬编码的显示 slug → 赛道 slug 映射表。
        """
        match = re.search(r'"circuitImage":\{"public_id":"([^"]+)"', full_text)
        if not match:
            return None
        public_id = match.group(1)
        m = re.match(r'^common/f1/\d{4}/track/\d{4}track(.+)$', public_id)
        if not m:
            return None
        slug = m.group(1)
        for suffix in ('blackoutline', 'detailed'):
            if slug.endswith(suffix):
                slug = slug[: -len(suffix)]
        return slug or None

    def fetch_sessions_for_race(self, race_url):
        html = self.fetch_page(race_url)
        if not html: return [], None, None
        
        full_text = self._reconstruct_next_data(html)
        track_slug = self._extract_track_slug(full_text)
        
        # 尝试抓取该分站的 gmtOffset
        gmt_match = re.search(r'\"gmtOffset\":\"([+-]\d{2}:\d{2})\"', full_text)
        gmt_offset = gmt_match.group(1) if gmt_match else None
        
        # 使用更精确的正则抓取会话信息
        pattern = r'\"description\":\"(Practice [123]|Qualifying|Race|Sprint Qualifying|Sprint|Grand Prix)\".*?\"startTime\":\"(.*?)\"'
        found = re.findall(pattern, full_text)
        
        sessions = []
        seen = set()
        for desc, start_time in found:
            # 归一化名称
            name = desc
            if desc == "Grand Prix": name = "Race"
            
            if name not in seen:
                # 如果有 gmtOffset 且 start_time 还没带 Z，则拼接上去
                final_time = start_time
                if gmt_offset and 'Z' not in start_time and '+' not in start_time and '-' not in start_time[10:]:
                    final_time = f"{start_time}{gmt_offset}"
                elif 'Z' not in start_time and not gmt_offset:
                    # 如果实在没有 offset，假设是 UTC (Z) 至少比变成用户本地时间强
                    final_time = f"{start_time}Z"
                
                sessions.append({
                    "name": name,
                    "time": final_time
                })
                seen.add(name)
        
        # 排序：P1 -> P2 -> P3 -> Qualy -> Race
        order = {"Practice 1": 1, "Practice 2": 2, "Practice 3": 3, "Sprint Qualifying": 4, "Sprint": 5, "Qualifying": 6, "Race": 7}
        sessions.sort(key=lambda x: order.get(x['name'], 99))
        
        return sessions, gmt_offset, track_slug

    @staticmethod
    def _cell_text(row, index, join=False):
        """Extract a text cell from a results row.

        Cells normally look like {"content": ["value"]}, but the driver cell
        can be split across multiple fragments, so callers that need the whole
        string pass join=True.
        """
        if len(row) <= index:
            return None
        value = row[index].get('content')
        if isinstance(value, list) and value:
            parts = [part for part in value if isinstance(part, str)]
            if not parts:
                return None
            text = " ".join(parts) if join else parts[0]
            return text.strip()
        if isinstance(value, str):
            return value.strip()
        return None

    @staticmethod
    def _extract_html_results_table(html):
        """Parse the server-rendered results `<table>` (current formula1.com layout).

        formula1.com stopped emitting `__NEXT_DATA__` fragments for results pages;
        the table is now rendered directly in HTML. Returns an empty list when no
        suitable race table is present so callers can fall back to the legacy path.
        """
        try:
            soup = BeautifulSoup(html, 'html.parser')
        except Exception:
            return []

        for table in soup.find_all('table'):
            data_rows = [tr.find_all('td') for tr in table.find_all('tr')]
            data_rows = [cells for cells in data_rows if len(cells) >= 7]
            if len(data_rows) < 5:
                continue

            parsed = []
            for cells in data_rows:
                values = [cell.get_text(" ", strip=True) for cell in cells]
                pos, no, driver, team, laps, time_text, points = values[:7]
                tokens = driver.split()
                code = tokens[-1] if tokens and len(tokens[-1]) == 3 and tokens[-1].isupper() else ""
                parsed.append({
                    'pos': pos or None,
                    'no': no,
                    'code': code,
                    'driver': driver,
                    'team': team,
                    'laps': laps,
                    'time': time_text,
                    'points': points or 0,
                })
            if parsed:
                return parsed

        return []

    def get_race_results(self, url_or_html: str):
        if url_or_html.startswith('http'):
            html = self.fetch_page(url_or_html)
            if not html: return []
        else:
            html = url_or_html

        # Current formula1.com pages ship a plain HTML results table.
        html_results = self._extract_html_results_table(html)
        if html_results:
            return html_results

        # Legacy fallback: results embedded in __NEXT_DATA__ fragments.
        full_text = self._reconstruct_next_data(html)
        start_tag = '"rows":['
        start_idx = full_text.find(start_tag)
        if start_idx == -1: return []

        content = full_text[start_idx + len(start_tag) - 1:]
        brace_count, end_idx = 0, 0
        for i, char in enumerate(content):
            if char == '[': brace_count += 1
            elif char == ']': brace_count -= 1
            if brace_count == 0:
                end_idx = i + 1
                break
        try:
            rows = json.loads(content[:end_idx])
            results = []
            for row in rows:
                driver = self._cell_text(row, 2, join=True) or ""
                code = ""
                tokens = driver.split()
                if tokens and len(tokens[-1]) == 3 and tokens[-1].isupper():
                    code = tokens[-1]
                results.append({
                    'pos':    self._cell_text(row, 0),
                    'no':     self._cell_text(row, 1),
                    'code':   code,
                    'driver': driver,
                    'team':   self._cell_text(row, 3, join=True) or "",
                    'laps':   self._cell_text(row, 4),
                    'time':   self._cell_text(row, 5),
                    'points': self._cell_text(row, 6) or 0,
                })
            return results
        except:
            return []

    def get_qualifying_results(self, html, limit=3):
        """解析排位赛结果，默认返回前 3，保留 Q1/Q2/Q3 与最佳时间。"""
        full_text = self._reconstruct_next_data(html)
        start_tag = '"rows":['
        start_idx = full_text.find(start_tag)
        if start_idx == -1:
            return []

        content = full_text[start_idx + len(start_tag) - 1:]
        brace_count, end_idx = 0, 0
        for i, char in enumerate(content):
            if char == '[':
                brace_count += 1
            elif char == ']':
                brace_count -= 1
            if brace_count == 0:
                end_idx = i + 1
                break

        def cell_text(row, index):
            if len(row) <= index:
                return None
            value = row[index].get('content')
            if isinstance(value, list) and value:
                first = value[0]
                return first if isinstance(first, str) else None
            return value if isinstance(value, str) else None

        try:
            rows = json.loads(content[:end_idx])
            results = []
            for row in rows[:limit]:
                q1 = cell_text(row, 4)
                q2 = cell_text(row, 5)
                q3 = cell_text(row, 6)
                pos = cell_text(row, 0)
                results.append({
                    'position': int(pos) if str(pos).isdigit() else None,
                    'no': cell_text(row, 1),
                    'q1': q1,
                    'q2': q2,
                    'q3': q3,
                    'time': q3 or q2 or q1,
                    'laps': cell_text(row, 7),
                })
            return results
        except:
            return []

    def get_starting_grid(self, html):
        """解析起步位次 (Starting Grid)"""
        full_text = self._reconstruct_next_data(html)
        start_tag = '"rows":['
        start_idx = full_text.find(start_tag)
        if start_idx == -1: return None

        content = full_text[start_idx + len(start_tag) - 1:]
        brace_count, end_idx = 0, 0
        for i, char in enumerate(content):
            if char == '[': brace_count += 1
            elif char == ']': brace_count -= 1
            if brace_count == 0:
                end_idx = i + 1
                break
        try:
            rows = json.loads(content[:end_idx])
            if rows:
                # 只取第一行作为杆位信息示例（或返回完整列表，取决于 scraper_results.py 如何使用）
                # scraper_results.py 期望 {'no': ..., 'time': ...}
                row = rows[0]
                return {
                    'no': row[1].get('content', [None])[0] if len(row) > 1 else None,
                    'time': row[4].get('content', [None])[0] if len(row) > 4 else None
                }
            return None
        except:
            return None

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="F1 Schedule Collector")
    parser.add_argument("--season", type=int, default=None, help="Season year")
    args = parser.parse_args()
    collector = F1DataCollector(season=args.season)
    print(f"Starting F1 Data Collector for Season {collector.season}...")
    
    # 使用绝对路径，避免依赖调用时的当前工作目录
    data_dir = Path(__file__).resolve().parent.parent / 'data'
    data_dir.mkdir(parents=True, exist_ok=True)
    schedule_file = str(data_dir / f'schedule_{collector.season}.json')

    print("Executing sync...")
    sched = collector.get_schedule()
    if sched:
        collector.save_data(sched, schedule_file)
        print(f"Sync successful. Found {len(sched)} events.")
    else:
        print("Failed to sync schedule.")
