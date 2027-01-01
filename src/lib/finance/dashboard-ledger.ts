import 'server-only';
import { cache } from 'react';
import { prisma } from '../db';

// Share the same ordered rows across the summary and streamed contributors
// during a server render. Each calculation retains its own corporate-action rules.
export const getDashboardLedger = cache(async () => {
  const [transactions, symbolMappings] = await Promise.all([
    prisma.transaction.findMany({
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      select: {
        date: true, symbol: true, type: true, quantity: true, price: true,
        splitRatio: true, newSymbol: true,
      },
    }),
    prisma.symbolMapping.findMany({ select: { oldSymbol: true, newSymbol: true } }),
  ]);
  return { transactions, symbolMappings };
});

export type DashboardLedger = Awaited<ReturnType<typeof getDashboardLedger>>;
