// Snapshot returns are ratios (0.01 = 1%). Live changes already use percentage points.
const integer = { maximumFractionDigits: 0 };
const inr = { ...integer, style: 'currency' as const, currency: 'INR' };
const points = { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false };
export const financialFormats = {
    count: integer,
    equity: inr,
    pnl: { ...inr, signDisplay: 'always' },
    index: integer,
    price: { ...inr, minimumFractionDigits: 2, maximumFractionDigits: 2 },
    ratio: { ...points, style: 'percent' },
    percent: { ...points, signDisplay: 'exceptZero' },
    change: points,
} satisfies Record<string, Intl.NumberFormatOptions>;

const ratio = new Intl.NumberFormat('en-IN', financialFormats.ratio);

export function formatReturn(value: number | null | undefined) {
    return value != null && Number.isFinite(value) ? ratio.format(value) : '—';
}
