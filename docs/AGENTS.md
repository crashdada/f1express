# F1 Express Technical Specification (AGENTS)

> Context ID: `F1_EXPRESS_INTEGRATED_V2`
> Primary Objective: F1 heritage (1950-2025) plus live season overlay (2026+) with a lightweight web runtime.
> Status: Production-ready application with modular frontend data loading and modular Express server.

---

## 1. Logic Architecture

The project now runs as a dual-source data product:

- Heritage data comes from the SQLite database `f1.db`.
- Live season data comes from JSON snapshots for the 2026 season.
- The browser merges both sources at runtime for display and ranking.

### 1.1 Heritage Engine

- Primary store: `storage/f1.db`
- Build source: `scripts/pipeline/`
- Browser access path: `/data/f1.db`
- Runtime access model: SQL.js in the browser plus IndexedDB cache

### 1.2 Live Season Engine

- Source pipeline: `collector/`
- Output files:
  - `storage/schedule_2026.json`
  - `storage/results_2026.json`
  - `storage/drivers_2026.json`
  - `storage/teams_2026.json`
- Sync model: local JSON plus GitHub-hosted mirror fallback
- `results_2026.json` race identity standard:
  - `round` = season round number (for example `1`, `2`, `3`)
  - `eventId` = Formula1.com race id from `/races/{eventId}/...`

### 1.3 Frontend Runtime Structure

- App shell: `src/App.tsx`
- Shared data hook: `src/hooks/useF1Data.ts`
- Historical data loader: `src/utils/f1Data.ts`
- Modularized data helpers:
  - `src/utils/f1-data/cache.ts`
  - `src/utils/f1-data/constants.ts`
  - `src/utils/f1-data/formatters.ts`
  - `src/utils/f1-data/processors.ts`
  - `src/utils/f1-data/queries.ts`
  - `src/utils/f1-data/season2026.ts`

### 1.4 Server Runtime Structure

The Express server is no longer a single-file controller. It is split into:

- Entry point: `server.cjs`
- App assembly: `server/app.cjs`
- Shared config: `server/config.cjs`
- Middleware:
  - `server/middleware/adminAuth.cjs`
- Routes:
  - `server/routes/health.cjs`
  - `server/routes/updates.cjs`

The previous CSV upload API has been removed. All input data is now English-standardized and managed via the `/storage/csv/` directory.

---

## 2. Data Pipeline Specs

The historical and live-data build now run as a staged pipeline orchestrated by
`scripts/sync_f1_data.py`.

### 2.1 Phase 1: Prepare

- Internal backup flow
  Creates a backup of `f1.db` before a full rebuild.

### 2.2 Phase 2: Build

- `scripts/pipeline/create_normalized_db.py`
  Rebuilds normalized base tables from English-standardized CSV source truth.
  Uses `races_meta.csv` for race metadata/schedule and `qualifying_results.csv` for qualifying.

  This stage no longer owns final season aggregates.

### 2.3 Phase 3: Enrich

- `scripts/pipeline/patch_historical_photos.py`
- `scripts/pipeline/add_driver_chinese_names.py`
- `scripts/pipeline/import_sprint_data.py`
  Imports sprint data from `sprint_results.csv` (English-standardized).
- `scripts/pipeline/import_fastest_lap.py`
- `scripts/pipeline/apply_special_events.py`

These scripts enrich the normalized database and runtime assets before standings
are recalculated.

### 2.4 Phase 4: Derive

- `scripts/pipeline/recalculate_championships.cjs`
- `scripts/pipeline/recalculate_stats.py`
- `scripts/pipeline/update_photo_index.py`

`recalculate_stats.py` is the single aggregate-generation step for
`driver_season_stats` and `team_season_stats`.

### 2.5 Phase 5: Publish

- `collector/processors/refine_with_stats.py`
- `collector/syncer.py`
- Internal NAS hot-update path when `NAS_MODE=true`

### 2.6 Phase 6: Validate

- `scripts/tests/test_data_integrity.py`
- `scripts/pipeline/validate_constructor_totals.py` (check-only)

`constructors_full.csv` is validation-only and must not be treated as the
production source for constructor standings.

---

## 3. CSV Data Standards (English-First)

The project has transitioned to a fully English-standardized CSV layer to ensure consistency between historical (1950-2025) and live (2026+) data.

### 3.1 Core CSV Manifest

| File | Role | Primary Columns |
| :--- | :--- | :--- |
| `race_results.csv` | Full race finishing orders | `year, round, event_id, position, first_name, last_name, team, points` |
| `races_meta.csv` | Race metadata & schedule | `year, round, event_id, circuit, gp_name, country, slug, status` |
| `qualifying_results.csv` | Qualifying orders (1-20) | `year, round, event_id, position, first_name, last_name, pole_time` |
| `sprint_results.csv` | Sprint race results | `year, round, position, first_name, last_name, points` |
| `team_names.csv` | Team name mapping | `Raw Name, Standardized Name` |

### 3.2 Standardization Rules
- **No Chinese Headers**: All column names in `storage/csv/*.csv` must be English.
- **Race Outline Split**: The legacy `race_outline.csv` is retired, replaced by `races_meta.csv` (meta) and `qualifying_results.csv` (results).
- **English Values**: Driver/Team names in CSVs use English canonical forms to bridge smoothly into the SQLite DB and 2026 JSONs.

---

## 4. Machine-Readable Path Manifest

| Handle | Path | Role |
| :--- | :--- | :--- |
| `DIR_CSV` | `/csv/` | Historical source truth used by the offline build pipeline |
| `STORAGE_ROOT` | `/storage/` | Runtime data root for DB, JSON, and photos |
| `ENTRY_SERVER` | `/server.cjs` | Node entry point for the Express server |
| `DIR_SERVER` | `/server/` | Modularized server app, middleware, and routes |
| `ENTRY_DOCKER` | `/docker/` | Container definitions |

---

## 5. Admin API Interface

Current admin/server behavior:

1. `GET /api/health`
   Used for runtime health probes and Docker health checks.
2. `GET /api/check-update`
   Checks whether Docker Hub has a newer image.
3. `POST /api/self-update`
   Triggers Watchtower-based in-place container refresh.

Admin endpoints support optional token protection:

- Environment variable: `ADMIN_API_TOKEN`
- Accepted headers:
  - `x-admin-token`
  - `Authorization: Bearer <token>`

If `ADMIN_API_TOKEN` is unset, admin routes remain open for local/self-hosted usage.

---

## 6. Ranking Logic

- Total points = historical DB totals plus live season JSON totals (automatically deduplicated once the live season is archived into `f1.db`)
- Driver live-season matching uses normalized `firstName|lastName|code`
- Tie-breakers continue to follow FIA-style ordering using wins and podiums
- 外部权威历史总积分对账参考（StatsF1）：
  - 车手历史总积分：https://www.statsf1.com/en/statistiques/pilote/point/nombre.aspx
  - 车队历史总积分：https://www.statsf1.com/en/statistiques/constructeur/point/nombre.aspx

---

## 7. Delivery and CI

Current verification flow:

- Local:
  - `npm run test`
  - `npm run test:unit`
  - `npm run test:integration`
  - `npm run build`
  - `npm run verify:dist`
  - `npm run validate:docker`
- GitHub Actions:
  - `.github/workflows/ci.yml`
  - `.github/workflows/docker-build.yml`

Docker publication is now gated by verify-first workflow steps before image push.

`dist/` remains a tracked release artifact in this repository, so CI now verifies that committed bundle output is in sync with the current source tree.

---

## 8. Team Metadata Architecture (Single Source of Truth)

To solve historical technical debt related to scattered team translations and hardcoded matching conditions, the application now uses a Single Source of Truth for all constructor/team identities: `scripts/teams_config.json`.

### 8.1 Configuration Roles
- **`scripts/teams_config.json`**: The absolute authority on team metadata. Contains standard `slug`, `name` (English canonical), `nameCn` (Chinese translation), `color`, and `isHidden` flags.
- **`storage/csv/team_names.csv`**: Used strictly by the Python pipeline to resolve chaotic raw F1 constructor strings (e.g. `Alfa Romeo Racing Ferrari`) into pure canonical English Base Names (e.g. `Alfa Romeo`).
- **`scripts/f1_translations.py` (`TEAM_TRANSLATIONS`)**: An automatically generated dictionary that mirrors the JSON logic, providing Python pipelines with safe `English -> Chinese` map constants without needing JSON I/O everywhere.
- **`src/utils/translations.ts` (`TEAM_TRANSLATIONS`)**: The frontend's mirror dictionary, allowing the UI to confidently map DB English names to localized displays.

### 8.2 Matching & Resolution Flow
1. **DB Build (`create_normalized_db.py`)**: 
   - Uses `team_names.csv` (with headers `Raw Name,Standardized Name`) to resolve chaotic raw F1 constructor strings into pure canonical English Base Names.
   - Obtains canonical English Name (e.g., `McLaren`).
   - Reads `teams_config.json` to fetch and insert `name_cn` and `color` directly into the database schema (`teams` table).
2. **Special Events (`special_events.json`)**:
   - Complex historical patches point to the `team_en` attribute (e.g. `"team_en": "McLaren"`) which reliably resolves against the `name` column in SQLite.
3. **Frontend Merge (`processors.ts`)**:
   - The fragile fuzzy-matching conditions (e.g., `dbName.includes(tNameCn)`) have been removed. The database and 2026 JSONs now share the same English-standardized identification keys, enabling a 1:1 match by `name`.

---

## 9. Substitute Driver (临时车手) 数据规范

为支持 2026 赛季中常见的车手临时顶替（替补、伤病、晋升），项目引入以下数据契约。

### 9.1 字段约定（`IRaceResult2026`）
| 字段 | 类型 | 含义 |
| :--- | :--- | :--- |
| `isSubstitute` | `boolean` | 是否为临时顶替 / 替补车手 |
| `actualCode` | `string` | 实际驾车人的 `code`（替补行的首要身份标识，v1.4.1 起） |
| `replacesCode` | `string` | （可选）被替换的常备车手 `code`，仅作记录 |
| `replaceReason` | `'illness' \| 'injury' \| 'penalty' \| 'promotion' \| 'reserve' \| 'other'` | 顶替原因短标签 |

这些字段全部为可选；常规结果保持空缺，老 race JSON 不会破坏加载。

### 9.2 数据文件
- `collector/data/substitutes_2026.json`：赛季级临时车手短期注册表（schema 见 `ISubstituteDriver2026`），可被采集端 exporter 自动追加。
- `scripts/f1_substitutions_2026.json`：人工/半自动维护的"分站 → 替换关系"表（slug → [{carNumber, actualCode, replacesCode, reason}]）。Exporter 优先读此表。

### 9.3 展示约定
- 比赛成绩表 Driver 单元格对 `isSubstitute=true` 行加 amber 角标 `替补 TSU` 等，hover 展示原因。
- 积分榜 / 车队榜：积分按 `result.code` 自然归入该车手 / 所属 constructor，不区分首发/替补。
- Drivers tab 车手列表：通过 `liveDrivers` (roster ∪ substitutes) 展示，确保替补车手能进 filter 视图。

### 9.4 校验
`scripts/validate_2026_json_readiness.py` 会拦截：
- 任何 pos ∈ 1–22 或 `points > 0` 的行若有 firstName / lastName / code / team 空字符串；
- 任何 `isSubstitute=true` 行缺少 `actualCode` 或 `replaceReason` 非法值。

---

## 10. Data Provenance & Modification Rule (采集优先铁律)

> **核心规则**：凡是由采集得到、最终展示在页面上的内容，其唯一可编辑源头是采集端（`collector/` 与历史 CSV 流水线）。
> **禁止**直接硬编码，或手工修改发布产物（`storage/*.json`、`dist/data/*` 等）。

### 10.1 层级边界（谁能改）

| 层级 | 路径 | 角色 | 允许手动编辑？ |
| :--- | :--- | :--- | :--- |
| 采集源 | `collector/`、`collector/data/*.json`、`collector/results_2026/*.json` | 采集器输出 / 采集端真值 | ✅ 改这里，或改采集器代码后重跑 |
| 历史源 | `storage/csv/*.csv`、`scripts/pipeline/` | 1950–2025 历史真值 | ✅ 经流水线重建 |
| 发布产物 | `storage/*.json`、`storage/f1.db`、`dist/data/*`、`dist/f1.db` | 运行时 / 构建产物 | ❌ 由 `collector/syncer.py` / `vite build` 生成 |
| 前端展示映射 | `src/**` 中的翻译 / 颜色 / 图标常量 | 纯展示映射 | ⚠️ 仅限非数据内容 |

`storage/*.json` 由 `collector/syncer.py` 从 `collector/data/*.json` 覆盖；`dist/data/*` 由 `vite.config.js` 的 `closeBundle` 从 `storage/` 复制。手改这些文件会在下一次采集 / 同步 / 构建时被覆盖。

### 10.2 哪些页面内容属于"采集数据"（不得硬编码）

| 页面 / 模块 | 内容 | 采集源头 |
| :--- | :--- | :--- |
| `NewSeasonPage`、`RacesPage`、`RaceCountdown`、首页倒计时 | 赛历 / 分站信息 | `schedule_2026.json` ← `collector/scrapers/scraper.py`（赛季一次性采集） |
| `RaceDetailPage`、`RacesPage` | 正赛 / 冲刺 / 排位成绩 | `results_2026.json` ← `collector/results_2026/<slug>_results.json` ← `collector/scrapers/scraper_results.py`（定期）+ `collector/spider.py`（补抓）← `collector/exporters/export_results_json.py`（聚合） |
| `DriversPage`、`DriverDetail2026`、`NewSeasonPage` 车手榜 | 车手花名册与生涯统计 | `drivers_2026.json` ← `collector/scrapers/scraper_drivers.py` + `collector/processors/refine_with_stats.py` |
| `TeamsPage`、`TeamDetail2026`、`NewSeasonPage` 车队榜 | 车队信息与历史统计 | `teams_2026.json` ← `collector/scrapers/scraper_teams.py` + `collector/processors/calculate_team_stats.py`（DB 历史 + live 累加） |
| `RaceDetailPage` 替补角标、Drivers filter | 替补车手 | `collector/data/substitutes_2026.json` + `scripts/f1_substitutions_2026.json` |
| `HomePage`、`DriversPage`、`TeamsPage` | 积分榜 / 排名 | DB 历史（`storage/f1.db`，CSV 流水线生成）+ `results_2026.json` live 累加 |
| 全站 | 赛道图 / 国旗 / 车手照 / 车队 logo | `collector/download_assets.py`（赛道图依据官方 `trackSlug` 从 formula1.com CDN 下载）→ `storage/photos/` |

### 10.3 修改流程（必须）

1. 先判断数据属于"历史（CSV/DB）"还是"live 2026（JSON）"。
2. 改**采集器代码或采集端数据**，而不是发布产物：
   - 赛历：改 `collector/scrapers/scraper.py` 的 `SEASON_2026_CONFIG` / `CANCELLED_ROUNDS`，或直接改 `collector/data/schedule_2026.json`。
   - 成绩：改 `collector/results_2026/<slug>_results.json`（补抓）或修正抓取/解析代码。
   - 车队/车手元数据：改对应 `scraper_*.py` 与 `collector/data/*.json`。
   - 历史：改 `storage/csv/*.csv` 后跑 `scripts/pipeline/`。
3. 重跑聚合与派生：
   - `python collector/exporters/export_results_json.py`（成绩聚合）
   - `npm run pipeline:sync:release`（重建 DB + sync + refine）
   - `npm run build`（生成 `dist/`）
4. 校验：`npm run validate:team-totals`、`npm run validate:docker`、`npm run verify:dist`、`npm run test`。

### 10.4 类型与 schema 契约（硬性）

- `results_2026.json` 的 `points` 必须是 **number**（int/float），不得为字符串；由 `export_results_json.py::to_points()` 归一。字符串会导致 `calculate_team_stats.py` 求和异常、前端字符串拼接。
- `schedule_2026.json` 每站字段 schema 必须一致（例如不要只在个别站出现 `originalSlug`）。
- 采集端脚本输出路径必须基于 `__file__` 的绝对路径，禁止依赖调用时的 CWD。
- 结果解析逻辑只允许存在一处（`F1DataCollector`）；新增补抓入口应复用它，不得复制解析器。
- 赛道素材：下载源必须由官方详情页 `circuitImage.public_id` 解析出的 `trackSlug` 决定（`scraper.py` → `download_assets.py`），禁止维护"显示 slug → 赛道 slug"的硬编码映射，也不得用别的分站素材做占位。

### 10.5 反例（禁止）

- ❌ 直接编辑 `storage/*.json` / `dist/data/*.json` 修数据。
- ❌ 在 `src/**` 里硬编码赛历、成绩、积分、车手/车队列表。
- ❌ 在采集器里按"轮次数字"硬编码特例（如 `if roundNumber in [4, 5]`），应配置 / 数据驱动。
- ❌ 为同一数据源维护两套解析器（如 `spider.py` 与 `scraper_results.py` 各写一份）。

---

## 11. Release & Versioning (版本号规则)

版本号采用 `X.Y.Z`（`package.json` 的 `version`，全站唯一版本来源），每次发布按改动性质递增：

| 改动性质 | 递增位 | 示例 |
| :--- | :--- | :--- |
| 整体大改（架构重构、破坏性变更） | **X**（major），Y、Z 归零 | `1.6.3` → `2.0.0` |
| 功能新增 | **Y**（minor），Z 归零 | `1.4.6` → `1.5.0` |
| 修补 bug | **Z**（patch） | `1.4.5` → `1.4.6` |

发布流程：

1. 递增 `package.json` 的 `version`。
2. 在 `docs/CHANGELOG.md` 顶部新增一条 `## YYYY-MM-DD: vX.Y.Z - 标题`，简述改动与验证结果。
3. 跑校验：`npm test`、`npm run build`、`npm run verify:dist`、`npm run validate:team-totals`、`npm run validate:docker`。
4. 提交信息用 `Release vX.Y.Z: ...`，然后 push。

注意：

- `package.json` 是 Docker tag（`.github/workflows/docker-build.yml`）的唯一版本来源；不改它就不会有新版本产物。
- `package-lock.json` 如需严格一致可一并更新。

---

## 12. Zero-Redeploy Update Policy (免拉镜像优先标准)

> **核心原则**：NAS 部署环境下，**凡是能通过运行时热同步生效的更新，一律走热更新路径，尽量避免重建和拉取 Docker 镜像**。仅当修改前端/后端代码、运行依赖或容器定义时才发版重建镜像。

### 12.1 变更分层边界

| 变更类别 | 典型路径 | 是否需要拉镜像 | 生效机制 |
| :--- | :--- | :---: | :--- |
| 赛果 / 赛历 / 车手车队阵容 / 替补 | `collector/data/*_20XX.json`、`storage/*_20XX.json` | ❌ 免拉镜像 | Express `runtimeData.cjs` SWR 后台从 GitHub 热同步 |
| 跨年赛季切换 | `collector/config/season.json`、`storage/season.json` | ❌ 免拉镜像 | 前端启动时动态读 `/data/season.json`，服务端 SWR 自动同步 |
| 赛季归档 / 历史库更新 | `storage/csv/*.csv` → `storage/f1.db` | ❌ 免拉镜像 | `runtimeData.cjs` 后台 `HEAD` 比对 `ETag` 原子热替换 `storage/f1.db`，浏览器按 `/api/health` 自动刷新 IndexedDB |
| 国旗 / 赛道图 / 车手定妆照 / 车队图 | `storage/photos/**` | ❌ 免拉镜像 | `server/routes/photos.cjs` 本地未命中时按需从 GitHub 拉取并落盘缓存 |
| 前端代码 / 样式 / 静态翻译 | `src/**`、`vite.config.js`、`index.html` | ✅ 需要拉镜像 | 需重新 `vite build` 生成 `dist/` 并打包新镜像 |
| 服务端逻辑 / 依赖 / 容器定义 | `server/**`、`server.cjs`、`package.json`、`Dockerfile` | ✅ 需要拉镜像 | 需重建镜像并重启容器 |

### 12.2 工程与发版铁律

1. **可变信息外置优先**：凡会随赛季变化的内容（年份、赛历、分站元数据/中文名、国旗、阵容、替补、特例标注），优先放到 `storage/*.json` 或 `storage/photos/` 等可热同步的数据层，避免硬编码在 `src/**` 中导致改数据也要拉镜像。
2. **纯数据更新不发 Docker 版本**：仅涉及采集数据、图片素材、赛季归档或跨年切换的提交，**不递增 `package.json` 版本号、不触发 `docker-build.yml`**，由 NAS 容器后台自动热同步生效。
3. **代码改动尽量合并发布**：确需修改 `src/` 或 `server/` 时，非紧急小修补尽量攒批合发，减少 NAS 拉镜像与重启频率。
4. **CI 精准触发**：`.github/workflows/docker-build.yml` 仅在源码、依赖、构建配置或 `Dockerfile` 变化时触发（忽略 `docs/**`、`storage/**`、`collector/**`、`dist/data/**`、`dist/photos/**`、`dist/f1.db`），也不再随赛季归档工作流联动重打镜像。
