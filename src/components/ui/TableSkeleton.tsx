import { Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import Skeleton from './Skeleton';

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  className?: string; // For the outer container
  showHeader?: boolean;
}

export default function TableSkeleton({
  rows = 10,
  cols = 5,
  className = "",
  showHeader = true
}: TableSkeletonProps) {
  return (
    <TableContainer 
      component={Paper} 
      className={`glass-card ${className}`} 
      sx={{ 
        backgroundColor: 'transparent', 
        backgroundImage: 'none', 
        boxShadow: 'none' 
      }}
    >
      <Table sx={{ minWidth: 650 }}>
        {showHeader && (
          <TableHead sx={{ background: 'linear-gradient(to right, color-mix(in srgb, var(--primary) 10%, transparent), color-mix(in srgb, var(--accent-indigo) 10%, transparent), color-mix(in srgb, var(--accent-violet) 10%, transparent))' }}>
            <TableRow>
              {[...Array(cols)].map((_, i) => (
                <TableCell key={i} sx={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <Skeleton variant="text" className="w-full h-4" />
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
        )}
        <TableBody>
          {[...Array(rows)].map((_, i) => (
            <TableRow key={i}>
              {[...Array(cols)].map((_, j) => (
                <TableCell key={j} sx={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <Skeleton variant="text" className="w-full h-6" />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
