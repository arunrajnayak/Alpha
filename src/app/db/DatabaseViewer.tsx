'use client';

import { usePhoneLayout } from '@/hooks/usePhoneLayout';
import { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Paper, MenuItem, Select, FormControl, InputLabel, 
  Alert, TextField, LinearProgress
} from '@mui/material';
import { DataGrid, GridColDef, GridPaginationModel, GridToolbar } from '@mui/x-data-grid';
import { getDatabaseData } from '@/app/actions/db';

export default function DatabaseViewer({ models }: { models: string[] }) {
  const compact = usePhoneLayout();
  const [selectedModel, setSelectedModel] = useState<string>(models[0] || '');
   
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [rowCount, setRowCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  // Search State
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Pagination State
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 50,
  });

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
        setDebouncedSearch(search);
        setPaginationModel(prev => prev.page ? { ...prev, page: 0 } : prev); // Reset to first page on search
    }, 500);
    return () => clearTimeout(handler);
  }, [search]);

  const request = useRef(0);
  const loadData = async (model: string, pagination: GridPaginationModel, searchQuery: string) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      // API expects 1-based page index, DataGrid uses 0-based
      const result = await getDatabaseData(model, pagination.page + 1, pagination.pageSize, searchQuery);
      
      if (id !== request.current) return;
      // Ensure each row has an 'id' for DataGrid
       
      const dataWithIds = result.data.map((row: any, index: number) => ({
        ...row,
        id: row.id !== undefined ? row.id : `row-${index}`, // Fallback if no ID
      }));

      setData(dataWithIds);
      setRowCount(result.total);
    } catch (err) {
      if (id !== request.current) return;
      setData([]);
      setRowCount(0);
      setError('Failed to load data');
      console.error(err);
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  // Fetch Data
  useEffect(() => {
    if (selectedModel) {
      loadData(selectedModel, paginationModel, debouncedSearch);
    }
  }, [selectedModel, paginationModel, debouncedSearch]);

  const emptyLabel = error ? 'Data unavailable' : debouncedSearch ? 'No matching rows' : 'Empty table';

  // Dynamic Columns
  const columns: GridColDef[] = useMemo(() => {
    if (data.length === 0) return [];
    return Object.keys(data[0]).map((key) => ({
      field: key,
      headerName: key.charAt(0).toUpperCase() + key.slice(1),
      flex: 1,
      minWidth: 150,
      renderCell: (params) => {
        const val = params.value;
        if (val === null || val === undefined) return <span className="text-dim italic">null</span>;
        if (typeof val === 'object') return JSON.stringify(val);
        return String(val);
      }
    }));
  }, [data]);

  return (
    <div className="space-y-2 md:space-y-6">
      <div className="flex items-center gap-2 md:gap-4 bg-muted p-2 md:p-4 rounded-lg border border-line flex-wrap">
        <FormControl size="small" fullWidth sx={{ maxWidth: compact ? '100%' : 300 }}>
          <InputLabel sx={{ color: 'var(--axis)' }}>Select Table</InputLabel>
          <Select
            value={selectedModel}
            label="Select Table"
            onChange={(e) => {
                setSelectedModel(e.target.value);
                setDebouncedSearch('');
                setSearch(''); 
                setPaginationModel(p => ({ ...p, page: 0 }));
            }}
            sx={{ 
                color: 'var(--highlight)',
                '.MuiOutlinedInput-notchedOutline': { borderColor: 'var(--disabled)' },
                '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--axis)' },
            }}
          >
            {models.map((model) => (
              <MenuItem key={model} value={model}>{model}</MenuItem>
            ))}
          </Select>
        </FormControl>

         <TextField
            disabled={selectedModel.endsWith('Snapshot')}
            label={selectedModel.endsWith('Snapshot') ? 'Search unavailable' : 'Search table'}
            variant="outlined"
            size="small"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ 
                flex: '1 1 15rem',
                maxWidth: 400,
                input: { color: 'var(--highlight)' },
                label: { color: 'var(--axis)' },
                '& .MuiOutlinedInput-root': {
                    '& fieldset': { borderColor: 'var(--disabled)' },
                    '&:hover fieldset': { borderColor: 'var(--axis)' },
                }
             }}
        />
      </div>

      {error && (
        <Alert severity="error" variant="filled">{error}</Alert>
      )}

      <Paper 
        className="glass-card" 
        sx={{ 
            height: 'min(700px, var(--table-height))',
            display: 'flex', flexDirection: 'column',
            width: '100%', 
            backgroundColor: 'color-mix(in srgb, var(--muted) 50%, transparent)',
            '& .MuiDataGrid-root': {
                border: 'none',
                color: 'var(--foreground)',
            },
            '& .MuiDataGrid-cell': {
                borderBottom: '1px solid var(--border)',
            },
            '& .MuiDataGrid-columnHeaders': {
                backgroundColor: 'var(--card-alt)',
                borderBottom: '1px solid var(--border)',
                color: 'var(--foreground)',
                fontWeight: 'bold',
            },
            '& .MuiDataGrid-footerContainer': {
                borderTop: '1px solid var(--border)',
                color: 'var(--axis)',
            },
            '& .MuiTablePagination-root': {
                color: 'var(--axis)',
            },
             '& .MuiButtonBase-root': {
                 color: 'var(--axis)',
            }
        }}
      >
        <div className="h-1 shrink-0">{loading && <LinearProgress />}</div>
        <DataGrid
          showToolbar
          localeText={{ noRowsLabel: emptyLabel, noColumnsOverlayLabel: emptyLabel }}
          density={compact ? 'compact' : 'standard'}
          rows={data}
          columns={columns}
          loading={loading}
          sx={{ '& .MuiDataGrid-virtualScrollerContent': { animation: loading ? 'none' : 'alpha-enter 180ms var(--ease-alpha)' } }}
          rowCount={rowCount}
          paginationModel={paginationModel}
          paginationMode="server"
          onPaginationModelChange={setPaginationModel}
          pageSizeOptions={[20, 50, 100]}
          disableRowSelectionOnClick
          slots={{ toolbar: GridToolbar }}
          slotProps={{
              toolbar: {
                  showQuickFilter: false, // We use custom search
                  printOptions: { disableToolbarButton: true },
                  csvOptions: { disableToolbarButton: false },
                  sx: { color: 'var(--axis)', p: 1 }
              }
          }}
        />
      </Paper>
    </div>
  );
}
