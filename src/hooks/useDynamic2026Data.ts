import { useEffect, useState } from 'react';
import {
  IDriver2026,
  IRaceResult2026,
  ISubstituteDriver2026,
  ITeam2026,
} from '../types';
import { CURRENT_LIVE_SEASON, REMOTE_DATA_BASE_URL } from '../utils/f1-data/constants';
import { decorateSeason2026Assets, loadSeason2026Data } from '../utils/f1-data/season2026';

export { REMOTE_DATA_BASE_URL };
export type { IRaceResult2026, ISubstituteDriver2026 } from '../types';

interface F1Event {
  round: string;
  country: string;
  gpName: string;
  dates: string;
  image: string | null;
  flag?: string;
  slug?: string;
  sessions?: { name: string; time: string }[];
  roundNumber?: number;
  status?: string;
}

export interface IRaceRound2026 {
  round: number;
  country: string;
  slug: string;
  date: string;
  polePosition?: {
    time: string;
    code: string;
    firstName: string;
    lastName: string;
    firstNameCn: string;
    lastNameCn: string;
  };
  results: IRaceResult2026[];
  sprintResults?: IRaceResult2026[];
}

interface DynamicDataState {
  season: number;
  schedule: F1Event[];
  drivers: IDriver2026[];
  teams: ITeam2026[];
  substitutes: ISubstituteDriver2026[];
  liveDrivers: IDriver2026[];
  raceResults: IRaceRound2026[];
  loading: boolean;
  error: Error | null;
}

function mergeRosters(
  drivers: IDriver2026[],
  substitutes: ISubstituteDriver2026[],
  raceResults: IRaceRound2026[] = []
): IDriver2026[] {
  const byCode: Record<string, IDriver2026> = {};
  for (const driver of drivers) {
    if (driver?.code) {
      byCode[driver.code] = driver;
    }
  }
  for (const sub of substitutes) {
    if (!sub?.code) {
      continue;
    }
    if (byCode[sub.code]) {
      continue;
    }
    byCode[sub.code] = {
      id: `sub-${sub.code}`.toLowerCase(),
      firstName: sub.firstName,
      lastName: sub.lastName,
      firstNameCn: sub.firstNameCn,
      lastNameCn: sub.lastNameCn,
      code: sub.code,
      number: sub.number,
      team: sub.team,
      teamCn: sub.teamCn,
      country: sub.country || '',
      image: sub.image || '',
      role: 'Reserve',
    };
  }
  // Safety net: discover any mid-season driver appearing in race results even if
  // substitutes_2026.json has not yet been updated.
  for (const round of raceResults) {
    const entries = [...(round.results || []), ...(round.sprintResults || [])];
    for (const row of entries) {
      const code = (row.actualCode || row.code || '').trim().toUpperCase();
      if (!code || byCode[code]) {
        continue;
      }
      if (!row.firstName && !row.lastName) {
        continue;
      }
      byCode[code] = {
        id: `sub-${code}`.toLowerCase(),
        firstName: row.firstName || '',
        lastName: row.lastName || '',
        firstNameCn: row.firstNameCn || '',
        lastNameCn: row.lastNameCn || '',
        code,
        number: row.number || 0,
        team: row.team || '',
        teamCn: row.teamCn || row.team || '',
        country: '',
        image: '',
        role: 'Reserve',
      };
    }
  }
  return Object.values(byCode);
}

export function useDynamic2026Data() {
  const [data, setData] = useState<DynamicDataState>({
    season: CURRENT_LIVE_SEASON,
    schedule: [],
    drivers: [],
    teams: [],
    substitutes: [],
    liveDrivers: [],
    raceResults: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      try {
        const assetVersion = Date.now();
        const season2026Data = await loadSeason2026Data();

        if (!isMounted) {
          return;
        }

        const drivers = decorateSeason2026Assets(
          season2026Data.drivers2026 as unknown as Record<string, any>[],
          assetVersion
        ) as IDriver2026[];
        const teams = decorateSeason2026Assets(
          season2026Data.teams2026 as unknown as Record<string, any>[],
          assetVersion
        ) as ITeam2026[];
        const substitutes = season2026Data.substitutes2026;
        const raceResults = season2026Data.results2026 as IRaceRound2026[];
        const liveDrivers = mergeRosters(drivers, substitutes, raceResults);

        setData({
          season: season2026Data.season ?? CURRENT_LIVE_SEASON,
          schedule: decorateSeason2026Assets(
            season2026Data.schedule as unknown as Record<string, any>[],
            assetVersion
          ),
          drivers,
          teams,
          substitutes,
          liveDrivers,
          raceResults,
          loading: false,
          error: null,
        });
      } catch (err) {
        console.error('Failed to load local baseline data', err);
        if (isMounted) {
          setData((prev) => ({ ...prev, loading: false, error: err as Error }));
        }
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

  return data;
}
