'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { StatusCategory, StatusColor } from '@/shared/contracts';
import { useLocale } from '@/ui/i18n/locale-context';
import { resolveStatusColor, statusColorLabelKeys, statusColorOptions } from './status-colors';

export type StatusColorPickerProps = {
  name?: string;
  value?: StatusColor | '';
  onChange?: (color: StatusColor | '') => void;
  defaultValue?: StatusColor | '';
  category?: StatusCategory;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
};

/**
 * Compact swatch-based status color picker for forms.
 * Renders only a swatch + chevron when closed so layout width is locale-independent,
 * and submits the selected color (or empty string for category default) via a hidden input.
 */
export function StatusColorPicker({
  name = 'color',
  value: controlledValue,
  onChange,
  defaultValue = '',
  category,
  ariaLabel,
  disabled = false,
  className,
}: StatusColorPickerProps) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [localValue, setValue] = useState<StatusColor | ''>(defaultValue);
  const value = controlledValue ?? localValue;
  const defaultLabel = t(controlledValue === undefined ? 'set.page.colorDefault' : 'set.cf.defaultColor');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const handleReset = () => setValue(defaultValue);
    form.addEventListener('reset', handleReset);
    return () => form.removeEventListener('reset', handleReset);
  }, [defaultValue]);

  const effectiveColor: StatusColor | null = value ? value : category ? resolveStatusColor(null, category) : null;
  const currentLabel = value
    ? t(statusColorLabelKeys[value])
    : category
      ? t('shl.bd.sm.defaultByCategory', { color: t(statusColorLabelKeys[resolveStatusColor(null, category)]) })
      : defaultLabel;

  const pick = (next: StatusColor | '') => {
    if (controlledValue === undefined) setValue(next);
    onChange?.(next);
    setOpen(false);
  };

  return (
    <>
      {controlledValue === undefined && <input ref={inputRef} type="hidden" name={name} value={value} />}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          type="button"
          disabled={disabled}
          aria-label={`${ariaLabel} ${currentLabel}`}
          title={currentLabel}
          data-color={value}
          data-effective-color={effectiveColor ?? ''}
          className={cn(
            'inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2 text-foreground transition-[border-color,background-color] duration-150 ease-in-out hover:border-[var(--ws-slate-dot)] hover:bg-[var(--ws-surface-subtle)] focus-visible:border-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-[var(--ws-surface-subtle)] disabled:opacity-72',
            className,
          )}
        >
          {effectiveColor ? (
            <span
              className="inline-block size-4 shrink-0 rounded-sm bg-[var(--ws-status-dot)]"
              data-status-color={effectiveColor}
              aria-hidden="true"
            />
          ) : (
            <span
              className="inline-block size-4 shrink-0 rounded-sm border-[1.5px] border-dashed border-[var(--ws-slate-dot)] bg-[var(--ws-surface-subtle)]"
              aria-hidden="true"
            />
          )}
          <ChevronDown size={13} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto min-w-0 p-2">
          <div className="flex flex-col gap-1.5" role="group" aria-label={ariaLabel}>
            <button
              type="button"
              data-active={value === '' ? 'true' : undefined}
              aria-pressed={value === ''}
              onClick={() => pick('')}
              className="inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[var(--ws-radius-sm)] border border-border bg-card px-2 text-[12px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] data-[active=true]:border-primary data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-primary"
            >
              {category ? (
                <span
                  className="inline-block size-2.5 shrink-0 rounded-full bg-[var(--ws-status-dot)]"
                  data-status-color={resolveStatusColor(null, category)}
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="inline-block size-2.5 shrink-0 rounded-full border-[1.5px] border-dashed border-[var(--ws-slate-dot)] bg-[var(--ws-surface-subtle)]"
                  aria-hidden="true"
                />
              )}
              <span>{defaultLabel}</span>
            </button>
            <div className="grid grid-cols-4 gap-1.5">
              {statusColorOptions.map((option) => {
                const active = value === option.value;
                const label = t(statusColorLabelKeys[option.value]);
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-color-option={option.value}
                    data-active={active ? 'true' : undefined}
                    aria-label={label}
                    aria-pressed={active}
                    title={label}
                    onClick={() => pick(option.value)}
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent p-0 transition-colors hover:bg-muted data-[active=true]:border-foreground data-[active=true]:bg-muted"
                  >
                    <span
                      className="block size-5 rounded-sm bg-[var(--ws-status-dot)]"
                      data-status-color={option.value}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
