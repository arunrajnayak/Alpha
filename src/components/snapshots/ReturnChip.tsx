import React, { memo } from 'react';
import { Chip } from '@heroui/react';

type ReturnPeriod = 'daily' | 'weekly' | 'monthly';

interface ReturnChipProps {
    value: number | null | undefined;
    period?: ReturnPeriod;
}

/**
 * Memoized return chip component powered by HeroUI Chip.
 * Re-renders only when value or period changes.
 */
export default memo(function ReturnChip({ value, period = 'daily' }: ReturnChipProps) {
    if (value == null) return <span aria-label="Unavailable">—</span>;
    const returnVal = value;
    const absReturn = Math.abs(returnVal);
    const isZero = absReturn < 0.000001;
    const isProfit = returnVal > 0;
    const percentage = absReturn * 100;

    let maxThreshold = 6;
    if (period === 'weekly') maxThreshold = 12;
    if (period === 'monthly') maxThreshold = 18;

    const ratio = Math.min(percentage / maxThreshold, 1);
    const intensity = Math.pow(ratio, 0.8);

    const minAlpha = 0.1;
    const maxAlpha = 0.6;
    const alpha = minAlpha + intensity * (maxAlpha - minAlpha);

    let bg = '';
    let color = '';

    if (isZero) {
        bg = 'var(--glass-fill)';
        color = 'var(--muted-foreground)';
    } else if (isProfit) {
        bg = `color-mix(in srgb, var(--success) ${Math.round(alpha * 100)}%, transparent)`;
        color = intensity > 0.8 ? 'var(--success-foreground)' : 'var(--gain)';
    } else {
        bg = `color-mix(in srgb, var(--destructive) ${Math.round(alpha * 100)}%, transparent)`;
        color = intensity > 0.8 ? 'var(--destructive-foreground)' : 'var(--loss)';
    }

    return (
        <Chip
            size="sm"
            variant="soft"
            className="h-6 min-w-[70px] justify-center rounded-full px-2 text-xs tabular-nums border"
            style={{
                fontWeight: intensity > 0.8 ? 800 : 700,
                backgroundColor: bg,
                color,
                borderColor:
                    intensity > 0.5
                        ? isProfit
                            ? 'color-mix(in srgb, var(--success) 30%, transparent)'
                            : 'color-mix(in srgb, var(--destructive) 30%, transparent)'
                        : 'transparent',
            }}
        >
            <Chip.Label className="px-0">
                {isZero ? '' : isProfit ? '▲ ' : '▼ '}
                {percentage.toFixed(2)}%
            </Chip.Label>
        </Chip>
    );
});
