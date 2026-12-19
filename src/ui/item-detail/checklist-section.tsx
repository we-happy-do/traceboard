'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useId, useOptimistic, useState, useTransition } from 'react';
import type { Id } from '@/shared/contracts';
import type { WorkItemChecklistItem } from '@/server/work-items/comments';
import { cn } from '@/lib/utils';
import { useLocale } from '@/ui/i18n/locale-context';
import { SortableList, SortableRow } from '@/ui/workspace/sortable-list';
import * as ws from '@/ui/workspace/styles';
import { invalidateItemDetailCache } from './detail-prefetch';
import * as ds from './styles';
import {
  addChecklistAction,
  deleteChecklistAction,
  reorderChecklistsAction,
  updateChecklistAction,
  type CollaborationResult,
} from '@/actions/collaboration';

type Props = {
  projectId: Id;
  itemId: Id;
  checklists: WorkItemChecklistItem[];
  readOnly: boolean;
};

export function ChecklistSection({ projectId, itemId, checklists, readOnly }: Props) {
  const { t } = useLocale();
  const headingId = useId();
  const [updated, setUpdated] = useState<{ previous: WorkItemChecklistItem[]; items: WorkItemChecklistItem[] }>();
  const [title, setTitle] = useState('');
  const [renaming, setRenaming] = useState<{ id: Id; title: string } | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const savedItems = updated?.previous === checklists ? updated.items : checklists;
  const [items, setCompleted] = useOptimistic(
    savedItems,
    (current, { id, completed }: { id: Id; completed: boolean }) =>
      current.map((entry) => (entry.id === id ? { ...entry, completed } : entry)),
  );
  const completed = items.filter((entry) => entry.completed).length;

  function mutate(
    run: () => Promise<CollaborationResult<WorkItemChecklistItem[]>>,
    afterSave?: () => void,
    optimisticChange?: { id: Id; completed: boolean },
  ) {
    setError('');
    startTransition(async () => {
      if (optimisticChange) setCompleted(optimisticChange);
      try {
        const result = await run();
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setUpdated({ previous: checklists, items: result.data });
        invalidateItemDetailCache(projectId, itemId);
        afterSave?.();
      } catch {
        setError(t('dtl.checklist.updateFailed'));
      }
    });
  }

  return (
    <section
      className={cn(
        ws.appCardFlush,
        ds.itemCollaborationCard,
        !(items.length || readOnly) &&
          'flex flex-row items-center gap-2 [&>.app-card-body]:min-w-0 [&>.app-card-body]:flex-1 [&>.app-card-body]:p-0 [&>.app-card-header]:border-0 [&>.app-card-header]:p-0',
      )}
      aria-labelledby={headingId}
    >
      <div className={ws.appCardHeaderFlush}>
        <h2 id={headingId} className={ws.appCardTitle}>
          {t('dtl.checklist.title', { done: completed, total: items.length })}
        </h2>
      </div>
      <div className={cn(ws.appCardBodyFlush, ds.itemCollaborationBody)}>
        {items.length > 0 && (
          <progress
            className={ds.itemChecklistProgress}
            aria-label={t('dtl.checklist.progressAria')}
            aria-valuetext={t('dtl.checklist.progressText', { done: completed, total: items.length })}
            value={completed}
            max={items.length}
          />
        )}
        {error && (
          <p role="alert" className={cn(ws.wsAlert, 'm-0')}>
            {error}
          </p>
        )}
        {items.length > 0 &&
          (readOnly ? (
            <ul className={ds.itemChecklistRows}>
              {items.map((entry) => (
                <li key={entry.id} className={ds.itemChecklistRow} data-completed={entry.completed}>
                  <input
                    type="checkbox"
                    className={ds.itemChecklistCheckbox}
                    aria-label={entry.title}
                    checked={entry.completed}
                    disabled
                  />
                  <span className={ds.itemChecklistTitle}>{entry.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <SortableList
              as="ul"
              className={ds.itemChecklistRows}
              items={items}
              getId={(entry) => entry.id}
              disabled={pending}
              onReorder={(orderedIds) => mutate(() => reorderChecklistsAction(projectId, itemId, orderedIds))}
            >
              {(orderedItems) =>
                orderedItems.map((entry) => (
                  <SortableRow
                    key={entry.id}
                    id={entry.id}
                    handleLabel={t('dtl.checklist.dragHandle', { title: entry.title })}
                    disabled={pending || renaming?.id === entry.id}
                    className={ds.itemChecklistRow}
                    data-completed={entry.completed}
                  >
                    <input
                      type="checkbox"
                      className={ds.itemChecklistCheckbox}
                      aria-label={entry.title}
                      checked={entry.completed}
                      disabled={pending}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        mutate(
                          () => updateChecklistAction(projectId, itemId, entry.id, { completed: checked }),
                          undefined,
                          {
                            id: entry.id,
                            completed: checked,
                          },
                        );
                      }}
                    />
                    {renaming?.id === entry.id ? (
                      <form
                        className={cn(ds.itemCollaborationControls, ds.itemChecklistRename)}
                        onSubmit={(event) => {
                          event.preventDefault();
                          mutate(
                            () => updateChecklistAction(projectId, itemId, entry.id, { title: renaming.title }),
                            () => setRenaming(null),
                          );
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== 'Escape') return;
                          event.preventDefault();
                          event.stopPropagation();
                          event.nativeEvent.stopImmediatePropagation();
                          setRenaming(null);
                        }}
                      >
                        <input
                          className={cn(ws.appInput, 'min-w-0 flex-[1_1_100px]')}
                          aria-label={t('dtl.checklist.nameAria')}
                          autoFocus
                          required
                          maxLength={240}
                          value={renaming.title}
                          disabled={pending}
                          onChange={(event) => setRenaming({ id: entry.id, title: event.currentTarget.value })}
                        />
                        <button
                          className={ws.wsBtn({ size: 'compact' })}
                          type="submit"
                          disabled={pending || !renaming.title.trim()}
                        >
                          {t('dtl.save')}
                        </button>
                        <button
                          className={ws.wsBtn({ size: 'compact' })}
                          type="button"
                          disabled={pending}
                          onClick={() => setRenaming(null)}
                        >
                          {t('dtl.cancel')}
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          className={ds.itemChecklistRenameBtn}
                          type="button"
                          disabled={pending}
                          title={t('dtl.checklist.rename')}
                          onClick={() => setRenaming({ id: entry.id, title: entry.title })}
                        >
                          {entry.title}
                        </button>
                        <div className={ds.itemCollaborationControls}>
                          <button
                            className={ws.wsBtn({ size: 'compact' })}
                            type="button"
                            disabled={pending}
                            title={t('dtl.delete')}
                            onClick={() => mutate(() => deleteChecklistAction(projectId, itemId, entry.id))}
                          >
                            <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                            <span className="item-delete-label">{t('dtl.delete')}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </SortableRow>
                ))
              }
            </SortableList>
          ))}
        {readOnly ? (
          items.length === 0 && <p className={ds.itemCollaborationEmpty}>{t('dtl.checklist.empty')}</p>
        ) : (
          <form
            className={cn(ds.itemCollaborationControls, 'item-checklist-add')}
            onSubmit={(event) => {
              event.preventDefault();
              mutate(
                () => addChecklistAction(projectId, itemId, title),
                () => setTitle(''),
              );
            }}
          >
            <input
              className={cn(ws.appInput, 'min-w-0 flex-[1_1_100px]')}
              aria-label={t('dtl.checklist.newAria')}
              placeholder={t('dtl.checklist.placeholder')}
              required
              maxLength={240}
              value={title}
              disabled={pending}
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
            <button
              className={ws.wsBtn({ size: 'compact' })}
              type="submit"
              aria-label={t('dtl.checklist.addAria')}
              disabled={pending || !title.trim()}
            >
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              {t('dtl.checklist.add')}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
