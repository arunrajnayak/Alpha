'use client';

import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Popover from '@mui/material/Popover';
import Chip from '@mui/material/Chip';
import { styled } from '@mui/material/styles';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faRotateRight, 
  faArrowUpRightFromSquare,
  faCheck,
  faPlus, 
  faMinus, 
  faCoins, 
  faChartSimple,
  faArrowLeft,
  faTrash
} from '@fortawesome/free-solid-svg-icons';
import { formatCurrency, formatNumber } from '@/lib/format';
import type { RebalanceOrderItem, RebalancePreflightSummary } from '@/lib/types';
import type { RebalanceAction } from '@/lib/rebalance';
import { getRebalancePreflightAction } from '@/app/actions/zerodha-orders';
import { getTickSize, roundToTick, getNextTickPrice } from '@/lib/tick-utils';
import {
  KITE_BASKET_ACTION_URL,
  MAX_KITE_BASKET_ORDERS,
  chunkOrders,
  kiteTradingSymbol,
  toKitePublisherOrders,
} from '@/lib/kite-basket';
import MarketDepthPanel from './MarketDepthPanel';

const StyledHeaderCell = styled(TableCell)(() => ({
  backgroundColor: 'var(--card-alt)',
  color: 'var(--muted-foreground)',
  fontWeight: 600,
  fontSize: '0.6rem',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  borderBottom: '1px solid var(--glass-edge)',
  padding: '5px 6px',
  zIndex: 2,
}));

const StyledCell = styled(TableCell)(() => ({
  borderBottom: '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)',
  color: 'var(--subtle)',
  padding: '4px 6px',
}));

const StyledTableRow = styled(TableRow)(() => ({
  '&:hover': {
    backgroundColor: 'color-mix(in srgb, var(--highlight) 3%, transparent)',
  },
}));

const hideSpinners = {
  '& input[type=number]': {
    MozAppearance: 'textfield',
  },
  '& input[type=number]::-webkit-outer-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
  '& input[type=number]::-webkit-inner-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
};

interface OrderRowProps {
  order: RebalanceOrderItem;
  isSell: boolean;
  isDepthOpen: boolean;
  onOpenDepth: (e: React.MouseEvent<HTMLElement>, symbol: string) => void;
  onStepQuantity: (symbol: string, delta: number) => void;
  onUpdateQuantity: (symbol: string, qty: number) => void;
  onStepPrice: (symbol: string, direction: 1 | -1) => void;
  onUpdatePrice: (symbol: string, price: number) => void;
  onResetToLtp: (symbol: string) => void;
  onRemoveOrder: (symbol: string) => void;
}

const OrderRow = memo(function OrderRow({
  order,
  isSell,
  isDepthOpen,
  onOpenDepth,
  onStepQuantity,
  onUpdateQuantity,
  onStepPrice,
  onUpdatePrice,
  onResetToLtp,
  onRemoveOrder,
}: OrderRowProps) {
  const accentColor = isSell ? 'var(--loss)' : 'var(--positive-text)';
  const borderAccent = isSell ? 'color-mix(in srgb, var(--loss) 25%, transparent)' : 'color-mix(in srgb, var(--positive-text) 25%, transparent)';
  const hoverBg = isSell ? 'color-mix(in srgb, var(--destructive) 15%, transparent)' : 'color-mix(in srgb, var(--positive) 15%, transparent)';
  const isLtpModified = Math.abs(order.price - order.currentPrice) > 0.005;
  const tick = getTickSize(order.price);

  return (
    <StyledTableRow>
      {/* Stock Symbol - Compact Width */}
      <StyledCell sx={{ width: 82, maxWidth: 88 }}>
        <Typography 
          title={kiteTradingSymbol(order)}
          sx={{ 
            fontWeight: 700, 
            color: 'var(--highlight)',
            fontSize: '0.72rem', 
            lineHeight: 1.2, 
            whiteSpace: 'nowrap', 
            overflow: 'hidden', 
            textOverflow: 'ellipsis' 
          }}
        >
          {kiteTradingSymbol(order)}
        </Typography>
      </StyledCell>

      {/* Quantity Stepper */}
      <StyledCell align="center" sx={{ width: 90 }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', bgcolor: 'color-mix(in srgb, var(--highlight) 3%, transparent)', border: `1px solid ${borderAccent}`, borderRadius: 1, p: '1px' }}>
          <IconButton 
            size="small" 
            onClick={() => onStepQuantity(order.symbol, -1)}
            disabled={order.quantity <= 1}
            sx={{ color: accentColor, width: 18, height: 18, borderRadius: 0.75, p: 0, '&:hover': { bgcolor: hoverBg } }}
          >
            <FontAwesomeIcon icon={faMinus} style={{ fontSize: '0.5rem' }} />
          </IconButton>
          <TextField
            size="small"
            type="number"
            value={order.quantity}
            onChange={(e) => onUpdateQuantity(order.symbol, parseInt(e.target.value) || 1)}
            slotProps={{
              htmlInput: { 
                min: 1, 
                style: { 
                  textAlign: 'center', 
                  padding: '0px 2px', 
                  fontSize: '0.7rem', 
                  fontFamily: 'monospace', 
                  fontWeight: 700, 
                  width: 38,
                  color: accentColor 
                } 
              }
            }}
            sx={{ 
              ...hideSpinners,
              '& .MuiOutlinedInput-root': {
                height: 20,
                '& fieldset': { border: 'none' },
              }
            }}
          />
          <IconButton 
            size="small" 
            onClick={() => onStepQuantity(order.symbol, 1)}
            sx={{ color: accentColor, width: 18, height: 18, borderRadius: 0.75, p: 0, '&:hover': { bgcolor: hoverBg } }}
          >
            <FontAwesomeIcon icon={faPlus} style={{ fontSize: '0.5rem' }} />
          </IconButton>
        </Box>
      </StyledCell>

      {/* LTP */}
      <StyledCell align="right" sx={{ width: 58 }}>
        <Typography sx={{ fontFamily: 'monospace', color: 'var(--muted-foreground)', fontSize: '0.68rem' }}>
          ₹{formatNumber(order.currentPrice, 2)}
        </Typography>
      </StyledCell>

      {/* Limit Price Stepper */}
      <StyledCell align="right" sx={{ width: 130 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5 }}>
          <Box sx={{ display: 'inline-flex', alignItems: 'center', bgcolor: 'color-mix(in srgb, var(--highlight) 3%, transparent)', border: '1px solid var(--border)', borderRadius: 1, p: '1px' }}>
            <IconButton 
              size="small" 
              onClick={() => onStepPrice(order.symbol, -1)}
              sx={{ color: 'var(--muted-foreground)', width: 18, height: 18, borderRadius: 0.75, p: 0, '&:hover': { bgcolor: 'var(--glass-edge)', color: 'var(--highlight)' } }}
            >
              <FontAwesomeIcon icon={faMinus} style={{ fontSize: '0.5rem' }} />
            </IconButton>
            <TextField
              size="small"
              type="number"
              value={order.price}
              onChange={(e) => onUpdatePrice(order.symbol, parseFloat(e.target.value) || tick)}
              slotProps={{
                htmlInput: { 
                  step: tick, 
                  style: { 
                    textAlign: 'right', 
                    padding: '0px 3px', 
                    fontSize: '0.7rem', 
                    fontFamily: 'monospace', 
                    fontWeight: 600, 
                    width: 52,
                    color: 'var(--highlight)'
                  } 
                }
              }}
              sx={{ 
                ...hideSpinners,
                '& .MuiOutlinedInput-root': {
                  height: 20,
                  '& fieldset': { border: 'none' },
                }
              }}
            />
            <IconButton 
              size="small" 
              onClick={() => onStepPrice(order.symbol, 1)}
              sx={{ color: 'var(--muted-foreground)', width: 18, height: 18, borderRadius: 0.75, p: 0, '&:hover': { bgcolor: 'var(--glass-edge)', color: 'var(--highlight)' } }}
            >
              <FontAwesomeIcon icon={faPlus} style={{ fontSize: '0.5rem' }} />
            </IconButton>
          </Box>
          <Tooltip title={isLtpModified ? `Reset to LTP (₹${formatNumber(order.currentPrice, 2)})` : 'Matching LTP'}>
            <span>
              <Button
                size="small"
                variant="text"
                onClick={() => onResetToLtp(order.symbol)}
                disabled={!isLtpModified}
                sx={{ 
                  minWidth: 26, 
                  height: 20, 
                  px: 0.5, 
                  fontSize: '0.58rem', 
                  fontWeight: 700, 
                  color: isLtpModified ? 'var(--primary-text)' : 'var(--axis-secondary)',
                  bgcolor: isLtpModified ? 'color-mix(in srgb, var(--primary-text) 15%, transparent)' : 'color-mix(in srgb, var(--highlight) 2%, transparent)',
                  border: `1px solid ${isLtpModified ? 'color-mix(in srgb, var(--primary-text) 30%, transparent)' : 'color-mix(in srgb, var(--highlight) 6%, transparent)'}`,
                  borderRadius: 0.75,
                  lineHeight: 1,
                  transition: 'all 0.15s ease',
                  '&:hover': { bgcolor: 'color-mix(in srgb, var(--primary-text) 25%, transparent)', color: 'var(--ring)' }
                }}
              >
                LTP
              </Button>
            </span>
          </Tooltip>
        </Box>
      </StyledCell>

      {/* Total Value */}
      <StyledCell align="right" sx={{ width: 72 }}>
        <Typography sx={{ fontFamily: 'monospace', fontWeight: 600, color: accentColor, fontSize: '0.7rem' }}>
          {formatCurrency(order.quantity * order.price)}
        </Typography>
      </StyledCell>

      {/* Actions: Depth + Remove */}
      <StyledCell align="center" sx={{ width: 55 }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
          {/* Depth Trigger */}
          <Tooltip title="Market Depth">
            <IconButton
              size="small"
              onClick={(e) => onOpenDepth(e, order.symbol)}
              sx={{ 
                width: 22, 
                height: 22, 
                p: 0,
                borderRadius: 0.75,
                bgcolor: isDepthOpen ? 'var(--primary-strong)' : 'color-mix(in srgb, var(--highlight) 4%, transparent)',
                border: `1px solid ${isDepthOpen ? 'var(--primary)' : 'var(--glass-edge)'}`,
                color: isDepthOpen ? 'var(--highlight)' : 'var(--muted-foreground)',
                '&:hover': { bgcolor: isDepthOpen ? 'var(--primary-hover)' : 'var(--glass-edge)', color: 'var(--highlight)' }
              }}
            >
              <FontAwesomeIcon icon={faChartSimple} style={{ fontSize: '0.6rem' }} />
            </IconButton>
          </Tooltip>

          {/* Remove From Plan */}
          <Tooltip title={`Remove ${order.symbol}`}>
            <IconButton
              size="small"
              onClick={() => onRemoveOrder(order.symbol)}
              sx={{ 
                width: 22, 
                height: 22, 
                p: 0,
                borderRadius: 0.75,
                color: 'var(--axis-secondary)',
                bgcolor: 'color-mix(in srgb, var(--highlight) 2%, transparent)',
                border: '1px solid var(--border-subtle)',
                '&:hover': { color: 'var(--loss)', bgcolor: 'color-mix(in srgb, var(--destructive) 12%, transparent)', borderColor: 'color-mix(in srgb, var(--loss) 25%, transparent)' }
              }}
            >
              <FontAwesomeIcon icon={faTrash} style={{ fontSize: '0.55rem' }} />
            </IconButton>
          </Tooltip>
        </Box>
      </StyledCell>
    </StyledTableRow>
  );
});

interface KiteBasketButtonProps {
  side: 'SELL' | 'BUY';
  chunk: RebalanceOrderItem[];
  chunkIndex: number;
  totalChunks: number;
  kiteApiKey: string;
  isLaunched: boolean;
  onLaunch: (key: string, label: string, side: 'SELL' | 'BUY') => void;
}

function KiteBasketButton({
  side,
  chunk,
  chunkIndex,
  totalChunks,
  kiteApiKey,
  isLaunched,
  onLaunch,
}: KiteBasketButtonProps) {
  const isSell = side === 'SELL';
  const sideLabel = isSell ? 'Sell' : 'Buy';
  const chunkSuffix = totalChunks > 1 ? ` #${chunkIndex + 1}` : '';
  const label = `Open ${sideLabel} Basket${chunkSuffix} (${chunk.length})`;
  const basketKey = `${side}-${chunkIndex}`;

  const dataJson = useMemo(() => JSON.stringify(toKitePublisherOrders(chunk)), [chunk]);

  const bgGradient = isSell
    ? 'linear-gradient(135deg, var(--destructive-strong) 0%, var(--destructive-hover) 100%)'
    : 'linear-gradient(135deg, var(--positive-strong) 0%, var(--positive-hover) 100%)';
  const hoverGradient = isSell
    ? 'linear-gradient(135deg, var(--destructive) 0%, var(--destructive-strong) 100%)'
    : 'linear-gradient(135deg, var(--positive) 0%, var(--positive-strong) 100%)';
  const shadowColor = isSell ? 'color-mix(in srgb, var(--destructive-strong) 35%, transparent)' : 'color-mix(in srgb, var(--positive-strong) 35%, transparent)';
  const hoverShadowColor = isSell ? 'color-mix(in srgb, var(--destructive-strong) 50%, transparent)' : 'color-mix(in srgb, var(--positive-strong) 50%, transparent)';

  const disabled = chunk.length === 0 || !kiteApiKey;
  const tooltipTitle = !kiteApiKey
    ? 'Check the instrument series and Zerodha API key before opening the basket'
    : `Open ${chunk.length} CNC Limit ${sideLabel.toUpperCase()} order${chunk.length > 1 ? 's' : ''} in a new Zerodha Kite tab`;

  return (
    <form
      method="POST"
      action={KITE_BASKET_ACTION_URL}
      target="_blank"
      style={{ display: 'inline-flex' }}
      onSubmit={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        onLaunch(basketKey, label, side);
      }}
    >
      <input type="hidden" name="api_key" value={kiteApiKey} />
      <input type="hidden" name="data" value={dataJson} />
      <Tooltip title={tooltipTitle}>
        <span>
          <Button
            type="submit"
            variant="contained"
            disabled={disabled}
            startIcon={<FontAwesomeIcon icon={isLaunched ? faCheck : faArrowUpRightFromSquare} size="xs" />}
            sx={{
              textTransform: 'none',
              height: 32,
              px: 2,
              fontSize: '0.76rem',
              fontWeight: 700,
              letterSpacing: '0.01em',
              background: bgGradient,
              color: 'var(--highlight)',
              borderRadius: 1.25,
              border: isLaunched ? '1px solid color-mix(in srgb, var(--highlight) 45%, transparent)' : '1px solid var(--input)',
              boxShadow: `0 4px 14px 0 ${shadowColor}`,
              transition: 'all 0.15s ease-in-out',
              '&:hover': {
                background: hoverGradient,
                boxShadow: `0 6px 20px 0 ${hoverShadowColor}`,
                transform: 'translateY(-1px)',
              },
              '&:active': {
                transform: 'translateY(0)',
              },
              '&.Mui-disabled': {
                background: 'var(--glass-fill)',
                color: 'var(--axis-secondary)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'none',
              },
            }}
          >
            {label}
          </Button>
        </span>
      </Tooltip>
    </form>
  );
}

interface RebalanceRefineStepProps {
  actions: RebalanceAction[];
  priceMap?: Record<string, number>;
  orders: RebalanceOrderItem[];
  onUpdateOrders: (orders: RebalanceOrderItem[]) => void;
  onBackToPlan: () => void;
}

export default function RebalanceRefineStep({
  actions,
  priceMap,
  orders,
  onUpdateOrders,
  onBackToPlan,
}: RebalanceRefineStepProps) {
  const [preflight, setPreflight] = useState<RebalancePreflightSummary | null>(null);
  const [isLoadingPreflight, setIsLoadingPreflight] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [depthAnchorEl, setDepthAnchorEl] = useState<HTMLElement | null>(null);
  const [selectedDepthSymbol, setSelectedDepthSymbol] = useState<string | null>(null);
  const [launchedBaskets, setLaunchedBaskets] = useState<Set<string>>(() => new Set());
  const [lastLaunchedNotice, setLastLaunchedNotice] = useState<string | null>(null);

  const handleOpenDepth = useCallback((e: React.MouseEvent<HTMLElement>, symbol: string) => {
    if (selectedDepthSymbol === symbol && depthAnchorEl) {
      setDepthAnchorEl(null);
      setSelectedDepthSymbol(null);
    } else {
      setDepthAnchorEl(e.currentTarget);
      setSelectedDepthSymbol(symbol);
    }
  }, [depthAnchorEl, selectedDepthSymbol]);

  const handleCloseDepth = useCallback(() => {
    setDepthAnchorEl(null);
    setSelectedDepthSymbol(null);
  }, []);

  // Load preflight calculation
  const loadPreflight = useCallback(async (ordersList?: RebalanceOrderItem[]) => {
    setIsLoadingPreflight(true);
    setPreflightError(null);
    try {
      const input = ordersList && ordersList.length > 0 ? ordersList : orders.length > 0 ? orders : actions;
      const res = await getRebalancePreflightAction(input, priceMap);
      if (res.success) {
        setPreflight(res.data);
        if (orders.length === 0) {
          onUpdateOrders(res.data.orders);
        }
      } else {
        setPreflightError(res.error);
      }
    } catch (err) {
      setPreflightError(err instanceof Error ? err.message : 'Failed to fetch preflight data');
    } finally {
      setIsLoadingPreflight(false);
    }
  }, [actions, orders, priceMap, onUpdateOrders]);

  useEffect(() => {
    loadPreflight();
  }, [loadPreflight]);

  // Order modification handlers with stock-price based tick sizes
  const updateOrderPrice = useCallback((symbol: string, newPrice: number) => {
    const tick = getTickSize(newPrice);
    const validPrice = roundToTick(newPrice, tick);

    const next = orders.map(o => o.symbol === symbol ? { ...o, price: validPrice } : o);
    onUpdateOrders(next);
    loadPreflight(next);
  }, [orders, onUpdateOrders, loadPreflight]);

  const stepOrderPrice = useCallback((symbol: string, direction: 1 | -1) => {
    const o = orders.find(x => x.symbol === symbol);
    if (!o) return;
    const nextPrice = getNextTickPrice(o.price, direction);
    updateOrderPrice(symbol, nextPrice);
  }, [orders, updateOrderPrice]);

  const resetOrderToLtp = useCallback((symbol: string) => {
    const o = orders.find(x => x.symbol === symbol);
    if (!o) return;
    updateOrderPrice(symbol, o.currentPrice);
  }, [orders, updateOrderPrice]);

  const updateOrderQuantity = useCallback((symbol: string, newQty: number) => {
    const validQty = Math.max(1, Math.round(newQty));
    const next = orders.map(o => o.symbol === symbol ? { ...o, quantity: validQty } : o);
    onUpdateOrders(next);
    loadPreflight(next);
  }, [orders, onUpdateOrders, loadPreflight]);

  const stepOrderQuantity = useCallback((symbol: string, delta: number) => {
    const o = orders.find(x => x.symbol === symbol);
    if (!o) return;
    updateOrderQuantity(symbol, o.quantity + delta);
  }, [orders, updateOrderQuantity]);

  const removeOrder = useCallback((symbol: string) => {
    const next = orders.filter(o => o.symbol !== symbol);
    onUpdateOrders(next);
    loadPreflight(next);
  }, [orders, onUpdateOrders, loadPreflight]);

  // Use only the series from preflight. Prices and quantities may have changed since the request.
  const basketOrders = useMemo(() => {
    const series = new Map(preflight?.orders.map(o => [o.symbol, o.isBE]));
    return orders.map(o => ({ ...o, isBE: series.get(o.symbol) }));
  }, [orders, preflight]);

  // Optimistic totals computed directly from current orders state
  const sellOrders = useMemo(() => basketOrders.filter(o => o.transactionType === 'SELL'), [basketOrders]);
  const buyOrders = useMemo(() => basketOrders.filter(o => o.transactionType === 'BUY'), [basketOrders]);

  // Sorted alphabetically by symbol
  const sortedSellOrders = useMemo(() => 
    [...sellOrders].sort((a, b) => a.symbol.localeCompare(b.symbol)), 
    [sellOrders]
  );
  const sortedBuyOrders = useMemo(() => 
    [...buyOrders].sort((a, b) => a.symbol.localeCompare(b.symbol)), 
    [buyOrders]
  );

  const sellChunks = useMemo(() => chunkOrders(sortedSellOrders, MAX_KITE_BASKET_ORDERS), [sortedSellOrders]);
  const buyChunks = useMemo(() => chunkOrders(sortedBuyOrders, MAX_KITE_BASKET_ORDERS), [sortedBuyOrders]);
  const seriesReady = basketOrders.every(o => o.exchange !== 'NSE' || o.isBE !== undefined);
  const kiteApiKey = seriesReady && !preflightError ? preflight?.kiteApiKey || '' : '';

  const handleBasketLaunch = useCallback((key: string, label: string, side: 'SELL' | 'BUY') => {
    setLaunchedBaskets(prev => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    if (side === 'SELL' && sortedBuyOrders.length > 0) {
      setLastLaunchedNotice(`${label} opened in a new Zerodha Kite tab. Execute Sell orders first to free margin, then open the Buy Basket.`);
    } else {
      setLastLaunchedNotice(`${label} opened in a new Zerodha Kite tab. Review and place your CNC Limit orders in Kite.`);
    }
  }, [sortedBuyOrders.length]);

  const liveTotalSell = useMemo(() => 
    sellOrders.reduce((sum, o) => sum + (o.quantity * o.price), 0), 
    [sellOrders]
  );
  const liveTotalBuy = useMemo(() => 
    buyOrders.reduce((sum, o) => sum + (o.quantity * o.price), 0), 
    [buyOrders]
  );
  const liveNetCashImpact = liveTotalSell - liveTotalBuy;

  const availableCash = preflight?.availableCash ?? 0;
  const isMarginSufficient = availableCash + liveTotalSell >= liveTotalBuy;
  const marginShortfall = Math.max(0, liveTotalBuy - (availableCash + liveTotalSell));

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, overflow: 'hidden' }}>
      
      {/* 1. TOP FINANCIAL SUMMARY RIBBON */}
      <Box sx={{ px: { xs: 2, sm: 2.5 }, pt: 1.25, pb: 0.5, flexShrink: 0 }}>
        {preflightError && (
          <Alert severity="warning" sx={{ mb: 1, py: 0.2, px: 1.5, fontSize: '0.72rem', bgcolor: 'color-mix(in srgb, var(--warning) 10%, transparent)', color: 'var(--warning-text)', border: '1px solid color-mix(in srgb, var(--warning) 20%, transparent)' }}>
            {preflightError}
          </Alert>
        )}
        {lastLaunchedNotice && (
          <Alert
            severity="success"
            role="status"
            aria-live="polite"
            onClose={() => setLastLaunchedNotice(null)}
            sx={{ mb: 1, py: 0.2, px: 1.5, fontSize: '0.72rem', bgcolor: 'color-mix(in srgb, var(--positive) 10%, transparent)', color: 'var(--positive-text)', border: '1px solid color-mix(in srgb, var(--positive-text) 20%, transparent)' }}
          >
            {lastLaunchedNotice}
          </Alert>
        )}

        <Box sx={{ 
          display: 'grid', 
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, 
          gap: 0.75,
          p: 0.6,
          bgcolor: 'color-mix(in srgb, var(--card-alt) 60%, transparent)',
          border: '1px solid var(--glass-edge)',
          borderRadius: 2,
        }}>
          {/* Sell Proceeds */}
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: liveTotalSell > 0 ? '1px solid color-mix(in srgb, var(--loss) 20%, transparent)' : '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)' }}>
            <Typography sx={{ color: liveTotalSell > 0 ? 'var(--loss)' : 'var(--muted-foreground)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Sell Proceeds
            </Typography>
            <Typography sx={{ color: 'var(--highlight)', fontSize: '0.82rem', fontWeight: 700, mt: 0.15, fontFamily: 'monospace' }}>
              +{formatCurrency(liveTotalSell)}
            </Typography>
          </Box>

          {/* Buy Outlay */}
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: '1px solid color-mix(in srgb, var(--positive-text) 20%, transparent)' }}>
            <Typography sx={{ color: 'var(--positive-text)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Buy Outlay
            </Typography>
            <Typography sx={{ color: 'var(--highlight)', fontSize: '0.82rem', fontWeight: 700, mt: 0.15, fontFamily: 'monospace' }}>
              -{formatCurrency(liveTotalBuy)}
            </Typography>
          </Box>

          {/* Net Cash Impact */}
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)' }}>
            <Typography sx={{ color: 'var(--muted-foreground)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Net Cash Impact
            </Typography>
            <Typography sx={{ color: liveNetCashImpact >= 0 ? 'var(--positive-text)' : 'var(--warning-text)', fontSize: '0.82rem', fontWeight: 700, mt: 0.15, fontFamily: 'monospace' }}>
              {liveNetCashImpact >= 0 ? '+' : ''}{formatCurrency(liveNetCashImpact)}
            </Typography>
          </Box>

          {/* Zerodha Cash */}
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography sx={{ color: 'var(--muted-foreground)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
                Zerodha Cash
              </Typography>
              <Tooltip title="Refresh margins">
                <IconButton 
                  size="small" 
                  onClick={() => loadPreflight(orders)} 
                  disabled={isLoadingPreflight}
                  sx={{ p: 0.15, color: 'var(--muted-foreground)', '&:hover': { color: 'var(--primary-text)' } }}
                >
                  {isLoadingPreflight ? <CircularProgress size={9} color="inherit" /> : <FontAwesomeIcon icon={faRotateRight} style={{ fontSize: '0.52rem' }} />}
                </IconButton>
              </Tooltip>
            </Box>
            <Typography sx={{ color: 'var(--primary-text)', fontSize: '0.82rem', fontWeight: 700, mt: 0.15, fontFamily: 'monospace' }}>
              {formatCurrency(availableCash)}
            </Typography>
          </Box>

          {/* Margin Status */}
          <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)' }}>
            <Typography sx={{ color: 'var(--muted-foreground)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
              Margin Status
            </Typography>
            <Typography sx={{ color: isMarginSufficient ? 'var(--positive-text)' : 'var(--warning-text)', fontSize: '0.8rem', fontWeight: 700, mt: 0.15 }}>
              {isMarginSufficient ? 'Sufficient' : `Shortfall: ${formatCurrency(marginShortfall)}`}
            </Typography>
          </Box>

          {/* Est. Taxes & Fees */}
          <Tooltip title={
            <Box sx={{ p: 0.5, fontSize: '0.65rem' }}>
              <div>STT: {formatCurrency(preflight?.charges.stt || 0)}</div>
              <div>Brokerage: ₹0.00 (Zerodha Delivery)</div>
              <div>Exchange Fees: {formatCurrency(preflight?.charges.exchangeTurnover || 0)}</div>
              <div>GST: {formatCurrency(preflight?.charges.gst || 0)}</div>
              <div>Stamp Duty: {formatCurrency(preflight?.charges.stampDuty || 0)}</div>
              <div>SEBI Charges: {formatCurrency(preflight?.charges.sebiCharges || 0)}</div>
            </Box>
          }>
            <Box sx={{ px: 1.2, py: 0.5, borderRadius: 1.25, bgcolor: 'color-mix(in srgb, var(--muted) 45%, transparent)', border: '1px solid color-mix(in srgb, var(--highlight) 4%, transparent)', cursor: 'pointer' }}>
              <Typography sx={{ color: 'var(--muted-foreground)', fontSize: '0.58rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <FontAwesomeIcon icon={faCoins} style={{ fontSize: '0.52rem' }} /> Est. Taxes
              </Typography>
              <Typography sx={{ color: 'var(--subtle)', fontSize: '0.82rem', fontWeight: 700, mt: 0.15, fontFamily: 'monospace' }}>
                {formatCurrency(preflight?.charges.totalCharges || 0)}
              </Typography>
            </Box>
          </Tooltip>
        </Box>
      </Box>

      {/* 2. MAIN 2-COLUMN ORDER WORKSPACE */}
      <Box sx={{ 
        flex: 1, 
        minHeight: 0, 
        px: { xs: 2, sm: 2.5 }, 
        py: 1, 
        display: 'grid', 
        gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, 
        gap: 1.5,
        overflow: 'hidden' 
      }}>
        
        {/* COLUMN 1: SELL ORDERS (Sorted A-Z) */}
        <Box sx={{ 
          borderRadius: 2, 
          border: '1px solid color-mix(in srgb, var(--loss) 20%, transparent)',
          bgcolor: 'color-mix(in srgb, var(--card-alt) 40%, transparent)',
          display: 'flex', 
          flexDirection: 'column', 
          minHeight: 0,
          height: '100%',
          overflow: 'hidden'
        }}>
          {/* Sell Header */}
          <Box sx={{ 
            px: 1.5, 
            py: 0.75, 
            bgcolor: 'color-mix(in srgb, var(--destructive) 8%, transparent)',
            borderBottom: '1px solid color-mix(in srgb, var(--loss) 15%, transparent)',
            display: 'flex', 
            alignItems: 'center', 
            gap: 1,
            flexShrink: 0
          }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--loss)' }}>
              Sell Orders
            </Typography>
            <Chip 
              label={sortedSellOrders.length} 
              size="small" 
              sx={{ 
                height: 16, 
                fontSize: '0.62rem', 
                fontWeight: 700, 
                bgcolor: 'color-mix(in srgb, var(--destructive) 15%, transparent)',
                color: 'var(--loss)',
                border: '1px solid color-mix(in srgb, var(--loss) 25%, transparent)',
              }} 
            />
          </Box>

          {/* Sell Table Scroll Area */}
          <Box sx={{ 
            flex: 1, 
            minHeight: 0, 
            overflowY: 'auto', 
            overflowX: 'auto', 
            '&::-webkit-scrollbar': { width: 5, height: 5 }, 
            '&::-webkit-scrollbar-thumb': { bgcolor: 'color-mix(in srgb, var(--highlight) 12%, transparent)', borderRadius: 2.5 },
            '&::-webkit-scrollbar-thumb:hover': { bgcolor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' }
          }}>
            {sortedSellOrders.length === 0 ? (
              <Box sx={{ height: '100%', minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3, color: 'var(--axis-secondary)' }}>
                <Typography variant="caption" sx={{ fontSize: '0.72rem' }}>No sell orders required</Typography>
              </Box>
            ) : (
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <StyledHeaderCell sx={{ width: 82 }}>Stock</StyledHeaderCell>
                    <StyledHeaderCell align="center" sx={{ width: 90 }}>Qty</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 58 }}>LTP</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 130 }}>Limit Price</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 72 }}>Value</StyledHeaderCell>
                    <StyledHeaderCell align="center" sx={{ width: 55 }}>Actions</StyledHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sortedSellOrders.map((o) => (
                    <OrderRow
                      key={o.symbol}
                      order={o}
                      isSell={true}
                      isDepthOpen={selectedDepthSymbol === o.symbol && Boolean(depthAnchorEl)}
                      onOpenDepth={handleOpenDepth}
                      onStepQuantity={stepOrderQuantity}
                      onUpdateQuantity={updateOrderQuantity}
                      onStepPrice={stepOrderPrice}
                      onUpdatePrice={updateOrderPrice}
                      onResetToLtp={resetOrderToLtp}
                      onRemoveOrder={removeOrder}
                    />
                  ))}
                </TableBody>
              </Table>
            )}
          </Box>
        </Box>

        {/* COLUMN 2: BUY ORDERS (Sorted A-Z) */}
        <Box sx={{ 
          borderRadius: 2, 
          border: '1px solid color-mix(in srgb, var(--positive-text) 20%, transparent)',
          bgcolor: 'color-mix(in srgb, var(--card-alt) 40%, transparent)',
          display: 'flex', 
          flexDirection: 'column', 
          minHeight: 0,
          height: '100%',
          overflow: 'hidden'
        }}>
          {/* Buy Header */}
          <Box sx={{ 
            px: 1.5, 
            py: 0.75, 
            bgcolor: 'color-mix(in srgb, var(--positive) 8%, transparent)',
            borderBottom: '1px solid color-mix(in srgb, var(--positive-text) 15%, transparent)',
            display: 'flex', 
            alignItems: 'center', 
            gap: 1,
            flexShrink: 0
          }}>
            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--positive-text)' }}>
              Buy Orders
            </Typography>
            <Chip 
              label={sortedBuyOrders.length} 
              size="small" 
              sx={{ 
                height: 16, 
                fontSize: '0.62rem', 
                fontWeight: 700, 
                bgcolor: 'color-mix(in srgb, var(--positive) 15%, transparent)',
                color: 'var(--positive-text)',
                border: '1px solid color-mix(in srgb, var(--positive-text) 25%, transparent)',
              }} 
            />
          </Box>

          {/* Buy Table Scroll Area */}
          <Box sx={{ 
            flex: 1, 
            minHeight: 0, 
            overflowY: 'auto', 
            overflowX: 'auto', 
            '&::-webkit-scrollbar': { width: 5, height: 5 }, 
            '&::-webkit-scrollbar-thumb': { bgcolor: 'color-mix(in srgb, var(--highlight) 12%, transparent)', borderRadius: 2.5 },
            '&::-webkit-scrollbar-thumb:hover': { bgcolor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' }
          }}>
            {sortedBuyOrders.length === 0 ? (
              <Box sx={{ height: '100%', minHeight: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3, color: 'var(--axis-secondary)' }}>
                <Typography variant="caption" sx={{ fontSize: '0.72rem' }}>No buy orders required</Typography>
              </Box>
            ) : (
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <StyledHeaderCell sx={{ width: 82 }}>Stock</StyledHeaderCell>
                    <StyledHeaderCell align="center" sx={{ width: 90 }}>Qty</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 58 }}>LTP</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 130 }}>Limit Price</StyledHeaderCell>
                    <StyledHeaderCell align="right" sx={{ width: 72 }}>Value</StyledHeaderCell>
                    <StyledHeaderCell align="center" sx={{ width: 55 }}>Actions</StyledHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sortedBuyOrders.map((o) => (
                    <OrderRow
                      key={o.symbol}
                      order={o}
                      isSell={false}
                      isDepthOpen={selectedDepthSymbol === o.symbol && Boolean(depthAnchorEl)}
                      onOpenDepth={handleOpenDepth}
                      onStepQuantity={stepOrderQuantity}
                      onUpdateQuantity={updateOrderQuantity}
                      onStepPrice={stepOrderPrice}
                      onUpdatePrice={updateOrderPrice}
                      onResetToLtp={resetOrderToLtp}
                      onRemoveOrder={removeOrder}
                    />
                  ))}
                </TableBody>
              </Table>
            )}
          </Box>
        </Box>

      </Box>

      {/* 3. MARKET DEPTH POPOVER OVERLAY */}
      <Popover
        open={Boolean(depthAnchorEl && selectedDepthSymbol)}
        anchorEl={depthAnchorEl}
        onClose={handleCloseDepth}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right',
        }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.5,
              bgcolor: 'transparent',
              boxShadow: 'none',
              border: 'none',
              backgroundImage: 'none',
              overflow: 'visible',
            }
          }
        }}
      >
        {selectedDepthSymbol && (
          <MarketDepthPanel
            symbol={selectedDepthSymbol}
            onClose={handleCloseDepth}
            onSelectPrice={(price) => {
              updateOrderPrice(selectedDepthSymbol, price);
              handleCloseDepth();
            }}
          />
        )}
      </Popover>

      {/* 4. FOOTER NAVIGATION BAR */}
      <Box sx={{ 
        px: { xs: 2, sm: 2.5 }, 
        py: 0.8, 
        borderTop: '1px solid var(--glass-edge)',
        bgcolor: 'color-mix(in srgb, var(--card-alt) 70%, transparent)',
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 1.5,
        flexShrink: 0
      }}>
        <Button
          type="button"
          variant="outlined"
          size="small"
          onClick={onBackToPlan}
          startIcon={<FontAwesomeIcon icon={faArrowLeft} size="xs" />}
          sx={{
            textTransform: 'none',
            height: 30,
            fontSize: '0.72rem',
            borderColor: 'var(--input)',
            color: 'var(--subtle)',
            borderRadius: 1.25,
            '&:hover': { borderColor: 'color-mix(in srgb, var(--highlight) 30%, transparent)', bgcolor: 'var(--glass-fill)' }
          }}
        >
          Back to Plan
        </Button>

        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
          {(sellChunks.length > 1 || buyChunks.length > 1) && (
            <Typography variant="caption" sx={{ color: 'var(--muted-foreground)', fontSize: '0.68rem', mr: 0.5 }}>
              Split into batches of {MAX_KITE_BASKET_ORDERS} (Zerodha basket limit)
            </Typography>
          )}
          {sellChunks.map((chunk, idx) => (
            <KiteBasketButton
              key={`sell-${idx}`}
              side="SELL"
              chunk={chunk}
              chunkIndex={idx}
              totalChunks={sellChunks.length}
              kiteApiKey={kiteApiKey}
              isLaunched={launchedBaskets.has(`SELL-${idx}`)}
              onLaunch={handleBasketLaunch}
            />
          ))}
          {buyChunks.map((chunk, idx) => (
            <KiteBasketButton
              key={`buy-${idx}`}
              side="BUY"
              chunk={chunk}
              chunkIndex={idx}
              totalChunks={buyChunks.length}
              kiteApiKey={kiteApiKey}
              isLaunched={launchedBaskets.has(`BUY-${idx}`)}
              onLaunch={handleBasketLaunch}
            />
          ))}
        </Box>
      </Box>
    </Box>
  );
}
