/**
 * Web Worker for running backtest off the main thread.
 * Receives: { stockData, indexCandles, params }
 * Posts progress: { type: "progress", value: number }
 * Posts result: { type: "result", data: BacktestResult }
 * Posts error: { type: "error", message: string }
 */

import { runBacktest } from "./backtest.js";

self.onmessage = function (e) {
  const { stockData, indexCandles, params } = e.data;
  try {
    const result = runBacktest(stockData, indexCandles, params, (progress) => {
      self.postMessage({ type: "progress", value: progress });
    });
    self.postMessage({ type: "result", data: result });
  } catch (err) {
    self.postMessage({ type: "error", message: err.message });
  }
};
