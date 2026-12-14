import { describe, it, expect } from 'vitest';
import { formatDateTime, formatLatency, formatRelativeTime } from '../utils/dateTime';

describe('Date, Time & Latency Formatting Utilities', () => {
  const fixedNow = Date.parse('2026-12-14T12:00:00.000Z');

  it('formats valid, missing, and invalid date strings safely', () => {
    expect(formatDateTime(undefined)).toBe('Never checked');
    expect(formatDateTime('not-a-date')).toBe('Invalid date');
    expect(formatDateTime('2026-12-14T11:55:00.000Z')).toContain('2026');
  });

  it('formats relative time across seconds, minutes, hours, days, and edge cases', () => {
    expect(formatRelativeTime(undefined, fixedNow)).toBe('Never checked');
    expect(formatRelativeTime('bad-date', fixedNow)).toBe('Invalid date');
    expect(formatRelativeTime('2026-12-14T11:59:55.000Z', fixedNow)).toBe('Just now');
    expect(formatRelativeTime('2026-12-14T11:59:30.000Z', fixedNow)).toBe('30s ago');
    expect(formatRelativeTime('2026-12-14T11:55:00.000Z', fixedNow)).toBe('5m ago');
    expect(formatRelativeTime('2026-12-14T09:00:00.000Z', fixedNow)).toBe('3h ago');
    expect(formatRelativeTime('2026-12-12T12:00:00.000Z', fixedNow)).toBe('2d ago');
  });

  it('formats latency in ms, seconds, and missing values', () => {
    expect(formatLatency(undefined)).toBe('—');
    expect(formatLatency(Number.NaN)).toBe('—');
    expect(formatLatency(142.4)).toBe('142ms');
    expect(formatLatency(1250)).toBe('1.25s');
  });
});

