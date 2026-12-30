'use client';

import { memo, useState } from 'react';
import SlidingNumber from '@/components/ui/SlidingNumber';
import CountUp from 'react-countup';
import { formatCurrency, formatNumber } from '@/lib/format';

// CountUp restarts when the formatter or start changes. Only the target should
// change on a tick, so interrupted animations continue from the displayed value.
const formats = {
    count: (n: number) => formatNumber(n, 0, 0),
    equity: (n: number) => formatCurrency(n, 0, 0),
    pnl: (n: number) => (n >= 0 ? '+' : '') + formatCurrency(n, 0, 0),
    index: (n: number) => formatNumber(n, 0, 0),
    percent: (n: number) => (n > 0 ? '+' : '') + n.toFixed(2) + '%',
    change: (n: number) => (n >= 0 ? '↑ ' : '↓ ') + Math.abs(n).toFixed(2) + '%',
};

interface LiveValueProps {
    value: number;
    format: keyof typeof formats;
    downloading?: boolean;
    fromZero?: boolean;
    onEnd?: () => void;
}

function Counter({ value, format, fromZero, onEnd }: LiveValueProps) {
    const [start] = useState(fromZero ? 0 : value);
    const formatter = formats[format];
    const decimals = format === 'count' || format === 'equity' || format === 'pnl' || format === 'index' ? 0 : 2;

    return (
        <CountUp start={start} end={value} decimals={decimals} duration={0.22}
            formattingFn={formatter} preserveValue onEnd={onEnd} />
    );
}

export default memo(function LiveValue({ downloading, ...props }: LiveValueProps) {
    if (downloading) return <>{formats[props.format](props.value)}</>;
    if (props.format === 'equity' || props.format === 'pnl') {
        return <SlidingNumber text={formats[props.format](props.value)} />;
    }
    return <Counter {...props} />;
});
