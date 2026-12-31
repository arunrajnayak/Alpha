'use client';

import { memo } from 'react';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { timings } from '@/lib/ui-motion';

const integer = { maximumFractionDigits: 0 };
const inr = { ...integer, style: 'currency' as const, currency: 'INR' };
const points = { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false };
const formats = {
    count: integer,
    equity: inr,
    pnl: { ...inr, signDisplay: 'always' },
    index: integer,
    percent: { ...points, signDisplay: 'exceptZero' },
    change: points,
} satisfies Record<string, Intl.NumberFormatOptions>;

interface LiveValueProps {
    value: number;
    format: keyof typeof formats;
    downloading?: boolean;
    fromZero?: boolean;
    onEnd?: () => void;
}

export default memo(function LiveValue({ value, format, downloading, fromZero, onEnd }: LiveValueProps) {
    const change = format === 'change';
    return (
        <AnimatedNumber
            value={change ? Math.abs(value) : value}
            formatOptions={formats[format]}
            prefix={change ? (value >= 0 ? '↑ ' : '↓ ') : undefined}
            suffix={change || format === 'percent' ? '%' : undefined}
            snapshot={downloading}
            fromZero={fromZero}
            duration={(fromZero ? timings.countUp : timings.metric) * 1000}
            onEnd={onEnd}
        />
    );
});
