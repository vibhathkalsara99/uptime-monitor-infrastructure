import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import App from '../App';
import * as api from '../services/api';
import type { IMonitor, IMonitorsResponse } from '../types/monitor';

const makeMonitor = (overrides: Partial<IMonitor>): IMonitor => ({
  _id: 'm1',
  name: 'Primary API',
  url: 'https://api.example.com/health',
  intervalMinutes: 5,
  status: 'UP',
  expectedStatusCode: 200,
  timeoutMs: 10000,
  failureThreshold: 2,
  recoveryThreshold: 2,
  isActive: true,
  uptimePercentage: 99.8,
  lastResponseTimeMs: 85,
  lastCheckedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

const sampleListResponse = (monitors: IMonitor[]): IMonitorsResponse => ({
  status: 'success',
  summary: {
    totalMonitors: monitors.length,
    activeMonitors: monitors.filter((m) => m.isActive).length,
    upMonitors: monitors.filter((m) => m.status === 'UP').length,
    downMonitors: monitors.filter((m) => m.status === 'DOWN').length,
    overallUptimePercentage: 90,
  },
  pagination: {
    page: 1,
    limit: 12,
    totalItems: monitors.length,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
  data: monitors,
});

describe('NexPulse Dashboard Smoke & End-to-End Workflows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads monitors, filters by status and search, creates a monitor, and deletes via accessible ConfirmModal', async () => {
    const user = userEvent.setup();
    const initialMonitors = [
      makeMonitor({ _id: 'm1', name: 'Primary API', status: 'UP' }),
      makeMonitor({
        _id: 'm2',
        name: 'Billing Worker',
        url: 'https://billing.example.com',
        status: 'DOWN',
        lastErrorCategory: 'TIMEOUT',
      }),
    ];

    vi.spyOn(api, 'fetchMonitors').mockResolvedValue(sampleListResponse(initialMonitors));
    const createSpy = vi
      .spyOn(api, 'createMonitor')
      .mockResolvedValue(makeMonitor({ _id: 'm3', name: 'Docs Site' }));
    const deleteSpy = vi.spyOn(api, 'deleteMonitor').mockResolvedValue(undefined);

    render(<App />);

    // 1. Initial dashboard load
    await waitFor(() => {
      expect(screen.getByText('Primary API')).toBeInTheDocument();
      expect(screen.getByText('Billing Worker')).toBeInTheDocument();
    });
    expect(screen.getByText('TIMEOUT')).toBeInTheDocument();

    // 2. Status filter
    await user.click(screen.getByRole('button', { name: 'Outages' }));
    expect(screen.queryByText('Primary API')).not.toBeInTheDocument();
    expect(screen.getByText('Billing Worker')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Primary API')).toBeInTheDocument();

    // 3. Create monitor workflow
    await user.click(screen.getByRole('button', { name: /add monitor/i }));
    await user.type(screen.getByLabelText(/service name/i), 'Docs Site');
    await user.type(screen.getByLabelText(/target url/i), 'https://docs.example.com');
    await user.click(screen.getByRole('button', { name: /create monitor/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Docs Site',
          url: 'https://docs.example.com',
          failureThreshold: 2,
          recoveryThreshold: 2,
        }),
      );
      expect(screen.getByRole('status')).toHaveTextContent(/Created monitor "Docs Site"/i);
    });

    // 4. Delete monitor via accessible ConfirmModal (not window.confirm)
    await user.click(screen.getByRole('button', { name: 'Delete Primary API' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Monitor' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('m1');
      expect(screen.getByRole('status')).toHaveTextContent(/Deleted monitor "Primary API"/i);
    });
  });

  it('displays error banner and recovers when Retry Connection is clicked', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(api, 'fetchMonitors')
      .mockRejectedValueOnce(new Error('API unreachable'))
      .mockResolvedValueOnce(sampleListResponse([makeMonitor({ _id: 'm1', name: 'Recovered' })]));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/API unreachable/i);
    });

    await user.click(screen.getByRole('button', { name: /retry connection/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Recovered')).toBeInTheDocument();
    });
  });

  it('supports editing, pause/resume toggling, theme toggle, and opening check history modal', async () => {
    const user = userEvent.setup();
    const monitor = makeMonitor({ _id: 'm1', name: 'Primary API', isActive: true });

    vi.spyOn(api, 'fetchMonitors').mockResolvedValue(sampleListResponse([monitor]));
    const updateSpy = vi
      .spyOn(api, 'updateMonitor')
      .mockResolvedValue({ ...monitor, isActive: false });
    const logsSpy = vi.spyOn(api, 'fetchMonitorLogs').mockResolvedValue({
      status: 'success',
      sla: {
        totalPings: 1,
        successfulPings: 1,
        failedPings: 0,
        slaUptimePercentage: 100,
        averageResponseTimeMs: 85,
      },
      data: [
        {
          _id: 'l1',
          monitorId: 'm1',
          statusCode: 200,
          responseTimeMs: 85,
          isUp: true,
          errorCategory: 'NONE',
          timestamp: new Date().toISOString(),
        },
      ],
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Primary API')).toBeInTheDocument();
    });

    // Pause monitor
    await user.click(screen.getByRole('button', { name: 'Pause Primary API' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('m1', { isActive: false });
      expect(screen.getByRole('status')).toHaveTextContent(/Paused scheduled checks/i);
    });

    // Edit monitor
    await user.click(screen.getByRole('button', { name: 'Edit Primary API' }));
    const nameInput = screen.getByLabelText(/service name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Primary API v2');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'm1',
        expect.objectContaining({ name: 'Primary API v2' }),
      );
    });

    // Open LogsModal
    await user.click(screen.getByRole('button', { name: 'View check logs for Primary API' }));
    await waitFor(() => {
      expect(logsSpy).toHaveBeenCalledWith('m1', { page: 1, limit: 25 });
      expect(screen.getByText('Recorded Check History')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Close logs modal' }));

    // Toggle theme
    const themeBtn = screen.getByRole('button', { name: /switch to light mode/i });
    await user.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
