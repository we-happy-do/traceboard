'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useLocale } from '@/ui/i18n/locale-context';

export function DetailRail({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { locale } = useLocale();
  useEffect(() => {
    const origin = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role="dialog"],[role="menu"]'))
        close.current?.click();
    }
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside
      tabIndex={-1}
      aria-label={label}
      ref={ref}
      className="fixed top-24 right-3 bottom-3 z-30 w-[400px] overflow-y-auto rounded-[var(--ws-radius-md)] border border-border bg-card shadow-lg outline-none min-[1600px]:w-[440px] min-[1600px]:shadow-none"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-muted px-3 py-2 text-xs font-medium">
        <span>{label}</span>
        <button
          ref={close}
          className="rounded p-1 hover:bg-accent"
          type="button"
          onClick={onClose}
          aria-label={locale === 'en' ? 'Close details' : '关闭明细'}
        >
          <X size={16} />
        </button>
      </div>
      {children}
    </aside>
  );
}
