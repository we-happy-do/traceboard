'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { SelectionTriState } from '@/shared/table-selection';
import { useLocale } from '@/ui/i18n/locale-context';
import { wsBtn } from '@/ui/workspace/styles';
import * as ts from './styles';

export function TriCheckbox({
  state,
  ariaLabel,
  disabled,
  onToggle,
}: {
  state: SelectionTriState;
  ariaLabel: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={ariaLabel}
      checked={state === 'all'}
      disabled={disabled}
      ref={(el) => {
        if (el) el.indeterminate = state === 'partial';
      }}
      onClick={(e) => e.stopPropagation()}
      onChange={onToggle}
    />
  );
}

export function QuickCreateRow({
  groupLabel,
  disabled,
  onSubmit,
}: {
  groupLabel?: string;
  disabled: boolean;
  onSubmit: (title: string, clear: () => void) => void;
}) {
  const { t } = useLocale();
  const [title, setTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(title, () => setTitle(''));
  }

  return (
    <form className={ts.workQuickCreate} onSubmit={handleSubmit}>
      <input
        ref={inputRef}
        type="text"
        className={ts.workQuickCreateInput}
        aria-label={groupLabel ? t('tbl.tb.qc.labelGroup', { group: groupLabel }) : t('tbl.tb.qc.label')}
        placeholder={t('tbl.tb.qc.placeholder')}
        maxLength={240}
        value={title}
        disabled={disabled}
        onChange={(event) => setTitle(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            setTitle('');
            inputRef.current?.blur();
          }
        }}
      />
      {title.trim().length > 0 && (
        <button type="submit" className={wsBtn({ variant: 'primary', size: 'xs' })} disabled={disabled}>
          {t('tbl.tb.qc.create')}
        </button>
      )}
    </form>
  );
}
