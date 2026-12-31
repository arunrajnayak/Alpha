'use client';

import { PendingTable } from '@/components/ui/PendingTable';
import { useLiveData } from '@/context/LiveDataContext';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';

type Mode = 'default' | 'daily';

export function tradeHeader(privacyMode: boolean, viewMode: Mode) {
  return (
    <TableRow>
         <TableCell width={44} />
         <TableCell width={viewMode === 'default' ? '15%' : '30%'}>Date</TableCell>
         {viewMode === 'default' ? (
             <>
                 <TableCell>Symbol</TableCell>
                 <TableCell width="10%" align="center">Type</TableCell>
                 {!privacyMode && <TableCell width="11%" align="right">Total Qty</TableCell>}
                 <TableCell width="13%" align="right">Avg Price</TableCell>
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
  return <PendingTable className="min-h-0 flex-1" header={tradeHeader(privacyMode, viewMode)} />;
}
