export async function validateSymbols(symbols: string[]) {
  return symbols.map((symbol) => ({ symbol, isValid: true, currentPrice: 123 }));
}
export async function getDatabaseData(model: string, page: number, size: number, search: string) {
  await new Promise((resolve) => setTimeout(resolve, search === 'slow' ? 1000 : 25));
  if (search === 'fail') throw new Error('Offline');
  return { total: 220, data: [{ id: page, symbol: [model, page, size, search || 'all'].join('/'), note: '=2+2' }] };
}
