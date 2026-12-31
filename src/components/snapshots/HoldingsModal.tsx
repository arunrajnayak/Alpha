import React, { useState, useMemo } from 'react';
import { 
    Dialog, DialogTitle, DialogContent, 
    Table, TableBody, TableCell, TableContainer, TableHead, TableRow, 
    Paper, Typography, IconButton, Box
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SwapVertIcon from '@mui/icons-material/SwapVert';
import { format } from 'date-fns';
import { HistoricalHolding } from '@/app/actions';
import { formatCurrency, formatNumber } from '@/lib/format';
import TableSkeleton from '@/components/ui/TableSkeleton';

interface HoldingsModalProps {
    open: boolean;
    retry?: () => void;
    onClose: () => void;
    date: Date | null;
    holdings: HistoricalHolding[];
    isLoading: boolean;
}

// const formatCurrency = (val: number) => {
//     return new Intl.NumberFormat('en-IN', {
//         style: 'currency',
//         currency: 'INR',
//         maximumFractionDigits: 0
//     }).format(val);
// };

type SortKey = 'symbol' | 'quantity' | 'price' | 'currentValue' | 'pnl';
type SortDirection = 'asc' | 'desc';

function SortIndicator({ 
  columnKey, 
  sortKey, 
  sortDirection 
}: { 
  columnKey: SortKey; 
  sortKey: SortKey; 
  sortDirection: SortDirection; 
}) {
  if (sortKey !== columnKey) {
    return <SwapVertIcon sx={{ fontSize: 14, ml: 0.5, opacity: 0.3, verticalAlign: 'middle' }} />;
  }
  return sortDirection === 'asc' 
    ? <ArrowUpwardIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} /> 
    : <ArrowDownwardIcon sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} />;
}

export default function HoldingsModal({ open, onClose, retry, date, holdings, isLoading }: HoldingsModalProps) {
    const totalValue = holdings.reduce((sum, h) => sum + h.currentValue, 0);
    
    
    const [sortKey, setSortKey] = useState<SortKey>('currentValue');
    const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

    const handleSort = (key: SortKey) => {
        if (sortKey === key) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortKey(key);
            setSortDirection(key === 'symbol' ? 'asc' : 'desc'); // Default to ASC for symbol, DESC for stats
        }
    };



    const sortedHoldings = useMemo(() => {
        return [...holdings].sort((a, b) => {
            let aValue: number | string = 0;
            let bValue: number | string = 0;

            switch (sortKey) {
                case 'symbol':
                    aValue = a.symbol;
                    bValue = b.symbol;
                    break;
                case 'quantity':
                    aValue = a.quantity;
                    bValue = b.quantity;
                    break;
                case 'price':
                    aValue = a.price;
                    bValue = b.price;
                    break;
                case 'currentValue':
                    aValue = a.currentValue;
                    bValue = b.currentValue;
                    break;
                case 'pnl':
                    aValue = a.pnl;
                    bValue = b.pnl;
                    break;
            }

            if (sortKey === 'symbol') {
                return sortDirection === 'asc' 
                    ? (aValue as string).localeCompare(bValue as string)
                    : (bValue as string).localeCompare(aValue as string);
            }

            return sortDirection === 'asc' 
                ? (aValue as number) - (bValue as number)
                : (bValue as number) - (aValue as number);
        });
    }, [holdings, sortKey, sortDirection]);

    return (
        <Dialog 
            open={open} 
            onClose={onClose}
            maxWidth="md"
            fullWidth
            slotProps={{
                paper: {
                    style: {
                        backgroundColor: 'color-mix(in srgb, var(--card) 95%, transparent)',
                        backdropFilter: 'blur(16px)',
                        color: 'var(--highlight)',
                        border: '1px solid var(--border)',
                    }
                }
            }}
        >
            <DialogTitle sx={{ borderBottom: '1px solid var(--border)', pb: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span className="panel-title">Holdings snapshot</span>
                    <IconButton onClick={onClose} size="small" sx={{ color: 'gray', '&:hover': { color: 'var(--highlight)' }, mt: -0.5, mr: -0.5 }}>
                        <CloseIcon />
                    </IconButton>
                </Box>
                
                {date && (
                    <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
                        <Paper sx={{ 
                            p: 2, 
                            flex: 1, 
                            backgroundColor: 'color-mix(in srgb, var(--highlight) 3%, transparent)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 2
                        }}>
                            <Typography variant="caption" sx={{ color: 'gray', display: 'block', mb: 0.5, letterSpacing: 1 }}>
                                SNAPSHOT DATE
                            </Typography>
                            <Typography variant="h5" component="div" sx={{ color: 'var(--highlight)', fontWeight: 600 }}>
                                {format(date, 'dd MMM yyyy')}
                            </Typography>
                        </Paper>
                        
                        <Paper sx={{ 
                            p: 2, 
                            flex: 1, 
                            backgroundColor: 'color-mix(in srgb, var(--highlight) 3%, transparent)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 2,
                            textAlign: 'right'
                        }}>
                            <Typography variant="caption" sx={{ color: 'gray', display: 'block', mb: 0.5, letterSpacing: 1 }}>
                                TOTAL VALUE
                            </Typography>
                            <Typography variant="h5" component="div" sx={{ color: 'var(--gain)', fontWeight: 600, fontFamily: 'monospace' }}>
                                {formatCurrency(totalValue)}
                            </Typography>
                        </Paper>
                    </Box>
                )}
            </DialogTitle>
            <DialogContent sx={{ p: 0 }}>
                {isLoading ? (
                    <TableSkeleton rows={8} cols={6} className="max-h-[60vh]" />
                ) : retry ? (
                    <div className="p-6 text-center">Couldn’t load holdings. <button className="alpha-action px-3" onClick={retry}>Retry</button></div>
                ) : holdings.length === 0 ? (
                    <Box sx={{ p: 4, textAlign: 'center' }}>
                        <Typography sx={{ color: 'gray' }}>No holdings found for this date.</Typography>
                    </Box>
                ) : (
                    <TableContainer component={Paper} sx={{ backgroundColor: 'transparent', boxShadow: 'none', maxHeight: '60vh' }}>
                        <Table stickyHeader size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell 
                                        onClick={() => handleSort('symbol')}
                                        sx={{ cursor: 'pointer', backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}
                                    >
                                        Symbol <SortIndicator columnKey="symbol" sortKey={sortKey} sortDirection={sortDirection} />
                                    </TableCell>
                                    <TableCell 
                                        align="right" 
                                        onClick={() => handleSort('quantity')}
                                        sx={{ cursor: 'pointer', backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}
                                    >
                                        Qty <SortIndicator columnKey="quantity" sortKey={sortKey} sortDirection={sortDirection} />
                                    </TableCell>
                                    <TableCell 
                                        align="right" 
                                        onClick={() => handleSort('price')}
                                        sx={{ cursor: 'pointer', backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}
                                    >
                                        Avg Price <SortIndicator columnKey="price" sortKey={sortKey} sortDirection={sortDirection} />
                                    </TableCell>
                                    <TableCell align="right" sx={{ backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}>Close Price</TableCell>
                                    <TableCell 
                                        align="right" 
                                        onClick={() => handleSort('currentValue')}
                                        sx={{ cursor: 'pointer', backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}
                                    >
                                        Value <SortIndicator columnKey="currentValue" sortKey={sortKey} sortDirection={sortDirection} />
                                    </TableCell>
                                    <TableCell 
                                        align="right" 
                                        onClick={() => handleSort('pnl')}
                                        sx={{ cursor: 'pointer', backgroundColor: 'var(--card)', color: 'gray', borderBottom: '1px solid var(--border)' }}
                                    >
                                        P/L <SortIndicator columnKey="pnl" sortKey={sortKey} sortDirection={sortDirection} />
                                    </TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {sortedHoldings.map((h) => {
                                    const isProfit = h.pnl >= 0;
                                    return (
                                        <TableRow key={h.symbol} hover sx={{ '&:hover': { backgroundColor: 'var(--glass-fill)' } }}>
                                            <TableCell sx={{ color: 'var(--highlight)', borderBottom: '1px solid var(--border-subtle)' }}>
                                                {h.symbol}
                                            </TableCell>
                                            <TableCell align="right" sx={{ color: 'gray', borderBottom: '1px solid var(--border-subtle)' }}>
                                                {formatNumber(h.quantity, 0, 0)}
                                            </TableCell>
                                            <TableCell align="right" sx={{ color: 'gray', borderBottom: '1px solid var(--border-subtle)' }}>
                                                {(h.invested / h.quantity).toFixed(2)}
                                            </TableCell>
                                            <TableCell align="right" sx={{ color: 'gray', borderBottom: '1px solid var(--border-subtle)' }}>
                                                {h.price.toFixed(2)}
                                            </TableCell>
                                            <TableCell align="right" sx={{ color: 'var(--highlight)', fontWeight: 500, borderBottom: '1px solid var(--border-subtle)' }}>
                                                {formatCurrency(h.currentValue)}
                                            </TableCell>
                                            <TableCell align="right" sx={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                                <span className={isProfit ? 'text-gain' : 'text-loss'}>
                                                    {isProfit ? '+' : ''}{formatCurrency(h.pnl)} <br/>
                                                    <span className="text-xs op-70">({h.pnlPercent.toFixed(2)}%)</span>
                                                </span>
                                            </TableCell>

                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>
                )}
            </DialogContent>
        </Dialog>
    );
}
