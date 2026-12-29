'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from 'react';
import type { ChangeSettingsResult } from '@/actions/project';
import type { ErrorCode } from '@/shared/contracts';
import { cn } from '@/lib/utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { wsAlert } from '@/ui/workspace/styles';

export type SettingsSectionAction = (formData: FormData) => Promise<ChangeSettingsResult>;

export const FormPendingContext = createContext(false);

type SectionContextValue = {
  runAction: (action: SettingsSectionAction, formData?: FormData) => Promise<boolean>;
  reportError: (message: string | null) => void;
};

const SettingsSectionContext = createContext<SectionContextValue | null>(null);

function isNextControlFlowError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('digest' in error)) return false;
  const digest = String((error as { digest?: unknown }).digest ?? '');
  return digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_NOT_FOUND');
}

export function SettingsSectionProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);

  const reportError = useCallback((message: string | null) => {
    setErrorCode(null);
    setErrorMessage(message);
  }, []);

  useEffect(() => {
    if (errorMessage || errorCode) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errorCode, errorMessage]);

  async function runAction(action: SettingsSectionAction, formData: FormData = new FormData()): Promise<boolean> {
    setErrorCode(null);
    setErrorMessage(null);
    try {
      const result = await action(formData);
      if (result.ok) return true;
      setErrorCode(result.code);
      return false;
    } catch (error) {
      if (isNextControlFlowError(error)) throw error;
      setErrorCode('invalid');
      return false;
    }
  }

  return (
    <SettingsSectionContext.Provider value={{ runAction, reportError }}>
      {(errorMessage || errorCode) && (
        <p ref={errorRef} role="alert" className={cn(wsAlert, 'mb-4 scroll-mt-20')}>
          {errorMessage ?? (errorCode === 'conflict' ? t('set.page.errConflict') : t('set.page.errGeneric'))}
        </p>
      )}
      {children}
    </SettingsSectionContext.Provider>
  );
}

export function useSettingsSectionAction() {
  const ctx = useContext(SettingsSectionContext);
  if (ctx) return ctx.runAction;
  return async (action: SettingsSectionAction, formData: FormData = new FormData()) => {
    const result = await action(formData);
    return result.ok;
  };
}

export function useSettingsSectionReportError(): (message: string | null) => void {
  const ctx = useContext(SettingsSectionContext);
  return ctx?.reportError ?? (() => {});
}

export function SettingsActionForm({
  action,
  className,
  resetOnSuccess = false,
  onSuccess,
  children,
}: {
  action: SettingsSectionAction;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
  children: ReactNode;
}) {
  const runAction = useSettingsSectionAction();
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const ok = await runAction(action, formData);
      if (ok) {
        if (resetOnSuccess) form.reset();
        onSuccess?.();
      }
    });
  }

  return (
    <form className={className} onSubmit={handleSubmit}>
      <FormPendingContext.Provider value={pending}>{children}</FormPendingContext.Provider>
    </form>
  );
}
