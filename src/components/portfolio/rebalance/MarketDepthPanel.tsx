'use client';

import { useState, useEffect, useCallback } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRotateRight, faXmark } from '@fortawesome/free-solid-svg-icons';
import { formatCurrency, formatNumber } from '@/lib/format';
import { getStockMarketDepthAction, StockMarketDepthData } from '@/app/actions/stocks';

interface MarketDepthPanelProps {
  symbol: string;
  onSelectPrice?: (price: number) => void;
  onClose?: () => void;
}

function formatDepthQty(qty: number): string {
  if (!qty || qty <= 0) return '-';
  if (qty >= 10000000) {
    return `${Number((qty / 10000000).toFixed(2))}Cr`;
  }
  if (qty >= 100000) {
    return `${Number((qty / 100000).toFixed(2))}L`;
  }
  if (qty >= 10000) {
    return `${Number((qty / 1000).toFixed(1))}k`;
  }
  return formatNumber(qty);
}

export default function MarketDepthPanel({ symbol, onSelectPrice, onClose }: MarketDepthPanelProps) {
  const [data, setData] = useState<StockMarketDepthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDepth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getStockMarketDepthAction(symbol);
      if (res.success) {
        setData(res.data);
      } else {
        setError(res.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load market depth');
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    fetchDepth();
  }, [fetchDepth]);

  const totalBuy = data?.totalBuyQuantity ?? 0;
  const totalSell = data?.totalSellQuantity ?? 0;

  return (
    <Box sx={{ 
      p: 2, 
      bgcolor: 'var(--card-alt)',
      border: '1px solid color-mix(in srgb, var(--highlight) 12%, transparent)',
      borderRadius: 2, 
      display: 'flex', 
      flexDirection: 'column', 
      gap: 1.5,
      width: { xs: '92vw', sm: 530 },
      maxWidth: 550,
      boxShadow: '0 20px 25px -5px color-mix(in srgb, var(--overlay) 60%, transparent), 0 8px 10px -6px color-mix(in srgb, var(--overlay) 60%, transparent)',
    }}>
      {/* Header bar */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--foreground)', letterSpacing: '0.02em' }}>
            {data?.symbol || symbol}
          </Typography>
          {data && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: data.netChange >= 0 ? 'var(--positive-text)' : 'var(--loss)' }}>
                ₹{formatNumber(data.lastPrice, 2)}
              </Typography>
              <Typography sx={{ fontSize: '0.7rem', color: data.netChange >= 0 ? 'var(--positive-text)' : 'var(--loss)' }}>
                ({data.netChange >= 0 ? '+' : ''}{formatNumber(data.netChange, 2)})
              </Typography>
            </Box>
          )}
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Tooltip title="Refresh depth">
            <IconButton 
              size="small" 
              onClick={fetchDepth} 
              disabled={loading} 
              sx={{ color: 'var(--muted-foreground)', p: 0.5, '&:hover': { color: 'var(--highlight)' } }}
            >
              {loading ? <CircularProgress size={12} color="inherit" /> : <FontAwesomeIcon icon={faRotateRight} size="xs" />}
            </IconButton>
          </Tooltip>
          {onClose && (
            <Tooltip title="Close">
              <IconButton
                size="small"
                onClick={onClose}
                sx={{ color: 'var(--muted-foreground)', p: 0.5, '&:hover': { color: 'var(--loss)' } }}
              >
                <FontAwesomeIcon icon={faXmark} size="sm" />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>

      {/* Body States */}
      {loading && !data ? (
        <Box sx={{ 
          py: 6, 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          justifyContent: 'center', 
          gap: 1.5,
          minHeight: 180,
        }}>
          <CircularProgress size={24} sx={{ color: 'var(--primary-text)' }} />
          <Typography variant="body2" sx={{ color: 'var(--axis)', fontSize: '0.8rem' }}>
            Loading 5-level market depth...
          </Typography>
        </Box>
      ) : error && !data ? (
        <Box sx={{ 
          p: 2.5, 
          bgcolor: 'color-mix(in srgb, var(--destructive) 6%, transparent)',
          border: '1px solid color-mix(in srgb, var(--destructive) 25%, transparent)',
          borderRadius: 1.5,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 1.5,
          minHeight: 180,
        }}>
          <Typography sx={{ color: 'var(--loss)', fontWeight: 600, fontSize: '0.85rem' }}>
            Market Depth Unavailable
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--subtle)', maxWidth: 360, lineHeight: 1.4 }}>
            {error}
          </Typography>
          <Button 
            variant="outlined" 
            size="small" 
            onClick={fetchDepth}
            disabled={loading}
            startIcon={loading ? <CircularProgress size={12} color="inherit" /> : <FontAwesomeIcon icon={faRotateRight} size="xs" />}
            sx={{ 
              borderColor: 'color-mix(in srgb, var(--destructive) 40%, transparent)',
              color: 'var(--loss)',
              fontSize: '0.75rem',
              textTransform: 'none',
              py: 0.4,
              px: 1.5,
              mt: 0.5,
              '&:hover': {
                borderColor: 'var(--loss)',
                bgcolor: 'color-mix(in srgb, var(--destructive) 10%, transparent)',
              }
            }}
          >
            {loading ? 'Retrying...' : 'Retry'}
          </Button>
        </Box>
      ) : data ? (
        <>
          {error && (
            <Box sx={{ px: 1.5, py: 0.75, bgcolor: 'color-mix(in srgb, var(--destructive) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--destructive) 25%, transparent)', borderRadius: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography sx={{ color: 'var(--loss)', fontSize: '0.75rem' }}>Failed to refresh: {error}</Typography>
              <IconButton size="small" onClick={fetchDepth} sx={{ color: 'var(--loss)', p: 0.25 }}>
                <FontAwesomeIcon icon={faRotateRight} size="xs" />
              </IconButton>
            </Box>
          )}

          {/* 5-Level Table: Bids (left) and Asks (right) */}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
        {/* BUY BIDS */}
        <Box sx={{ border: '1px solid color-mix(in srgb, var(--positive-text) 15%, transparent)', borderRadius: 1.5, overflow: 'hidden', bgcolor: 'color-mix(in srgb, var(--positive) 2%, transparent)' }}>
          <Box sx={{ px: 1.5, py: 0.6, bgcolor: 'color-mix(in srgb, var(--positive) 8%, transparent)', display: 'grid', gridTemplateColumns: '32px 1fr 1fr', columnGap: 1, borderBottom: '1px solid color-mix(in srgb, var(--positive-text) 15%, transparent)' }}>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--positive-text)' }}>Orders</Typography>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--positive-text)', textAlign: 'right' }}>Qty</Typography>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--positive-text)', textAlign: 'right' }}>Bid (₹)</Typography>
          </Box>
          {data.depth.buy.map((b, idx) => (
            <Box 
              key={`buy-${idx}`} 
              onClick={() => b.price > 0 && onSelectPrice?.(b.price)}
              sx={{ 
                px: 1.5, 
                py: 0.45, 
                display: 'grid', 
                gridTemplateColumns: '32px 1fr 1fr', 
                columnGap: 1,
                borderBottom: idx < 4 ? '1px solid color-mix(in srgb, var(--highlight) 3%, transparent)' : 'none',
                cursor: b.price > 0 ? 'pointer' : 'default',
                transition: 'background-color 0.15s',
                '&:hover': b.price > 0 ? { bgcolor: 'color-mix(in srgb, var(--positive-text) 12%, transparent)' } : {}
              }}
            >
              <Typography sx={{ fontSize: '0.68rem', color: 'var(--muted-foreground)', fontFamily: 'monospace' }}>
                {b.orders > 0 ? b.orders : '-'}
              </Typography>
              <Tooltip title={b.quantity > 0 ? formatNumber(b.quantity) : ''} enterDelay={300}>
                <Typography sx={{ fontSize: '0.68rem', color: 'var(--foreground)', fontFamily: 'monospace', textAlign: 'right' }}>
                  {formatDepthQty(b.quantity)}
                </Typography>
              </Tooltip>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--positive-text)', fontFamily: 'monospace', textAlign: 'right' }}>
                {b.price > 0 ? formatNumber(b.price, 2) : '-'}
              </Typography>
            </Box>
          ))}
          <Box sx={{ px: 1.5, py: 0.6, bgcolor: 'color-mix(in srgb, var(--positive) 5%, transparent)', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid color-mix(in srgb, var(--positive-text) 15%, transparent)' }}>
            <Typography sx={{ fontSize: '0.65rem', color: 'var(--muted-foreground)' }}>Total Buy Qty</Typography>
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--positive-text)', fontFamily: 'monospace' }}>
              {formatNumber(totalBuy)}
            </Typography>
          </Box>
        </Box>

        {/* SELL ASKS */}
        <Box sx={{ border: '1px solid color-mix(in srgb, var(--loss) 15%, transparent)', borderRadius: 1.5, overflow: 'hidden', bgcolor: 'color-mix(in srgb, var(--destructive) 2%, transparent)' }}>
          <Box sx={{ px: 1.5, py: 0.6, bgcolor: 'color-mix(in srgb, var(--destructive) 8%, transparent)', display: 'grid', gridTemplateColumns: '1fr 1fr 32px', columnGap: 1, borderBottom: '1px solid color-mix(in srgb, var(--loss) 15%, transparent)' }}>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--loss)' }}>Ask (₹)</Typography>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--loss)', textAlign: 'right' }}>Qty</Typography>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--loss)', textAlign: 'right' }}>Orders</Typography>
          </Box>
          {data.depth.sell.map((s, idx) => (
            <Box 
              key={`sell-${idx}`} 
              onClick={() => s.price > 0 && onSelectPrice?.(s.price)}
              sx={{ 
                px: 1.5, 
                py: 0.45, 
                display: 'grid', 
                gridTemplateColumns: '1fr 1fr 32px', 
                columnGap: 1,
                borderBottom: idx < 4 ? '1px solid color-mix(in srgb, var(--highlight) 3%, transparent)' : 'none',
                cursor: s.price > 0 ? 'pointer' : 'default',
                transition: 'background-color 0.15s',
                '&:hover': s.price > 0 ? { bgcolor: 'color-mix(in srgb, var(--loss) 12%, transparent)' } : {}
              }}
            >
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--loss)', fontFamily: 'monospace' }}>
                {s.price > 0 ? formatNumber(s.price, 2) : '-'}
              </Typography>
              <Tooltip title={s.quantity > 0 ? formatNumber(s.quantity) : ''} enterDelay={300}>
                <Typography sx={{ fontSize: '0.68rem', color: 'var(--foreground)', fontFamily: 'monospace', textAlign: 'right' }}>
                  {formatDepthQty(s.quantity)}
                </Typography>
              </Tooltip>
              <Typography sx={{ fontSize: '0.68rem', color: 'var(--muted-foreground)', fontFamily: 'monospace', textAlign: 'right' }}>
                {s.orders > 0 ? s.orders : '-'}
              </Typography>
            </Box>
          ))}
          <Box sx={{ px: 1.5, py: 0.6, bgcolor: 'color-mix(in srgb, var(--destructive) 5%, transparent)', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid color-mix(in srgb, var(--loss) 15%, transparent)' }}>
            <Typography sx={{ fontSize: '0.65rem', color: 'var(--muted-foreground)' }}>Total Sell Qty</Typography>
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--loss)', fontFamily: 'monospace' }}>
              {formatNumber(totalSell)}
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Additional Stats: Circuit Limits, Avg Price, Volume */}
      <Box sx={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(4, 1fr)', 
        columnGap: 1, 
        pt: 1, 
        borderTop: '1px solid var(--border-subtle)'
      }}>
        <Box>
          <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.65rem' }}>Lower Circuit</Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--loss)', fontFamily: 'monospace' }}>
            {data.lowerCircuitLimit > 0 ? formatCurrency(data.lowerCircuitLimit) : 'N/A'}
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.65rem' }}>Upper Circuit</Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--positive-text)', fontFamily: 'monospace' }}>
            {data.upperCircuitLimit > 0 ? formatCurrency(data.upperCircuitLimit) : 'N/A'}
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.65rem' }}>Avg Price</Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--subtle)', fontFamily: 'monospace' }}>
            {data.averagePrice > 0 ? formatCurrency(data.averagePrice) : 'N/A'}
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" sx={{ color: 'var(--axis-secondary)', fontSize: '0.65rem' }}>Volume</Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--subtle)', fontFamily: 'monospace' }}>
            {formatNumber(data.volume)}
          </Typography>
        </Box>
      </Box>
        </>
      ) : null}
    </Box>
  );
}
