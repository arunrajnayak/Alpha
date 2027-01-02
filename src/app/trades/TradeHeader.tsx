'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { useLiveData } from '@/context/LiveDataContext';

// Keep the virtualized table and its loading rows on the same column grid.
export const tradeToolbar = 'page-toolbar shrink-0 max-sm:flex-col max-sm:items-stretch! max-md:gap-1!';
export const tradeTools = 'flex min-w-0 flex-1 items-center max-sm:flex-wrap max-sm:justify-between sm:justify-end gap-1 md:gap-2.5';
export const tradeTableClass = 'compact-rows w-full table-fixed min-w-[440px] has-[>thead>tr>th:nth-child(8)]:min-w-[820px]';

type Mode = 'default' | 'daily';

export function tradeHeader(privacyMode: boolean, viewMode: Mode) {
  return (
    <tr>
      <th scope="col" className="w-[44px] px-0 text-center" />
      <th scope="col" className={viewMode === 'daily' ? 'w-[30%]' : privacyMode ? 'w-[25%]' : 'w-[15%]'}>
        Date
      </th>
      {viewMode === 'default' ? (
        <>
          <th scope="col">Symbol</th>
          <th scope="col" className={`${privacyMode ? 'w-[16%]' : 'w-[10%]'} text-center`}>
            Type
          </th>
          {!privacyMode && (
            <th scope="col" className="w-[11%] text-right">
              Total Qty
            </th>
          )}
          <th scope="col" className={`${privacyMode ? 'w-[22%]' : 'w-[13%]'} text-right`}>
            Avg Price
          </th>
          {!privacyMode && (
            <th scope="col" className="w-[16%] text-right">
              Total Amount
            </th>
          )}
          {!privacyMode && (
            <th scope="col" className="w-[116px] text-center">
              Actions
            </th>
          )}
        </>
      ) : (
        <>
          <th scope="col" className="text-center">
            Transactions
          </th>
          {!privacyMode && (
            <th scope="col" className="text-right">
              Net Cashflow
            </th>
          )}
        </>
      )}
    </tr>
  );
}

export function TradesPending({ viewMode = 'default' }: { viewMode?: Mode }) {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName={`alpha-table ${tradeTableClass}`} className="min-h-0 flex-1" header={tradeHeader(privacyMode, viewMode)} />;
}
