import { useState, useEffect, useRef, type FC, type FormEvent } from 'react';
import { ApiError } from '../services/api';
import type { IMonitor } from '../types/monitor';

interface AddEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<IMonitor>) => Promise<void>;
  initialData?: IMonitor | null;
}

export const AddEditModal: FC<AddEditModalProps> = ({ isOpen, onClose, onSave, initialData }) => {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [expectedStatusCode, setExpectedStatusCode] = useState(200);
  const [timeoutMs, setTimeoutMs] = useState(10000);
  const [failureThreshold, setFailureThreshold] = useState(2);
  const [recoveryThreshold, setRecoveryThreshold] = useState(2);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [alertEmail, setAlertEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name);
      setUrl(initialData.url);
      setIntervalMinutes(initialData.intervalMinutes ?? 5);
      setExpectedStatusCode(initialData.expectedStatusCode ?? 200);
      setTimeoutMs(initialData.timeoutMs ?? 10000);
      setFailureThreshold(initialData.failureThreshold ?? 2);
      setRecoveryThreshold(initialData.recoveryThreshold ?? 2);
      setWebhookUrl(initialData.webhookUrl ?? '');
      setAlertEmail(initialData.alertEmail ?? '');
    } else {
      setName('');
      setUrl('');
      setIntervalMinutes(5);
      setExpectedStatusCode(200);
      setTimeoutMs(10000);
      setFailureThreshold(2);
      setRecoveryThreshold(2);
      setWebhookUrl('');
      setAlertEmail('');
    }
    setError(null);
  }, [initialData, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    nameInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) {
      setError('Name and URL are required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      await onSave({
        name: name.trim(),
        url: url.trim(),
        intervalMinutes: Number(intervalMinutes),
        expectedStatusCode: Number(expectedStatusCode),
        timeoutMs: Number(timeoutMs),
        failureThreshold: Number(failureThreshold),
        recoveryThreshold: Number(recoveryThreshold),
        webhookUrl: webhookUrl.trim(),
        alertEmail: alertEmail.trim(),
      });
      onClose();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(`[${err.code}] ${err.message}`);
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to save monitor';
        setError(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-edit-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="add-edit-modal-title" className="modal-title">
            {initialData ? 'Edit Monitor' : 'Add New Endpoint Monitor'}
          </h2>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && (
              <div
                role="alert"
                style={{
                  background: 'rgba(255, 51, 102, 0.12)',
                  border: '1px solid rgba(255, 51, 102, 0.3)',
                  color: 'var(--status-down)',
                  padding: '0.75rem',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.85rem',
                }}
              >
                {error}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="monitor-name" className="form-label">
                Service Name
              </label>
              <input
                ref={nameInputRef}
                id="monitor-name"
                type="text"
                className="form-input"
                placeholder="e.g. Primary Payment API"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="monitor-url" className="form-label">
                Target URL
              </label>
              <input
                id="monitor-url"
                type="url"
                className="form-input"
                placeholder="https://api.example.com/health"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="monitor-interval" className="form-label">
                  Check Interval (mins)
                </label>
                <input
                  id="monitor-interval"
                  type="number"
                  className="form-input"
                  min="1"
                  max="1440"
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="monitor-status-code" className="form-label">
                  Expected Status Code
                </label>
                <input
                  id="monitor-status-code"
                  type="number"
                  className="form-input"
                  min="100"
                  max="599"
                  value={expectedStatusCode}
                  onChange={(e) => setExpectedStatusCode(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="monitor-failure-threshold" className="form-label">
                  Failure Threshold (checks)
                </label>
                <input
                  id="monitor-failure-threshold"
                  type="number"
                  className="form-input"
                  min="1"
                  max="10"
                  value={failureThreshold}
                  onChange={(e) => setFailureThreshold(Number(e.target.value))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="monitor-recovery-threshold" className="form-label">
                  Recovery Threshold (checks)
                </label>
                <input
                  id="monitor-recovery-threshold"
                  type="number"
                  className="form-input"
                  min="1"
                  max="10"
                  value={recoveryThreshold}
                  onChange={(e) => setRecoveryThreshold(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="monitor-timeout" className="form-label">
                Timeout (milliseconds)
              </label>
              <input
                id="monitor-timeout"
                type="number"
                className="form-input"
                min="1000"
                max="60000"
                step="500"
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="monitor-webhook" className="form-label">
                Slack/Discord Webhook URL (Optional)
              </label>
              <input
                id="monitor-webhook"
                type="url"
                className="form-input"
                placeholder="https://hooks.slack.com/services/..."
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="monitor-email" className="form-label">
                Alert Notification Email (Optional)
              </label>
              <input
                id="monitor-email"
                type="email"
                className="form-input"
                placeholder="ops-alerts@company.com"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : initialData ? 'Save Changes' : 'Create Monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
