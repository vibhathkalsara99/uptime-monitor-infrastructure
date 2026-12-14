import { useState, useEffect, useCallback, type FC } from 'react';
import { fetchMonitorLogs } from '../services/api';
import type { IMonitor, IPaginationMetadata, IPingLog, ISlaStats } from '../types/monitor';
import { formatDateTime, formatLatency } from '../utils/dateTime';
import { PaginationControls } from './PaginationControls';
import { ResponseTimeChart } from './ResponseTimeChart';

interface LogsModalProps {
  monitor: IMonitor | null;
  isOpen: boolean;
  onClose: () => void;
}

const LOGS_PAGE_SIZE = 25;

export const LogsModal: FC<LogsModalProps> = ({ monitor, isOpen, onClose }) => {
  const [logs, setLogs] = useState<IPingLog[]>([]);
  const [sla, setSla] = useState<ISlaStats | null>(null);
  const [pagination, setPagination] = useState<IPaginationMetadata | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async (monitorId: string, targetPage: number) => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetchMonitorLogs(monitorId, { page: targetPage, limit: LOGS_PAGE_SIZE });
      setLogs(res.data);
      setSla(res.sla);
      setPagination(res.pagination ?? null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load logs';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (monitor && isOpen) {
      setPage(1);
      void loadLogs(monitor._id, 1);
    }
  }, [monitor, isOpen, loadLogs]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !monitor) {
    return null;
  }

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    void loadLogs(monitor._id, nextPage);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="logs-modal-title"
        style={{ maxWidth: '820px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="logs-modal-title" className="modal-title">
              {monitor.name}
            </h2>
            <div
              style={{
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
                fontFamily: 'var(--font-mono)',
                wordBreak: 'break-all',
              }}
            >
              {monitor.url}
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close logs modal"
          >
            ✕
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
          {sla && (
            <div className="summary-grid logs-summary-grid">
              <div className="stat-card" style={{ padding: '1rem' }}>
                <span className="stat-header">Checks on Page</span>
                <span className="stat-value" style={{ fontSize: '1.5rem' }}>
                  {sla.totalPings}
                </span>
              </div>
              <div className="stat-card" style={{ padding: '1rem' }}>
                <span className="stat-header">Sampled Availability</span>
                <span
                  className="stat-value"
                  style={{
                    fontSize: '1.5rem',
                    color:
                      sla.slaUptimePercentage >= 99
                        ? 'var(--emerald-primary)'
                        : 'var(--status-down)',
                  }}
                >
                  {sla.slaUptimePercentage}%
                </span>
              </div>
              <div className="stat-card" style={{ padding: '1rem' }}>
                <span className="stat-header">Avg Latency</span>
                <span className="stat-value" style={{ fontSize: '1.5rem' }}>
                  {formatLatency(sla.averageResponseTimeMs)}
                </span>
              </div>
              <div className="stat-card" style={{ padding: '1rem' }}>
                <span className="stat-header">Failed Checks</span>
                <span
                  className="stat-value"
                  style={{
                    fontSize: '1.5rem',
                    color: sla.failedPings > 0 ? 'var(--status-down)' : 'var(--text-muted)',
                  }}
                >
                  {sla.failedPings}
                </span>
              </div>
            </div>
          )}

          {!loading && logs.length > 0 && <ResponseTimeChart logs={logs} />}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>
                Recorded Check History
              </h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Check interval: {monitor.intervalMinutes}m · Detection delay: up to ~
                {monitor.intervalMinutes * (monitor.failureThreshold ?? 2)}m +{' '}
                {Math.round(monitor.timeoutMs / 1000)}s timeout
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.3rem 0.7rem', fontSize: '0.75rem' }}
              onClick={() => void loadLogs(monitor._id, page)}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh Logs'}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                background: 'rgba(255, 51, 102, 0.12)',
                border: '1px solid rgba(255, 51, 102, 0.3)',
                color: 'var(--status-down)',
                padding: '0.75rem',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.85rem',
              }}
            >
              <span>{error}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
                onClick={() => void loadLogs(monitor._id, page)}
              >
                Retry
              </button>
            </div>
          )}

          {loading && logs.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem' }} aria-busy="true">
              <div className="pulse-dot" style={{ width: '16px', height: '16px' }} />
              <p style={{ color: 'var(--text-secondary)' }}>Loading check history...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem' }}>
              <p style={{ color: 'var(--text-secondary)' }}>
                No check logs recorded yet for this endpoint.
              </p>
            </div>
          ) : (
            <div className="table-scroll-wrapper">
              <table className="logs-table">
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">HTTP Code</th>
                    <th scope="col">Latency</th>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Error Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log._id}>
                      <td>
                        <span
                          className={`status-badge ${log.isUp ? 'up' : 'down'}`}
                          style={{ fontSize: '0.68rem', padding: '0.2rem 0.5rem' }}
                        >
                          {log.isUp ? 'SUCCESS' : 'FAILURE'}
                        </span>
                      </td>
                      <td>{log.statusCode ?? '—'}</td>
                      <td>
                        <span
                          style={{
                            color:
                              log.responseTimeMs > 2000
                                ? 'var(--status-unknown)'
                                : 'var(--text-primary)',
                          }}
                        >
                          {formatLatency(log.responseTimeMs)}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                        <time dateTime={log.timestamp}>{formatDateTime(log.timestamp)}</time>
                      </td>
                      <td style={{ color: 'var(--status-down)', fontSize: '0.78rem' }}>
                        {log.errorCategory && log.errorCategory !== 'NONE'
                          ? `[${log.errorCategory}] ${log.errorMessage ?? ''}`.trim()
                          : (log.errorMessage ?? '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pagination && (
            <PaginationControls
              pagination={pagination}
              onPageChange={handlePageChange}
              isLoading={loading}
              ariaLabel="Check history pagination"
            />
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
