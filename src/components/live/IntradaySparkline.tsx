'use client';

import { memo, useMemo } from 'react';

interface IntradaySparklineProps {
  data?: number[];
  latestPrice?: number;
  width?: number;
  height?: number;
  strokeWidth?: number;
  trendPositive?: boolean;
  className?: string;
  uniqueId?: string;
}

/**
 * Lightweight SVG sparkline for intraday stock price movement.
 * Renders a single polyline with zero gradient/polygon DOM overhead.
 */
function IntradaySparklineInner({
  data,
  latestPrice,
  width = 86,
  height = 26,
  strokeWidth = 1.5,
  trendPositive = true,
  className = '',
}: IntradaySparklineProps) {
  const { points, color, hasData } = useMemo(() => {
    if (!data || data.length < 2) {
      return { points: '', color: '#6b7280', hasData: false };
    }

    const hasNewTail =
      latestPrice !== undefined &&
      latestPrice > 0 &&
      Math.abs(data[data.length - 1] - latestPrice) > 0.01;

    const effective = hasNewTail ? [...data.slice(-24), latestPrice] : data;

    let min = effective[0];
    let max = effective[0];
    for (let i = 1; i < effective.length; i++) {
      if (effective[i] < min) min = effective[i];
      if (effective[i] > max) max = effective[i];
    }
    const range = max - min || min * 0.01 || 1;

    const pad = strokeWidth;
    const chartW = width - pad * 2;
    const chartH = height - pad * 2;

    const pts = effective
      .map((val, i) => {
        const x = pad + (i / (effective.length - 1)) * chartW;
        const y = pad + chartH - ((val - min) / range) * chartH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    return {
      points: pts,
      color: trendPositive ? '#10b981' : '#f43f5e',
      hasData: true,
    };
  }, [data, latestPrice, width, height, strokeWidth, trendPositive]);

  if (!hasData) {
    return (
      <div
        className={`flex items-center justify-center text-gray-600 text-[10px] font-mono ${className}`}
        style={{ width, height }}
      >
        —
      </div>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`overflow-visible ${className}`}
      style={{ display: 'block' }}
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default memo(IntradaySparklineInner);
