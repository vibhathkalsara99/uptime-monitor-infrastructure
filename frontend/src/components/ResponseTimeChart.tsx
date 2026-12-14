import type { FC } from 'react';
import type { IPingLog } from '../types/monitor';
import { formatDateTime, formatLatency } from '../utils/dateTime';

interface ResponseTimeChartProps {
  logs: IPingLog[];
}

export const ResponseTimeChart: FC<ResponseTimeChartProps> = ({ logs }) => {
  if (logs.length === 0) {
    return null;
  }

  // API returns newest-first; display chronologically left-to-right (up to latest 30 checks)
  const chronological = [...logs].slice(0, 30).reverse();
  const latencies = chronological.map((l) => l.responseTimeMs);
  const maxLatency = Math.max(...latencies, 1);
  const minLatency = Math.min(...latencies);
  const avgLatency = Math.round(latencies.reduce((sum, v) => sum + v, 0) / latencies.length);

  const chartHeight = 96;
  const barWidth = 14;
  const barGap = 4;
  const chartWidth = Math.max(240, chronological.length * (barWidth + barGap));

  return (
    <div className="latency-chart-card">
      <div className="latency-chart-header">
        <span className="latency-chart-title">
          Response-Time History (Last {chronological.length} checks)
        </span>
        <span className="latency-chart-meta">
          Min {formatLatency(minLatency)} · Avg {formatLatency(avgLatency)} · Max{' '}
          {formatLatency(maxLatency)}
        </span>
      </div>

      <div className="latency-chart-scroll">
        <svg
          width="100%"
          height={chartHeight}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Response time history across ${chronological.length} checks. Minimum ${formatLatency(minLatency)}, average ${formatLatency(avgLatency)}, maximum ${formatLatency(maxLatency)}.`}
        >
          {chronological.map((log, index) => {
            const normalizedHeight = Math.max(
              6,
              Math.round((log.responseTimeMs / maxLatency) * (chartHeight - 10)),
            );
            const x = index * (barWidth + barGap);
            const y = chartHeight - normalizedHeight;
            const fill = log.isUp ? 'var(--status-up)' : 'var(--status-down)';

            return (
              <rect
                key={log._id}
                x={x}
                y={y}
                width={barWidth}
                height={normalizedHeight}
                rx={3}
                fill={fill}
                opacity={log.isUp ? 0.85 : 0.95}
              >
                <title>
                  {`${log.isUp ? 'UP' : 'DOWN'} · ${formatLatency(log.responseTimeMs)} · HTTP ${log.statusCode ?? '—'} · ${formatDateTime(log.timestamp)}`}
                </title>
              </rect>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

