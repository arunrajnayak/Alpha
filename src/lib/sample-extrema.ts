// Keep shared dates for comparison tooltips, including each series' extrema.
// The caller retains the full input for calculations and narrower date ranges.
export function sampleExtrema<K extends string, T extends Record<K, number | null>>(
  rows: T[], keys: readonly K[], width: number,
): T[] {
  const limit = Math.max(120, Math.floor(width / 2));
  if (rows.length <= limit || !keys.length) return rows;
  const stride = Math.ceil((rows.length - 2) / Math.max(1, Math.floor((limit - 2) / (2 * keys.length))));
  const result = [rows[0]];
  for (let start = 1; start < rows.length - 1; start += stride) {
    const end = Math.min(start + stride, rows.length - 1);
    const selected = new Set<number>();
    for (const key of keys) {
      let min = Infinity, max = -Infinity;
      let low = -1, high = -1;
      for (let i = start; i < end; i++) {
        const value = rows[i][key];
        if (value == null) continue;
        if (value < min) { min = value; low = i; }
        if (value >= max) { max = value; high = i; }
      }
      if (low >= 0) selected.add(low);
      if (high >= 0) selected.add(high);
    }
    for (const i of Array.from(selected).sort((a, b) => a - b)) result.push(rows[i]);
  }
  result.push(rows[rows.length - 1]);
  return result;
}
