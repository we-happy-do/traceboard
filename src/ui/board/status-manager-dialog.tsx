'use client';

import { ArrowRight, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type FormEvent } from 'react';
import type { ManageProjectStatusInput } from '@/actions/project';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  itemTypeSchema,
  statusCategorySchema,
  type Id,
  type ItemType,
  type StatusCategory,
  type StatusColor,
} from '@/shared/contracts';
import type { MessageKey } from '@/shared/i18n';
import type { Status } from '@/shared/work-item-types';
import { statusLabel } from '@/shared/i18n/status';
import { useLocale } from '@/ui/i18n/locale-context';
import { getTypeLabels } from '@/ui/table/config';
import { SortableHandle, SortableList, SortableRow } from '@/ui/workspace/sortable-list';
import { resolveStatusColor, statusColorOptions } from '@/ui/workspace/status-colors';
import type { ProjectWorkflowConfig } from '@/shared/workflow-helpers';

import { cn } from '@/lib/utils';
import { wsAlert, wsBtn, wsDialogBody, wsStatusDot, wsStatusPill } from '@/ui/workspace/styles';
import { StatusTypeFields } from '../workspace/status-type-fields';
import * as bs from './styles';

type ManageStatusFn = (raw: ManageProjectStatusInput) => Promise<{ ok: true } | { ok: false; error: string }>;

type Props = {
  projectId: Id;
  open: boolean;
  focusAdd?: boolean;
  statuses: Status[];
  workflow?: ProjectWorkflowConfig;
  manageStatus: ManageStatusFn;
  onClose: () => void;
};

export function StatusManagerDialog({
  projectId,
  open,
  focusAdd = false,
  statuses,
  workflow,
  manageStatus,
  onClose,
}: Props) {
  const { t } = useLocale();
  const router = useRouter();
  const addFormRef = useRef<HTMLFormElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<StatusCategory>('started');
  const [newColor, setNewColor] = useState<StatusColor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function resetAddDraft() {
    addFormRef.current?.reset();
    setNewName('');
    setNewCategory('started');
    setNewColor(null);
  }

  function handleRequestClose() {
    if (pending) return;
    setError(null);
    resetAddDraft();
    onClose();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      handleRequestClose();
    }
  }

  function runMutation(input: ManageProjectStatusInput, onSuccess?: () => void, onFailure?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await manageStatus(input);
        if (!result.ok) {
          setError(result.error);
          onFailure?.();
          return;
        }
        onSuccess?.();
        router.refresh();
      } catch {
        setError(t('shl.bd.sm.opFailed'));
        onFailure?.();
      }
    });
  }

  function handleAddSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError(t('shl.bd.sm.nameRequired'));
      addInputRef.current?.focus();
      return;
    }
    const form = event.currentTarget;
    runMutation(
      {
        kind: 'save',
        name: trimmed,
        category: newCategory,
        color: newColor,
        applicableTypes: new FormData(form).getAll('applicableTypes').map((value) => itemTypeSchema.parse(value)),
      },
      () => {
        resetAddDraft();
      },
    );
  }

  return (
    <Dialog open={open} preventClose={pending} onOpenChange={handleOpenChange}>
      <DialogContent
        className="w-[min(44rem,calc(100vw-1.5rem))] max-h-[calc(100vh-2rem)]"
        initialFocus={focusAdd ? addInputRef : undefined}
      >
        <DialogHeader>
          <DialogTitle>{t('shl.bd.sm.title')}</DialogTitle>
          <button
            type="button"
            className={wsBtn(undefined, bs.btnIcon)}
            aria-label={t('shl.bd.sm.close')}
            disabled={pending}
            onClick={handleRequestClose}
          >
            <X size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </DialogHeader>

        <div className={cn(wsDialogBody, 'max-h-[calc(100vh-10rem)] overflow-y-auto')} tabIndex={0}>
          {error && (
            <p role="alert" className={cn(wsAlert, 'm-0')}>
              {error}
            </p>
          )}

          <form
            ref={addFormRef}
            className="flex flex-col gap-2 rounded-[var(--ws-radius-md)] border border-border bg-[var(--ws-surface-subtle)] px-3 py-2.5"
            onSubmit={handleAddSubmit}
          >
            <StatusTypeFields disabled={pending} />
            <div className="flex flex-wrap items-end gap-2">
              <label className={cn(bs.statusField, 'flex-[1_1_11rem]')}>
                <span className={bs.statusLabelText}>{t('shl.bd.sm.newName')}</span>
                <input
                  ref={addInputRef}
                  type="text"
                  className={bs.statusInput}
                  aria-label={t('shl.bd.sm.newName')}
                  placeholder={t('shl.bd.sm.namePlaceholder')}
                  maxLength={120}
                  value={newName}
                  disabled={pending}
                  onChange={(event) => setNewName(event.currentTarget.value)}
                />
              </label>
              <label className={bs.statusField}>
                <span className={bs.statusLabelText}>{t('shl.bd.sm.category')}</span>
                <select
                  className={bs.statusSelect}
                  aria-label={t('shl.bd.sm.newCategoryAria')}
                  value={newCategory}
                  disabled={pending}
                  onChange={(event) => setNewCategory(event.currentTarget.value as StatusCategory)}
                >
                  {statusCategorySchema.options.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(categoryKeys[cat])}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={wsBtn({ variant: 'primary' })} disabled={pending}>
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                {t('shl.bd.sm.add')}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={bs.statusLabelText}>{t('shl.bd.sm.color')}</span>
              <ColorSwatchPicker
                value={newColor}
                category={newCategory}
                disabled={pending}
                labelPrefix={t('shl.bd.sm.newColor')}
                onChange={setNewColor}
              />
            </div>
          </form>

          <SortableList
            as="ol"
            className="m-0 flex list-none flex-col gap-2 p-0"
            items={statuses}
            getId={(status) => status.id}
            disabled={pending}
            onReorder={(orderedIds) => runMutation({ kind: 'reorder-all', orderedIds })}
          >
            {(orderedStatuses) =>
              orderedStatuses.map((status) => (
                <StatusManagerRow
                  key={status.id}
                  status={status}
                  defaultTypes={
                    workflow
                      ? itemTypeSchema.options.filter((type) => workflow.typeDefaults[type] === status.id)
                      : status.isDefault
                        ? ['task']
                        : []
                  }
                  pending={pending}
                  onValidationError={(msg) => setError(msg)}
                  onMutate={runMutation}
                />
              ))
            }
          </SortableList>
        </div>

        <DialogFooter className="flex-wrap">
          <Link href={`/projects/${projectId}/settings#workflow-rules`} className={wsBtn()}>
            {t('shl.bd.sm.goSettings')}
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <button type="button" className={wsBtn()} disabled={pending} onClick={handleRequestClose}>
            {t('shl.bd.sm.done')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const categoryKeys: Record<StatusCategory, MessageKey> = {
  unstarted: 'shl.bd.cat.unstarted',
  started: 'shl.bd.cat.started',
  completed: 'shl.bd.cat.completed',
};

function StatusManagerRow({
  status,
  defaultTypes,
  pending,
  onValidationError,
  onMutate,
}: {
  status: Status;
  defaultTypes: ItemType[];
  pending: boolean;
  onValidationError: (message: string) => void;
  onMutate: (input: ManageProjectStatusInput, onSuccess?: () => void, onFailure?: () => void) => void;
}) {
  const { t, locale } = useLocale();
  const typeLabels = getTypeLabels(locale);
  const [prevStatus, setPrevStatus] = useState(status);
  const displayName = statusLabel(status.name, t);
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftColor, setDraftColor] = useState<StatusColor | null>(status.color);

  if (prevStatus !== status) {
    setPrevStatus(status);
    setDraftName(null);
    setDraftColor(status.color);
  }

  const effectiveColor = resolveStatusColor(draftColor, status.category);

  function saveRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = (draftName === null || draftName === displayName ? status.name : draftName).trim();
    if (!trimmed) {
      onValidationError(t('shl.bd.sm.nameRequired'));
      return;
    }
    const applicableTypes = new FormData(event.currentTarget)
      .getAll('applicableTypes')
      .map((value) => itemTypeSchema.parse(value));
    onMutate({ kind: 'save', id: status.id, name: trimmed, color: draftColor, applicableTypes });
  }

  function pickColor(nextColor: StatusColor | null) {
    const trimmed = (draftName === null || draftName === displayName ? status.name : draftName).trim();
    if (!trimmed) {
      onValidationError(t('shl.bd.sm.nameRequired'));
      return;
    }
    const prevColor = status.color;
    setDraftColor(nextColor);
    onMutate({ kind: 'save', id: status.id, name: trimmed, color: nextColor }, undefined, () =>
      setDraftColor(prevColor),
    );
  }

  return (
    <SortableRow
      id={status.id}
      handleLabel={t('shl.bd.sm.dragAria', { name: displayName })}
      customHandle
      className={cn(bs.statusRow, !status.enabled && 'bg-[var(--ws-surface-subtle)] opacity-85')}
    >
      <div className="flex flex-col items-stretch gap-2">
        <form
          key={status.applicableTypes.join()}
          className="flex min-w-0 flex-none basis-auto flex-col items-stretch gap-2"
          onSubmit={saveRename}
        >
          <div className="flex items-center gap-2">
            <SortableHandle />
            <span className={wsStatusDot} data-status-color={effectiveColor} aria-hidden="true" />
            <input
              type="text"
              className={cn(bs.statusInput, 'board-status-name-input h-7 min-w-0 flex-1')}
              aria-label={t('shl.bd.sm.nameAria', { name: displayName })}
              maxLength={120}
              value={draftName ?? displayName}
              disabled={pending}
              onChange={(event) => setDraftName(event.currentTarget.value)}
            />
            <button type="submit" className={wsBtn(undefined, cn(bs.btnSm, 'shrink-0'))} disabled={pending}>
              {t('shl.bd.sm.save')}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
            <StatusTypeFields types={status.applicableTypes} disabled={pending} />
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <span className={wsStatusPill} data-category={status.category} data-status-color={effectiveColor}>
                {t(categoryKeys[status.category])}
              </span>
              {defaultTypes.map((type) => (
                <span key={type} className={bs.statusChipPrimary}>
                  {t('shl.bd.sm.typeDefault', { type: typeLabels[type] })}
                </span>
              ))}
              {!status.enabled && <span className={bs.statusChipMuted}>{t('shl.bd.sm.disabled')}</span>}
            </div>
          </div>
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ColorSwatchPicker
          value={draftColor}
          category={status.category}
          disabled={pending}
          labelPrefix={t('shl.bd.sm.colorAria', { name: displayName })}
          onChange={pickColor}
        />

        <div className="inline-flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={wsBtn(undefined, bs.btnSm)}
            aria-label={`${status.enabled ? t('shl.bd.sm.disable') : t('shl.bd.sm.enable')} ${displayName}`}
            disabled={pending || (status.enabled && defaultTypes.length > 0)}
            onClick={() => onMutate({ kind: 'toggle', id: status.id, enabled: !status.enabled })}
          >
            {status.enabled ? t('shl.bd.sm.disable') : t('shl.bd.sm.enable')}
          </button>
          {status.category === 'unstarted' &&
            status.enabled &&
            !status.isDefault &&
            status.applicableTypes.includes('task') && (
              <button
                type="button"
                className={wsBtn(undefined, bs.btnSm)}
                aria-label={t('shl.bd.sm.setDefaultAria', { name: displayName })}
                disabled={pending}
                onClick={() => onMutate({ kind: 'default', id: status.id })}
              >
                {t('shl.bd.sm.setDefault')}
              </button>
            )}
        </div>
      </div>
    </SortableRow>
  );
}

function ColorSwatchPicker({
  value,
  category,
  disabled,
  labelPrefix,
  onChange,
}: {
  value: StatusColor | null;
  category: StatusCategory;
  disabled: boolean;
  labelPrefix: string;
  onChange: (next: StatusColor | null) => void;
}) {
  const { t } = useLocale();
  const defaultColor = resolveStatusColor(null, category);
  const colorName = (value: StatusColor) => t(`shl.bd.color.${value}` as MessageKey);
  return (
    <div className="inline-flex flex-wrap items-center gap-1" role="group" aria-label={labelPrefix}>
      <button
        type="button"
        className="h-[22px] cursor-pointer rounded-full border border-border bg-card px-[7px] text-[11px] text-[var(--ws-text-secondary)] data-[active=true]:border-primary data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-primary"
        data-active={value === null ? 'true' : undefined}
        aria-pressed={value === null}
        title={t('shl.bd.sm.defaultByCategory', { color: colorName(defaultColor) })}
        disabled={disabled}
        onClick={() => onChange(null)}
      >
        {t('shl.bd.sm.default')}
      </button>
      {statusColorOptions.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            className="inline-flex size-[22px] cursor-pointer items-center justify-center rounded-full border border-transparent bg-transparent p-0 data-[active=true]:border-foreground data-[active=true]:bg-muted"
            data-active={active ? 'true' : undefined}
            aria-label={`${labelPrefix} ${colorName(option.value)}`}
            aria-pressed={active}
            title={colorName(option.value)}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            <span className="block size-3 rounded-full" style={{ backgroundColor: option.swatch }} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
