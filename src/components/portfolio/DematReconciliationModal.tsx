'use client';

import { useState, useMemo, forwardRef } from 'react';
import TableSkeleton from '@/components/ui/TableSkeleton';
import Dialog from '@mui/material/Dialog';
import Slide from '@mui/material/Slide';
import { TransitionProps } from '@mui/material/transitions';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import { styled } from '@mui/material/styles';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faBuildingColumns, 
  faXmark, 
  faRotateRight, 
  faTriangleExclamation, 
  faCheck,
  faCircleExclamation
} from '@fortawesome/free-solid-svg-icons';
import { formatCurrency, formatNumber } from '@/lib/format';
import type { DematReconciliationResult } from '@/lib/types';

const Transition = forwardRef(function Transition(
  props: TransitionProps & { children: React.ReactElement },
  ref: React.Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

// Styled Components
const StyledHeaderCell = styled(TableCell)(() => ({
  backgroundColor: 'var(--card-alt)',
  color: 'var(--muted-foreground)',
  fontWeight: 600,
  fontSize: '0.7rem',
  textTransform: 'uppercase',
  borderBottom: '1px solid var(--border)',
  padding: '10px 14px',
}));

const StyledCell = styled(TableCell)(() => ({
  borderBottom: '1px solid var(--border-subtle)',
  color: 'var(--subtle)',
  padding: '10px 14px',
}));

const StyledTableRow = styled(TableRow)(() => ({
  '&:hover': {
    backgroundColor: 'color-mix(in srgb, var(--highlight) 2%, transparent)',
  },
}));

interface DematReconciliationModalProps {
  open: boolean;
  onClose: () => void;
  data: DematReconciliationResult | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  privacyMode?: boolean;
}

type TabType = 'all' | 'discrepancy' | 'missing_in_alpha' | 'missing_in_demat' | 'matched';

export default function DematReconciliationModal({
  open,
  onClose,
  data,
  isLoading,
  error,
  onRefresh,
  privacyMode = false,
}: DematReconciliationModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('all');

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    if (activeTab === 'all') return data.items;
    return data.items.filter(it => it.status === activeTab);
  }, [data, activeTab]);

  const summary = data?.summary;
  const hasDiscrepancy = (summary?.discrepancyCount ?? 0) > 0 || (summary?.missingInAlphaCount ?? 0) > 0 || (summary?.missingInDematCount ?? 0) > 0;

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={onClose}
      slots={{ transition: Transition }}
      slotProps={{
        paper: {
          sx: {
            bgcolor: 'var(--dialog)',
            color: 'var(--highlight)',
            backgroundImage: 'radial-gradient(ellipse at top, color-mix(in srgb, var(--muted) 50%, transparent) 0%, color-mix(in srgb, var(--dialog) 95%, transparent) 70%)'
          }
        }
      }}
    >
      {/* Header */}
      <Box sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
        flexWrap: 'wrap',
        flexShrink: 0,
        px: { xs: 2, sm: 3 },
        py: 1.5,
        borderBottom: '1px solid var(--glass-edge)',
        bgcolor: 'color-mix(in srgb, var(--card-alt) 60%, transparent)',
        backdropFilter: 'blur(10px)',
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ 
            width: 36, 
            height: 36, 
            borderRadius: 2, 
            bgcolor: 'color-mix(in srgb, var(--warning) 10%, transparent)',
            border: '1px solid color-mix(in srgb, var(--warning) 20%, transparent)',
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            color: 'var(--warning)'
          }}>
            <FontAwesomeIcon icon={faBuildingColumns} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
              <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--foreground)' }}>
                Zerodha Demat Reconciliation
              </Typography>
              {summary && (
                <Chip
                  size="small"
                  icon={<FontAwesomeIcon icon={hasDiscrepancy ? faTriangleExclamation : faCheck} size="xs" style={{ color: 'inherit' }} />}
                  label={hasDiscrepancy ? `${(summary.discrepancyCount + summary.missingInAlphaCount + summary.missingInDematCount)} Discrepancies` : '100% In Sync'}
                  sx={{
                    height: 22,
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    bgcolor: hasDiscrepancy ? 'color-mix(in srgb, var(--destructive) 15%, transparent)' : 'color-mix(in srgb, var(--positive) 15%, transparent)',
                    color: hasDiscrepancy ? 'var(--loss)' : 'var(--positive-text)',
                    border: `1px solid ${hasDiscrepancy ? 'color-mix(in srgb, var(--destructive) 30%, transparent)' : 'color-mix(in srgb, var(--positive) 30%, transparent)'}`
                  }}
                />
              )}
            </Box>
            <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.75rem', display: { xs: 'none', sm: 'block' } }}>
              Comparing Alpha transaction ledger vs true Zerodha Demat holdings (diagnostic only)
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            onClick={onRefresh}
            disabled={isLoading}
            startIcon={isLoading ? <CircularProgress size={12} color="inherit" /> : <FontAwesomeIcon icon={faRotateRight} size="xs" />}
            sx={{
              color: 'var(--subtle)',
              borderColor: 'var(--input)',
              textTransform: 'none',
              fontSize: '0.75rem',
              height: 32,
              '&:hover': { borderColor: 'color-mix(in srgb, var(--highlight) 30%, transparent)', bgcolor: 'color-mix(in srgb, var(--highlight) 3%, transparent)' }
            }}
          >
            Refresh Demat
          </Button>
          <IconButton 
            onClick={onClose} 
            size="small"
            sx={{ 
              color: 'var(--muted-foreground)',
              bgcolor: 'var(--glass-fill)',
              '&:hover': { bgcolor: 'var(--glass-hover)', color: 'var(--highlight)' }
            }}
          >
            <FontAwesomeIcon icon={faXmark} />
          </IconButton>
        </Box>
      </Box>

      {/* Main Container */}
      <Box className="scroll-fade-y scroll-fade-[16px]" sx={{ flex: 1, overflow: 'auto', p: { xs: 2, sm: 3 }, display: 'flex', flexDirection: 'column', gap: { xs: 1.5, sm: 2.5 }, '& > *': { flexShrink: 0 } }}>
        {error && (
          <Alert 
            severity="error" 
            sx={{ 
              bgcolor: 'color-mix(in srgb, var(--destructive) 10%, transparent)',
              color: 'var(--loss)',
              border: '1px solid color-mix(in srgb, var(--destructive) 20%, transparent)'
            }}
          >
            {error}
          </Alert>
        )}

        {/* Summary Metrics Bar */}
        {summary && (
          <Box sx={{ 
            display: 'grid',
            '& > *': { minWidth: 0, overflowWrap: 'anywhere', p: { xs: 1, sm: 2 } },
            gridTemplateColumns: privacyMode
              ? 'repeat(3, 1fr)'
              : { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, 
            gap: { xs: 1, sm: 1.5 },
            '& .MuiTypography-caption:last-child': { display: { xs: 'none', sm: 'block' } },
          }}>
            {!privacyMode && (
              <>
                {/* 1. Demat Assets */}
                <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
                  <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                    Zerodha Demat Value
                  </Typography>
                  <Typography sx={{ color: 'var(--highlight)', fontSize: '1.1rem', fontWeight: 700, mt: 0.5 }}>
                    {formatCurrency(summary.totalDematValue)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                    {summary.totalDematStocks} total Demat stocks
                  </Typography>
                </Box>

                {/* 2. Alpha Tracked Assets */}
                <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
                  <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                    Alpha Tracked Value
                  </Typography>
                  <Typography sx={{ color: 'var(--primary-text)', fontSize: '1.1rem', fontWeight: 700, mt: 0.5 }}>
                    {formatCurrency(summary.totalAlphaValue)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                    {summary.totalAlphaStocks} tracked in Alpha
                  </Typography>
                </Box>

                {/* 3. Net Value Difference */}
                <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
                  <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                    Ledger Variance
                  </Typography>
                  <Typography sx={{ 
                    color: Math.abs(summary.netDifferenceValue) < 1 ? 'var(--positive-text)' : 'var(--warning-text)',
                    fontSize: '1.1rem', 
                    fontWeight: 700, 
                    mt: 0.5 
                  }}>
                    {(summary.netDifferenceValue >= 0 ? '+' : '') + formatCurrency(summary.netDifferenceValue)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                    {Math.abs(summary.netDifferenceValue) < 1 ? 'Balanced' : 'Tracking discrepancy'}
                  </Typography>
                </Box>
              </>
            )}

            {/* 4. Matched Stocks */}
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
              <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                Matched Holdings
              </Typography>
              <Typography sx={{ color: 'var(--positive-text)', fontSize: '1.1rem', fontWeight: 700, mt: 0.5 }}>
                {summary.matchedCount}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                Exact quantity matches
              </Typography>
            </Box>

            {/* 5. T1 Unsettled Shares */}
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
              <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                T+1 Unsettled Shares
              </Typography>
              <Typography sx={{ color: summary.totalT1Shares > 0 ? 'var(--chart-7-text)' : 'var(--axis)', fontSize: '1.1rem', fontWeight: 700, mt: 0.5 }}>
                {summary.totalT1Shares}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                Pending depository credit
              </Typography>
            </Box>

            {/* 6. Pledged Collateral */}
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--muted) 40%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 6%, transparent)' }}>
              <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 600 }}>
                Pledged Shares
              </Typography>
              <Typography sx={{ color: summary.totalPledgedShares > 0 ? 'var(--chart-11)' : 'var(--axis)', fontSize: '1.1rem', fontWeight: 700, mt: 0.5 }}>
                {summary.totalPledgedShares}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.7rem' }}>
                Collateral for margin
              </Typography>
            </Box>
          </Box>
        )}

        {/* Diagnostic Tabs */}
        {summary && (
          <Box sx={{ borderBottom: '1px solid var(--glass-edge)' }}>
            <Tabs
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              aria-label="Reconciliation status"
              value={activeTab} 
              onChange={(_, val) => setActiveTab(val)}
              sx={{
                minHeight: 40,
                '& .MuiTab-root': {
                  minHeight: 40,
                  py: 1,
                  px: 2,
                  fontSize: '0.8rem',
                  textTransform: 'none',
                  color: 'var(--muted-foreground)',
                  '&.Mui-selected': { color: 'var(--primary-text)', fontWeight: 700 }
                },
                '& .MuiTabs-indicator': { backgroundColor: 'var(--primary)' }
              }}
            >
              <Tab label={`All (${data?.items.length ?? 0})`} value="all" />
              <Tab 
                label={`Discrepancies (${summary.discrepancyCount})`} 
                value="discrepancy" 
                sx={{
                  color: summary.discrepancyCount > 0 ? 'var(--loss) !important' : undefined
                }}
              />
              <Tab label={`Missing in Alpha (${summary.missingInAlphaCount})`} value="missing_in_alpha" />
              <Tab label={`Missing in Demat (${summary.missingInDematCount})`} value="missing_in_demat" />
              <Tab label={`Matched (${summary.matchedCount})`} value="matched" />
            </Tabs>
          </Box>
        )}

        {/* Content Table */}
        <Box sx={{ 
          flex: '1 0 18rem',
          minWidth: 0,
          borderRadius: 2,
          overflow: 'auto',
          border: '1px solid var(--glass-edge)',
          bgcolor: 'color-mix(in srgb, var(--card-alt) 40%, transparent)'
        }}>
          {isLoading ? (
            <div className="h-full" role="status" aria-label="Checking Demat holdings">
              <TableSkeleton rows={10} cols={privacyMode ? 3 : 8} className="h-full" />
            </div>
          ) : filteredItems.length === 0 ? (
            <Box sx={{ py: 10, textAlign: 'center', color: 'var(--axis-secondary)' }}>
              <FontAwesomeIcon icon={faCheck} size="2x" style={{ opacity: 0.3 }} />
              <Typography sx={{ mt: 1, fontSize: '0.9rem' }}>No stocks in this filter view</Typography>
            </Box>
          ) : (
            <Table size="small" stickyHeader sx={{ minWidth: privacyMode ? 480 : 960 }}>
              <TableHead>
                <TableRow>
                  <StyledHeaderCell>Stock</StyledHeaderCell>
                  {!privacyMode && <StyledHeaderCell align="right">Alpha Qty</StyledHeaderCell>}
                  {!privacyMode && <StyledHeaderCell align="right">Demat Qty</StyledHeaderCell>}
                  <StyledHeaderCell align="right">Difference</StyledHeaderCell>
                  {!privacyMode && <StyledHeaderCell align="right">Buy Avg (Alpha / Demat)</StyledHeaderCell>}
                  {!privacyMode && <StyledHeaderCell align="right">LTP</StyledHeaderCell>}
                  {!privacyMode && <StyledHeaderCell align="right">Value Delta</StyledHeaderCell>}
                  <StyledHeaderCell>Diagnostic Notes</StyledHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredItems.map((item) => {
                  const isMatch = item.status === 'matched';
                  const isDiscrepancy = item.status === 'discrepancy';
                  const isMissingAlpha = item.status === 'missing_in_alpha';
                  const isMissingDemat = item.status === 'missing_in_demat';

                  return (
                    <StyledTableRow key={item.symbol}>
                      {/* Symbol & Name */}
                      <StyledCell>
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography sx={{ fontWeight: 700, color: 'var(--highlight)', fontSize: '0.85rem' }}>
                              {item.symbol}
                            </Typography>
                            {!privacyMode && item.t1Qty > 0 && (
                              <Tooltip title={`${item.t1Qty} shares bought recently, pending T+1 settlement into Demat`}>
                                <Chip label={`T1: ${item.t1Qty}`} size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'color-mix(in srgb, var(--chart-7-text) 15%, transparent)', color: 'var(--chart-7-text)', fontWeight: 600 }} />
                              </Tooltip>
                            )}
                            {!privacyMode && Boolean(item.t0Qty) && item.t0Qty !== 0 && (
                              <Tooltip title={`${item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty} shares traded today (T0) on Zerodha`}>
                                <Chip label={`T0: ${item.t0Qty! > 0 ? `+${item.t0Qty}` : item.t0Qty}`} size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'color-mix(in srgb, var(--primary) 15%, transparent)', color: 'var(--primary-text)', fontWeight: 600 }} />
                              </Tooltip>
                            )}
                            {!privacyMode && item.pledgedQty > 0 && (
                              <Tooltip title={`${item.pledgedQty} shares pledged for margin collateral`}>
                                <Chip label={`Pledged: ${item.pledgedQty}`} size="small" sx={{ height: 18, fontSize: '0.6rem', bgcolor: 'color-mix(in srgb, var(--chart-11) 15%, transparent)', color: 'var(--chart-11)', fontWeight: 600 }} />
                              </Tooltip>
                            )}
                          </Box>
                          <Typography variant="caption" sx={{ color: 'var(--dim)', fontSize: '0.7rem' }}>
                            {item.companyName}
                          </Typography>
                        </Box>
                      </StyledCell>

                      {!privacyMode && (
                        <>
                          {/* Alpha Qty */}
                          <StyledCell align="right">
                            <Typography sx={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--ring)' }}>
                              {formatNumber(item.alphaQty)}
                            </Typography>
                          </StyledCell>

                          {/* Demat Qty */}
                          <StyledCell align="right">
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                              <Typography sx={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--foreground)' }}>
                                {formatNumber(item.dematQty)}
                              </Typography>
                              {(item.t1Qty > 0 || (item.t0Qty ?? 0) !== 0) && (
                                <Typography variant="caption" sx={{ color: 'var(--chart-7-text)', fontSize: '0.65rem', fontFamily: 'monospace' }}>
                                  {[
                                    item.settledQty !== undefined ? `${formatNumber(item.settledQty)} set.` : null,
                                    item.t1Qty > 0 ? `${formatNumber(item.t1Qty)} T1` : null,
                                    (item.t0Qty ?? 0) !== 0 ? `${(item.t0Qty ?? 0) > 0 ? '+' : ''}${formatNumber(item.t0Qty ?? 0)} T0` : null,
                                  ].filter(Boolean).join(' · ')}
                                </Typography>
                              )}
                            </Box>
                          </StyledCell>
                        </>
                      )}

                      {/* Difference */}
                      <StyledCell align="right">
                        {isMatch ? (
                          <Chip 
                            label="Match" 
                            size="small" 
                            sx={{ height: 20, fontSize: '0.65rem', bgcolor: 'color-mix(in srgb, var(--positive) 10%, transparent)', color: 'var(--positive-text)', fontWeight: 700 }}
                          />
                        ) : (
                          <Typography sx={{ 
                            fontFamily: 'monospace', 
                            fontWeight: 700, 
                            color: item.deltaQty > 0 ? 'var(--positive-text)' : 'var(--loss)'
                          }}>
                            {privacyMode ? 'Mismatch' : item.deltaQty > 0 ? `+${formatNumber(item.deltaQty)}` : formatNumber(item.deltaQty)}
                          </Typography>
                        )}
                      </StyledCell>

                      {!privacyMode && (
                        <>
                          {/* Avg Price */}
                          <StyledCell align="right">
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                              <Typography sx={{ fontSize: '0.75rem', color: 'var(--ring)', fontFamily: 'monospace' }}>
                                {formatCurrency(item.alphaAvgPrice)}
                              </Typography>
                              <Typography variant="caption" sx={{ fontSize: '0.7rem', color: 'var(--muted-foreground)', fontFamily: 'monospace' }}>
                                {formatCurrency(item.dematAvgPrice)} (Demat)
                              </Typography>
                            </Box>
                          </StyledCell>

                          {/* Current Price */}
                          <StyledCell align="right">
                            <Typography sx={{ fontSize: '0.8rem', color: 'var(--highlight)', fontFamily: 'monospace' }}>
                              {formatCurrency(item.currentPrice)}
                            </Typography>
                          </StyledCell>

                          {/* Value Delta */}
                          <StyledCell align="right">
                            <Typography sx={{ 
                              fontSize: '0.8rem', 
                              fontWeight: 600,
                              fontFamily: 'monospace',
                              color: isMatch ? 'var(--axis-secondary)' : item.valueDiff >= 0 ? 'var(--positive-text)' : 'var(--loss)'
                            }}>
                              {(item.valueDiff > 0 ? '+' : '') + formatCurrency(item.valueDiff)}
                            </Typography>
                          </StyledCell>
                        </>
                      )}

                      {/* Potential Reason / Diagnostic Notes */}
                      <StyledCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {isDiscrepancy && (
                            <FontAwesomeIcon icon={faTriangleExclamation} style={{ color: 'var(--warning-text)', fontSize: '0.75rem', flexShrink: 0 }} />
                          )}
                          {isMissingAlpha && (
                            <FontAwesomeIcon icon={faCircleExclamation} style={{ color: 'var(--chart-7-text)', fontSize: '0.75rem', flexShrink: 0 }} />
                          )}
                          {isMissingDemat && (
                            <FontAwesomeIcon icon={faCircleExclamation} style={{ color: 'var(--loss)', fontSize: '0.75rem', flexShrink: 0 }} />
                          )}
                          {isMatch && item.t1Qty > 0 && (
                            <FontAwesomeIcon icon={faCheck} style={{ color: 'var(--chart-7-text)', fontSize: '0.75rem', flexShrink: 0 }} />
                          )}
                          <Typography sx={{ 
                            fontSize: '0.75rem', 
                            color: isMatch ? (item.t1Qty > 0 ? 'var(--chart-7-text)' : 'var(--axis-secondary)') : isDiscrepancy ? 'var(--warning-200)' : 'var(--subtle)'
                          }}>
                            {item.potentialReason || (isMatch ? 'All records in sync' : 'Review transaction history')}
                          </Typography>
                        </Box>
                      </StyledCell>
                    </StyledTableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Box>
      </Box>
    </Dialog>
  );
}
