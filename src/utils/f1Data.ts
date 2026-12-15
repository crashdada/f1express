import { ProcessedDriverData } from '../types';
import {
  getCachedDb,
  getCachedDbMeta,
  resetCachedDb,
  resetCachedDbMeta,
  saveDbMeta,
  saveDbToCache,
  shouldRefreshCachedDb,
} from './f1-data/cache';
import { CURRENT_LIVE_SEASON, DB_NAME } from './f1-data/constants';
import { getCurrentSeason, getDriverDisplayName, getTeamDisplayName } from './f1-data/formatters';
import {
  DRIVER_CHAMPIONSHIPS_QUERY,
  RACE_INFO_QUERY,
  RACE_RESULTS_QUERY,
  SEASON_STATS_QUERY,
  buildTeamsQuery,
  buildDriversQuery,
} from './f1-data/queries';
import {
  convertQueryToData,
  mergeDynamicRaceResults,
  processDrivers,
  processRaceInfo,
  processRaceResults,
  processSeasonStats,
  processTeams,
} from './f1-data/processors';
import { loadPhotosIndex, loadSeason2026Data } from './f1-data/season2026';

let dbInitialized = false;
const REQUIRED_TABLES = ['drivers', 'teams', 'races'] as const;

async function fetchFirstAvailable(paths: string[]) {
  let lastStatus: number | null = null;
  let lastError: unknown = null;

  for (const path of paths) {
    try {
      const response = await fetch(path, { cache: 'no-store' });
      if (response.ok) {
        return response;
      }
      lastStatus = response.status;
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }

  throw new Error(`Failed to fetch resource: ${lastStatus ?? 'network error'}`);
}

function getDatabaseCandidates() {
  const timestamp = Date.now();
  const mappedDb = `/data/f1.db?t=${timestamp}`;
  const packagedDb = `/f1.db?t=${timestamp}`;

  // Prefer /data/f1.db (runtime storage hot-synced by Express) and fall back to packaged /f1.db.
  return [mappedDb, packagedDb];
}

function hasRequiredTables(db: any) {
  try {
    const result = db.exec(
      `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${REQUIRED_TABLES.map((name) => `'${name}'`).join(', ')})`
    );
    const rows = convertQueryToData(result);
    const tableNames = new Set(rows.map((row) => String(row.name)));
    return REQUIRED_TABLES.every((name) => tableNames.has(name));
  } catch {
    return false;
  }
}

async function getRemoteDbMeta() {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    if (!data?.database?.sizeBytes || !data?.database?.modifiedAt) {
      return null;
    }

    return {
      sizeBytes: Number(data.database.sizeBytes),
      modifiedAt: String(data.database.modifiedAt),
      appVersion: data.appVersion ? String(data.appVersion) : undefined,
    };
  } catch {
    return null;
  }
}

async function getRouteDbMeta() {
  const candidates = getDatabaseCandidates().map((candidate) => candidate.split('?')[0]);

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, { method: 'HEAD', cache: 'no-store' });
      if (!response.ok) {
        continue;
      }

      const sizeHeader = response.headers.get('content-length');
      const modifiedAt = response.headers.get('last-modified') || response.headers.get('date');
      const etag = response.headers.get('etag') || undefined;

      if (!sizeHeader || !modifiedAt) {
        continue;
      }

      return {
        sizeBytes: Number(sizeHeader),
        modifiedAt,
        etag,
      };
    } catch {
      // Try the next candidate route
    }
  }

  return null;
}

async function ensureDatabase() {
  if (dbInitialized) {
    return (window as any).f1Db;
  }

  const initSqlJs = (window as any).initSqlJs;
  if (!initSqlJs) {
    throw new Error('sql.js not loaded');
  }

  // Parallelize WASM bootstrap, remote metadata check, and IndexedDB read.
  const [SQL, healthMeta, cachedBuffer] = await Promise.all([
    initSqlJs({
      locateFile: (file: string) => `/libs/sql.js/${file}`,
    }) as Promise<any>,
    getRemoteDbMeta(),
    getCachedDb(),
  ]);

  const remoteMeta = healthMeta || (await getRouteDbMeta());
  const cachedMeta = getCachedDbMeta();
  let buffer: Uint8Array | null = cachedBuffer;

  const missingMetaForCachedDb = Boolean(buffer && remoteMeta && !cachedMeta);
  if (missingMetaForCachedDb || shouldRefreshCachedDb(cachedMeta, remoteMeta)) {
    console.log('Database metadata changed, clearing stale IndexedDB cache.');
    resetCachedDb();
    resetCachedDbMeta();
    buffer = null;
  }

  let db: any = null;
  if (buffer) {
    const cachedDb = new SQL.Database(buffer);
    if (hasRequiredTables(cachedDb)) {
      db = cachedDb;
      console.log('Using cached database from IndexedDB, size:', buffer.byteLength);
      if (remoteMeta && !cachedMeta) {
        saveDbMeta(remoteMeta);
      }
    } else {
      cachedDb.close();
      console.warn('Cached database is incompatible, clearing IndexedDB cache.');
      resetCachedDb();
      resetCachedDbMeta();
      buffer = null;
    }
  }

  if (!db) {
    console.log('Fetching database from preferred route...');
    const candidates = getDatabaseCandidates();

    for (const candidate of candidates) {
      const response = await fetchFirstAvailable([candidate]);
      const arrayBuffer = await response.arrayBuffer();
      const nextBuffer = new Uint8Array(arrayBuffer);
      const candidateDb = new SQL.Database(nextBuffer);

      if (hasRequiredTables(candidateDb)) {
        db = candidateDb;
        buffer = nextBuffer;
        console.log('Using database source:', candidate);
        break;
      }

      candidateDb.close();
      console.warn('Skipping incompatible database source:', candidate);
    }

    if (!db || !buffer) {
      throw new Error('未找到包含 drivers/teams/races 表的有效数据库');
    }

    // Persist to IndexedDB asynchronously without blocking initial render.
    void saveDbToCache(buffer);

    if (remoteMeta) {
      saveDbMeta(remoteMeta);
    }
  }

  (window as any).f1Db = db;
  dbInitialized = true;
  return db;
}

function safeExec(db: any, sql: string) {
  try {
    return db.exec(sql);
  } catch (error: any) {
    if (error.message?.includes('malformed') || error.toString().includes('malformed')) {
      resetCachedDb();
      resetCachedDbMeta();
      window.location.reload();
    }

    throw error;
  }
}

function getTableColumns(db: any, tableName: string) {
  const result = safeExec(db, `PRAGMA table_info(${tableName})`);
  const columns = new Set<string>();

  for (const row of convertQueryToData(result)) {
    if (row.name) {
      columns.add(String(row.name));
    }
  }

  return columns;
}

export const loadF1Data = async (): Promise<ProcessedDriverData> => {
  try {
    // Load SQLite DB, photos index, and 2026 live JSON concurrently.
    const [db, photosIndex, season2026Data] = await Promise.all([
      ensureDatabase(),
      loadPhotosIndex(),
      loadSeason2026Data().catch((error) => {
        console.warn('Failed to load 2026 data', error);
        return {
          season: CURRENT_LIVE_SEASON,
          schedule: [],
          results2026: [],
          drivers2026: [],
          teams2026: [],
          substitutes2026: [],
        };
      }),
    ]);

    const driverColumns = getTableColumns(db, 'drivers');
    const teamColumns = getTableColumns(db, 'teams');
    const driversQuery = safeExec(db, buildDriversQuery(driverColumns));
    const teamsQuery = safeExec(db, buildTeamsQuery(teamColumns));
    const raceResultsQuery = safeExec(db, RACE_RESULTS_QUERY);
    const driverChampionshipsQuery = safeExec(db, DRIVER_CHAMPIONSHIPS_QUERY);
    const raceInfoQuery = safeExec(db, RACE_INFO_QUERY);
    const seasonStatsQuery = safeExec(db, SEASON_STATS_QUERY);

    const driversData = convertQueryToData(driversQuery);
    const teamsData = convertQueryToData(teamsQuery);
    const raceResultsData = convertQueryToData(raceResultsQuery);
    const raceInfoData = convertQueryToData(raceInfoQuery);
    const seasonStatsData = convertQueryToData(seasonStatsQuery);
    const driverChampionshipsData = convertQueryToData(driverChampionshipsQuery);

    const drivers = processDrivers(
      driversData,
      photosIndex,
      season2026Data.drivers2026,
      season2026Data.teams2026
    );
    const teams = processTeams(teamsData, season2026Data.teams2026);
    const raceResults = mergeDynamicRaceResults(
      drivers,
      processRaceResults(raceResultsData),
      season2026Data.results2026,
      season2026Data.season
    );

    return {
      drivers,
      raceResults,
      teams,
      seasonStats: processSeasonStats(seasonStatsData),
      schedule: season2026Data.schedule,
      raceInfo: processRaceInfo(raceInfoData),
      photosIndex,
      driverChampionships: driverChampionshipsData.map((item: any) => ({
        driverId: item.driver_id,
        season: item.season,
        rank: item.rank,
      })),
    };
  } catch (error) {
    console.error('Error loading F1 data:', error);
    throw error instanceof Error ? error : new Error('加载 F1 数据失败');
  }
};

export { DB_NAME, getCurrentSeason, getDriverDisplayName, getTeamDisplayName };
