'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { updateProjectProfileAction } from '@/actions/project-lifecycle';
import type { ProjectRef } from '@/server/projects/access';
import type { ProjectColor } from '@/shared/contracts';
import { useLocale } from '@/ui/i18n/locale-context';
import { cn } from '@/lib/utils';
import { ProjectColorPicker } from '@/ui/projects/project-color-picker';
import * as ws from '@/ui/workspace/styles';
import { notifySuccess } from '@/ui/workspace/toast';

export type ProjectGeneralPanelProps = {
  project: ProjectRef;
};

export function ProjectGeneralPanel({ project }: ProjectGeneralPanelProps) {
  const { t } = useLocale();
  const router = useRouter();
  const baseId = useId();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [color, setColor] = useState<ProjectColor | null>(project.color);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isArchived = Boolean(project.archivedAt);
  const disabled = isArchived || pending;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isArchived) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t('set.gen.nameRequired'));
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await updateProjectProfileAction(project.id, {
          name: trimmedName,
          description: description.trim(),
          color,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        notifySuccess(t('set.gen.saved'));
        router.refresh();
      } catch {
        setError(t('set.gen.saveFailed'));
      }
    });
  }

  return (
    <section className={ws.appCard}>
      <div className={ws.appCardHeader}>
        <h2 className={ws.appCardTitle}>{t('set.gen.title')}</h2>
        <span className={ws.appCardMeta}>{t('set.gen.codeMeta', { code: project.code })}</span>
      </div>
      <div className={ws.appCardBody}>
        {isArchived && (
          <p className="mt-0 mb-4 rounded-[var(--ws-radius-sm)] border border-[var(--ws-warn-border)] bg-[var(--ws-warn-bg)] px-3 py-2 text-xs text-[var(--ws-warn-fg)]">
            {t('set.gen.archivedNote')}
          </p>
        )}
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
            <div className={ws.appField}>
              <span className={ws.appLabel}>{t('set.gen.code')}</span>
              <div className="flex h-9 items-center justify-between rounded-[var(--ws-radius-sm)] border border-[var(--ws-border)] bg-[var(--ws-bg)] px-3 text-sm">
                <span className={ws.wsProjectCode}>{project.code}</span>
                <span className="text-[11px] text-[var(--ws-text-secondary)]">{t('set.gen.immutable')}</span>
              </div>
            </div>
            <label className={ws.appField} htmlFor={`${baseId}-name`}>
              <span className={ws.appLabel}>{t('set.gen.name')}</span>
              <input
                id={`${baseId}-name`}
                className={ws.appInput}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
                disabled={disabled}
              />
            </label>
          </div>

          <label className={ws.appField} htmlFor={`${baseId}-desc`}>
            <span className="flex items-center justify-between">
              <span className={ws.appLabel}>{t('set.gen.desc')}</span>
              <span className="text-xs text-[var(--ws-text-secondary)]" aria-hidden="true">
                {description.length}/500
              </span>
            </span>
            <textarea
              id={`${baseId}-desc`}
              className={cn(ws.appInput, 'h-auto min-h-[84px] resize-y py-2')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={t('set.gen.descPh')}
              disabled={disabled}
            />
          </label>

          <ProjectColorPicker value={color} onChange={setColor} disabled={disabled} />

          {error && (
            <p role="alert" className={cn(ws.wsAlert, 'm-0')}>
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <button type="submit" className={ws.wsBtn({ variant: 'primary', size: 'inline' })} disabled={disabled}>
              {pending ? t('set.common.saving') : t('set.gen.save')}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
