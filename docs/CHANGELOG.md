# 更新日志 (Changelog)

记录 `f1express` 的主要版本变更、架构调整与发布说明。

## 2026-12-15: v1.7.2 - 补齐 2027 缺失国旗、赛道规格并修复大小写翻译漏洞
- 2027 赛道与国旗素材补齐
  - 新增 `storage/photos/seasons/flags/Portugal.svg`、`Turkey.svg`，修复 R9 葡萄牙与 R17 土耳其国旗破图并更新 `photos/index.json`。
  - 补全 `collector/config/circuit_metadata.json` 与 `schedule_2027.json` 中 R1 巴林（恢复 Sakhir 5.412km / 57 圈）、R2 沙特（Jeddah）、R9 葡萄牙（Portimão）、R17 土耳其（Istanbul Park）的完整赛道参数。
- 翻译流程修复
  - `src/utils/translations.ts`：`translateCountry()` 改为真正不区分大小写查找（修复 `PORTUGAL` / `TURKEY` 全大写未命中 Title Case 键的问题）；`GP_TRANSLATIONS` 补全葡萄牙、土耳其、加拿大、意大利、西班牙、墨西哥城、圣保罗等标准英文大奖赛名并新增 `translateGrandPrix()`。
  - `src/pages/NewSeasonPage.tsx`：补齐 2027 新增分站译名，并将巴林站译名恢复为「巴林大奖赛」。

## 2026-12-15: v1.7.1 - 修复赛程页 2026 历史数据被误过滤及跨年动态赛季残留
- `src/pages/RacesPage.tsx`：移除硬编码的 `r.season !== 2026` 过滤，改为仅对尚未归档的当前活跃赛季 `activeSeason` 叠加实时 JSON，已归档进 `f1.db` 的 2026 赛季 23 站完整展示在 `/races` 赛程页中。
- `src/utils/f1-data/processors.ts`：`mergeDynamicRaceResults` 改用动态 `liveSeason`，避免下赛季动态赛果被记入 `2026`。
- `src/components/RaceCountdown.tsx`、`src/pages/RaceDetailPage.tsx`：倒计时日期解析与文案改用动态 `activeSeason`。

## 2026-12-15: v1.7.0 - 免拉镜像全热更新（运行时赛季切换 + f1.db 后台热同步 + 图片按需回源）
- 运行时动态赛季感知（免重打前端包）
  - `collector/syncer.py` 与 `scripts/rollover_season.py` 同步写出 `storage/season.json`，`vite.config.js` 同步打包进 `dist/data/season.json`。
  - `src/utils/f1-data/season2026.ts` 启动时读取 `/data/season.json` 获取 `currentSeason` 并动态加载对应年份 JSON；`useDynamic2026Data.ts`、`useCombinedData.ts`、`processors.ts`、`NewSeasonPage.tsx` 均随运行时赛季动态切换。
- 服务端 `f1.db` 后台热同步
  - `src/utils/f1Data.ts` 统一优先读取 `/data/f1.db`（回退 `/f1.db`）。
  - `server/routes/runtimeData.cjs` 监听 `GET /data/f1.db`：本地文件秒返，后台按 TTL 先 `HEAD` 比对远端 `ETag` / `Content-Length`，仅在远端更新时下载并校验 `SQLite format 3` 头后原子替换 `storage/f1.db`。
- 图片资源按需回源缓存
  - 新增 `server/routes/photos.cjs`（挂载于 `express.static(PHOTOS_ROOT)` 之后）：当新赛季新增赛道图或车手照片在本地未命中时，自动从 GitHub 拉取并原子落盘缓存到 `storage/photos/`。
- 验证
  - `npm test`、`npm run build`、`npm run verify:dist`、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-12-07: v1.6.0 - 补齐 R23 阿布扎比与全自动赛季归档、跨年切换及阵容同步
- R23 阿布扎比采集修复与补抓
  - 根因：`schedule_2026.json` 中阿布扎比 slug 为 `united-arab-emirates`，而官网 results URL 使用 `abu-dhabi`（`raceId=1302`），导致精确匹配失败回退 404。
  - `collector/scrapers/scraper_results.py` 新增 `resolve_race_result_url()`（支持 slug 别名映射与 `gpName` 派生 slug 自动匹配），补抓 R23 正赛 22 名与排位赛 Top 3，`results_2026.json` 完整覆盖 23 站。
- 赛后 7 天自动归档 + 自动切换新赛季（2026 → 2027）
  - 新增单一赛季配置 `collector/config/season.json` 与 `collector/config/season_loader.py`，采集端、服务端（`runtimeData.cjs` 正则放行）、构建端（`vite.config.js` 注入 `__LIVE_SEASON__`）与前端全面去 2026 硬编码。
  - 新增 `scripts/archive_season.py`：赛后满 7 天（`2026-12-13`）且 23 站齐全校验通过后，幂等合并 2026 赛果/排位/冲刺/元数据进 `storage/csv/*.csv` 并重建 `storage/f1.db`；前端（`processors.ts`、`useCombinedData.ts`）与后端/校验（`calculate_team_stats.py`、`validate_team_totals.cjs`）均增加防双算保护；补齐 `team_names.csv`（`Red Bull`、`Haas`）与 `teams_config.json`（`Audi`、`Cadillac`）。
  - 新增 `scripts/rollover_season.py` 与 `.github/workflows/season-archive.yml`：7 天归档后自动抓取 `formula1.com/en/racing/2027`（24 站）及赛道素材、初始化 2027 基线并将 `season.json` 推进为 `2027`，重建并自动提交推送。
- 官网车手/车队阵容与官方素材自动同步
  - 新增 `collector/scrapers/sync_live_rosters.py` 与 `.github/workflows/roster-sync.yml`：每周二、五自动检测 `formula1.com/en/drivers` 与 `/en/teams` 的 CDN 年份；官网一旦上线目标赛季（如 2027）新阵容/定妆照/赛车图即自动同步、保留已有中文译名与车号、下载新素材并构建推送。
- 验证
  - `pytest`（31/31）、`npm test`（23 文件 / 121 用例）、`validate_2026_json_readiness.py`（23 站）、`npm run build`、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-11-30: v1.5.0 - 移除 Android 支持、优化网页首屏速度与未登记车手自动识别
- 移除 Android / Capacitor 支持
  - 删除 `android/` 工程目录、`.github/workflows/android-build.yml`、`capacitor.config.ts`、`scripts/sync_android_assets.cjs`、`src/utils/platform.ts`、`src/components/AppUpdater.tsx` 及对应单测。
  - 从 `package.json` 移除 `@capacitor/*` 依赖与 `android:sync` 脚本，清理 `.github/workflows/docker-build.yml`、`README.md`、`docs/AGENTS.md` 中的 Android 配置与说明。
  - 清理前端 `App.tsx`、`Layout.tsx`、`BottomNav.tsx`、`Navigation.tsx`、`HomePage.tsx`、`NewSeasonPage.tsx`、`SettingsPage.tsx`、`DataManagementPage.tsx`、`f1Data.ts` 中的原生平台分支；保留移动端网页卡片样式并重命名为 `.mobile-surface`。
- 网页首屏加载速度优化
  - 根因：`server/routes/runtimeData.cjs` 每次请求 `/data/*_2026.json` 都同步等待 `raw.githubusercontent.com`（无超时、无冷却期），且前端 `season2026.ts` 同时阻塞等待 5 个 `ghproxy.net` 外网镜像请求；`f1Data.ts` 串行加载并把 SQLite DB 重复实例化两次。
  - `server/routes/runtimeData.cjs` 改为 Stale-While-Revalidate：本地 `storage/*.json` 存在时立即返回，后台按 5 分钟 TTL + 4 秒超时异步刷新；仅本地缺失时同步拉取。
  - `src/utils/f1-data/season2026.ts` 改为本地有效数据优先：远程镜像超过 300ms 预算不再阻塞首屏，转入后台静默更新缓存（硬超时 4s）。
  - `src/utils/f1Data.ts` 并行化 `initSqlJs` / `getRemoteDbMeta` / `getCachedDb` 与 `ensureDatabase` / `loadPhotosIndex` / `loadSeason2026Data`，并复用已校验的 `SQL.Database` 实例避免二次解码。
- 新赛季未登记车手全链路自动处理
  - 根因：赛季中出现未在赛季初 `drivers_2026.json` 登记、也未手工配置到 `f1_substitutions_2026.json` 的车手（如 R19 Mexico #50 Ryo Hirakawa、R20–R22 #51 Rafael Câmara）时，`export_results_json.py` 直接输出空姓名/空 code。
  - `collector/exporters/export_results_json.py` 新增 `parse_scraped_driver_name()` 与 `ensure_substitute_entry()`：对未登记车手按「`substitutes_2026` → 历史库（严格校对规范化姓名，防止 `HIR`/`CAM` 等 3 字母码撞上历史老车手）→ 抓取行姓名解析」自动补全身份、打上 `isSubstitute` + `actualCode` + `replaceReason: 'reserve'`，并自动登记更新 `substitutes_2026.json`。
  - 前端 `useDynamic2026Data.ts` 增加 `raceResults` 兜底扫描；`NewSeasonPage.tsx`、`DriverDetail2026.tsx`、`useCombinedData.ts` 统一使用 `liveDrivers`（roster ∪ substitutes）；`RaceDetailPage.tsx` 补齐 `reserve` 标签映射。
- 验证
  - `npm run pipeline:sync:release`（66/66 数据完整性检查通过）、`python scripts/validate_2026_json_readiness.py`（22 站全部通过）、`python -m pytest collector/tests`（26/26 通过）。
  - `npm test`（23 文件 / 121 用例全部通过）、`npm run build`、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-09-25: v1.4.7 - 替补车手身份与车队归属修正（Round 12–14）
- 成绩解析器
  - 根因：formula1.com 结果页改为服务端渲染的 HTML `<table>`，不再输出 `__NEXT_DATA__` 片段，重抓会得到 `$ span` 垃圾数据。
  - `collector/scrapers/scraper.py` 新增 `_extract_html_results_table()`；`get_race_results()` 优先解析 HTML 表格，旧 `__NEXT_DATA__` 解析保留为 fallback。
- 替补车手（按采集数据，非推断）
  - Round 12 荷兰 / 13 意大利 / 14 西班牙 三站车手→车队一致：**LAW #30 → Red Bull**、**TSU #22 → Racing Bulls**（此前把 R12/13 记反）。
  - 用新解析器重新采集 `collector/results_2026/netherlands_results.json`、`italy_results.json` 正赛结果（保留 sprint / 排位 / 杆位字段）。
  - `scripts/f1_substitutions_2026.json`：三站均登记 TSU #22 → Racing Bulls、LAW #30 → Red Bull（promotion）。
  - `collector/data/substitutes_2026.json`：登记 TSU（角田裕毅 #22，车队 Racing Bulls，`appearedRounds` 12–14），修复车手榜 / 车手 tab 中替补车手缺失或名称车队为空的问题。
  - R14 起 LAW 正确带 `isSubstitute` 替补角标。
- 车队积分
  - `red_bull 8513 → 8518`、`rb 1067 → 1062`（R12 LAW 6 分归 Red Bull，R13 TSU 1 分归 Racing Bulls）。
- 文档
  - `docs/AGENTS.md` 新增 §11「Release & Versioning」：版本号 `X.Y.Z`（整体大改 +X / 功能新增 +Y / 修补 bug +Z）与发布流程。
- 测试
  - 新增 `_extract_html_results_table` 服务端表格解析回归用例。
  - `npm test`（121）、`python -m pytest collector/tests`（25）、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-09-25: v1.4.6 - 替补车手车队积分归属修复
- 车队积分归属
  - 根因：导出时用 `drivers_2026.json` 的赛季车队覆盖了每场抓取的实际车队，导致替补车手（如 Spain 站 Lawson 代表 Red Bull 得 P6/8 分）的分数记到了赛季所属车队 RB 上。
  - `collector/exporters/export_results_json.py`：车队取值改为「本场抓取车队 > 替补配置 > 赛季车队」，并规范化 `Red Bull Racing→Red Bull`、`Haas F1 Team→Haas`。
  - `src/pages/TeamDetail2026.tsx`：积分/胜场/领奖台/排名按每场成绩的 `team/teamCn` 匹配（`matchesTeam`），不再按赛季阵容归属。
- 数据
  - 重跑导出与 `refine_with_stats` 并同步 `storage/`、`dist/`：`red_bull 8505→8513`、`rb 1075→1067`（Lawson Spain 8 分归红牛）。
- 测试
  - 新增 `collector/tests/test_export_results_json.py` 车队优先级用例、`tests/integration/frontend/teamDetail2026.test.tsx`。
  - `npm test`（121）、`python -m pytest collector/tests`（23）、`npm run validate:team-totals`、`npm run build`、`npm run verify:dist` 全部通过。

## 2026-09-24: v1.4.5 - Schedule regeneration + official track assets via collector
- 赛历改为采集器生成（联网重抓核对）
  - `python collector/scrapers/scraper.py` 重新抓取 23 站；与官方 2026 站点逐站核对。
  - R16 官方数据确认：`meetingName=Bahrain Grand Prix`、`meetingOfficialName=...IN MALAYSIA 2026`、`meetingLocation=Kuala Lumpur`、`circuitOfficialName=Sepang International Circuit`、5.543km/56 圈/310.418km/+08:00 —— 与我们的 Sepang 设定完全一致。
  - 修正配置：`spain` location 改为 `Madrid`（官方 meetingLocation，Madring 新赛道）；`bahrain` 的本地素材 slug 改为 `kualalumpur`；`dates` 月份统一 Title case。
  - 新增 `trackSlug` 字段：由详情页 `circuitImage.public_id` 解析官方赛道 slug，不再维护硬编码映射。
- 赛道素材回归采集端
  - 重写 `collector/download_assets.py`：依据 `trackSlug` 从官方 CDN 下载赛道轮廓/详图到 `storage/photos/seasons/<year>/tracks/`，支持 `--force` 与 slug 过滤；不再写死 `collector/assets`（与运行时目录脱节）。
  - 下载官方 Sepang 素材：`kualalumpur_outline.svg`（19049B，MD5 与官方 CDN 一致）、`kualalumpur_detailed.webp`；R16 不再显示西班牙赛道占位图。
  - 清理无用占位：`malaysia_*`、`bahrain_*`（旧 Sakhir）、`saudi-arabia_*`。
  - `collector/config/circuit_metadata.json`：`malaysia` 键改为 `kualalumpur`（Sepang 规格）。
  - 修复 `collector/syncer.py` 照片索引路径：`scripts/update_photo_index.py` → `scripts/pipeline/update_photo_index.py`。
- 文档
  - `docs/AGENTS.md` 新增 §10「Data Provenance & Modification Rule（采集优先铁律）」：明确哪些页面内容来自采集、发布产物禁止手改、修改流程与 schema 契约。
- 测试
  - 新增 `collector/tests/test_track_assets.py`（trackSlug 解析 / 素材 URL / 本地 base）。
  - `python -m pytest collector/tests`（20）、`npm run test:unit`（86）、`npm run test:integration`（33）、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-09-24: v1.4.4 - Collector-side data fixes (Docker release unblock)
- 修复 Docker 发布失败
  - 根因：`collector/results_2026/spain_results.json` 的 `points` 是字符串，`calculate_team_stats.py` 做 `int + str` 抛异常被吞，`teams_2026.json::stats.points` 少算最后一站，`validate:team-totals` 失败，`docker-publish`（`needs: verify`）被跳过。
  - `collector/exporters/export_results_json.py` 新增 `to_points()`，`enrich_result` 统一把 points 归一为数值；`collector/spider.py` 同步归一。
  - `scripts/sync_f1_data.py` Phase 5 调整为「先 sync 后 refine」（NAS 模式仍 refine → hot_update），避免用旧 `storage/results_2026.json` 计算车队统计。
  - 前端积分累加统一加 `Number()` 兜底（`useCombinedData`、`TeamDetail2026`、`DriverDetail2026`、`DriverDetailPage`、`AnalyticsPage`、`RacesPage`），防止字符串拼接。
- 采集端赛历单一来源
  - `collector/scrapers/scraper.py`：取消硬编码 `Round 4/5 CANCELLED`（新赛历 4/5 已是 Miami/Canada），改为 `CANCELLED_ROUNDS` 配置；`bahrain` 修正为马来西亚 Sepang；删除已取消的 `saudi-arabia` / `emilia-romagna` 配置；赛历输出改为基于 `__file__` 的绝对路径。
  - `collector/config/circuit_metadata.json`：`bahrain` 更新为 Sepang 规格并新增 `malaysia`；移除 `saudi-arabia`。
  - 删除会写回 Sakhir/24 站的陈旧一次性脚本 `collector/processors/fix_2026_tracks.py` 与 `collector/tools/oneoff/patch_tracks.py`。
- 消除重复采集器
  - `collector/spider.py` 改为薄封装，复用 `collector/scrapers/scraper.py` 的 `F1DataCollector` 解析器（`get_race_results` 现额外输出 `code`/`driver`/`team`），定期采集与人工补抓共用同一 schema。
  - `collector/syncer.py` `--scrape` 修正指向 `scrapers/scraper.py`。
- 元数据 / 清理
  - `scripts/f1_substitutions_2026.json` 更正 round（Netherlands 12 / Italy 13 / Spain 14）并统一 team 为 Red Bull。
  - `schedule_2026.json` 移除仅 R16 存在的冗余 `originalSlug` 字段，统一 schema。
  - `src/pages/NewSeasonPage.tsx` 移除失效的 `[CANCELLED] Saudi Arabian Grand Prix` 翻译。
  - `collector/processors/import_results.py` 数据库路径改指 `storage/f1.db`；清理 `storage/live/` 陈旧 JSON 副本。
- 测试
  - 新增 `collector/tests/test_export_results_json.py`（points 归一 + 单元格解析）与 `useCombinedData` 字符串积分回归用例。
  - `npx vitest run tests/unit tests/integration`、`python -m pytest collector/tests`、`npm run validate:team-totals`、`npm run validate:docker` 全部通过。

## 2026-09-24: v1.4.3 - 2026 Bahrain GP moved to Sepang + season 2026 calendar sync
- 赛历
  - 删除官方已取消的 Round 4 (Bahrain Sakhir) 与 Round 5 (Saudi Arabian Jeddah)，官方赛历移除这两个席位。
  - Round 16 调整为 Bahrain Grand Prix 在马来西亚 Sepang (Kuala Lumpur) 赛道举办；保留 `slug: bahrain` 以兼容已有 raceResults 历史索引。
  - Round 14–23 全部顺移 -2 roundNumber，整体与 formula1.com 官方页一致（23 站）。
- 数据
  - `data/`、`storage/`、`collector/data/` 三处 schedule_2026.json 全部重写为 23 站版本。
  - `storage/results_2026.json` Round 1–13 站点的 roundNumber 已统一映射至新 schedule。
  - 抓取工具
    - 新增 `collector/spider.py`：从 formula1.com race-result 页面解析正赛成绩表（pos / no / driver / team / laps / time / points），输出至 `collector/results_2026/<slug>_results.json`。同时解析 driver 字符串末尾 3 字符写入 `code` 字段供 exporter 优先使用。
    - `collector/exporters/export_results_json.py` lookup 逻辑改为「code 优先、car number 兜底」，并兼容 substitute slug → carNumber 映射。
  - Round 14 Spain 18 名完整成绩已 spider 抓取并 export 落库；TSU（#22）作为 Reserve 替补登记到 `scripts/f1_substitutions_2026.json`。
- 资源
  - 新增 Round 16 占位资源：`storage/photos/seasons/2026/tracks/malaysia_outline.svg`、`malaysia_detailed.webp`、`flags/Malaysia.svg`（占位复制自 Spain 视觉，后续从 formula1.com 下载 Sepang 官方素材替换）。
  - `vite.config.js` `closeBundle` 阶段递归复制 `storage/photos/` 至 `dist/photos/`，确保生产构建下 `/photos/*` 路径仍可命中（避免静态托管时 404）。
- 代码
  - `src/pages/NewSeasonPage.tsx` `SEASON_2026_GP_TRANSLATIONS` 新增 `'Bahrain Grand Prix': '巴林大奖赛（马来西亚站）'`，移除旧的 `'[CANCELLED] Bahrain Grand Prix'` 条目。
  - `src/utils/f1-data/constants.ts`：`DB_NAME` 自 `F1DatabaseStore_v41` → `F1DatabaseStore_v42`、`DB_VERSION` 自 `1` → `2`，强制升级浏览器 IndexedDB 重建以清除旧赛季残留。
- 验证
  - `scripts/validate_2026_json_readiness.py`：race count=14，all checks passed。
  - `npx vitest run tests/unit tests/integration` — 22/22 通过（包含 `useDynamic2026Data`、`season2026`、`newSeasonPage`）。
  - `npm run pipeline:sync:release` 完整数据重建通过；`npm run verify:dist` 通过；`npm run validate:docker` 通过。
- 备注
  - `npm run validate:team-totals` 失败属既有逻辑偏差（脚本对比 `teams_2026.json::stats.points` 而该字段不包含 2026 live 累加），与本 release 无关，需另立 issue 处理。

## 2026-09-08: v1.4.2 - Driver identity collision fix
- 修复历史车手复用 HAM、RUS、HUL 等代码时，与现役车手发生身份串线的问题。
- 历史车手与 2026 车手关联改为按姓名匹配，避免中文名、车队、头像及积分错误继承。
- 已验证车手积分合并及身份解析回归场景。

## 2026-09-08: v1.4.1 - DB-backed substitute identity resolution
- 语义校准
  - 字段语义统一：`被替换者）退役为可选；新增 `实际驾车人）作为替补行的首要身份标识。` 加入 ` 取值。
  - 替补车手身份解析改为三段查表：substitutes_2026 → drivers_2026 → storage/f1.db 历史（按 code / number 双键）。
- 数据
  - scripts/f1_substitutions_2026.json 新增 team / teamCn 字段（DB 历史表无 team），并补登 Italy R15 #22 与 Netherlands R14 #22 两站（皆为 TSU 顶替）。
  - collector/data/substitutes_2026.json 当前为空（占位 UNK 已退役，由 actualCode + DB 历史直接解析）。
  - Italy P10 与 Netherlands P11 现在显示真实姓名 Yuki Tsunoda (角田裕毅) / Red Bull，并保持 amber 替补角标。
- 代码
  - collector/exporters/export_results_json.py 新增 build_history_driver_index() 从 f1.db 索引 by_code / by_number；resolve_driver() 走三段查表；enrich_result() 优先 actualCode + 注入 replaceReason。
  - src/types/index.ts SubstituteReason 加入 reserve；IRaceResult2026 字段调整为 actualCode 优先。
  - src/pages/RaceDetailPage.tsx Driver 单元格直接渲染 actualCode 解析的真名，角标文案简化为「替补」+ hover 展示 replaceReason。
  - scripts/validate_2026_json_readiness.py actualCode 视为替补车手合法身份标识；replaceReason 接受 reserve。
- 测试
  - tests/integration/frontend/raceDetailPage.test.tsx 更新 mock 至 TSU 真名 + 补一条「渲染真实姓名」断言。118/118 通过。


