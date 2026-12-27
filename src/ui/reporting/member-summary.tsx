'use client';
import Link from 'next/link';
import { useQueryState } from 'nuqs';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { AnalyticsMemberRow, DrilldownFilter } from '@/server/reporting/analytics';
import { useLocale } from '@/ui/i18n/locale-context';
import { formatDaysValue as days } from '@/ui/charts/chart-options';
import { cn } from '@/lib/utils';
import * as ws from '@/ui/workspace/styles';
import * as rs from './styles';
import { formatCompletionRate } from './summary';

export type MemberSummaryRow = Pick<
  AnalyticsMemberRow,
  | 'assigneeId'
  | 'displayName'
  | 'active'
  | 'assignedDays'
  | 'capacityDays'
  | 'loadRate'
  | 'status'
  | 'completed'
  | 'open'
  | 'total'
  | 'rate'
  | 'deliveredDays'
  | 'deliveredCount'
  | 'previousDeliveredDays'
  | 'overdue'
  | 'overdueDays'
  | 'openDays'
>;
type Props = {
  rows: MemberSummaryRow[];
  selected?: string;
  team?: boolean;
  weeklyRisk?: (member: string) => React.ReactNode;
  hrefFor: (member: string, metric: DrilldownFilter) => string;
};
export function MemberSummary({ rows, selected, team, weeklyRisk, hrefFor }: Props) {
  const { t, locale } = useLocale();
  const en = locale === 'en';
  const [sort, setSort] = useQueryState('order', { shallow: false, scroll: false });
  const labels = {
    displayName: t('ins.rep.dash.thAssignee'),
    loadRate: team ? (en ? 'Scheduled / available' : '已排 / 可用') : en ? 'Project / capacity' : '本项目 / 容量',
    completed: t('ins.rep.dash.thCompleted'),
    open: t('ins.rep.dash.thOpen'),
    total: t('ins.rep.dash.thTotal'),
    rate: t('ins.rep.dash.thRate'),
    deliveredDays: en ? 'Delivered · days / items' : '交付人天 / 件',
    openDays: en ? 'Open days' : '未完人天',
    overdueDays: en ? 'Late · days / items' : '逾期人天 / 件',
  };
  const keys = Object.keys(labels).filter((k) => !weeklyRisk || k !== 'total') as (keyof typeof labels)[];
  const order =
    sort
      ?.split(',')
      .filter((s) => keys.some((k) => k === s.slice(1)))
      .slice(0, keys.length) ?? [];
  const metricValue = (row: MemberSummaryRow, k: Exclude<keyof typeof labels, 'displayName'>) => {
    if (k === 'loadRate' && row.loadRate === null && row.status === 'overloaded') return Number.POSITIVE_INFINITY;
    return row[k];
  };
  const sorted = [...rows].sort((a, b) => {
    if (!a.assigneeId || !b.assigneeId) return Number(!a.assigneeId) - Number(!b.assigneeId);
    for (const o of order) {
      const k = keys.find((k) => k === o.slice(1))!;
      const dir = o.startsWith('-') ? -1 : 1;
      if (k === 'displayName') {
        const delta = a.displayName.localeCompare(b.displayName, locale);
        if (delta) return delta * dir;
        continue;
      }
      const va = metricValue(a, k);
      const vb = metricValue(b, k);
      if (va === null && vb === null) continue;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (va !== vb) return (va < vb ? -1 : 1) * dir;
    }
    return 0;
  });
  return (
    <div
      className={cn(
        ws.wsScrollX,
        'overflow-y-auto',
        team ? 'max-h-[clamp(320px,calc(100dvh-395px),720px)]' : 'max-h-[460px]',
      )}
    >
      <table
        className={cn(
          ws.appTable,
          'w-full whitespace-nowrap tabular-nums [&_td]:text-right [&_th]:whitespace-nowrap',
          team && '[&_tbody_td]:py-1.5 [&_tbody_th]:py-1.5 [&_td]:px-2 [&_th]:px-2',
        )}
      >
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            {keys.map((k) => {
              const active = order.find((o) => o.slice(1) === k);
              const Icon = !active ? ChevronsUpDown : active.startsWith('-') ? ArrowDown : ArrowUp;
              return (
                <th key={k} scope="col" className={k === 'displayName' ? 'sticky left-0 bg-muted' : '!text-right'}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-primary"
                    title={en ? 'Shift to add sort' : '按住 Shift 追加排序'}
                    onClick={(e) => {
                      const next = e.shiftKey ? order.filter((o) => o !== active) : [];
                      if (!active) next.push('-' + k);
                      else if (active.startsWith('-')) next.push('+' + k);
                      void setSort(next.join(',') || null);
                    }}
                  >
                    {labels[k]}
                    <Icon size={13} aria-hidden="true" />
                    {active && order.length > 1 ? order.indexOf(active) + 1 : null}
                  </button>
                </th>
              );
            })}
            {weeklyRisk && (
              <th scope="col" className="!text-right">
                {en ? 'Peak week' : '超排最重周'}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {sorted.map((m) => {
            const key = m.assigneeId ?? 'unassigned';
            const name = m.assigneeId ? m.displayName : t('wl.dash.item.unassigned');
            const cell = (metric: DrilldownFilter, value: string | number) => (
              <Link scroll={false} className={rs.reportCountLink} href={hrefFor(key, metric)}>
                {value}
              </Link>
            );
            const prev = m.previousDeliveredDays;
            const change = prev === null ? null : m.deliveredDays - prev;
            return (
              <tr
                key={key}
                data-selected={key === selected ? 'true' : undefined}
                className={key === selected ? 'bg-accent' : ''}
              >
                <th scope="row" className="sticky left-0 bg-card">
                  <Link
                    scroll={false}
                    className="flex items-center gap-2 font-medium hover:text-primary"
                    href={hrefFor(key, 'all')}
                  >
                    <span className={rs.reportAvatar} aria-hidden="true">
                      {name.slice(0, 1)}
                    </span>
                    <span className="max-w-40 truncate" title={name}>
                      {name}
                      {m.assigneeId && !m.active && t('ins.rep.dash.inactive')}
                    </span>
                  </Link>
                </th>
                <td>
                  <div className="flex items-center justify-end gap-2">
                    <progress
                      aria-hidden="true"
                      max={1}
                      value={Math.min(1, m.loadRate ?? (m.status === 'overloaded' ? 1 : 0))}
                      className={cn(
                        'h-1.5 w-14 appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted',
                        m.status === 'overloaded'
                          ? '[&::-webkit-progress-value]:bg-destructive'
                          : '[&::-webkit-progress-value]:bg-primary',
                      )}
                    />
                    {days(m.assignedDays)} / {m.capacityDays === null ? '—' : days(m.capacityDays)}
                    <span className={cn(rs.reportLoadRate, 'min-w-10')} data-tone={m.status ?? 'muted'}>
                      {!m.capacityDays
                        ? m.status === 'overloaded'
                          ? t('ins.rep.dash.overLimit')
                          : m.capacityDays === 0
                            ? t('ins.rep.dash.onLeave')
                            : '—'
                        : formatCompletionRate(m.loadRate)}
                    </span>
                    {team && m.capacityDays !== null && (m.capacityDays > 0 || m.assignedDays > 0) && (
                      <span
                        className={cn(
                          'w-[68px] text-xs text-muted-foreground',
                          m.status === 'overloaded' && 'text-destructive',
                        )}
                      >
                        {m.capacityDays >= m.assignedDays ? (en ? 'Left ' : '余 ') : en ? 'Over ' : '超 '}
                        {days(Math.abs(m.capacityDays - m.assignedDays))}
                        {en ? ' d' : ' 天'}
                      </span>
                    )}
                  </div>
                </td>
                <td>{cell('completed', m.completed)}</td>
                <td>{cell('open', m.open)}</td>
                {!weeklyRisk && <td>{cell('all', m.total)}</td>}
                <td>{formatCompletionRate(m.rate)}</td>
                <td>
                  {cell('delivered', days(m.deliveredDays) + ' / ' + m.deliveredCount)}
                  {change !== null && (
                    <span
                      className="ml-1 text-xs text-muted-foreground"
                      title={en ? 'Change from previous period' : '较上期交付变化（人天）'}
                    >
                      {change > 0 ? '+' : ''}
                      {days(change)}
                    </span>
                  )}
                </td>
                <td>{days(m.openDays)}</td>
                <td className={m.overdue ? '[&_a]:text-destructive' : ''}>
                  {cell('overdue', days(m.overdueDays) + ' / ' + m.overdue)}
                </td>
                {weeklyRisk && <td>{weeklyRisk(key)}</td>}
              </tr>
            );
          })}
          {!rows.length && (
            <tr>
              <td colSpan={keys.length + Number(!!weeklyRisk)}>{t('ins.rep.dash.memberEmpty')}</td>
            </tr>
          )}
        </tbody>
      </table>
      {order.length > 0 && (
        <button type="button" className={cn(ws.wsBtn(), 'm-2')} onClick={() => void setSort(null)}>
          {en ? 'Clear sorting' : '清空排序'}
        </button>
      )}
    </div>
  );
}
