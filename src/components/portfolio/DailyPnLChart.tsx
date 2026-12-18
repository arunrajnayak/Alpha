'use client';

import { 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  ComposedChart,
  Cell,
  ReferenceLine
} from 'recharts';
import { format, subMonths, subYears, startOfYear, startOfWeek, parseISO } from 'date-fns';
import { useState, useMemo } from 'react';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartBar } from '@fortawesome/free-solid-svg-icons';

type DataPoint = {
  date: Date | string;
  dailyPnL: number | null;
  dailyReturn?: number | null;
};

type DateRange = '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL';
type DisplayMode = 'absolute' | 'percentage';

export default function DailyPnLChart({ data }: { data: DataPoint[] }) {
  const [dateRange, setDateRange] = useState<DateRange>('1Y');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('absolute');

  // Filter data based on selected date range
  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];
    
    const now = new Date();
    let startDate: Date;
    const endDate: Date = now;

    switch (dateRange) {
      case '1M':
        startDate = subMonths(now, 1);
        break;
      case '3M':
        startDate = subMonths(now, 3);
        break;
      case '6M':
        startDate = subMonths(now, 6);
        break;
      case 'YTD':
        startDate = startOfYear(now);
        break;
      case '1Y':
        startDate = subYears(now, 1);
        break;
      case 'ALL':
      default:
        return data;
    }

    return data.filter(d => {
      const date = typeof d.date === 'string' ? parseISO(d.date) : new Date(d.date);
      return date >= startDate && date <= endDate;
    });
  }, [data, dateRange]);

  // Convert dates to formatted strings; aggregate into weekly bars when >180 points for snappy rendering
  const { chartData, isWeekly } = useMemo(() => {
    const nonZero = filteredData.filter(d => d.dailyPnL !== null && d.dailyPnL !== 0);
    if (nonZero.length <= 180) {
      return {
        isWeekly: false,
        chartData: nonZero.map(d => ({
          dateStr: format(new Date(d.date), 'yyyy-MM-dd'),
          date: new Date(d.date),
          dailyPnL: d.dailyPnL ?? 0,
          dailyReturnPct: (d.dailyReturn ?? 0) * 100,
        })),
      };
    }

    const weekMap = new Map<string, { date: Date; dateStr: string; pnl: number; compounded: number }>();
    for (const d of nonZero) {
      const dt = new Date(d.date);
      const weekStart = startOfWeek(dt, { weekStartsOn: 1 });
      const key = format(weekStart, 'yyyy-MM-dd');
      const existing = weekMap.get(key);
      const ret = d.dailyReturn ?? 0;
      if (existing) {
        existing.pnl += d.dailyPnL ?? 0;
        existing.compounded *= 1 + ret;
      } else {
        weekMap.set(key, {
          date: weekStart,
          dateStr: key,
          pnl: d.dailyPnL ?? 0,
          compounded: 1 + ret,
        });
      }
    }

    return {
      isWeekly: true,
      chartData: Array.from(weekMap.values()).map(w => ({
        dateStr: w.dateStr,
        date: w.date,
        dailyPnL: w.pnl,
        dailyReturnPct: (w.compounded - 1) * 100,
      })),
    };
  }, [filteredData]);

  // One tick per unique year-month (first occurrence in chartData)
  const monthTicks = useMemo(() => {
    const seen = new Set<string>();
    const ticks: string[] = [];
    for (const d of chartData) {
      const ym = d.dateStr.slice(0, 7);
      if (!seen.has(ym)) { seen.add(ym); ticks.push(d.dateStr); }
    }
    return ticks;
  }, [chartData]);

  if (!data || data.length === 0) {
    return (
      <div className="glass-card p-8 text-center animate-fade-in">
        <FontAwesomeIcon icon={faChartBar} className="text-4xl text-gray-600 mb-4 block" />
        <p className="text-gray-400">No data to display</p>
      </div>
    );
  }

  const handleDateRangeChange = (_event: React.MouseEvent<HTMLElement>, newRange: DateRange | null) => {
    if (newRange !== null) {
      setDateRange(newRange);
    }
  };

  const handleDisplayModeChange = (_event: React.MouseEvent<HTMLElement>, newMode: DisplayMode | null) => {
    if (newMode !== null) {
      setDisplayMode(newMode);
    }
  };

  // Format number in Indian style (lakhs/crores)
  const formatIndianNumber = (value: number) => {
    const absValue = Math.abs(value);
    if (absValue >= 10000000) {
      return `${(value / 10000000).toFixed(2)}Cr`;
    } else if (absValue >= 100000) {
      return `${(value / 100000).toFixed(2)}L`;
    } else if (absValue >= 1000) {
      return `${(value / 1000).toFixed(1)}K`;
    }
    return value.toFixed(0);
  };

  return (
    <div className="animate-fade-in-up w-full h-full flex flex-col">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-4 gap-4">
        <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-500/5 flex items-center justify-center">
                <FontAwesomeIcon icon={faChartBar} className="text-amber-400 text-lg" />
            </div>
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">
              {isWeekly ? 'Weekly Gain/Loss' : 'Daily Gain/Loss'}
            </span>
        </div>
      
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:justify-end">
          {/* Display Mode Toggle */}
          <ToggleButtonGroup
            value={displayMode}
            exclusive
            onChange={handleDisplayModeChange}
            size="small"
            sx={{
              height: '32px',
              backgroundColor: 'rgba(15, 23, 42, 0.4)',
              '& .MuiToggleButton-root': {
                color: '#9ca3af',
                border: '1px solid rgba(255,255,255,0.1)',
                fontSize: '0.7rem',
                fontWeight: 600,
                padding: '0 12px',
                textTransform: 'none',
                '&.Mui-selected': {
                  backgroundColor: 'rgba(245, 158, 11, 0.2)',
                  color: '#f59e0b',
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                  '&:hover': {
                    backgroundColor: 'rgba(245, 158, 11, 0.3)',
                  },
                },
                '&:hover': {
                  backgroundColor: 'rgba(255,255,255,0.05)',
                },
                '&.Mui-focusVisible': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                },
                '&:focus': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                }
              },
            }}
          >
            <ToggleButton value="absolute">₹ Absolute</ToggleButton>
            <ToggleButton value="percentage">% Percentage</ToggleButton>
          </ToggleButtonGroup>

          {/* Date Range Toggle */}
          <ToggleButtonGroup
            value={dateRange}
            exclusive
            onChange={handleDateRangeChange}
            size="small"
            sx={{
              height: '32px',
              backgroundColor: 'rgba(15, 23, 42, 0.4)',
              '& .MuiToggleButton-root': {
                color: '#9ca3af',
                border: '1px solid rgba(255,255,255,0.1)',
                fontSize: '0.7rem',
                fontWeight: 600,
                padding: '0 12px',
                textTransform: 'none',
                '&.Mui-selected': {
                  backgroundColor: 'rgba(245, 158, 11, 0.2)',
                  color: '#f59e0b',
                  borderColor: 'rgba(245, 158, 11, 0.4)',
                  '&:hover': {
                    backgroundColor: 'rgba(245, 158, 11, 0.3)',
                  },
                },
                '&:hover': {
                  backgroundColor: 'rgba(255,255,255,0.05)',
                },
                '&.Mui-focusVisible': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                },
                '&:focus': {
                  outline: 'none !important',
                  boxShadow: 'none !important',
                }
              },
            }}
          >
            <ToggleButton value="1M">1M</ToggleButton>
            <ToggleButton value="3M">3M</ToggleButton>
            <ToggleButton value="6M">6M</ToggleButton>
            <ToggleButton value="YTD">YTD</ToggleButton>
            <ToggleButton value="1Y">1Y</ToggleButton>
            <ToggleButton value="ALL">ALL</ToggleButton>
          </ToggleButtonGroup>
        </div>
    </div>
      <div className="h-[300px] md:h-[400px] w-full mt-4">
        {chartData.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-gray-500">
            No trading gains or losses recorded in the selected period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={chartData} margin={{ top: 10, right: 5, left: -20, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
          <XAxis 
            dataKey="dateStr" 
            stroke="#6b7280" 
            tickFormatter={(value) => format(parseISO(value), "MMM ''yy")}
            ticks={monthTicks}
            tick={{ fill: '#9ca3af', fontSize: 11 }}
            tickLine={{ stroke: '#4b5563' }}
            axisLine={{ stroke: '#374151' }}
          />
          <YAxis 
            stroke="#6b7280"
            tick={{ fill: '#9ca3af', fontSize: 11 }}
            tickLine={{ stroke: '#4b5563' }}
            axisLine={{ stroke: '#374151' }}
            tickFormatter={(value) => 
              displayMode === 'absolute' 
                ? formatIndianNumber(value) 
                : `${value.toFixed(2)}%`
            }
          />
          <Tooltip content={<CustomTooltip displayMode={displayMode} isWeekly={isWeekly} />} />
          <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" strokeWidth={1} />
          <Bar
            dataKey={displayMode === 'absolute' ? 'dailyPnL' : 'dailyReturnPct'}
            name={displayMode === 'absolute' ? (isWeekly ? 'Weekly P/L' : 'Daily P/L') : (isWeekly ? 'Weekly Return' : 'Daily Return')}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          >
            {chartData.map((entry, index) => {
              const val = displayMode === 'absolute' ? entry.dailyPnL : entry.dailyReturnPct;
              return (
                <Cell 
                  key={`cell-${index}`} 
                  fill={val >= 0 ? '#10b981' : '#ef4444'}
                  fillOpacity={0.8}
                />
              );
            })}
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
      )}
      </div>
    </div>
  );
}

 
const CustomTooltip = ({ active, payload, label, displayMode, isWeekly }: any) => {
  if (active && payload && payload.length) {
    const value = payload[0]?.value ?? 0;
    const isPositive = value >= 0;
    
    // Format number with Indian locale
    const formatCurrency = (num: number) => {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0
      }).format(num);
    };

    const formatPercent = (num: number) => {
      return `${num >= 0 ? '+' : ''}${num.toFixed(2)}%`;
    };

    return (
      <div className="glass-card p-2 border border-white/10 shadow-xl bg-black/80 backdrop-blur-md">
        <p className="text-[10px] text-gray-400 mb-1">
          {isWeekly ? `Week of ${format(parseISO(label), 'MMM dd, yyyy')}` : format(parseISO(label), 'MMM dd, yyyy')}
        </p>
        <div className="flex justify-between items-center gap-4 text-xs">
          <span className="font-medium text-gray-300">
            {displayMode === 'absolute' ? (isWeekly ? 'Weekly P/L' : 'Daily P/L') : (isWeekly ? 'Weekly Return' : 'Daily Return')}
          </span>
          <span className={`font-mono font-semibold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
            {displayMode === 'absolute' ? formatCurrency(value) : formatPercent(value)}
          </span>
        </div>
      </div>
    );
  }
  return null;
};
