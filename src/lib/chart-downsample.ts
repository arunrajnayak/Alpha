/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling for time-series charts.
 * Preserves first/last points and visual peaks/troughs while capping SVG node count.
 */
export function downsampleLTTB<T>(
  data: T[],
  threshold: number,
  getY: (point: T) => number | null | undefined
): T[] {
  const n = data.length;
  if (threshold >= n || threshold <= 2 || n <= 2) {
    return data;
  }

  const sampled: T[] = new Array(threshold);
  sampled[0] = data[0];
  sampled[threshold - 1] = data[n - 1];

  const bucketSize = (n - 2) / (threshold - 2);
  let a = 0;

  for (let i = 0; i < threshold - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgRangeEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);

    let avgX = 0;
    let avgY = 0;
    let avgCount = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      const yVal = getY(data[j]);
      if (yVal != null && Number.isFinite(yVal)) {
        avgX += j;
        avgY += yVal;
        avgCount++;
      }
    }
    if (avgCount > 0) {
      avgX /= avgCount;
      avgY /= avgCount;
    } else {
      avgX = (avgRangeStart + avgRangeEnd) / 2;
      avgY = 0;
    }

    const rangeOffs = Math.floor(i * bucketSize) + 1;
    const rangeTo = Math.min(Math.floor((i + 1) * bucketSize) + 1, n - 1);

    const pointAX = a;
    const rawAY = getY(data[a]);
    const pointAY = rawAY != null && Number.isFinite(rawAY) ? rawAY : 0;

    let maxArea = -1;
    let nextA = rangeOffs;

    for (let j = rangeOffs; j < rangeTo; j++) {
      const rawBY = getY(data[j]);
      const pointBY = rawBY != null && Number.isFinite(rawBY) ? rawBY : pointAY;
      const area = Math.abs(
        (pointAX - avgX) * (pointBY - pointAY) - (pointAX - j) * (avgY - pointAY)
      );
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }

    sampled[i + 1] = data[nextA];
    a = nextA;
  }

  return sampled;
}
