'use client';

import { Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useLocale } from '@/ui/i18n/locale-context';
import { wsBtn } from '@/ui/workspace/styles';

type Props = {
  statusName: string;
  busy: boolean;
  disabledReason?: string;
  onSubmit: (title: string, onDone: () => void) => void;
};

/** Inline quick-create input rendered in the footer of a board column. */
export function ColumnQuickCreate({ statusName, busy, disabledReason, onSubmit }: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function cancel() {
    setTitle('');
    setLocalError(null);
    setOpen(false);
    queueMicrotask(() => triggerRef.current?.focus());
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setLocalError(t('board.titleRequired'));
      inputRef.current?.focus();
      return;
    }
    setLocalError(null);
    onSubmit(title, () => {
      setTitle('');
      setLocalError(null);
      setOpen(false);
    });
  }

  const quickBtnClass = 'h-[26px] px-2.5 text-[12px]';

  return (
    <div className="mt-1.5">
      {open && !disabledReason ? (
        <form
          className="flex flex-col gap-1.5 rounded-[var(--ws-radius-sm)] border border-primary bg-card p-2"
          onSubmit={handleSubmit}
        >
          <input
            ref={inputRef}
            type="text"
            className="h-[30px] w-full rounded-[var(--ws-radius-sm)] border border-[var(--ws-border-strong)] bg-card px-2 text-[13px] text-foreground"
            aria-label={t('board.quickCreateInColumnAria', { status: statusName })}
            aria-invalid={localError ? true : undefined}
            placeholder={t('board.quickCreatePlaceholder')}
            maxLength={240}
            autoFocus
            value={title}
            disabled={busy}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              if (localError) setLocalError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancel();
              }
            }}
          />
          {localError && (
            <p role="alert" className="m-0 text-xs text-[var(--ws-danger-fg)]">
              {localError}
            </p>
          )}
          <div className="flex items-center gap-1.5">
            <button type="submit" className={wsBtn({ variant: 'primary' }, quickBtnClass)} disabled={busy}>
              {t('board.create')}
            </button>
            <button type="button" className={wsBtn(undefined, quickBtnClass)} disabled={busy} onClick={cancel}>
              {t('board.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className="flex h-[30px] w-full cursor-pointer items-center rounded-[var(--ws-radius-sm)] border border-transparent bg-transparent px-2 text-[12px] font-medium text-[var(--ws-text-secondary)] hover:border-primary hover:bg-card hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={disabledReason ?? t('board.quickCreateAria')}
          title={disabledReason}
          disabled={busy || Boolean(disabledReason)}
          onClick={() => setOpen(true)}
        >
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          {disabledReason ? t('board.inactiveMemberDisabled') : t('board.quickCreate')}
        </button>
      )}
    </div>
  );
}
