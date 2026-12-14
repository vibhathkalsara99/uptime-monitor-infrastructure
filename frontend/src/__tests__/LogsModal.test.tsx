import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LogsModal } from '../components/LogsModal';
import * as api from '../services/api';
import type { IMonitor } from '../types/monitor';

const sampleMonitor: IMonitor = {
  _id: 'mon-1',
  name: 'Checkout API',
  url: 'https://checkout.example.com/health',
  intervalMinutes: 5,
  status: 'UP',
  expectedStatusCode: 200,
  timeoutMs: 10000,
  failureThreshold: 2,
  isActive: true,
  uptimePercentage: 95,
  createdAt: '2026-12-14T09:00:00.000Z',
  updatedAt: '2026-12-14T10:00:00.000Z',
};

describe('LogsModal Component', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders check history, response-time chart, error categories, and pagination', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(api, 'fetchMonitorLogs')
      .mockResolvedValueOnce({
        status: 'success',
        sla: {
          totalPings: 2,
          successfulPings: 1,
          failedPings: 1,
          slaUptimePercentage: 50,
          averageResponseTimeMs: 210,
        },
        pagination: {
          page: 1,
          limit: 25,
          totalItems: 30,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        },
        data: [
          {
            _id: 'log-1',
            monitorId: 'mon-1',
            statusCode: 200,
            responseTimeMs: 120,
            isUp: true,
            errorCategory: 'NONE',
            timestamp: '2026-12-14T10:05:00.000Z',
          },
          {
            _id: 'log-2',
            monitorId: 'mon-1',
            responseTimeMs: 300,
            isUp: false,
            errorCategory: 'TIMEOUT',
            errorMessage: 'Request timed out after 10000ms',
            timestamp: '2026-12-14T10:00:00.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        status: 'success',
        sla: {
          totalPings: 1,
          successfulPings: 1,
          failedPings: 0,
          slaUptimePercentage: 100,
          averageResponseTimeMs: 95,
        },
        pagination: {
          page: 2,
          limit: 25,
          totalItems: 30,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        },
        data: [
          {
            _id: 'log-3',
            monitorId: 'mon-1',
            statusCode: 200,
            responseTimeMs: 95,
            isUp: true,
            errorCategory: 'NONE',
            timestamp: '2026-12-14T09:55:00.000Z',
          },
        ],
      });

    const onClose = vi.fn();
    render(<LogsModal isOpen={true} monitor={sampleMonitor} onClose={onClose} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/\[TIMEOUT\] Request timed out/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('img', { name: /Response time history/i })).toBeInTheDocument();

    // Navigate to page 2
    await user.click(screen.getByRole('button', { name: /next page/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('mon-1', { page: 2, limit: 25 });
    });

    // Escape closes dialog
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows error alert with working Retry button when fetching logs fails', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(api, 'fetchMonitorLogs')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        status: 'success',
        sla: {
          totalPings: 0,
          successfulPings: 0,
          failedPings: 0,
          slaUptimePercentage: 100,
          averageResponseTimeMs: 0,
        },
        data: [],
      });

    render(<LogsModal isOpen={true} monitor={sampleMonitor} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network down');
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
  });
});

