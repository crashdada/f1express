import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPhotosIndex, loadSeason2026Data, resetSeason2026DataCache } from '../../../src/utils/f1-data/season2026';
import { REMOTE_DATA_BASE_URL } from '../../../src/utils/f1-data/constants';

function createJsonResponse(data: unknown, ok = true): Response {
  return {
    ok,
    json: async () => data,
  } as Response;
}

describe('season2026 data helpers', () => {
  beforeEach(() => {
    resetSeason2026DataCache();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('location', { hostname: 'f1express.app' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    resetSeason2026DataCache();
    vi.restoreAllMocks();
  });

  it('keeps local race results when remote results are empty but prefers fresher remote metadata', async () => {
    const localSchedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Local ${index + 1}` }));
    const remoteSchedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Remote ${index + 1}` }));
    const localResults = [{ round: 1, results: [{ code: 'NOR', points: 25 }] }];
    const localDrivers = [{ code: 'NOR', firstName: 'Lando' }];
    const remoteDrivers = [{ code: 'NOR', firstName: 'Lando', updated: true }];
    const localTeams = [{ name: 'McLaren' }];
    const remoteTeams = [{ name: 'McLaren', updated: true }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(remoteSchedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse([]));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(remoteDrivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(remoteTeams));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) return Promise.resolve(createJsonResponse([]));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(localSchedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(localDrivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(localTeams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse([]));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();

    expect(data.schedule[0]).toEqual(remoteSchedule[0]);
    expect(data.drivers2026[0]).toEqual(remoteDrivers[0]);
    expect(data.teams2026[0]).toEqual(remoteTeams[0]);
    expect(data.results2026).toEqual(localResults);
  });

  it('keeps local race results when remote results omit local sprint sessions', async () => {
    const schedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Round ${index + 1}` }));
    const localResults = [
      {
        round: 2,
        slug: 'china',
        results: [{ code: 'RUS', points: 25 }],
        sprintResults: [{ code: 'RUS', points: 8 }],
      },
    ];
    const remoteResults = [
      {
        round: 2,
        slug: 'china',
        results: [{ code: 'RUS', points: 25 }],
        sprintResults: [],
      },
    ];
    const drivers = [{ code: 'RUS', firstName: 'George' }];
    const teams = [{ name: 'Mercedes' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(remoteResults));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) return Promise.resolve(createJsonResponse([]));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse([]));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();

    expect(data.results2026).toEqual(localResults);
  });

  it('merges local sprint results into richer remote race results when remote adds a new round', async () => {
    const schedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Round ${index + 1}` }));
    const localResults = [
      {
        round: 1,
        slug: 'australia',
        results: [{ code: 'RUS', points: 25 }],
      },
      {
        round: 2,
        slug: 'china',
        results: [{ code: 'RUS', points: 25 }],
        sprintResults: [{ code: 'RUS', points: 8 }],
      },
    ];
    const remoteResults = [
      {
        round: 1,
        slug: 'australia',
        results: [{ code: 'RUS', points: 25 }],
      },
      {
        round: 2,
        slug: 'china',
        results: [{ code: 'RUS', points: 25 }],
        sprintResults: [],
      },
      {
        round: 3,
        slug: 'japan',
        results: [{ code: 'VER', points: 25 }],
      },
    ];
    const drivers = [{ code: 'RUS', firstName: 'George' }];
    const teams = [{ name: 'Mercedes' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(remoteResults));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) return Promise.resolve(createJsonResponse([]));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse([]));
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();

    expect(data.results2026).toHaveLength(3);
    expect(data.results2026.find((round) => round.slug === 'japan')).toEqual(remoteResults[2]);
    expect(data.results2026.find((round) => round.slug === 'china')?.sprintResults).toEqual(localResults[1].sprintResults);
  });

  it('keeps local schedule status and dates when remote schedule clears them', async () => {
    const localSchedule = Array.from({ length: 20 }, (_, index) => ({
      round: `ROUND ${index + 1}`,
      slug: `round-${index + 1}`,
      dates: `${index + 1} - ${index + 3} APR`,
      sessions: [{ name: 'Race', time: '13:00' }],
      status: null,
    }));
    localSchedule[3] = {
      round: 'ROUND 4',
      slug: 'bahrain',
      dates: '10 - 12 APR',
      sessions: [],
      status: 'CANCELLED',
    };
    localSchedule[4] = {
      round: 'ROUND 5',
      slug: 'saudi-arabia',
      dates: '17 - 19 APR',
      sessions: [],
      status: 'CANCELLED',
    };
    localSchedule[5] = {
      round: 'ROUND 6',
      slug: 'miami',
      dates: '01 - 03 May',
      sessions: [{ name: 'Race', time: '13:00' }],
      status: null,
    };

    const remoteSchedule = structuredClone(localSchedule);
    remoteSchedule[3] = {
      ...remoteSchedule[3],
      status: null,
    };
    remoteSchedule[4] = {
      ...remoteSchedule[4],
      status: null,
      dates: null,
    };
    remoteSchedule[5] = {
      ...remoteSchedule[5],
      dates: null,
    };

    const results = [{ round: 1, results: [] }];
    const drivers = [{ code: 'NOR' }];
    const teams = [{ name: 'McLaren' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(remoteSchedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(results));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(localSchedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(results));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();

    expect(data.schedule.find((event) => event.slug === 'bahrain')?.status).toBe('CANCELLED');
    expect(data.schedule.find((event) => event.slug === 'saudi-arabia')?.status).toBe('CANCELLED');
    expect(data.schedule.find((event) => event.slug === 'saudi-arabia')?.dates).toBe('17 - 19 APR');
    expect(data.schedule.find((event) => event.slug === 'miami')?.dates).toBe('01 - 03 May');
  });

  it('reuses cached season data until forceRefresh is requested', async () => {
    const schedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1 }));
    const drivers = [{ code: 'NOR' }];
    const teams = [{ name: 'McLaren' }];
    const localResults = [{ round: 1, slug: 'australia', results: [] }];
    const remoteResults = [
      { round: 1, slug: 'australia', results: [] },
      { round: 2, slug: 'japan', results: [{ code: 'VER', points: 25 }] },
    ];

    vi.stubGlobal('location', { hostname: 'localhost' });
    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(remoteResults));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) return Promise.resolve(createJsonResponse([]));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse([]));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const first = await loadSeason2026Data();
    const second = await loadSeason2026Data();
    const refreshed = await loadSeason2026Data({ forceRefresh: true });

    expect(first).toBe(second);
    expect(refreshed).not.toBe(first);
    expect(first.results2026).toHaveLength(2);
    expect(first.results2026.find((round) => round.slug === 'japan')).toEqual(remoteResults[1]);
    expect(vi.mocked(global.fetch)).toHaveBeenCalledTimes(22);
  });

  it('merges local and remote substitute driver rosters, deduping by code', async () => {
    const schedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Round ${index + 1}` }));
    const localResults = [{ round: 1, slug: 'australia', results: [] }];
    const remoteResults = [{ round: 1, slug: 'australia', results: [] }];
    const drivers = [{ code: 'NOR', firstName: 'Lando' }];
    const teams = [{ name: 'McLaren' }];
    const localSubs = [
      {
        code: 'HAD',
        number: 22,
        firstName: 'Isack',
        lastName: 'Hadjar',
        firstNameCn: '伊萨克',
        lastNameCn: '哈贾尔',
        team: 'Red Bull',
        teamCn: '红牛',
        appearedRounds: [15],
      },
    ];
    const remoteSubs = [
      {
        code: 'HAD',
        number: 22,
        firstName: 'Isack',
        lastName: 'Hadjar',
        firstNameCn: '伊萨克',
        lastNameCn: '哈贾尔',
        team: 'Red Bull',
        teamCn: '红牛',
        appearedRounds: [16],
      },
      {
        code: 'LAW',
        number: 30,
        firstName: 'Liam',
        lastName: 'Lawson',
        firstNameCn: '利亚姆',
        lastNameCn: '劳森',
        team: 'Racing Bulls',
        teamCn: 'RB',
        appearedRounds: [16],
      },
    ];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(remoteResults));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) return Promise.resolve(createJsonResponse(remoteSubs));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse(localSubs));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();

    expect(data.substitutes2026).toHaveLength(2);
    const hadjar = data.substitutes2026.find((entry) => entry.code === 'HAD');
    expect(hadjar?.appearedRounds).toEqual([15, 16]);
    expect(data.substitutes2026.find((entry) => entry.code === 'LAW')).toBeDefined();
  });

  it('returns an empty substitute roster when both local and remote responses are missing', async () => {
    const schedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, country: `Round ${index + 1}` }));
    const results = [{ round: 1, slug: 'australia', results: [] }];
    const drivers = [{ code: 'NOR', firstName: 'Lando' }];
    const teams = [{ name: 'McLaren' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/data/substitutes_2026.json') || url.includes(`${REMOTE_DATA_BASE_URL}/substitutes_2026.json`)) {
        return Promise.resolve(createJsonResponse(null, false));
      }
      if (url.includes(`${REMOTE_DATA_BASE_URL}/schedule_2026.json`)) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/results_2026.json`)) return Promise.resolve(createJsonResponse(results));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/drivers_2026.json`)) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes(`${REMOTE_DATA_BASE_URL}/teams_2026.json`)) return Promise.resolve(createJsonResponse(teams));
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(schedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(results));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(drivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(teams));

      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    const data = await loadSeason2026Data();
     expect(data.substitutes2026).toEqual([]);
  });

  it('returns an empty photo index when the runtime asset is unavailable', async () => {
    vi.mocked(global.fetch).mockResolvedValue(createJsonResponse(null, false));

    await expect(loadPhotosIndex()).resolves.toEqual([]);
  });

  it('does not block on slow remote mirror when valid local datasets are available', async () => {
    const localSchedule = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, slug: `r-${index + 1}` }));
    const localResults = [{ round: 1, slug: 'australia', results: [{ code: 'NOR', points: 25 }] }];
    const localDrivers = [{ code: 'NOR', firstName: 'Lando' }];
    const localTeams = [{ name: 'McLaren' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(REMOTE_DATA_BASE_URL)) {
        return new Promise<Response>(() => {});
      }
      if (url.includes('/data/schedule_2026.json')) return Promise.resolve(createJsonResponse(localSchedule));
      if (url.includes('/data/results_2026.json')) return Promise.resolve(createJsonResponse(localResults));
      if (url.includes('/data/drivers_2026.json')) return Promise.resolve(createJsonResponse(localDrivers));
      if (url.includes('/data/teams_2026.json')) return Promise.resolve(createJsonResponse(localTeams));
      if (url.includes('/data/substitutes_2026.json')) return Promise.resolve(createJsonResponse([]));
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const startedAt = Date.now();
    const data = await loadSeason2026Data();
    const elapsedMs = Date.now() - startedAt;

    expect(data.schedule).toEqual(localSchedule);
    expect(data.results2026).toEqual(localResults);
    expect(elapsedMs).toBeLessThan(1500);
  });

  it('switches dataset year dynamically at runtime when /data/season.json points to 2028', async () => {
    const schedule2028 = Array.from({ length: 20 }, (_, index) => ({ round: index + 1, slug: `r-${index + 1}` }));
    const drivers2028 = [{ code: 'ANT', firstName: 'Kimi' }];
    const teams2028 = [{ name: 'Mercedes' }];

    vi.mocked(global.fetch).mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/data/season.json')) return Promise.resolve(createJsonResponse({ currentSeason: 2028 }));
      if (url.includes('/data/schedule_2028.json')) return Promise.resolve(createJsonResponse(schedule2028));
      if (url.includes('/data/results_2028.json')) return Promise.resolve(createJsonResponse([]));
      if (url.includes('/data/drivers_2028.json')) return Promise.resolve(createJsonResponse(drivers2028));
      if (url.includes('/data/teams_2028.json')) return Promise.resolve(createJsonResponse(teams2028));
      if (url.includes('/data/substitutes_2028.json')) return Promise.resolve(createJsonResponse([]));
      if (url.includes(REMOTE_DATA_BASE_URL)) return Promise.resolve(createJsonResponse(null, false));
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const data = await loadSeason2026Data();
    expect(data.season).toBe(2028);
    expect(data.schedule).toEqual(schedule2028);
    expect(data.drivers2026).toEqual(drivers2028);
  });
});
