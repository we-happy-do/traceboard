'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useLocale } from '../i18n/locale-context';
import { wsBtn } from '../workspace/styles';
import * as ts from './styles';

export type QuickCreateRowProps = {
  groupLabel?: string;
  /** Short ref of the selected parent (e.g. `PROJ-12`); switches the row to subtask creation. */
  parentLabel?: string;
  disabled: boolean;
  onSubmit: (title: string, clear: () => void) => void;
};

/** Inline quick-create input row displayed at the bottom of table groups or lists. */
export function QuickCreateRow({ groupLabel, parentLabel, disabled, onSubmit }: QuickCreateRowProps) {
  const { t } = useLocale();
  const subject = parentLabel ? t('tbl.row.quickCreateSubtask', { parent: parentLabel }) : t('tbl.row.quickCreate');
  const [title, setTitle] = useState('');
  const [prevParentLabel, setPrevParentLabel] = useState(parentLabel);
  if (prevParentLabel !== parentLabel) {
    setPrevParentLabel(parentLabel);
    setTitle('');
  }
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
        aria-label={groupLabel ? t('tbl.row.quickCreateInGroup', { subject, group: groupLabel }) : subject}
        placeholder={t('tbl.row.quickCreatePlaceholder', { subject })}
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
          {t('tbl.row.create')}
        </button>
      )}
    </form>
  );
}
