'use client';

import { memo } from 'react';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { timings } from '@/lib/ui-motion';

import { financialFormats as formats } from '@/lib/financial-formats';

interface LiveValueProps {
    value: number;
    format: Exclude<keyof typeof formats, 'ratio' | 'price'>;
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
            fromZero={!!fromZero}
            delay={fromZero ? 140 : 0}
            duration={(fromZero ? timings.countUp : timings.metric) * 1000}
            onEnd={onEnd}
        />
    );
});
