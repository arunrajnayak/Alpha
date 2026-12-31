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
    const hasInitial = Boolean(initialData && initialData.length > 0);
    const [fetchedData, setFetchedData] = useState<{ date: string; close: number }[] | null>(null);
    const [loading, setLoading] = useState(!hasInitial);
    const [error, setError] = useState(false);
    const data = hasInitial ? initialData! : fetchedData;

    useEffect(() => {
        if (hasInitial) return;

        let cancelled = false;

        const fetchData = async () => {
            try {
                const response = await fetch(`/api/portfolio/sparkline?symbol=${encodeURIComponent(symbol)}`);
                if (!response.ok) throw new Error('Failed to fetch');
                const result = await response.json();
                
                if (!cancelled && result.data) {
                    setFetchedData(result.data);
                }
            } catch {
                if (!cancelled) {
                    setError(true);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchData();

        return () => {
            cancelled = true;
        };
    }, [symbol, hasInitial]);

    if (!hasInitial && loading) {
        return (
            <div className="w-full h-[50px] flex items-center justify-center">
                <div className="w-6 h-6 rounded-full border-2 border-line border-t-muted-foreground animate-spin" />
            </div>
        );
    }

    if (error || !data || data.length < 2) {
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
