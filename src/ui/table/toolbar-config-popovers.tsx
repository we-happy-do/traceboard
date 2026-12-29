'use client';

import { ArrowUpDown, Layers } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { reorderItemsByIds } from '@/shared/status-order';
import { defaultView, type BuiltinColumnKey, type ColumnKey, type GroupKey, type SortKey } from '@/shared/view-config';
import { useLocale } from '@/ui/i18n/locale-context';
import { WorkspacePopover } from '@/ui/workspace/popover';
import { SortableHandle, SortableList, SortableRow } from '@/ui/workspace/sortable-list';
import { appSelect, wsBtn } from '@/ui/workspace/styles';

const smallBtnClass = wsBtn(undefined, 'h-6.5 px-2 text-xs');
const smallPrimaryBtnClass = wsBtn({ variant: 'primary' }, 'h-6.5 px-2 text-xs');
const selectClass = cn(appSelect, 'h-7.5 w-auto rounded-sm border-input px-2 pr-7 text-[13px] leading-[1.45]');
const GROUP_SLOTS = [0, 1, 2] as const;

export function isDefaultSort(sort: readonly SortKey[]): boolean {
  return (
    sort.length === defaultView.sort.length &&
    sort.every((rule, index) => {
      const expected = defaultView.sort[index];
      return expected !== undefined && rule.key === expected.key && rule.direction === expected.direction;
    })
  );
}

export type GroupConfigPopoverProps = {
  configKey: string;
  groupBy: readonly GroupKey[];
  groupOptions: readonly GroupKey[];
  getColumnLabel: (key: ColumnKey) => string;
  onApply: (nextGroupBy: GroupKey[]) => void;
};

export function GroupConfigPopover({
  configKey,
  groupBy,
  groupOptions,
  getColumnLabel,
  onApply,
}: GroupConfigPopoverProps) {
  const { t } = useLocale();
  const [prevConfigKey, setPrevConfigKey] = useState(configKey);
  const [groupDraft, setGroupDraft] = useState<GroupKey[]>(() => [...groupBy]);
  const contentRef = useRef<HTMLDivElement>(null);
  const pendingSelectLevelRef = useRef<number | null>(null);

  if (prevConfigKey !== configKey) {
    setPrevConfigKey(configKey);
    setGroupDraft([...groupBy]);
  }

  useEffect(() => {
    const level = pendingSelectLevelRef.current;
    if (level === null) return;
    pendingSelectLevelRef.current = null;
    const select = contentRef.current?.querySelector<HTMLSelectElement>(`select[data-group-select-level="${level}"]`);
    if (select && !select.disabled) {
      select.focus();
    }
  }, [groupDraft]);

  return (
    <WorkspacePopover
      iconOnly
      label={t('tbl.tb.group')}
      icon={<Layers size={16} strokeWidth={1.75} aria-hidden="true" />}
      badge={groupBy.length}
      onDismiss={() => setGroupDraft([...groupBy])}
    >
      {(close) => (
        <div ref={contentRef} className="flex min-w-[17rem] flex-col gap-2.5">
          {groupDraft.length > 0 && (
            <SortableList
              as="ol"
              className="m-0 flex list-none flex-col gap-2 p-0"
              items={groupDraft}
              getId={(key) => key}
              getItemLabel={(key) => getColumnLabel(key)}
              optimistic={false}
              onReorder={(orderedIds) => setGroupDraft(orderedIds as GroupKey[])}
            >
              {(orderedKeys) =>
                orderedKeys.map((key, index) => (
                  <SortableRow
                    key={key}
                    id={key}
                    customHandle
                    handleLabel={t('tbl.tb.group.drag', { n: index + 1, label: getColumnLabel(key) })}
                    className="flex items-center gap-1.5 text-[13px]"
                  >
                    <SortableHandle />
                    <label className="inline-flex items-center gap-1.5">
                      <span>{t('tbl.tb.group.level', { n: index + 1 })}</span>
                      <select
                        data-group-select-level={index}
                        className={selectClass}
                        value={key}
                        onChange={(event) => {
                          const selected = event.target.value as GroupKey | '';
                          pendingSelectLevelRef.current = index;
                          setGroupDraft((prev) => {
                            const next = [...prev];
                            if (selected) next[index] = selected;
                            else next.splice(index, 1);
                            return next;
                          });
                        }}
                      >
                        <option value="">{t('tbl.tb.group.none')}</option>
                        {groupOptions.map((optionKey) => (
                          <option
                            key={optionKey}
                            value={optionKey}
                            disabled={groupDraft.includes(optionKey) && groupDraft[index] !== optionKey}
                          >
                            {getColumnLabel(optionKey)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </SortableRow>
                ))
              }
            </SortableList>
          )}
          {GROUP_SLOTS.filter((index) => index >= groupDraft.length).map((index) => (
            <div key={index} className="flex items-center gap-1.5 text-[13px]">
              <span className="inline-block w-6 shrink-0" aria-hidden="true" />
              <label className="inline-flex items-center gap-1.5">
                <span>{t('tbl.tb.group.level', { n: index + 1 })}</span>
                <select
                  data-group-select-level={index}
                  className={selectClass}
                  value=""
                  disabled={index > groupDraft.length}
                  onChange={(event) => {
                    const selected = event.target.value as GroupKey | '';
                    if (!selected) return;
                    pendingSelectLevelRef.current = index;
                    setGroupDraft((prev) => {
                      const next = [...prev];
                      next[index] = selected;
                      return next;
                    });
                  }}
                >
                  <option value="">{t('tbl.tb.group.none')}</option>
                  {groupOptions.map((key) => (
                    <option key={key} value={key} disabled={groupDraft.includes(key)}>
                      {getColumnLabel(key)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
          <div className="flex items-center justify-end gap-1.5 border-t border-border pt-2">
            <button
              type="button"
              className={smallBtnClass}
              disabled={groupBy.length === 0 && groupDraft.length === 0}
              onClick={() => {
                setGroupDraft([]);
                if (groupBy.length > 0) onApply([]);
                close();
              }}
            >
              {t('tbl.tb.clear')}
            </button>
            <button
              type="button"
              className={smallBtnClass}
              onClick={() => {
                setGroupDraft([...groupBy]);
                close();
              }}
            >
              {t('tbl.tb.cancel')}
            </button>
            <button
              type="button"
              className={smallPrimaryBtnClass}
              onClick={() => {
                onApply(groupDraft);
                close();
              }}
            >
              {t('tbl.tb.apply')}
            </button>
          </div>
        </div>
      )}
    </WorkspacePopover>
  );
}

export type SortConfigPopoverProps = {
  configKey: string;
  sort: readonly SortKey[];
  builtinColumns: readonly BuiltinColumnKey[];
  columnLabels: Record<BuiltinColumnKey, string>;
  onApply: (nextSort: SortKey[]) => void;
};

export function SortConfigPopover({ configKey, sort, builtinColumns, columnLabels, onApply }: SortConfigPopoverProps) {
  const { t } = useLocale();
  const [prevConfigKey, setPrevConfigKey] = useState(configKey);
  const [sortDraft, setSortDraft] = useState<SortKey[]>(() => sort.map((s) => ({ ...s })));

  if (prevConfigKey !== configKey) {
    setPrevConfigKey(configKey);
    setSortDraft(sort.map((s) => ({ ...s })));
  }

  return (
    <WorkspacePopover
      iconOnly
      label={t('tbl.tb.sort')}
      icon={<ArrowUpDown size={16} strokeWidth={1.75} aria-hidden="true" />}
      badge={sort.length}
      onDismiss={() => setSortDraft(sort.map((s) => ({ ...s })))}
    >
      {(close) => (
        <div className="flex min-w-[17rem] flex-col gap-2.5">
          {sortDraft.length > 0 && (
            <SortableList
              as="ol"
              className="m-0 flex list-none flex-col gap-1.5 p-0"
              items={sortDraft}
              getId={(rule) => rule.key}
              getItemLabel={(rule) => columnLabels[rule.key]}
              optimistic={false}
              onReorder={(orderedKeys) => setSortDraft((prev) => reorderItemsByIds(prev, orderedKeys, (r) => r.key))}
            >
              {(orderedRules) =>
                orderedRules.map((rule, index) => (
                  <SortableRow
                    key={rule.key}
                    id={rule.key}
                    customHandle
                    handleLabel={t('tbl.tb.sort.drag', { label: columnLabels[rule.key] })}
                    className="flex items-center justify-between gap-1.5 text-[13px]"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <SortableHandle />
                      <span className="w-4 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                        {index + 1}.
                      </span>
                      <span className="truncate">{columnLabels[rule.key]}</span>
                    </div>
                    <span className="inline-flex shrink-0 gap-1">
                      <button
                        type="button"
                        className={smallBtnClass}
                        onClick={() =>
                          setSortDraft((prev) =>
                            prev.map((s) =>
                              s.key === rule.key ? { ...s, direction: s.direction === 'asc' ? 'desc' : 'asc' } : s,
                            ),
                          )
                        }
                      >
                        {rule.direction === 'asc' ? t('tbl.tb.sort.asc') : t('tbl.tb.sort.desc')}
                      </button>
                      <button
                        type="button"
                        className={smallBtnClass}
                        onClick={() => setSortDraft((prev) => prev.filter((s) => s.key !== rule.key))}
                      >
                        {t('tbl.tb.sort.remove')}
                      </button>
                    </span>
                  </SortableRow>
                ))
              }
            </SortableList>
          )}
          <label className="flex items-center justify-between gap-2 text-[13px]">
            <span>{t('tbl.tb.sort.add')}</span>
            <select
              className={selectClass}
              value=""
              onChange={(event) => {
                const key = event.target.value as BuiltinColumnKey;
                if (key) setSortDraft((prev) => [...prev, { key, direction: 'asc' }]);
              }}
            >
              <option value="">{t('tbl.tb.sort.choose')}</option>
              {builtinColumns
                .filter((key) => !sortDraft.some((s) => s.key === key))
                .map((key) => (
                  <option key={key} value={key}>
                    {columnLabels[key]}
                  </option>
                ))}
            </select>
          </label>
          <div className="flex items-center justify-end gap-1.5 border-t border-border pt-2">
            <button
              type="button"
              className={smallBtnClass}
              disabled={isDefaultSort(sort) && isDefaultSort(sortDraft)}
              onClick={() => {
                const nextSort = defaultView.sort.map((s) => ({ ...s }));
                setSortDraft(nextSort);
                if (!isDefaultSort(sort)) onApply(nextSort);
                close();
              }}
            >
              {t('tbl.tb.reset')}
            </button>
            <button
              type="button"
              className={smallBtnClass}
              onClick={() => {
                setSortDraft(sort.map((s) => ({ ...s })));
                close();
              }}
            >
              {t('tbl.tb.cancel')}
            </button>
            <button
              type="button"
              className={smallPrimaryBtnClass}
              onClick={() => {
                onApply(sortDraft);
                close();
              }}
            >
              {t('tbl.tb.apply')}
            </button>
          </div>
        </div>
      )}
    </WorkspacePopover>
  );
}
