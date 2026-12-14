import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ApiError,
  createMonitor,
  deleteMonitor,
  fetchMonitorLogs,
  fetchMonitors,
  updateMonitor,
} from '../services/api';

const makeJsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) => {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
};

describe('Frontend API Service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches monitors with optional pagination query parameters', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeJsonResponse({
        status: 'success',
        summary: {
          totalMonitors: 12,
          activeMonitors: 10,
          upMonitors: 10,
          downMonitors: 0,
          overallUptimePercentage: 100,
        },
        pagination: {
          page: 2,
          limit: 6,
          totalItems: 12,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        },
        data: [],
      }),
    );

    const res = await fetchMonitors({ page: 2, limit: 6 });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('?page=2&limit=6'),
      expect.any(Object),
    );
    expect(res.pagination?.page).toBe(2);
    expect(res.summary.totalMonitors).toBe(12);
  });

  it('fetches monitor logs with pagination options', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeJsonResponse({
        status: 'success',
        sla: {
          totalPings: 2,
          successfulPings: 2,
          failedPings: 0,
          slaUptimePercentage: 100,
          averageResponseTimeMs: 90,
        },
        data: [],
      }),
    );

    await fetchMonitorLogs('mon123', { page: 2, limit: 25 });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/mon123/logs?limit=25&page=2'),
      expect.any(Object),
    );
  });

  it('surfaces structured ApiError with backend SSRF code and requestId on creation failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeJsonResponse(
        {
          status: 'error',
          code: 'CLOUD_METADATA_BLOCKED',
          message: 'Target URL: Target resolves to a blocked cloud metadata address.',
          requestId: 'req-ssrf-1',
        },
        400,
      ),
    );

    await expect(
      createMonitor({ name: 'Meta', url: 'http://169.254.169.254/' }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'CLOUD_METADATA_BLOCKED',
      requestId: 'req-ssrf-1',
    });
  });

  it('handles non-JSON gateway errors safely without throwing JSON parse exceptions', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>502 Bad Gateway</html>', {
        status: 502,
        headers: { 'content-type': 'text/html' },
      }),
    );

    try {
      await fetchMonitors();
      expect.fail('Expected ApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(502);
      expect((err as ApiError).code).toBe('HTTP_502');
    }
  });

  it('updates and deletes monitors cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        makeJsonResponse({
          status: 'success',
          data: { _id: 'm1', name: 'Updated', url: 'https://example.com' },
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse({ status: 'success', message: 'Deleted' }));

    const updated = await updateMonitor('m1', { name: 'Updated' });
    expect(updated.name).toBe('Updated');

    await deleteMonitor('m1');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

