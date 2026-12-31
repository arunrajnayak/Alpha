'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { useLiveData } from '@/context/LiveDataContext';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';

// Keep the virtualized table and its loading rows on the same column grid.
export const tradeTableClass = 'w-full table-fixed min-w-[440px] has-[>thead>tr>th:nth-child(8)]:min-w-[820px]';

type Mode = 'default' | 'daily';

export function tradeHeader(privacyMode: boolean, viewMode: Mode) {
  return (
    <TableRow>
         <TableCell width={44} />
         <TableCell width={viewMode === 'daily' ? '30%' : privacyMode ? '25%' : '15%'}>Date</TableCell>
         {viewMode === 'default' ? (
             <>
                 <TableCell>Symbol</TableCell>
                 <TableCell width={privacyMode ? '16%' : '10%'} align="center">Type</TableCell>
                 {!privacyMode && <TableCell width="11%" align="right">Total Qty</TableCell>}
                 <TableCell width={privacyMode ? '22%' : '13%'} align="right">Avg Price</TableCell>
                 {!privacyMode && <TableCell width="16%" align="right">Total Amount</TableCell>}
                 {!privacyMode && <TableCell width={116} align="center">Actions</TableCell>}
             </>
         ) : (
             <>
                 <TableCell align="center">Transactions</TableCell>
                 {!privacyMode && <TableCell align="right">Net Cashflow</TableCell>}
             </>
         )}
    </TableRow>
  );
}

export function TradesPending({ viewMode = 'default' }: { viewMode?: Mode }) {
  const { privacyMode } = useLiveData();
  return <PendingTable tableClassName={`alpha-table ${tradeTableClass}`} className="min-h-0 flex-1" header={tradeHeader(privacyMode, viewMode)} />;
}
