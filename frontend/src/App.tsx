import { useState, useEffect, useCallback, type FC } from 'react';
import type { IMonitor, IPaginationMetadata, ISystemSummary } from './types/monitor';
import { fetchMonitors, createMonitor, updateMonitor, deleteMonitor } from './services/api';
import { Navbar } from './components/Navbar';
import { SummaryBar } from './components/SummaryBar';
import { MonitorCard } from './components/MonitorCard';
import { AddEditModal } from './components/AddEditModal';
import { LogsModal } from './components/LogsModal';
import { ConfirmModal } from './components/ConfirmModal';
import { PaginationControls } from './components/PaginationControls';

interface ToastFeedback {
  type: 'success' | 'error';
  message: string;
}

const MONITORS_PAGE_SIZE = 12;

const App: FC = () => {
  const [monitors, setMonitors] = useState<IMonitor[]>([]);
  const [summary, setSummary] = useState<ISystemSummary>({
    totalMonitors: 0,
    activeMonitors: 0,
    upMonitors: 0,
    downMonitors: 0,
    overallUptimePercentage: 100,
  });
  const [pagination, setPagination] = useState<IPaginationMetadata | null>(null);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastFeedback | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UP' | 'DOWN' | 'UNKNOWN'>('ALL');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<IMonitor | null>(null);
  const [logsMonitor, setLogsMonitor] = useState<IMonitor | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  const loadData = useCallback(
    async (isSilent = false, targetPage = page) => {
      try {
        if (!isSilent) {
          setLoading(true);
        }
        setIsRefreshing(true);
        setError(null);

        const res = await fetchMonitors({ page: targetPage, limit: MONITORS_PAGE_SIZE });
        setMonitors(res.data);
        setSummary(res.summary);
        setPagination(res.pagination ?? null);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to connect to NexPulse API';
        setError(msg);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [page],
  );

  // Initial & page-change load
  useEffect(() => {
    void loadData(false, page);
  }, [loadData, page]);

  // Auto-refresh dashboard every 10 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      void loadData(true, page);
    }, 10000);
    return () => clearInterval(timer);
  }, [loadData, page]);

  const handleSaveMonitor = async (data: Partial<IMonitor>) => {
    if (editingMonitor) {
      await updateMonitor(editingMonitor._id, data);
      showToast('success', `Updated monitor "${data.name ?? editingMonitor.name}".`);
    } else {
      await createMonitor(data);
      showToast('success', `Created monitor "${data.name ?? 'endpoint'}".`);
    }
    void loadData(true, page);
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) {
      return;
    }
    try {
      setIsDeleting(true);
      await deleteMonitor(deletingTarget.id);
      showToast('success', `Deleted monitor "${deletingTarget.name}" and its check history.`);
      setDeletingTarget(null);
      void loadData(true, page);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete monitor';
      showToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleActive = async (monitor: IMonitor) => {
    try {
      const nextActive = !monitor.isActive;
      await updateMonitor(monitor._id, { isActive: nextActive });
      showToast(
        'success',
        `${nextActive ? 'Resumed' : 'Paused'} scheduled checks for "${monitor.name}".`,
      );
      void loadData(true, page);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update monitor state';
      showToast('error', msg);
    }
  };

  const filteredMonitors = monitors.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.url.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'ALL' || m.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="app-bg-glow" aria-hidden="true" />

      <Navbar
        onOpenAddModal={() => {
          setEditingMonitor(null);
          setIsAddModalOpen(true);
        }}
        onRefresh={() => void loadData(false, page)}
        isRefreshing={isRefreshing}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main id="main-content" className="main-content">
        {/* Status Toast Feedback */}
        {toast && (
          <div
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`toast-banner ${toast.type}`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              className="btn-icon"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        )}

        {/* Hero Section */}
        <div className="hero-banner">
          <div className="pill-category">✨ Periodic Endpoint Health Monitoring</div>
          <h1 className="hero-title">Scheduled Server Health & Sampled Availability</h1>
          <p className="hero-subtitle">
            Periodic background HTTP checks, threshold-confirmed outage alerts, and sampled
            availability tracking.
          </p>
        </div>

        {/* System Summary Bar */}
        <SummaryBar summary={summary} />

        {/* Section Header & Search Controls */}
        <div className="section-header">
          <h2 className="section-title">
            <span>Monitored Endpoints</span>
            <span
              style={{
                fontSize: '0.85rem',
                color: 'var(--emerald-primary)',
                background: 'var(--emerald-subtle)',
                padding: '0.2rem 0.6rem',
                borderRadius: 'var(--radius-full)',
                fontWeight: 600,
              }}
            >
              {filteredMonitors.length}
            </span>
          </h2>

          <div className="search-filter-bar" role="search">
            <input
              type="search"
              className="search-input"
              aria-label="Search monitors by name or URL"
              placeholder="Search by name or URL..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            <div className="filter-group" role="group" aria-label="Filter monitors by status">
              <button
                type="button"
                className={`btn-secondary ${filterStatus === 'ALL' ? 'active' : ''}`}
                aria-pressed={filterStatus === 'ALL'}
                style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem' }}
                onClick={() => setFilterStatus('ALL')}
              >
                All
              </button>
              <button
                type="button"
                className={`btn-secondary ${filterStatus === 'UP' ? 'active' : ''}`}
                aria-pressed={filterStatus === 'UP'}
                style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', color: 'var(--status-up)' }}
                onClick={() => setFilterStatus('UP')}
              >
                Healthy
              </button>
              <button
                type="button"
                className={`btn-secondary ${filterStatus === 'DOWN' ? 'active' : ''}`}
                aria-pressed={filterStatus === 'DOWN'}
                style={{
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.8rem',
                  color: 'var(--status-down)',
                }}
                onClick={() => setFilterStatus('DOWN')}
              >
                Outages
              </button>
              <button
                type="button"
                className={`btn-secondary ${filterStatus === 'UNKNOWN' ? 'active' : ''}`}
                aria-pressed={filterStatus === 'UNKNOWN'}
                style={{
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.8rem',
                  color: 'var(--status-unknown)',
                }}
                onClick={() => setFilterStatus('UNKNOWN')}
              >
                Pending
              </button>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            style={{
              background: 'rgba(255, 51, 102, 0.12)',
              border: '1px solid rgba(255, 51, 102, 0.3)',
              color: 'var(--status-down)',
              padding: '1rem',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <span>⚠️ {error}</span>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
              onClick={() => void loadData(false, page)}
            >
              Retry Connection
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="empty-state" aria-busy="true">
            <div className="pulse-dot" style={{ width: '20px', height: '20px' }} />
            <p style={{ color: 'var(--text-secondary)' }}>Loading monitored endpoints...</p>
          </div>
        )}

        {/* Empty State */}
        {!loading && filteredMonitors.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">
              <svg width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
            </div>
            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-primary)' }}>
              No Monitored Endpoints Found
            </h3>
            <p style={{ color: 'var(--text-secondary)', maxWidth: '40ch' }}>
              {searchQuery || filterStatus !== 'ALL'
                ? 'No monitors matched your current search or filter criteria.'
                : 'Start tracking your server APIs, web applications, and microservices with scheduled HTTP checks.'}
            </p>
            <button
              type="button"
              className="btn-primary"
              style={{ marginTop: '0.5rem' }}
              onClick={() => {
                setEditingMonitor(null);
                setIsAddModalOpen(true);
              }}
            >
              + Add First Monitor
            </button>
          </div>
        )}

        {/* Monitors Grid */}
        {!loading && filteredMonitors.length > 0 && (
          <div className="monitors-grid">
            {filteredMonitors.map((monitor) => (
              <MonitorCard
                key={monitor._id}
                monitor={monitor}
                onEdit={(m) => {
                  setEditingMonitor(m);
                  setIsAddModalOpen(true);
                }}
                onDelete={(id, name) => setDeletingTarget({ id, name })}
                onViewLogs={(m) => setLogsMonitor(m)}
                onToggleActive={handleToggleActive}
              />
            ))}
          </div>
        )}

        {!loading && pagination && (
          <PaginationControls
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
            isLoading={isRefreshing}
            ariaLabel="Monitors pagination"
          />
        )}
      </main>

      {/* Add / Edit Modal */}
      <AddEditModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingMonitor(null);
        }}
        onSave={handleSaveMonitor}
        initialData={editingMonitor}
      />

      {/* Check History & Response-Time Modal */}
      <LogsModal
        isOpen={Boolean(logsMonitor)}
        onClose={() => setLogsMonitor(null)}
        monitor={logsMonitor}
      />

      {/* Accessible Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deletingTarget)}
        title="Delete Monitor"
        message={
          deletingTarget
            ? `Are you sure you want to delete "${deletingTarget.name}" and all of its recorded check history? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Monitor"
        isDanger={true}
        isSubmitting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isDeleting) {
            setDeletingTarget(null);
          }
        }}
      />
    </>
  );
};

export default App;
