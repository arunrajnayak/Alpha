'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidatePortfolioData } from '@/hooks/useQueries';
import { format } from 'date-fns';
import {
    Button, IconButton, Snackbar, Alert,
    Dialog, DialogActions, DialogContent, DialogTitle,
    TextField, Select, MenuItem, FormControl, Box, InputLabel
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import VisibilityIcon from '@mui/icons-material/Visibility';
import SyncIcon from '@mui/icons-material/Sync';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBuilding } from '@fortawesome/free-solid-svg-icons';
import { deleteCorporateAction, addCorporateAction, syncCorporateActions } from '@/app/actions';
import { useLiveData } from '@/context/LiveDataContext';

export interface CorporateActionDisplay {
    id: number;
    date: Date;
    symbol: string;
    type: string;
    ratio: number;
    source: string;
}

interface CorporateActionsCardProps {
    initialActions: CorporateActionDisplay[];
}

export default function CorporateActionsCard({ initialActions }: CorporateActionsCardProps) {
    const { privacyMode } = useLiveData();
    const queryClient = useQueryClient();
    // Filter out SYMBOL_CHANGE as they are displayed in the Symbol Renames section
    const [actions, setActions] = useState(initialActions.filter(a => a.type !== 'SYMBOL_CHANGE'));
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [newAction, setNewAction] = useState({
        date: format(new Date(), 'yyyy-MM-dd'),
        symbol: '',
        type: 'SPLIT',
        ratio: '1',
        description: ''
    });

    const [snackbar, setSnackbar] = useState<{
        open: boolean;
        message: string;
        severity: 'success' | 'error';
    }>({ open: false, message: '', severity: 'success' });

    const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: number | null }>({
        open: false,
        id: null
    });

    const handleAddDialogClose = () => {
        setAddDialogOpen(false);
        setNewAction({
            date: format(new Date(), 'yyyy-MM-dd'),
            symbol: '',
            type: 'SPLIT',
            ratio: '1',
            description: ''
        });
    };

    const handleFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | { target: { name: string; value: string } }) => {
        const { name, value } = e.target as { name: string; value: string };
        setNewAction(prev => ({ ...prev, [name]: value }));
    };

    const handleSaveAction = async () => {
        try {
            if (!newAction.date || !newAction.symbol.trim() || !Number.isFinite(Number(newAction.ratio)) || Number(newAction.ratio) <= 0) {
                setSnackbar({ open: true, message: 'Enter a date, symbol and positive multiplier', severity: 'error' });
                return;
            }

            setIsSaving(true);
            await addCorporateAction({
                ...newAction,
                date: new Date(newAction.date)
            });

            void invalidatePortfolioData(queryClient);
            setSnackbar({ open: true, message: 'Corporate action added!', severity: 'success' });
            handleAddDialogClose();
            setTimeout(() => window.location.reload(), 1000);

        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteClick = (id: number) => {
        setDeleteConfirm({ open: true, id });
    };

    const [isSyncing, setIsSyncing] = useState(false);

    const handleSync = async () => {
        try {
            setIsSyncing(true);
            const res = await syncCorporateActions();
            setSnackbar({
                open: true,
                message: res.message,
                severity: res.success ? 'success' : 'error'
            });
            if (res.actionsAdded > 0) {
                void invalidatePortfolioData(queryClient);
                setTimeout(() => window.location.reload(), 1200);
            }
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            setSnackbar({ open: true, message: 'Sync failed: ' + errorMessage, severity: 'error' });
        } finally {
            setIsSyncing(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (deleteConfirm.id === null) return;
        
        try {
            await deleteCorporateAction(deleteConfirm.id);
            void invalidatePortfolioData(queryClient);
            setActions(actions.filter(a => a.id !== deleteConfirm.id));
            setSnackbar({ open: true, message: 'Corporate action deleted!', severity: 'success' });
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            setSnackbar({ open: true, message: 'Error: ' + errorMessage, severity: 'error' });
        } finally {
            setDeleteConfirm({ open: false, id: null });
        }
    };

    return (
        <>
            <div className="glass-card panel-body h-full">
                <div className="flex flex-col gap-3 h-full">
                    <div className="flex items-center justify-between">
                        <h2 className="panel-title flex items-center gap-2">
                            <span className="p-1.5 bg-success/10 rounded-lg text-gain">
                                <FontAwesomeIcon icon={faBuilding} className="w-3.5 h-3.5" />
                            </span>
                            Corporate Actions
                        </h2>
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs text-dim">{actions.length} actions</span>
                            <IconButton
                                onClick={handleSync}
                                disabled={isSyncing}
                                size="small"
                                title="Sync Corporate Actions from Upstox"
                                sx={{
                                    color: isSyncing ? 'var(--chart-7-text)' : 'var(--axis)',
                                    '&:hover': { color: 'var(--chart-7-text)' },
                                    p: 0.5,
                                }}
                            >
                                <SyncIcon
                                    sx={{
                                        fontSize: 16,
                                        animation: isSyncing ? 'spin 1s linear infinite' : 'none',
                                        '@keyframes spin': {
                                            '0%': { transform: 'rotate(0deg)' },
                                            '100%': { transform: 'rotate(360deg)' },
                                        },
                                    }}
                                />
                            </IconButton>
                        </div>
                    </div>
                    
                    <p className="text-xs text-dim">
                        Track splits, bonuses, and other corporate actions.
                    </p>

                    <div className="flex gap-2 mt-auto">
                        <Button
                            variant="outlined"
                            size="small"
                            startIcon={<VisibilityIcon sx={{ fontSize: 16 }} />}
                            onClick={() => setViewModalOpen(true)}
                            sx={{ 
                                flex: 1,
                                textTransform: 'none', 
                                height: '36px',
                                borderColor: 'var(--border)',
                                color: 'var(--axis)',
                                '&:hover': { borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' },
                                fontSize: '0.8rem'
                            }}
                        >
                            View Details
                        </Button>
                        {!privacyMode && (
                        <Button
                            variant="contained"
                            size="small"
                            startIcon={<AddIcon sx={{ fontSize: 16 }} />}
                            onClick={() => setAddDialogOpen(true)}
                            className="btn-gradient"
                            sx={{ 
                                flex: 1,
                                textTransform: 'none', 
                                height: '36px',
                                fontSize: '0.8rem'
                            }}
                        >
                            Add Action
                        </Button>
                        )}
                    </div>
                </div>
            </div>
            {/* View Details Modal with Virtualized Table */}
            <Dialog
                open={viewModalOpen}
                onClose={() => setViewModalOpen(false)}
                maxWidth="sm"
                fullWidth
                slotProps={{
                    paper: {
                        style: { backgroundColor: 'var(--muted)', color: 'var(--highlight)', maxHeight: '80vh' }
                    }
                }}
            >
                <DialogTitle sx={{ color: 'var(--highlight)', pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <FontAwesomeIcon icon={faBuilding} className="text-gain" />
                    Corporate Actions ({actions.length})
                </DialogTitle>
                <DialogContent sx={{ p: 0 }}>
                    {/* Sticky Header */}
                    <div className="flex items-center px-3 py-2 bg-muted border-b border-border sticky top-0 z-10">
                        <div className="w-20 text-xs font-semibold text-muted-foreground">Date</div>
                        <div className="flex-1 text-xs font-semibold text-muted-foreground">Symbol</div>
                        <div className="w-16 text-xs font-semibold text-muted-foreground">Type</div>
                        <div className="w-12 text-xs font-semibold text-muted-foreground text-right">Ratio</div>
                        {!privacyMode && <div className="w-10"></div>}
                    </div>
                    
                    <div className="max-h-[400px] overflow-y-auto scroll-fade-y scroll-fade-[16px]">
                        {actions.length > 0 ? actions.map((action, index) => (
                            <div 
                                key={action.id}
                                className={`flex items-center px-3 py-2 border-b border-border-subtle ${index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'}`}
                            >
                                <div className="w-20 text-xs text-muted-foreground">
                                    {format(new Date(action.date), 'dd MMM yy')}
                                </div>
                                <div className="flex-1 min-w-0 font-semibold text-sm text-foreground flex items-center gap-1.5">
                                    <span>{action.symbol}</span>
                                    {action.source && action.source !== 'MANUAL' && (
                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-accent/70 text-subtle">
                                            {action.source}
                                        </span>
                                    )}
                                </div>
                                <div className="w-16">
                                    <span className={`
                                        inline-flex items-center px-1.5 py-0.5 rounded text-xs font-bold
                                        ${action.type === 'SPLIT' ? 'bg-primary/10 text-primary-text' :
                                          action.type === 'BONUS' ? 'bg-success/10 text-gain' :
                                          'bg-caution/10 text-caution-text'}
                                    `}>
                                        {action.type}
                                    </span>
                                </div>
                                <div className="w-12 text-xs text-subtle text-right">
                                    {action.ratio}x
                                </div>
                                {!privacyMode && (
                                <IconButton
                                    onClick={() => handleDeleteClick(action.id)}
                                    size="small"
                                    sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--destructive)' }, ml: 1 }}
                                >
                                    <DeleteIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                                )}
                            </div>
                        )) : (
                            <div className="text-center py-8 text-dim text-sm">
                                No corporate actions found.
                            </div>
                        )}
                    </div>
                </DialogContent>
                <DialogActions sx={{ p: 2, borderTop: '1px solid var(--border)' }}>
                    <Button onClick={() => setViewModalOpen(false)} sx={{ color: 'var(--axis)' }}>
                        Close
                    </Button>
                </DialogActions>
            </Dialog>
            {/* Add Corporate Action Dialog */}
            <Dialog
                open={addDialogOpen}
                onClose={handleAddDialogClose}
                slotProps={{
                    paper: {
                        style: { backgroundColor: 'var(--muted)', color: 'var(--highlight)', minWidth: '360px' }
                    }
                }}
            >
                <DialogTitle sx={{ pb: 1 }}>Add Corporate Action</DialogTitle>
                <DialogContent>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
                        <TextField
                            label="Date"
                            type="date"
                            name="date"
                            value={newAction.date}
                            onChange={handleFormChange}
                            fullWidth
                            size="small"
                            slotProps={{
                                input: { sx: { color: 'var(--highlight)' } },
                                inputLabel: { shrink: true, sx: { color: 'var(--axis)' } }
                            }} />

                        <TextField
                            label="Symbol"
                            name="symbol"
                            value={newAction.symbol}
                            onChange={(e) => handleFormChange({ target: { name: 'symbol', value: e.target.value.toUpperCase() } })}
                            placeholder="e.g. RELIANCE"
                            fullWidth
                            size="small"
                            slotProps={{
                                input: { sx: { color: 'var(--highlight)' } },
                                inputLabel: { sx: { color: 'var(--axis)' } }
                            }} />

                        <FormControl fullWidth size="small">
                            <InputLabel sx={{ color: 'var(--axis)' }}>Type</InputLabel>
                            <Select
                                name="type"
                                value={newAction.type}
                                label="Type"
                                onChange={handleFormChange}
                                sx={{
                                    color: 'var(--highlight)',
                                    '.MuiOutlinedInput-notchedOutline': { borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' },
                                    '.MuiSvgIcon-root': { color: 'var(--highlight)' }
                                }}
                            >
                                <MenuItem value="SPLIT">SPLIT</MenuItem>
                                <MenuItem value="BONUS">BONUS</MenuItem>
                            </Select>
                        </FormControl>

                        <TextField
                            label="Ratio (Multiplier)"
                            name="ratio"
                            type="number"
                            value={newAction.ratio}
                            onChange={handleFormChange}
                            helperText={Number(newAction.ratio) > 0 ? `100 shares → ${100 * Number(newAction.ratio)} shares` : "Enter a positive multiplier"}
                            fullWidth
                            size="small"
                            slotProps={{
                                input: { sx: { color: 'var(--highlight)' } },
                                inputLabel: { sx: { color: 'var(--axis)' } },
                                formHelperText: { sx: { color: 'var(--dim)' } }
                            }} />
                    </Box>
                </DialogContent>
                <DialogActions sx={{ p: 2 }}>
                    <Button onClick={handleAddDialogClose} sx={{ color: 'var(--muted-foreground)' }}>
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSaveAction}
                        variant="contained"
                        disabled={isSaving}
                        className="btn-gradient"
                        size="small"
                    >
                        {isSaving ? 'Saving...' : 'Add'}
                    </Button>
                </DialogActions>
            </Dialog>
            {/* Delete Confirmation Dialog */}
            <Dialog
                open={deleteConfirm.open}
                onClose={() => setDeleteConfirm({ open: false, id: null })}
                slotProps={{
                    paper: {
                        style: { backgroundColor: 'var(--muted)', color: 'var(--highlight)' }
                    }
                }}
            >
                <DialogTitle sx={{ color: 'var(--highlight)' }}>Delete Action?</DialogTitle>
                <DialogContent>
                    <p className="text-muted-foreground text-sm">
                        Are you sure you want to delete this corporate action?
                    </p>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteConfirm({ open: false, id: null })} sx={{ color: 'var(--muted-foreground)' }}>
                        Cancel
                    </Button>
                    <Button onClick={handleConfirmDelete} sx={{ color: 'var(--destructive)' }}>
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
            {/* Snackbar */}
            <Snackbar
                open={snackbar.open}
                autoHideDuration={4000}
                onClose={() => setSnackbar({ ...snackbar, open: false })}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
                <Alert
                    onClose={() => setSnackbar({ ...snackbar, open: false })}
                    severity={snackbar.severity}
                    variant="filled"
                >
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </>
    );
}
