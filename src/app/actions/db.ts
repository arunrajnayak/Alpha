'use server';

import { requireOwner } from '@/lib/owner';
import { prisma } from '@/lib/db';

export async function getDatabaseModels() {
  await requireOwner();
  // Hardcoded list of models we want to expose
  // In a real scenario, we might want to introspect, but for now this is safer
  return [
    'Transaction',
    'ImportBatch',
    'StockHistory',
    'IndexHistory',
    'DailyPortfolioSnapshot',
    'WeeklyPortfolioSnapshot',
    'MonthlyPortfolioSnapshot',
    'SymbolMapping',
    'Job',
    'AppConfig',
  ].sort();
}

export async function getDatabaseData(model: string, page: number = 1, pageSize: number = 50, search: string = '') {
  if (!(await getDatabaseModels()).includes(model) || !Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error('Invalid table or page');
  try {
    const skip = (page - 1) * pageSize;
    
     
    const delegate = (prisma as any)[model];

    if (!delegate) {
      throw new Error(`Model ${model} not found`);
    }

     
    const where: any = {};
    if (model === "AppConfig") where.NOT = { key: { startsWith: "access." } };
    if (search) {
      // Basic search logic depending on model fields
      if (model === 'Transaction') {
        where['OR'] = [
            { symbol: { contains: search } },
            { description: { contains: search } },
            { orderId: { contains: search } },
        ];
      } else if (['StockHistory', 'IndexHistory'].includes(model)) {
         where['symbol'] = { contains: search };
      } else if (model === 'ImportBatch') {
         where['filename'] = { contains: search };
      } else if (model === 'SymbolMapping') {
         where['OR'] = [
             { oldSymbol: { contains: search } },
             { newSymbol: { contains: search } },
         ];
      } else if (model === 'AppConfig') {
         where['OR'] = [
             { key: { contains: search } },
             { value: { contains: search } },
         ];
      } else if (model === 'Job') {
          where['OR'] = [
              { id: { contains: search } },
              { type: { contains: search } },
          ];
      }
      // Snapshots usually don't have text fields to search easily, maybe date? date is strict equal usually.
    }

    const [data, total] = await Promise.all([
      delegate.findMany({
        skip,
        take: pageSize,
        where,
        orderBy: model === 'IndexHistory' ? [{ date: 'desc' }, { symbol: 'asc' }]
          : model === 'AppConfig' ? { key: 'asc' } : { id: 'desc' },
      }),
      delegate.count({ where }),
    ]);

    // Serialize dates and complex objects
    const serializedData = JSON.parse(JSON.stringify(data));

    return {
      data: serializedData,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  } catch (error) {
    console.error(`Error fetching data for ${model}:`, error);
    throw new Error('Failed to fetch data');
  }
}
