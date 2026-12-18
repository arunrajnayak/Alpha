export interface SquarifyInput<T> {
  id: string;
  value: number;
  data: T;
}

export interface SquarifyRect<T> {
  id: string;
  value: number;
  data: T;
  /** Percentage coordinates [0..100] relative to container */
  x: number;
  y: number;
  width: number;
  height: number;
}

function worstAspectRatio(rowAreas: number[], rowSum: number, sideLength: number): number {
  if (rowAreas.length === 0 || rowSum <= 0 || sideLength <= 0) return Infinity;
  const sideSq = sideLength * sideLength;
  const sumSq = rowSum * rowSum;
  let maxVal = 0;
  let minVal = Infinity;
  for (let i = 0; i < rowAreas.length; i++) {
    const a = rowAreas[i];
    if (a > maxVal) maxVal = a;
    if (a < minVal) minVal = a;
  }
  return Math.max((sideSq * maxVal) / sumSq, sumSq / (sideSq * minVal));
}

/**
 * Computes responsive percentage-based rectangles [0..100] using the
 * Bruls-Huizing-van Wijk squarified treemap algorithm.
 * Pass `aspectRatio` (width / height of container) so tiles remain well-proportioned.
 */
export function computeSquarifiedTreemap<T>(
  items: SquarifyInput<T>[],
  aspectRatio: number = 2.4
): SquarifyRect<T>[] {
  const valid = items
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  if (valid.length === 0) return [];

  const layoutW = Math.max(0.25, aspectRatio) * 100;
  const layoutH = 100;
  const totalArea = layoutW * layoutH;
  const totalValue = valid.reduce((sum, item) => sum + item.value, 0);
  if (totalValue <= 0) return [];

  const scale = totalArea / totalValue;
  const areas = valid.map((item) => Math.max(item.value * scale, 1e-6));

  const rects: SquarifyRect<T>[] = [];
  let rx = 0;
  let ry = 0;
  let rw = layoutW;
  let rh = layoutH;

  let idx = 0;
  while (idx < valid.length) {
    const shortSide = Math.min(rw, rh);
    const horizontal = rw >= rh; // Lay out a vertical strip along left edge when wider than tall

    const rowIndices: number[] = [idx];
    const rowAreas: number[] = [areas[idx]];
    let rowSum = areas[idx];
    idx++;

    while (idx < valid.length) {
      const nextArea = areas[idx];
      const currentWorst = worstAspectRatio(rowAreas, rowSum, shortSide);
      const nextWorst = worstAspectRatio([...rowAreas, nextArea], rowSum + nextArea, shortSide);
      if (nextWorst <= currentWorst) {
        rowIndices.push(idx);
        rowAreas.push(nextArea);
        rowSum += nextArea;
        idx++;
      } else {
        break;
      }
    }

    // Place the finalized row along the shorter side
    if (horizontal) {
      const stripW = rowSum / rh;
      let curY = ry;
      for (let i = 0; i < rowIndices.length; i++) {
        const itemIdx = rowIndices[i];
        const tileH = rowAreas[i] / stripW;
        rects.push({
          id: valid[itemIdx].id,
          value: valid[itemIdx].value,
          data: valid[itemIdx].data,
          x: (rx / layoutW) * 100,
          y: (curY / layoutH) * 100,
          width: (stripW / layoutW) * 100,
          height: (tileH / layoutH) * 100,
        });
        curY += tileH;
      }
      rx += stripW;
      rw = Math.max(0, rw - stripW);
    } else {
      const stripH = rowSum / rw;
      let curX = rx;
      for (let i = 0; i < rowIndices.length; i++) {
        const itemIdx = rowIndices[i];
        const tileW = rowAreas[i] / stripH;
        rects.push({
          id: valid[itemIdx].id,
          value: valid[itemIdx].value,
          data: valid[itemIdx].data,
          x: (curX / layoutW) * 100,
          y: (ry / layoutH) * 100,
          width: (tileW / layoutW) * 100,
          height: (stripH / layoutH) * 100,
        });
        curX += tileW;
      }
      ry += stripH;
      rh = Math.max(0, rh - stripH);
    }
  }

  return rects;
}
