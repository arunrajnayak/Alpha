'use client';

import { ChartLine } from 'lucide-react';
import AnimatedNumber from '../ui/AnimatedNumber';
import { RevealContent } from '../ui/MotionPrimitives';

interface ReturnsCardProps {
    weekReturn: number;
    monthReturn: number;
    yearReturn: number;
    oneYearReturn: number;
    privacyMode?: boolean;
}

export default function ReturnsCard({
    weekReturn,
    monthReturn,
    yearReturn,
    oneYearReturn,
}: ReturnsCardProps) {
    const getReturnColor = (val: number) => val >= 0 ? 'text-gain' : 'text-loss';

    return (
        <div className="@container glass-card p-3 sm:p-4 h-full flex flex-col">
            <div className="flex items-center gap-2 mb-2.5">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-chart-8/20 to-chart-8/5 flex items-center justify-center">
                    <ChartLine className="size-3.5 text-chart-8-text" />
                </div>
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Period Returns</span>
            </div>
            
            <RevealContent className="flex-1 grid grid-cols-2 @min-[360px]:grid-cols-4 gap-2 content-center">
                {/* Week */}
                <div className="flex flex-col items-center justify-center px-1 py-2 rounded-xl bg-gradient-to-br from-highlight/5 to-highlight/0 border border-border hover:border-highlight/20 hover:bg-glass-fill transition-[background-color,border-color,translate] duration-300 hover:-translate-y-0.5">
                    <div className={`text-[clamp(0.875rem,4cqi,1.125rem)] font-bold tabular-nums ${getReturnColor(weekReturn)}`}>
                        <AnimatedNumber value={Math.abs(weekReturn)} prefix={Math.abs(weekReturn) < 0.01 ? '' : (weekReturn >= 0 ? '+' : '-')} suffix="%" decimals={Math.abs(weekReturn) < 0.01 ? 0 : 2} />
                    </div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Week</div>
                </div>

                {/* Month */}
                <div className="flex flex-col items-center justify-center px-1 py-2 rounded-xl bg-gradient-to-br from-highlight/5 to-highlight/0 border border-border hover:border-highlight/20 hover:bg-glass-fill transition-[background-color,border-color,translate] duration-300 hover:-translate-y-0.5">
                    <div className={`text-[clamp(0.875rem,4cqi,1.125rem)] font-bold tabular-nums ${getReturnColor(monthReturn)}`}>
                        <AnimatedNumber value={Math.abs(monthReturn)} prefix={Math.abs(monthReturn) < 0.01 ? '' : (monthReturn >= 0 ? '+' : '-')} suffix="%" decimals={Math.abs(monthReturn) < 0.01 ? 0 : 2} />
                    </div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Month</div>
                </div>

                {/* YTD */}
                <div className="flex flex-col items-center justify-center px-1 py-2 rounded-xl bg-gradient-to-br from-highlight/5 to-highlight/0 border border-border hover:border-highlight/20 hover:bg-glass-fill transition-[background-color,border-color,translate] duration-300 hover:-translate-y-0.5">
                    <div className={`text-[clamp(0.875rem,4cqi,1.125rem)] font-bold tabular-nums ${getReturnColor(yearReturn)}`}>
                        <AnimatedNumber value={Math.abs(yearReturn)} prefix={Math.abs(yearReturn) < 0.01 ? '' : (yearReturn >= 0 ? '+' : '-')} suffix="%" decimals={Math.abs(yearReturn) < 0.01 ? 0 : 2} />
                    </div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">YTD</div>
                </div>

                {/* 1 Year */}
                <div className="flex flex-col items-center justify-center px-1 py-2 rounded-xl bg-gradient-to-br from-highlight/5 to-highlight/0 border border-border hover:border-highlight/20 hover:bg-glass-fill transition-[background-color,border-color,translate] duration-300 hover:-translate-y-0.5">
                    <div className={`text-[clamp(0.875rem,4cqi,1.125rem)] font-bold tabular-nums ${getReturnColor(oneYearReturn)}`}>
                        <AnimatedNumber value={Math.abs(oneYearReturn)} prefix={Math.abs(oneYearReturn) < 0.01 ? '' : (oneYearReturn >= 0 ? '+' : '-')} suffix="%" decimals={Math.abs(oneYearReturn) < 0.01 ? 0 : 2} />
                    </div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">1 Year</div>
                </div>
            </RevealContent>
        </div>
    );
}
