declare const __LIVE_SEASON__: number | undefined;

export const CURRENT_LIVE_SEASON: number =
  typeof __LIVE_SEASON__ !== 'undefined' && Number.isInteger(__LIVE_SEASON__)
    ? __LIVE_SEASON__
    : 2026;

export const DB_NAME = 'F1DatabaseStore_v42';
export const STORE_NAME = 'files';
export const DB_VERSION = 2;
export const DB_FILE_KEY = 'f1.db';
export const REMOTE_DATA_BASE_URL = 'https://ghproxy.net/https://raw.githubusercontent.com/crashdada/f1express/main/storage';
export const RUNTIME_2026_DATASET_FILES = [
  `schedule_${CURRENT_LIVE_SEASON}.json`,
  `results_${CURRENT_LIVE_SEASON}.json`,
  `drivers_${CURRENT_LIVE_SEASON}.json`,
  `teams_${CURRENT_LIVE_SEASON}.json`,
] as const;

export const EMPTY_PROCESSED_DATA = {
  drivers: [],
  raceResults: [],
  teams: [],
  seasonStats: [],
  schedule: [],
  raceInfo: [],
  photosIndex: [],
  driverChampionships: [],
};
