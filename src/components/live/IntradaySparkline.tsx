'use client';

import { memo, useMemo } from 'react';

interface IntradaySparklineProps {
  data?: number[];
  width?: number;
  height?: number;
  strokeWidth?: number;
  trendPositive?: boolean;
  className?: string;
  uniqueId?: string;
  liveEndpoint?: boolean;
}

/**
 * Lightweight SVG sparkline for intraday stock price movement.
 * Renders smooth polyline and area gradient with trend-aware coloring.
 */
function IntradaySparklineInner({
  data,
  width = 86,
  height = 26,
  strokeWidth = 1.5,
  trendPositive = true,
  className = '',
  uniqueId = 'spark',
  liveEndpoint = false,
}: IntradaySparklineProps) {
  const { points, color, hasData, lastY } = useMemo(() => {
    if (!data || data.length < 2) {
      return { points: '', color: 'var(--dim)', hasData: false };
    }

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || (min * 0.01) || 1;

    const pad = strokeWidth;
    const chartW = width - pad * 2;
    const chartH = height - pad * 2;

    const pts = data.map((val, i) => {
      const x = pad + (i / (data.length - 1)) * chartW;
      const y = pad + chartH - ((val - min) / range) * chartH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    const strokeColor = trendPositive ? 'var(--success)' : 'var(--negative)'; // emerald-500 or rose-500

    return { points: pts, color: strokeColor, hasData: true, lastY: pad + chartH - ((data[data.length - 1] - min) / range) * chartH };
  }, [data, width, height, strokeWidth, trendPositive]);

  if (!hasData) {
    return (
      <div
        className={`flex items-center justify-center text-disabled text-[10px] font-mono ${className}`}
        style={{ width, height }}
      >
        —
      </div>
    );
  }

  const gradId = `sparkline-grad-${uniqueId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`overflow-visible ${className}`}
      style={{ display: 'block' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {/* Area Fill */}
      <polygon
        points={`${strokeWidth},${height - strokeWidth} ${points} ${width - strokeWidth},${height - strokeWidth}`}
        fill={`url(#${gradId})`}
      />

      {/* Stroke Line */}
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {liveEndpoint && <circle cx={width - strokeWidth} cy={lastY} r={2.5} fill={color}
        style={{ filter: `drop-shadow(0 0 3px ${color})` }} />}
    </svg>
  );
}

export default memo(IntradaySparklineInner);
