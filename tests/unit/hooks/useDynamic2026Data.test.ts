import { renderHook, waitFor } from '@testing-library/react';
import { useDynamic2026Data, REMOTE_DATA_BASE_URL } from '../../../src/hooks/useDynamic2026Data';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetSeason2026DataCache } from '../../../src/utils/f1-data/season2026';

describe('useDynamic2026Data', () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetSeason2026DataCache();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('location', { hostname: 'f1express.app' });
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    resetSeason2026DataCache();
    consoleWarnSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('should initially return loading state', async () => {
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    } as any);

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.schedule).toBeDefined();
  });

  it('should fetch local data successfully and then attempt remote fetch', async () => {
    const mockLocalSchedule = Array.from({ length: 20 }, (_, index) => ({ round: (index + 1).toString() }));
    const mockRemoteSchedule = Array.from({ length: 20 }, (_, index) => ({ round: (index + 1).toString(), updated: index === 0 }));

    const fetchMock = vi.mocked(global.fetch).mockImplementation((input: any) => {
      if (input.includes(REMOTE_DATA_BASE_URL)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockRemoteSchedule),
        } as any);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockLocalSchedule),
      } as any);
    });

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await waitFor(() => {
      expect(result.current.schedule[0]).toMatchObject(mockRemoteSchedule[0]);
    });

    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it('should retain local data if remote fetch fails', async () => {
    const mockLocalSchedule = Array.from({ length: 20 }, (_, index) => ({ round: String(index + 1) }));

    const fetchMock = vi.mocked(global.fetch).mockImplementation((input: any) => {
      if (input.includes(REMOTE_DATA_BASE_URL)) {
        return Promise.reject(new Error('Network Error'));
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockLocalSchedule),
      } as any);
    });

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.schedule).toEqual(mockLocalSchedule);
    });

    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(result.current.schedule[0]).toMatchObject(mockLocalSchedule[0]);
  });

  it('should still merge remote data on localhost', async () => {
    const mockLocalSchedule = Array.from({ length: 20 }, (_, index) => ({ round: String(index + 1) }));
    const mockRemoteSchedule = mockLocalSchedule.map((item, index) =>
      index === 0 ? { ...item, status: 'CANCELLED' } : item
    );
    vi.stubGlobal('location', { hostname: 'localhost' });

    const fetchMock = vi.mocked(global.fetch).mockImplementation((input: any) => {
      if (input.includes(REMOTE_DATA_BASE_URL)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockRemoteSchedule),
        } as any);
      }

      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(mockLocalSchedule),
      } as any);
    });

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await waitFor(() => {
      expect(result.current.schedule[0]).toMatchObject(mockRemoteSchedule[0]);
    });

    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it('should discover unregistered drivers appearing in raceResults into liveDrivers', async () => {
    const mockSchedule = Array.from({ length: 20 }, (_, index) => ({ round: String(index + 1) }));
    const mockDrivers = [{ id: 'nor', code: 'NOR', firstName: 'Lando', lastName: 'Norris', team: 'McLaren', teamCn: '迈凯伦', number: 1 }];
    const mockTeams = [{ name: 'McLaren', nameCn: '迈凯伦' }];
    const mockResults = [
      {
        round: 22,
        slug: 'qatar',
        country: 'Qatar',
        date: '2026-11-29',
        results: [
          { pos: 16, code: 'CAM', actualCode: 'CAM', number: 51, firstName: 'Rafael', lastName: 'Camara', firstNameCn: '', lastNameCn: '', team: 'Haas', teamCn: '哈斯', points: 0, status: 'Finished', isSubstitute: true },
        ],
      },
    ];

    vi.mocked(global.fetch).mockImplementation((input: any) => {
      const url = String(input);
      if (url.includes('schedule_2026.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve(mockSchedule) } as any);
      if (url.includes('drivers_2026.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve(mockDrivers) } as any);
      if (url.includes('teams_2026.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve(mockTeams) } as any);
      if (url.includes('results_2026.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve(mockResults) } as any);
      if (url.includes('substitutes_2026.json')) return Promise.resolve({ ok: true, json: () => Promise.resolve([]) } as any);
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const camara = result.current.liveDrivers.find((d) => d.code === 'CAM');
    expect(camara).toBeDefined();
    expect(camara?.firstName).toBe('Rafael');
    expect(camara?.lastName).toBe('Camara');
    expect(camara?.id).toBe('sub-cam');
  });

  it('should handle local fetch error', async () => {
    const fetchMock = vi.mocked(global.fetch).mockImplementation(() => Promise.reject(new Error('Local Network Error')));

    const { result } = renderHook(() => useDynamic2026Data());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe('Failed to load 2026 runtime data');
    });

    expect(fetchMock).toHaveBeenCalledTimes(10);
  });
});
