'use client';

import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';

interface EquityCurveDatePickersProps {
  customStart: Date | null;
  customEnd: Date | null;
  onStartChange: (date: Date | null) => void;
  onEndChange: (date: Date | null) => void;
}

const datePickerTextFieldSx = {
  width: 150,
  '& .MuiInputBase-root': {
    height: '32px',
    fontSize: '0.75rem',
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  input: { color: 'white', padding: '4px 8px' },
  label: {
    color: '#9ca3af',
    fontSize: '0.75rem',
    transform: 'translate(14px, 8px) scale(1)',
    '&.Mui-focused, &.MuiFormLabel-filled': {
      transform: 'translate(14px, -9px) scale(0.75)',
    },
  },
  fieldset: { borderColor: 'rgba(255,255,255,0.1)' },
  '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
  '& .MuiSvgIcon-root': { color: '#9ca3af', fontSize: '1rem' },
};

export default function EquityCurveDatePickers({
  customStart,
  customEnd,
  onStartChange,
  onEndChange,
}: EquityCurveDatePickersProps) {
  return (
    <div className="flex gap-2 items-center animate-fade-in-right">
      <LocalizationProvider dateAdapter={AdapterDateFns}>
        <DatePicker
          label="Start Date"
          value={customStart}
          format="dd/MM/yyyy"
          onChange={onStartChange}
          slotProps={{ textField: { size: 'small', sx: datePickerTextFieldSx } }}
        />
        <span className="text-gray-500 font-medium">-</span>
        <DatePicker
          label="End Date"
          value={customEnd}
          format="dd/MM/yyyy"
          onChange={onEndChange}
          slotProps={{ textField: { size: 'small', sx: datePickerTextFieldSx } }}
        />
      </LocalizationProvider>
    </div>
  );
}
