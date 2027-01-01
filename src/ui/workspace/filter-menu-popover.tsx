'use client';
import {
  CalendarDays,
  CalendarClock,
  ChevronRight,
  CircleDot,
  Flag,
  Hash,
  Layers,
  SlidersHorizontal,
  Tag,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { StatusColor } from '@/shared/contracts';
import { boardFilters } from '@/shared/board-model';
import { statusLabel } from '@/shared/i18n/status';
import { CUSTOM_FIELD_EMPTY_FILTER, resolveFilters } from '@/shared/view-config';
import { countActiveFilters } from '@/shared/workspace-model';
import { useLocale } from '@/ui/i18n/locale-context';
import { getPriorityLabelsT, getTypeLabelsT } from '@/ui/table/config';
import { toggleCustomFieldFilterValue, toggleValue } from '@/ui/table/toolbar-filters';
import type { ActiveFilterBarProps } from './active-filter-bar';
import { CustomFieldDot } from './custom-field-tag';
import { FilterRangePanel } from './filter-range-panel';
import { changeRange, rangeFields, type RangeField } from './filter-ranges';
import { WorkspacePopover } from './popover';
import { resolveStatusColor } from './status-colors';

type Props = Omit<ActiveFilterBarProps, 't'> & { label: string; iconOnly?: boolean };
type Option = { id: string; label: string; color?: StatusColor | null };
type Field = { id: string; label: string; icon: LucideIcon; active: boolean } & (
  { range: RangeField } | { options: Option[]; selected: string[]; toggle: (value: string) => void }
);
const searchClass =
  'w-full shrink-0 border-b border-border bg-transparent px-3 py-2.5 outline-none focus:border-primary';
function Options({ field }: { field: Extract<Field, { options: Option[] }> }) {
  const { t } = useLocale();
  const [query, setQuery] = useState('');
  const options = field.options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <input
        className={searchClass}
        aria-label={t('shl.wk.searchOptions')}
        placeholder={t('shl.wk.searchOptions')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="overflow-y-auto p-1">
        {options.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-muted">
            <input type="checkbox" checked={field.selected.includes(o.id)} onChange={() => field.toggle(o.id)} />
            {o.color && <CustomFieldDot color={o.color} />}
            <span title={o.label} className="truncate">
              {o.label}
            </span>
          </label>
        ))}
        {!options.length && <p className="p-2 text-muted-foreground">{t('shl.wk.noOptions')}</p>}
      </div>
    </>
  );
}
function Menu({
  filters,
  statuses,
  members,
  customFields,
  ignoreStatusIds,
  onUpdateFilters,
  count,
}: Props & { count: number }) {
  const { t } = useLocale();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [left, setLeft] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function open(id: string) {
    clearTimeout(timer.current);
    if (id !== selected) panel.current?.querySelector<HTMLInputElement>('input[type="number"]:focus')?.blur();
    setLeft((list.current?.getBoundingClientRect().right ?? 0) + 300 > window.innerWidth);
    setSelected(id);
  }
  const fields: Field[] = [];
  function add(
    id: 'statusIds' | 'assignees' | 'types' | 'priorities',
    label: string,
    icon: LucideIcon,
    options: Option[],
  ) {
    const values: string[] = filters[id] ?? [];
    for (const value of new Set(values))
      if (!options.some((o) => o.id === value))
        options.push({ id: value, label: t(id === 'statusIds' ? 'shl.wk.deletedStatus' : 'shl.wk.missing') });
    fields.push({
      id,
      label,
      icon,
      options,
      selected: values,
      active: !!values.length,
      toggle(value) {
        const next = { ...filters };
        const updated = toggleValue(values, value, !values.includes(value));
        if (updated.length) Object.assign(next, { [id]: updated });
        else delete next[id];
        onUpdateFilters(next);
      },
    });
  }
  if (!ignoreStatusIds)
    add(
      'statusIds',
      t('shl.wk.filterStatus'),
      CircleDot,
      statuses.map((s) => ({
        id: s.id,
        label: statusLabel(s.name, t) + (s.enabled ? '' : t('shl.wk.disabledSuffix')),
        color: resolveStatusColor(s.color, s.category),
      })),
    );
  add('assignees', t('shl.wk.filterAssignee'), UserRound, [
    { id: 'unassigned', label: t('shl.wk.unassigned') },
    ...members
      .filter((m) => m.assignable || filters.assignees?.includes(m.id))
      .map((m) => ({ id: m.id, label: m.displayName + (m.active ? '' : t('shl.wk.formerSuffix')) })),
  ]);
  add(
    'types',
    t('shl.wk.filterType'),
    Layers,
    Object.entries(getTypeLabelsT(t)).map(([id, label]) => ({ id, label })),
  );
  add(
    'priorities',
    t('shl.wk.filterPriority'),
    Flag,
    Object.entries(getPriorityLabelsT(t)).map(([id, label]) => ({ id, label })),
  );
  for (const range of rangeFields(filters, customFields, t)) {
    fields.push({
      id: range.id,
      label: range.label,
      icon: range.kind === 'startDate' ? CalendarDays : range.kind === 'dueDate' ? CalendarClock : Hash,
      range,
      active: !!Object.keys(range.value).length,
    });
  }
  for (const def of customFields) {
    if (!def.enabled || def.fieldType === 'number') continue;
    const values = filters.customFields?.[def.id] ?? [];
    const options: Option[] = [
      { id: CUSTOM_FIELD_EMPTY_FILTER, label: t('shl.wk.unfilled') },
      ...def.options
        .filter((o) => o.enabled || values.includes(o.id))
        .map((o) => ({
          id: o.id,
          label: o.label + (o.enabled ? '' : t('shl.wk.disabledSuffix')),
          color: o.color ?? 'slate',
        })),
    ];
    for (const id of values) if (!options.some((o) => o.id === id)) options.push({ id, label: t('shl.wk.missing') });
    fields.push({
      id: def.id,
      label: def.name,
      icon: Tag,
      active: !!values.length,
      options,
      selected: values,
      toggle: (value) => onUpdateFilters(toggleCustomFieldFilterValue(filters, def.id, value)),
    });
  }
  const visible = fields.filter((f) => f.label.toLowerCase().includes(query.trim().toLowerCase()));
  const field = visible.find((f) => f.id === selected);
  return (
    <div className="relative text-[13px]">
      <div ref={list} className="flex max-h-[min(28rem,var(--available-height))] flex-col">
        <input
          className={searchClass}
          placeholder={t('shl.wk.searchFields')}
          aria-label={t('shl.wk.searchFields')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            open('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'Enter') {
              e.preventDefault();
              list.current?.querySelector('button')?.focus();
            }
          }}
        />
        <div className="overflow-y-auto p-1">
          {visible.map(({ id, label, active, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-expanded={selected === id}
              title={label}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-2 hover:bg-muted aria-expanded:bg-muted [&>svg]:shrink-0"
              onMouseEnter={() => {
                clearTimeout(timer.current);
                timer.current = setTimeout(() => open(id), 160);
              }}
              onMouseLeave={() => clearTimeout(timer.current)}
              onClick={() => open(id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'Enter') {
                  e.preventDefault();
                  open(id);
                  requestAnimationFrame(() => panel.current?.querySelector('input')?.focus());
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const sibling =
                    e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
                  if (sibling instanceof HTMLElement) sibling.focus();
                }
              }}
            >
              <Icon size={15} className="text-muted-foreground" aria-hidden="true" />
              <span className="mr-auto truncate">{label}</span>
              {active && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          ))}
          {!visible.length && <p className="p-2 text-muted-foreground">{t('shl.wk.noOptions')}</p>}
        </div>
        {count > 0 && (
          <button
            type="button"
            className="shrink-0 border-t border-border px-3 py-2 text-left text-primary hover:bg-muted"
            onClick={() => {
              open('');
              onUpdateFilters(ignoreStatusIds && filters.statusIds ? { statusIds: filters.statusIds } : {});
            }}
          >
            {t('shl.wk.allClear')}
          </button>
        )}
      </div>
      {field && (
        <div
          key={field.id}
          role="group"
          aria-label={field.label}
          ref={panel}
          onKeyDown={(e) => {
            if (
              e.key === 'ArrowLeft' &&
              !(e.target instanceof HTMLInputElement && e.target.type !== 'checkbox' && e.target.type !== 'radio')
            ) {
              list.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus();
              open('');
            }
          }}
          className={`absolute -top-px flex max-h-[min(28rem,var(--available-height))] w-68 flex-col overflow-y-auto rounded-md border border-border bg-popover shadow-[var(--ws-shadow-md)] ${left ? 'right-full mr-1' : 'left-full ml-1'}`}
        >
          {'range' in field ? (
            <FilterRangePanel
              field={field.range}
              update={(value) => onUpdateFilters(changeRange(filters, field.range, value))}
            />
          ) : (
            <Options field={field} />
          )}
        </div>
      )}
    </div>
  );
}
export function FilterMenuPopover(props: Props) {
  const filters = resolveFilters(
    props.filters,
    new Map(props.customFields.filter((d) => d.enabled).map((d) => [d.id.toLowerCase(), d])),
  );
  const count = countActiveFilters(props.ignoreStatusIds ? boardFilters(filters) : filters);
  return (
    <WorkspacePopover
      label={props.label}
      iconOnly={props.iconOnly}
      badge={count}
      icon={<SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />}
      panelClassName="w-56 overflow-visible p-0"
    >
      {() => <Menu {...props} filters={filters} count={count} />}
    </WorkspacePopover>
  );
}
