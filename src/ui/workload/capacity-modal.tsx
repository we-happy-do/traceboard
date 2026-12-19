'use client';

import { X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { SaveCapacityConfigInput } from '@/actions/workload';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Id } from '@/shared/contracts';
import type { MonthCapacitySnapshot } from '@/server/reporting/capacity';
import { cn } from '@/lib/utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { appInput, wsBtn, wsScrollX } from '@/ui/workspace/styles';
import { wlLinkBtn, wlModalBox, wlModalSection, wlModalSectionTitle, wlModalTable } from './styles';

export type CapacityModalMember = {
  userId: Id;
  displayName: string;
};

type Props = {
  open: boolean;
  month: string;
  period?: 'month' | 'week';
  snapshot: MonthCapacitySnapshot & { canEditWorkspace: boolean; editableMemberIds: Id[] };
  activeMembers: readonly CapacityModalMember[];
  saveAction: (input: SaveCapacityConfigInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  onClose: () => void;
  onSaved: () => void;
};

type MemberDraft = {
  daysText: string;
  note: string;
};

function parseDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return Number.NaN;
  return num;
}

function hasAtMostTwoDecimals(n: number): boolean {
  return Math.round(n * 100) / 100 === n;
}

export function CapacityModal({
  open,
  month,
  period = 'month',
  snapshot,
  activeMembers,
  saveAction,
  onClose,
  onSaved,
}: Props) {
  const { t } = useLocale();
  const editableSet = useMemo(() => new Set(snapshot.editableMemberIds), [snapshot.editableMemberIds]);

  const [defaultMonthly, setDefaultMonthly] = useState(String(snapshot.defaults.defaultMonthlyCapacity));
  const [defaultWeekly, setDefaultWeekly] = useState(String(snapshot.defaults.defaultWeeklyCapacity));
  const [monthOverrideText, setMonthOverrideText] = useState(
    snapshot.monthOverride ? String(snapshot.monthOverride.workingDays) : '',
  );
  const [memberDrafts, setMemberDrafts] = useState<Record<Id, MemberDraft>>(() => {
    const initial: Record<Id, MemberDraft> = {};
    for (const m of activeMembers) {
      const ov = snapshot.memberOverrides[m.userId];
      initial[m.userId] = {
        daysText: ov ? String(ov.availableDays) : '',
        note: ov?.note ?? '',
      };
    }
    return initial;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleRequestClose() {
    if (submitting) return;
    setError(null);
    onClose();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      handleRequestClose();
    }
  }

  const parsedMonthly = parseDecimal(defaultMonthly);
  const parsedMonthOverride = parseDecimal(monthOverrideText);
  const effectiveCompanyPreview =
    parsedMonthOverride !== null && Number.isFinite(parsedMonthOverride) && parsedMonthOverride > 0
      ? String(parsedMonthOverride)
      : parsedMonthly !== null && Number.isFinite(parsedMonthly) && parsedMonthly > 0
        ? String(parsedMonthly)
        : String(snapshot.effectiveCompanyDays);

  const updateMemberDraft = (userId: Id, patch: Partial<MemberDraft>) => {
    setMemberDrafts((prev) => ({
      ...prev,
      [userId]: {
        daysText: prev[userId]?.daysText ?? '',
        note: prev[userId]?.note ?? '',
        ...patch,
      },
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const payload: SaveCapacityConfigInput = { month };
    let hasChanges = false;

    if (snapshot.canEditWorkspace) {
      const nextMonthly = parseDecimal(defaultMonthly);
      const nextWeekly = parseDecimal(defaultWeekly);
      if (
        nextMonthly === null ||
        !Number.isFinite(nextMonthly) ||
        nextMonthly <= 0 ||
        nextMonthly > 31 ||
        !hasAtMostTwoDecimals(nextMonthly)
      ) {
        setError(t('wl.cap.errDefaultMonthly'));
        return;
      }
      if (
        nextWeekly === null ||
        !Number.isFinite(nextWeekly) ||
        nextWeekly <= 0 ||
        nextWeekly > 7 ||
        !hasAtMostTwoDecimals(nextWeekly)
      ) {
        setError(t('wl.cap.errDefaultWeekly'));
        return;
      }

      const changedDefaults: NonNullable<SaveCapacityConfigInput['defaults']> = {};
      if (nextMonthly !== snapshot.defaults.defaultMonthlyCapacity) {
        changedDefaults.defaultMonthlyCapacity = nextMonthly;
      }
      if (nextWeekly !== snapshot.defaults.defaultWeeklyCapacity) {
        changedDefaults.defaultWeeklyCapacity = nextWeekly;
      }
      if (Object.keys(changedDefaults).length > 0) {
        payload.defaults = changedDefaults;
        hasChanges = true;
      }

      const nextMonthDays = parseDecimal(monthOverrideText);
      if (nextMonthDays !== null) {
        if (
          !Number.isFinite(nextMonthDays) ||
          nextMonthDays <= 0 ||
          nextMonthDays > 31 ||
          !hasAtMostTwoDecimals(nextMonthDays)
        ) {
          setError(t('wl.cap.errMonthOverride', { month }));
          return;
        }
      }
      const prevMonthDays = snapshot.monthOverride?.workingDays ?? null;
      if (nextMonthDays !== prevMonthDays) {
        payload.monthOverride = { workingDays: nextMonthDays };
        hasChanges = true;
      }
    }

    const changedMemberOverrides: NonNullable<SaveCapacityConfigInput['memberOverrides']> = [];
    for (const member of activeMembers) {
      if (!editableSet.has(member.userId)) continue;
      const draft = memberDrafts[member.userId] ?? { daysText: '', note: '' };
      const nextDays = parseDecimal(draft.daysText);
      const nextNote = draft.note.trim();

      if (nextDays === null && nextNote.length > 0) {
        setError(t('wl.cap.errNoteNeedsDays', { name: member.displayName }));
        return;
      }

      if (nextDays !== null) {
        if (!Number.isFinite(nextDays) || nextDays < 0 || nextDays > 31 || !hasAtMostTwoDecimals(nextDays)) {
          setError(t('wl.cap.errMemberDays', { name: member.displayName }));
          return;
        }
        if (nextNote.length > 120) {
          setError(t('wl.cap.errNoteLength', { name: member.displayName }));
          return;
        }
      }

      const prev = snapshot.memberOverrides[member.userId];
      const prevDays = prev ? prev.availableDays : null;
      const prevNote = prev?.note ?? '';

      if (nextDays !== prevDays || (nextDays !== null && nextNote !== prevNote)) {
        changedMemberOverrides.push({
          userId: member.userId,
          availableDays: nextDays,
          note: nextDays !== null ? nextNote : '',
        });
        hasChanges = true;
      }
    }

    if (changedMemberOverrides.length > 0) {
      payload.memberOverrides = changedMemberOverrides;
    }

    if (!hasChanges) {
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      const res = await saveAction(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSaved();
    } catch {
      setError(t('wl.cap.errSave'));
    } finally {
      setSubmitting(false);
    }
  };

  const suffixInputClass = cn(appInput, 'w-full pr-12 tabular-nums');
  const suffixClass = 'pointer-events-none absolute right-2.5 text-[12px] text-muted-foreground';

  return (
    <Dialog open={open} preventClose={submitting} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[calc(100vh-3rem)] w-[calc(100vw-2rem)] max-w-[640px]">
        <form className="flex max-h-[calc(100vh-48px)] flex-col" noValidate onSubmit={handleSubmit}>
          <DialogHeader className="flex items-start justify-between gap-3 border-b border-border px-4 pt-5 pb-4 sm:px-6">
            <div>
              <DialogTitle className="m-0 text-lg font-bold text-foreground">{t('wl.cap.title')}</DialogTitle>
              <DialogDescription className="mt-1 mb-0 text-xs text-[var(--ws-text-secondary)]">
                {period === 'week' ? t('wl.cap.descWeek', { month }) : t('wl.cap.descMonth', { month })}
              </DialogDescription>
            </div>
            <button
              type="button"
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border-0 bg-transparent text-[20px] leading-none text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t('wl.cap.close')}
              disabled={submitting}
              onClick={handleRequestClose}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </DialogHeader>

          {error && (
            <div className="px-4 pt-3 sm:px-6">
              <div
                className="rounded-[var(--ws-radius-sm)] border border-danger-border bg-danger-surface px-3 py-2.5 text-[13px] text-destructive"
                role="alert"
              >
                {error}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-[18px] overflow-y-auto px-4 py-[18px] sm:px-6" tabIndex={0}>
            {!snapshot.canEditWorkspace && (
              <div className="wl-modal-permission-note rounded-[var(--ws-radius-sm)] border border-[var(--ws-status-started-border)] bg-accent px-3 py-[9px] text-[12px] text-[var(--ws-status-started-fg)]">
                {t('wl.cap.permissionNote')}
              </div>
            )}

            {/* Section 1: Company Defaults */}
            <section className={wlModalSection}>
              <h3 className={wlModalSectionTitle}>{t('wl.cap.sectionDefaults')}</h3>
              <div className={cn(wlModalBox, 'grid grid-cols-2 gap-3')}>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium text-[var(--ws-text-secondary)]">
                    {t('wl.cap.defaultMonthlyLabel')}
                  </span>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      className={suffixInputClass}
                      min="0.01"
                      max="31"
                      step="0.01"
                      value={defaultMonthly}
                      disabled={!snapshot.canEditWorkspace || submitting}
                      onChange={(e) => setDefaultMonthly(e.target.value)}
                    />
                    <span className={suffixClass}>{t('wl.cap.perMonth')}</span>
                  </div>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium text-[var(--ws-text-secondary)]">
                    {t('wl.cap.defaultWeeklyLabel')}
                  </span>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      className={suffixInputClass}
                      min="0.01"
                      max="7"
                      step="0.01"
                      value={defaultWeekly}
                      disabled={!snapshot.canEditWorkspace || submitting}
                      onChange={(e) => setDefaultWeekly(e.target.value)}
                    />
                    <span className={suffixClass}>{t('wl.cap.perWeek')}</span>
                  </div>
                </label>
              </div>
            </section>

            {/* Section 2: Specific Month Override */}
            <section className={wlModalSection}>
              <h3 className={wlModalSectionTitle}>{t('wl.cap.sectionMonth', { month })}</h3>
              <div className={cn(wlModalBox, 'flex flex-wrap items-center gap-2.5')}>
                <span className="inline-flex h-9 items-center rounded-[var(--ws-radius-sm)] border border-border bg-card px-2.5 text-[13px] font-semibold tabular-nums">
                  {month}
                </span>
                <div className="relative flex w-24 items-center">
                  <input
                    type="number"
                    className={suffixInputClass}
                    aria-label={t('wl.cap.ariaMonthDays', { month })}
                    min="0.01"
                    max="31"
                    step="0.01"
                    placeholder={defaultMonthly || '21'}
                    value={monthOverrideText}
                    disabled={!snapshot.canEditWorkspace || submitting}
                    onChange={(e) => setMonthOverrideText(e.target.value)}
                  />
                  <span className={suffixClass}>{t('wl.cap.dayUnit')}</span>
                </div>
                <span className="min-w-[160px] flex-1 text-[12px] text-[var(--ws-text-secondary)]">
                  {t('wl.cap.monthHelper')}
                </span>
                <button
                  type="button"
                  className={wlLinkBtn}
                  disabled={!snapshot.canEditWorkspace || submitting || monthOverrideText === ''}
                  onClick={() => setMonthOverrideText('')}
                >
                  {t('wl.cap.restoreDefault')}
                </button>
              </div>
            </section>

            {/* Section 3: Member Personal Overrides */}
            <section className={wlModalSection}>
              <h3 className={wlModalSectionTitle}>{t('wl.cap.sectionMembers', { month })}</h3>
              <p className="m-0 text-[12px] text-[var(--ws-text-secondary)]">
                {t('wl.cap.membersDesc', { days: effectiveCompanyPreview })}
              </p>
              {activeMembers.length === 0 ? (
                <div className={cn(wlModalBox, 'text-center text-[13px] text-muted-foreground')}>
                  {t('wl.cap.noMembers')}
                </div>
              ) : (
                <div
                  className={cn(wsScrollX, 'rounded-[var(--ws-radius-md)] border border-border bg-card')}
                  tabIndex={0}
                >
                  <table className={wlModalTable}>
                    <thead>
                      <tr>
                        <th scope="col">{t('wl.cap.colMember')}</th>
                        <th scope="col">{t('wl.cap.colAvailable')}</th>
                        <th scope="col">{t('wl.cap.colNote')}</th>
                        <th scope="col" className="!text-right whitespace-nowrap">
                          {t('wl.cap.colActions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeMembers.map((member) => {
                        const canEditRow = editableSet.has(member.userId);
                        const draft = memberDrafts[member.userId] ?? { daysText: '', note: '' };
                        const hasOverride = draft.daysText.trim() !== '';
                        return (
                          <tr key={member.userId}>
                            <td className="font-semibold whitespace-nowrap">{member.displayName}</td>
                            <td>
                              <input
                                type="number"
                                className={cn(
                                  appInput,
                                  'w-[84px] tabular-nums',
                                  hasOverride && 'border-primary bg-accent',
                                )}
                                aria-label={t('wl.cap.ariaMemberDays', { name: member.displayName, month })}
                                min="0"
                                max="31"
                                step="0.01"
                                placeholder={effectiveCompanyPreview}
                                value={draft.daysText}
                                disabled={!canEditRow || submitting}
                                onChange={(e) => updateMemberDraft(member.userId, { daysText: e.target.value })}
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className={cn(appInput, 'w-full min-w-[150px]')}
                                aria-label={t('wl.cap.ariaMemberNote', { name: member.displayName })}
                                maxLength={120}
                                placeholder={t('wl.cap.notePlaceholder')}
                                value={draft.note}
                                disabled={!canEditRow || submitting}
                                onChange={(e) => updateMemberDraft(member.userId, { note: e.target.value })}
                              />
                            </td>
                            <td className="!text-right whitespace-nowrap">
                              {!canEditRow ? (
                                <span className="text-[12px] text-muted-foreground">{t('wl.cap.viewOnly')}</span>
                              ) : hasOverride ? (
                                <button
                                  type="button"
                                  className={wlLinkBtn}
                                  disabled={submitting}
                                  onClick={() => updateMemberDraft(member.userId, { daysText: '', note: '' })}
                                >
                                  {t('wl.cap.reset')}
                                </button>
                              ) : (
                                <span className="text-[12px] text-muted-foreground">{t('wl.cap.inheritDefault')}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border bg-[var(--ws-surface-subtle)] px-4 py-3.5 sm:px-6">
            <span className="text-[12px] text-muted-foreground">{t('wl.cap.footerHint')}</span>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" className={wsBtn()} disabled={submitting} onClick={handleRequestClose}>
                {t('wl.cap.cancel')}
              </button>
              <button type="submit" className={wsBtn({ variant: 'primary' })} disabled={submitting}>
                {submitting ? t('wl.cap.saving') : t('wl.cap.save')}
              </button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
