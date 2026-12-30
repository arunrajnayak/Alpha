'use client';

import { useState, useEffect, memo } from 'react';
import SVGSparkline from './SVGSparkline';

interface LazySparklineProps {
    symbol: string;
    // Optional pre-loaded data - if provided, skip fetch
    initialData?: { date: string; close: number }[];
}

/**
 * Lazy-loaded sparkline that fetches data on demand.
 * Uses lightweight SVG-based sparkline instead of recharts (~200KB savings).
 */
function LazySparklineInner({ symbol, initialData }: LazySparklineProps) {
    const [result, setResult] = useState<{ symbol: string; data: LazySparklineProps['initialData'] }>();
    const supplied = initialData?.length ? initialData : undefined;
    const data = supplied ?? (result?.symbol === symbol ? result.data : undefined);
    const loading = !supplied && result?.symbol !== symbol;

    useEffect(() => {
        if (supplied) return;
        const controller = new AbortController();
        const { signal } = controller;
        fetch(`/api/portfolio/sparkline?symbol=${encodeURIComponent(symbol)}`, { signal })
            .then(response => response.ok ? response.json() : null)
            .then(payload => {
                if (!signal.aborted) setResult({ symbol, data: payload?.data });
            })
            .catch(() => {
                if (!signal.aborted) setResult({ symbol, data: undefined });
            });
        return () => controller.abort();
    }, [symbol, supplied]);

    if (loading) {
        return (
            <div className="w-full h-[50px] flex items-center justify-center">
                <div className="w-6 h-6 rounded-full border-2 border-line border-t-muted-foreground animate-spin" />
            </div>
        );
    }

    if (!data || data.length < 2) {
        return (
            <div className="w-[80px] h-[40px] flex items-center justify-center text-disabled text-xs">
                —
            </div>
        );
    }

    return (
        <div className="w-full h-[50px] flex items-center justify-center px-1">
            <SVGSparkline 
                data={data} 
                width={100} 
                height={40} 
                strokeWidth={1.5}
            />
        </div>
    );
}

// Memoize to prevent unnecessary re-renders
export default memo(LazySparklineInner);
