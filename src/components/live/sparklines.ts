export async function loadSparklines(symbols: string, signal: AbortSignal): Promise<Record<string, number[]>> {
  const response = await fetch(`/api/live/sparklines?symbols=${encodeURIComponent(symbols)}`, { signal });
  if (!response.ok) throw new Error('Could not load intraday sparklines');
  return (await response.json()).sparklines ?? {};
}
