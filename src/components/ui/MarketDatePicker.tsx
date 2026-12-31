'use client';

import { useState } from 'react';
import { Button, IconButton, InputAdornment, Popover, TextField } from '@mui/material';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, format, getDaysInMonth, isValid, parse, parseISO, startOfMonth } from 'date-fns';
import { todayISTYmd } from '@/lib/tz';

type Props = {
  label: string;
  value: string | null;
  onChange: (date: string | null) => void;
  required?: boolean;
};

const display = (ymd: string | null) => ymd ? format(parseISO(ymd), 'dd/MM/yyyy') : '';

export function MarketDatePicker({ label, value, onChange, required }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [month, setMonth] = useState(() => startOfMonth(parseISO(value || todayISTYmd())));
  const text = draft ?? display(value);
  const invalid = draft !== null && (!!draft || required);
  function choose(day: string | null) {
    setDraft(null);
    setAnchor(null);
    onChange(day);
  }
  return (
    <>
      <TextField size="small" fullWidth required={required} label={label} value={text}
        placeholder="dd/mm/yyyy" error={invalid} helperText={invalid ? 'Use dd/mm/yyyy' : undefined}
        onChange={event => {
          const input = event.target.value;
          const parsed = parse(input, 'dd/MM/yyyy', month);
          if (!input && !required) choose(null);
          else if (isValid(parsed) && format(parsed, 'dd/MM/yyyy') === input) choose(format(parsed, 'yyyy-MM-dd'));
          else setDraft(input);
        }}
        slotProps={{
          htmlInput: { maxLength: 10, ref: (el: HTMLInputElement | null) => {
            el?.setCustomValidity(invalid ? 'Enter a valid date' : '');
          } },
          inputLabel: { shrink: true },
          input: { endAdornment: <InputAdornment position="end">
            <IconButton edge="end" aria-label={'Choose ' + label} onClick={event => {
              setMonth(startOfMonth(parseISO(value || todayISTYmd())));
              setAnchor(event.currentTarget);
            }}><CalendarDays size={17} /></IconButton>
          </InputAdornment> },
        }}
      />
      <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} marginThreshold={4}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <div className="w-[min(21rem,calc(100vw-12px))] bg-card p-2 text-sm">
          <div className="flex items-center justify-between">
            <IconButton aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={18} /></IconButton>
            <select className="alpha-field bg-card" aria-label="Month" value={month.getMonth()}
              onChange={e => setMonth(new Date(month.getFullYear(), Number(e.target.value), 1))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{format(new Date(2000, i, 1), 'MMM')}</option>)}
            </select>
            <select className="alpha-field bg-card" aria-label="Year" value={month.getFullYear()}
              onChange={e => setMonth(new Date(Number(e.target.value), month.getMonth(), 1))}>
              {Array.from({ length: 201 }, (_, i) => <option key={i}>{1900 + i}</option>)}
            </select>
            <IconButton aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={18} /></IconButton>
          </div>
          <div key={month.getTime()} className="alpha-enter grid grid-cols-7 text-center tabular-nums">
            {'SMTWTFS'.split('').map((day,i) => <span className="py-2 text-xs text-dim" key={i}>{day}</span>)}
            {Array.from({ length: getDaysInMonth(month) }, (_, i) => {
              const day = format(month, 'yyyy-MM-') + String(i + 1).padStart(2, '0');
              return <button type="button" key={day} onClick={() => choose(day)}
                style={{ gridColumnStart: i ? undefined : month.getDay() + 1 }}
                className={`min-h-11 rounded-lg hover:bg-accent ${day === value ? 'bg-primary/25 text-primary-text' : ''}`}>{i + 1}</button>;
            })}
          </div>
          <div className="flex justify-between">
            <Button onClick={() => choose(todayISTYmd())}>Today</Button>
            {!required && <Button onClick={() => choose(null)}>Clear</Button>}
          </div>
        </div>
      </Popover>
    </>
  );
}
