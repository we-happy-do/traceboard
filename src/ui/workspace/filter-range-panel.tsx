import { useState } from 'react';
import type { DateFilterPreset } from '@/shared/view-config';
import { useLocale } from '@/ui/i18n/locale-context';
import { presetLabels, type RangeField, type RangeValue } from './filter-ranges';

const row = 'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-muted';
export function FilterRangePanel({ field, update }: { field: RangeField; update: (value: RangeValue) => void }) {
  const { t } = useLocale();
  const { value, kind } = field;
  const date = kind === 'startDate' || kind === 'dueDate';
  const [low, setLow] = useState(String(value.from ?? value.min ?? ''));
  const [high, setHigh] = useState(String(value.to ?? value.max ?? ''));
  const [error, setError] = useState(false);
  function commit(a: string, b: string) {
    const min = a ? Number(a) : undefined,
      max = b ? Number(b) : undefined;
    const invalid = date
      ? Boolean(a && b && a > b)
      : [min, max].some((v) => v !== undefined && (!Number.isFinite(v) || (kind === 'estimateDays' && v < 0))) ||
        (min !== undefined && max !== undefined && min > max);
    setError(invalid);
    if (!date && min === value.min && max === value.max) return;
    if (!invalid)
      update(
        date ? { empty: value.empty, from: a || undefined, to: b || undefined } : { empty: value.empty, min, max },
      );
  }
  return (
    <div className="space-y-1 p-1">
      <label className={row}>
        <input
          type="checkbox"
          checked={!!value.empty}
          onChange={(e) => update({ ...value, empty: e.target.checked })}
        />
        {t('shl.wk.unfilled')}
      </label>
      {date && (
        <>
          {(Object.keys(presetLabels) as DateFilterPreset[]).map((preset) =>
            preset === 'overdue' && kind === 'startDate' ? null : (
              <label className={row} key={preset}>
                <input
                  type="radio"
                  name="date-filter"
                  checked={value.preset === preset}
                  onChange={() => {
                    setLow('');
                    setHigh('');
                    setError(false);
                    update({ empty: value.empty, preset });
                  }}
                />
                {t(presetLabels[preset])}
              </label>
            ),
          )}
          <div className="border-t border-border px-2 py-1 text-xs text-muted-foreground">{t('shl.wk.customDate')}</div>
        </>
      )}
      {[low, high].map((v, i) => (
        <label key={i} className="flex items-center justify-between gap-2 px-2 py-1">
          {t(date ? (i ? 'shl.wk.to' : 'shl.wk.from') : i ? 'shl.wk.max' : 'shl.wk.min')}
          <input
            type={date ? 'date' : 'number'}
            step={date ? undefined : 'any'}
            min={kind === 'estimateDays' ? 0 : date ? '0001-01-01' : undefined}
            max={date ? '9999-12-31' : undefined}
            value={v}
            className="h-8 w-36 rounded-sm border border-border bg-background px-2"
            onChange={(e) => {
              const next = e.target.value;
              (i ? setHigh : setLow)(next);
              if (date && e.target.validity.valid) commit(i ? low : next, i ? next : high);
            }}
            onBlur={(e) => {
              if (!date) {
                if (e.target.validity.badInput) setError(true);
                else commit(low, high);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (date) commit(low, high);
                else e.currentTarget.blur();
              }
            }}
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="px-2 text-xs text-destructive">
          {t('shl.wk.rangeError')}
        </p>
      )}
      <button
        type="button"
        className="w-full rounded-sm py-1.5 text-primary hover:bg-muted"
        onClick={() => {
          setLow('');
          setHigh('');
          setError(false);
          update({});
        }}
      >
        {t('shl.wk.clearField')}
      </button>
    </div>
  );
}
