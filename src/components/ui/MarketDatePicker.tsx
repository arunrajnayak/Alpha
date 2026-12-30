'use client';

import { Calendar } from '@heroui/react/calendar';
import { DateInputGroup } from '@heroui/react/date-input-group';
import { DatePicker } from '@heroui/react/date-picker';
import { parseDate } from '@internationalized/date';
import { I18nProvider } from 'react-aria-components/I18nProvider';
import { CalendarDays } from 'lucide-react';

interface MarketDatePickerProps {
  label: string;
  disabled?: boolean;
  /** Trading calendar date (YYYY-MM-DD), independent of device time zone. */
  value: string | null;
  onChange: (value: string | null) => void;
}

export function MarketDatePicker({ label, value, onChange, disabled }: MarketDatePickerProps) {
  return (
    <I18nProvider locale="en-GB">
      <DatePicker isDisabled={disabled} aria-label={label} value={value ? parseDate(value) : null}
        onChange={date => onChange(date?.toString() ?? null)} shouldForceLeadingZeros>
        <DateInputGroup className="alpha-date">
          <DateInputGroup.Input className="flex tabular-nums">
            {segment => <DateInputGroup.Segment segment={segment} className="rounded-sm focus:bg-accent" />}
          </DateInputGroup.Input>
          <DatePicker.Trigger aria-label="Open calendar" className="grid size-11 place-items-center text-muted-foreground hover:text-foreground">
            <CalendarDays size={18} />
          </DatePicker.Trigger>
        </DateInputGroup>
        <DatePicker.Popover className="alpha-calendar" placement="bottom start">
          <Calendar aria-label={label}>
            <Calendar.Header className="flex items-center justify-between">
              <Calendar.NavButton slot="previous" />
              <Calendar.Heading className="text-sm font-semibold" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid className="w-full table-fixed text-center text-sm tabular-nums">
              <Calendar.GridHeader>
                {day => <Calendar.HeaderCell className="text-xs font-medium text-muted-foreground">{day}</Calendar.HeaderCell>}
              </Calendar.GridHeader>
              <Calendar.GridBody>
                {date => <Calendar.Cell date={date} className="alpha-day" />}
              </Calendar.GridBody>
            </Calendar.Grid>
          </Calendar>
        </DatePicker.Popover>
      </DatePicker>
    </I18nProvider>
  );
}
