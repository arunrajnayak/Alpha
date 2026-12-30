'use client';

import { useState, useEffect } from 'react';
import {
    Button, Snackbar, Alert, CircularProgress
} from '@mui/material';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChartPie } from '@fortawesome/free-solid-svg-icons';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { MenuItem, Select, FormControl, InputLabel, Dialog, DialogTitle, DialogContent, DialogActions, IconButton } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { uploadAMFIAction, getAMFIHistory, checkAMFIStatus, deleteAMFIPeriod } from '@/app/actions/amfi';
import { initializeJob, triggerRecalculatePortfolio } from '@/app/actions';
import { useLiveData } from '@/context/LiveDataContext';

export default function AMFICard() {
    const { privacyMode } = useLiveData();
    const [amfiFile, setAmfiFile] = useState<File | null>(null);
    const [amfiYear, setAmfiYear] = useState<number>(() => {
        const now = new Date();
        return now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();
    });
    const [amfiHalf, setAmfiHalf] = useState<'H1' | 'H2'>(() => {
        return new Date().getMonth() < 6 ? 'H2' : 'H1';
    });
    const [isUploadingAMFI, setIsUploadingAMFI] = useState(false);
    const [amfiHistory, setAmfiHistory] = useState<Array<{ period: string; count: number; updatedAt: string }>>([]);
    const [amfiStatus, setAmfiStatus] = useState<{ needsUpdate: boolean; message: string; appliedPeriod: string } | null>(null);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [recalcJobId, setRecalcJobId] = useState<string | null>(null);
    const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({ 
        open: false, message: '', severity: 'success' 
    });

    const [failed, setFailed] = useState(false);
    const fetchAMFIData = async () => {
        try {
            const [history, status] = await Promise.all([getAMFIHistory(), checkAMFIStatus()]);
            setFailed(false);
            setAmfiHistory(history);
            setAmfiStatus(status);
        } catch (error) {
            setFailed(true);
            console.error('Failed to fetch AMFI data:', error);
        }
    };
    useEffect(() => {
        fetchAMFIData();
    }, []);

    const handleUploadAMFI = async () => {
        if (!amfiFile) return;
        setIsUploadingAMFI(true);
        setSnackbar({ open: true, message: 'Parsing and syncing AMFI data...', severity: 'info' });
        
        try {
            const formData = new FormData();
            formData.append('file', amfiFile);
            formData.append('year', amfiYear.toString());
            formData.append('halfYear', amfiHalf);

            const result = await uploadAMFIAction(formData);
            if (result.success) {
                setSnackbar({ open: true, message: result.message || 'AMFI data synced!', severity: 'success' });
                setAmfiFile(null);
                
                const [newHistory, newStatus] = await Promise.all([
                    getAMFIHistory(),
                    checkAMFIStatus(),
                ]);
                setAmfiHistory(newHistory);
                setAmfiStatus(newStatus);
                
                setSnackbar({ open: true, message: 'AMFI data synced! Starting portfolio recompute...', severity: 'info' });
                try {
                    const id = await initializeJob('RECALCULATE');
                    setRecalcJobId(id);
                    await triggerRecalculatePortfolio(id);
                    setSnackbar({ open: true, message: 'AMFI data synced and snapshots recomputed!', severity: 'success' });
                } catch (recomputeErr) {
                    console.error('Auto-recompute failed:', recomputeErr);
                    setSnackbar({ open: true, message: 'AMFI synced but recompute failed. Please run manually.', severity: 'error' });
                } finally {
                    setRecalcJobId(null);
                }
            } else {
                setSnackbar({ open: true, message: 'Error: ' + result.error, severity: 'error' });
            }
        } catch (e) {
            setSnackbar({ open: true, message: 'Error: ' + (e as Error).message, severity: 'error' });
        } finally {
            setIsUploadingAMFI(false);
        }
    };

    return (
        <>
            {failed && <button className="text-warning-light" onClick={fetchAMFIData}>History unavailable. Retry</button>}
            <div className="glass-card panel-body h-full">
                <div className="flex flex-col gap-3 h-full">
                    <div className="flex items-center justify-between">
                        <h2 className="panel-title flex items-center gap-2">
                            <span className="p-1.5 bg-brand-secondary/10 rounded-lg text-brand-secondary-text">
                                <FontAwesomeIcon icon={faChartPie} className="w-3.5 h-3.5" />
                            </span>
                            AMFI Classification
                        </h2>
                        <div className="flex items-center gap-2">
                            {amfiStatus && !amfiStatus.needsUpdate && (
                                <span className="text-xs text-positive-text">✓ Up to date</span>
                            )}
                            <Button
                                variant="text"
                                size="small"
                                startIcon={<VisibilityIcon sx={{ fontSize: 14 }} />}
                                onClick={() => setHistoryModalOpen(true)}
                                disabled={amfiHistory.length === 0}
                                sx={{ 
                                    textTransform: 'none', 
                                    color: 'var(--axis)',
                                    fontSize: '0.7rem',
                                    minWidth: 'auto',
                                    px: 1,
                                    py: 0.5,
                                    '&:hover': { backgroundColor: 'var(--glass-fill)' },
                                }}
                            >
                                History ({amfiHistory.length})
                            </Button>
                        </div>
                    </div>
                    
                    <p className="text-xs text-dim">
                        Upload AMFI market cap classification data.
                    </p>

                    {/* Compact upload form */}
                    {!privacyMode && (
                    <div className="flex flex-wrap items-center gap-2 bg-card-alt/40 p-2 rounded-xl border border-border-subtle">
                        <FormControl size="small" sx={{ minWidth: 70 }}>
                            <InputLabel sx={{ color: 'var(--axis)', fontSize: '0.75rem' }}>Year</InputLabel>
                            <Select
                                value={amfiYear}
                                label="Year"
                                onChange={(e) => setAmfiYear(Number(e.target.value))}
                                sx={{ color: 'var(--highlight)', '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' }, fontSize: '0.75rem' }}
                            >
                                {Array.from({ length: new Date().getFullYear() - 2023 + 2 }, (_, idx) => 2023 + idx).map(y => (
                                    <MenuItem key={y} value={y}>{y}</MenuItem>
                                ))}
                            </Select>
                        </FormControl>

                        <FormControl size="small" sx={{ minWidth: 60 }}>
                            <InputLabel sx={{ color: 'var(--axis)', fontSize: '0.75rem' }}>Half</InputLabel>
                            <Select
                                value={amfiHalf}
                                label="Half"
                                onChange={(e) => setAmfiHalf(e.target.value as 'H1' | 'H2')}
                                sx={{ color: 'var(--highlight)', '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--border)' }, fontSize: '0.75rem' }}
                            >
                                <MenuItem value="H1">H1</MenuItem>
                                <MenuItem value="H2">H2</MenuItem>
                            </Select>
                        </FormControl>

                        <div className="flex items-center gap-1 flex-1">
                            <input
                                accept=".xlsx, .xls"
                                style={{ display: 'none' }}
                                id="amfi-upload-file-card"
                                type="file"
                                onChange={(e) => {
                                    const file = e.target.files?.[0] || null;
                                    setAmfiFile(file);
                                    if (file) {
                                        const match = file.name.match(/(\d{4})/);
                                        if (match) {
                                            const year = parseInt(match[1], 10);
                                            setAmfiYear(year);
                                            const nameLower = file.name.toLowerCase();
                                            if (nameLower.includes('jun') || nameLower.includes('30.06') || nameLower.includes('30-06')) {
                                                setAmfiHalf('H1');
                                            } else if (nameLower.includes('dec') || nameLower.includes('31.12') || nameLower.includes('31-12')) {
                                                setAmfiHalf('H2');
                                            }
                                        }
                                    }
                                }}
                            />
                            <label htmlFor="amfi-upload-file-card" className="flex-1">
                                <Button
                                    variant="outlined"
                                    component="span"
                                    size="small"
                                    fullWidth
                                    startIcon={<CloudUploadIcon sx={{ fontSize: 14 }} />}
                                    sx={{ 
                                        textTransform: 'none', 
                                        height: '32px',
                                        borderColor: 'var(--border)',
                                        color: amfiFile ? 'var(--chart-7-text)' : 'var(--axis)',
                                        '&:hover': { borderColor: 'color-mix(in srgb, var(--highlight) 20%, transparent)' },
                                        fontSize: '0.7rem',
                                        px: 1,
                                    }}
                                >
                                    {amfiFile ? amfiFile.name.slice(0, 8) + '...' : 'Select'}
                                </Button>
                            </label>
                            <Button
                                variant="contained"
                                onClick={handleUploadAMFI}
                                disabled={!amfiFile || isUploadingAMFI || !!recalcJobId}
                                size="small"
                                className="btn-gradient"
                                sx={{ textTransform: 'none', height: '32px', minWidth: '60px', fontSize: '0.75rem' }}
                            >
                                {isUploadingAMFI || recalcJobId ? <CircularProgress size={14} color="inherit" /> : 'Upload'}
                            </Button>
                        </div>
                    </div>
                    )}
                </div>
            </div>
            {/* History Modal */}
            <Dialog
                open={historyModalOpen}
                onClose={() => setHistoryModalOpen(false)}
                maxWidth="sm"
                fullWidth
                slotProps={{
                    paper: {
                        style: { backgroundColor: 'var(--muted)', color: 'var(--highlight)', maxHeight: '80vh' }
                    }
                }}
            >
                <DialogTitle sx={{ color: 'var(--highlight)', pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <FontAwesomeIcon icon={faChartPie} className="text-brand-secondary-text" />
                    AMFI Classification History
                </DialogTitle>
                <DialogContent sx={{ p: 0 }}>
                    <div className="flex items-center px-3 py-2 bg-muted border-b border-border sticky top-0 z-10">
                        <div className="flex-1 text-xs font-semibold text-muted-foreground">Period</div>
                        <div className="w-20 text-xs font-semibold text-muted-foreground text-center">Stocks</div>
                        <div className="w-24 text-xs font-semibold text-muted-foreground text-right">Updated</div>
                        {!privacyMode && <div className="w-10"></div>}
                    </div>
                    
                    <div className="max-h-[400px] overflow-y-auto scroll-fade-y scroll-fade-[16px]">
                        {amfiHistory.length > 0 ? amfiHistory.map((h, index) => (
                            <div 
                                key={h.period}
                                className={`flex items-center px-3 py-2 border-b border-border-subtle ${index % 2 === 0 ? 'bg-card-alt/20' : 'bg-card-alt/40'}`}
                            >
                                <div className="flex-1 text-sm text-foreground font-medium">
                                    {h.period.replace('_', ' ')}
                                </div>
                                <div className="w-20 text-xs text-muted-foreground text-center">
                                    {h.count}
                                </div>
                                <div className="w-24 text-xs text-dim text-right">
                                    {new Date(h.updatedAt).toLocaleDateString()}
                                </div>
                                {!privacyMode && (
                                <IconButton
                                    onClick={async () => {
                                        if (confirm(`Delete ${h.period.replace('_', ' ')} classification data?`)) {
                                            const result = await deleteAMFIPeriod(h.period);
                                            if (result.success) {
                                                setSnackbar({ open: true, message: result.message || 'Deleted', severity: 'success' });
                                                const [newHistory, newStatus] = await Promise.all([
                                                    getAMFIHistory(),
                                                    checkAMFIStatus(),
                                                ]);
                                                setAmfiHistory(newHistory);
                                                setAmfiStatus(newStatus);
                                            } else {
                                                setSnackbar({ open: true, message: result.error || 'Failed', severity: 'error' });
                                            }
                                        }
                                    }}
                                    size="small"
                                    sx={{ color: 'var(--dim)', '&:hover': { color: 'var(--destructive)' }, ml: 1 }}
                                >
                                    <DeleteIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                                )}
                            </div>
                        )) : (
                            <div className="text-center py-8 text-dim text-sm">
                                No AMFI history found.
                            </div>
                        )}
                    </div>
                </DialogContent>
                <DialogActions sx={{ p: 2, borderTop: '1px solid var(--border)' }}>
                    <Button onClick={() => setHistoryModalOpen(false)} sx={{ color: 'var(--axis)' }}>
                        Close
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
