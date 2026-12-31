'use client';

import { useState } from 'react';
import { Button, FieldError, InputGroup, Label, Popover, TextField } from '@heroui/react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, format, getDaysInMonth, isValid, parse, parseISO, startOfMonth } from 'date-fns';
import { todayISTYmd } from '@/lib/tz';

type Props = {
  label: string;
  value: string | null;
  onChange: (date: string | null) => void;
  required?: boolean;
};

const display = (ymd: string | null) => (ymd ? format(parseISO(ymd), 'dd/MM/yyyy') : '');

export function MarketDatePicker({ label, value, onChange, required }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [month, setMonth] = useState(() => startOfMonth(parseISO(value || todayISTYmd())));
  const text = draft ?? display(value);
  const invalid = draft !== null && (!!draft || !!required);

  function choose(day: string | null) {
    setDraft(null);
    setOpen(false);
    onChange(day);
  }

  return (
    <div className="flex flex-col gap-1 w-full">
      <TextField isRequired={required} isInvalid={invalid} className="w-full">
        <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
        <InputGroup fullWidth className="bg-glass-fill border border-input rounded-[var(--radius-control)] min-h-[var(--compact-height)]">
          <InputGroup.Input
            value={text}
            required={required}
            placeholder="dd/mm/yyyy"
            maxLength={10}
            ref={(el: HTMLInputElement | null) => {
              el?.setCustomValidity(invalid ? 'Enter a valid date' : '');
            }}
            onChange={(event) => {
              const input = event.target.value;
              const parsed = parse(input, 'dd/MM/yyyy', month);
              if (!input && !required) choose(null);
              else if (isValid(parsed) && format(parsed, 'dd/MM/yyyy') === input) choose(format(parsed, 'yyyy-MM-dd'));
              else setDraft(input);
            }}
            className="text-sm text-foreground tabular-nums"
          />
          <InputGroup.Suffix className="pr-1">
            <Popover
              isOpen={open}
              onOpenChange={(next) => {
                if (next) setMonth(startOfMonth(parseISO(value || todayISTYmd())));
                setOpen(next);
              }}
            >
              <Popover.Trigger className="inline-flex">
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={'Choose ' + label}
                  className="text-muted-foreground hover:text-foreground min-h-8 min-w-8"
                >
                  <CalendarDays size={17} />
                </Button>
              </Popover.Trigger>
              <Popover.Content placement="bottom end" className="alpha-popover z-[1200] p-0">
                <Popover.Dialog aria-label={label} className="outline-none">
                  <div className="w-[min(21rem,calc(100vw-12px))] p-2.5 text-sm">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label="Previous month"
                        onPress={() => setMonth(addMonths(month, -1))}
                      >
                        <ChevronLeft size={18} />
                      </Button>
                      <select
                        className="alpha-field bg-card border border-input px-2 text-foreground"
                        aria-label="Month"
                        value={month.getMonth()}
                        onChange={(e) => setMonth(new Date(month.getFullYear(), Number(e.target.value), 1))}
                      >
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i} value={i}>
                            {format(new Date(2000, i, 1), 'MMM')}
                          </option>
                        ))}
                      </select>
                      <select
                        className="alpha-field bg-card border border-input px-2 text-foreground"
                        aria-label="Year"
                        value={month.getFullYear()}
                        onChange={(e) => setMonth(new Date(Number(e.target.value), month.getMonth(), 1))}
                      >
                        {Array.from({ length: 201 }, (_, i) => (
                          <option key={i}>{1900 + i}</option>
                        ))}
                      </select>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label="Next month"
                        onPress={() => setMonth(addMonths(month, 1))}
                      >
                        <ChevronRight size={18} />
                      </Button>
                    </div>
                    <div key={month.getTime()} className="alpha-enter grid grid-cols-7 text-center tabular-nums">
                      {'SMTWTFS'.split('').map((day, i) => (
                        <span className="py-2 text-xs text-dim" key={i}>
                          {day}
                        </span>
                      ))}
                      {Array.from({ length: getDaysInMonth(month) }, (_, i) => {
                        const day = format(month, 'yyyy-MM-') + String(i + 1).padStart(2, '0');
                        return (
                          <button
                            type="button"
                            key={day}
                            onClick={() => choose(day)}
                            style={{ gridColumnStart: i ? undefined : month.getDay() + 1 }}
                            className={`min-h-10 rounded-lg text-sm transition-colors hover:bg-accent ${
                              day === value ? 'bg-primary/25 text-primary-text font-semibold' : 'text-foreground'
                            }`}
                          >
                            {i + 1}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex justify-between pt-2 mt-1 border-t border-border-subtle">
                      <Button size="sm" variant="ghost" onPress={() => choose(todayISTYmd())}>
                        Today
                      </Button>
                      {!required && (
                        <Button size="sm" variant="ghost" onPress={() => choose(null)}>
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          </InputGroup.Suffix>
        </InputGroup>
        {invalid && <FieldError className="text-xs text-loss">Use dd/mm/yyyy</FieldError>}
      </TextField>
    </div>
  );
}
