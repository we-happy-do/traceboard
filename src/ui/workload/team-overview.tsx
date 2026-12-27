'use client';
import { WeeklyHeatmap } from './weekly-heatmap';
import { InvestmentMatrixView } from '@/ui/reporting/investment-matrix';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { TeamOverview } from '@/server/reporting/team-overview';
import { useLocale } from '@/ui/i18n/locale-context';
import { MemberSummary } from '@/ui/reporting/member-summary';
import { DetailRail } from '@/ui/reporting/detail-rail';
import { EChart } from '@/ui/charts/echart';
import { buildDailyTrendOption, formatDaysValue as days } from '@/ui/charts/chart-options';
import * as ws from '@/ui/workspace/styles';
import { cn } from '@/lib/utils';
import { formatCompletionRate as pct } from '@/ui/reporting/summary';
import { useMemo, useState } from 'react';

export function TeamOverviewPanel({
  data,
  scheduleHref,
  investment,
  onOpen,
  onlyOverloaded,
}: {
  data: TeamOverview;
  scheduleHref: string;
  investment: boolean;
  onlyOverloaded: boolean;
  onOpen: (item: { id: string; projectId: string }) => void;
}) {
  const { locale, t } = useLocale();
  const en = locale === 'en';
  const search = useSearchParams();
  const router = useRouter();
  const { workload, projects, rows, planned, deliveries, daily, history, today } = data;
  const person = search.get('person');
  const project = search.get('project');
  const metric = search.get('metric');
  const who = search.get('who');
  const [trendOpen, setTrendOpen] = useState(false);
  const riskRank = (m: TeamOverview['rows'][number]) =>
    m.status === 'overloaded' ? 0 : m.weeks.some((w) => w.status === 'overloaded') ? 1 : m.overdue ? 2 : 3;
  function scheduleLink(key: string, week?: number) {
    const query = new URLSearchParams(scheduleHref.split('?')[1]);
    query.set('member', key);
    if (week !== undefined) query.set('weekIdx', String(week));
    return '/workload?' + query.toString();
  }
  function weeklyRisk(key: string) {
    const member = rows.find((r) => r.assigneeId === key);
    const spikes = member?.weeks.filter((w) => w.status === 'overloaded') ?? [];
    if (!spikes.length) return <span className="text-muted-foreground">—</span>;
    const excess = (cell: (typeof spikes)[number]) => cell.assignedDays - (cell.capacityDays ?? 0);
    const peak = spikes.reduce((a, b) => (excess(a) >= excess(b) ? a : b));
    return (
      <Link
        href={scheduleLink(key, peak.weekIndex)}
        className="font-medium text-destructive hover:underline"
        title={spikes.map((w) => w.label + ' · ' + w.clippedStart + ' – ' + w.clippedEnd).join(' / ')}
      >
        {peak.label} {peak.assignedDays === 0 ? unknown : '+' + days(excess(peak)) + (en ? ' d' : ' 天')}
        {spikes.length > 1 && (
          <span className="ml-1 text-xs text-muted-foreground">
            {en ? spikes.length + ' wks' : '共' + spikes.length + '周'}
          </span>
        )}
      </Link>
    );
  }
  const member = rows.find((r) => (r.assigneeId ?? 'unassigned') === person);
  const source = projects.find((p) => p.projectId === project);
  const visible = rows
    .filter((m) => (!onlyOverloaded || m.status === 'overloaded') && (!who || (m.assigneeId ?? 'unassigned') === who))
    .sort((a, b) => riskRank(a) - riskRank(b));
  const chart = useMemo(() => buildDailyTrendOption({ points: daily, t, unit: 'days' }), [daily, t]);
  const names = new Map(projects.map((p) => [p.projectId, p.code]));
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(search.toString());
    for (const key of ['person', 'metric', 'project', 'page', 'row', 'column']) q.delete(key);
    for (const [key, value] of Object.entries(patch))
      if (value) q.set(key, value);
      else q.delete(key);
    q.set('view', investment ? 'investment' : 'overview');
    return '/workload?' + q.toString();
  };
  const link = 'text-primary hover:underline';
  const column = search.get('column');
  const hasMatrixQuery = Boolean(column || search.has('axis') || search.has('share'));
  const [matrixOpen, setMatrixOpen] = useState(hasMatrixQuery);
  const [prevHasMatrixQuery, setPrevHasMatrixQuery] = useState(hasMatrixQuery);
  if (hasMatrixQuery !== prevHasMatrixQuery) {
    setPrevHasMatrixQuery(hasMatrixQuery);
    if (hasMatrixQuery) setMatrixOpen(true);
  }
  const matching = planned.filter(
    (i) =>
      (!column ||
        (data.axis === 'project' ? i.projectId : data.axis === 'priority' ? i.priority : i.type) === column) &&
      (!person || (i.assigneeId ?? 'unassigned') === person) &&
      (!project || i.projectId === project),
  );
  const list =
    metric === 'delivered'
      ? deliveries
          .filter(
            (i) => (!person || (i.assigneeId ?? 'unassigned') === person) && (!project || i.projectId === project),
          )
          .map((i) => ({
            ...i,
            date: i.completionDate,
            owner: i.completedName,
            missing: i.estimateDays === null && !i.suppressedByChildren,
          }))
      : matching
          .filter((i) =>
            metric === 'completed'
              ? i.statusCategory === 'completed'
              : metric === 'open'
                ? i.statusCategory !== 'completed'
                : metric === 'overdue'
                  ? i.statusCategory !== 'completed' && i.dueDate && i.dueDate < today
                  : true,
          )
          .map((i) => ({
            ...i,
            date: i.dueDate,
            days: i.periodDays,
            owner: i.assigneeName,
            missing: i.totalEstimateDays === null && !i.suppressedByChildren,
          }));
  const page = Math.max(1, Math.min(Math.ceil(list.length / 30), Number.parseInt(search.get('page') ?? '1') || 1));
  const detail = !!metric;
  const total = workload.kpis.totalScheduledDays;
  const metricName =
    metric === 'delivered'
      ? en
        ? 'Delivered'
        : '当期交付'
      : metric === 'completed'
        ? en
          ? 'Completed'
          : '已完成'
        : metric === 'open'
          ? en
            ? 'Open'
            : '未完成'
          : metric === 'overdue'
            ? en
              ? 'Overdue'
              : '已逾期'
            : en
              ? 'Scheduled'
              : '已排期';
  const unknown = en ? 'Unestimated' : '未填预估';
  const projectDays = (value: number | undefined) => (value === undefined ? unknown : days(value));
  const hasScheduled = (person: string | null, id: string) =>
    planned.some((i) => !i.suppressedByChildren && i.assigneeId === person && i.projectId === id);
  const projectLink = (id: string, key = 'all') => href({ project: id, metric: key });
  const columnLabel = (col: string) => {
    if (data.axis === 'project') return names.get(col) ?? null;
    if (data.axis === 'priority') {
      return (
        {
          urgent: en ? 'Urgent' : '紧急',
          high: en ? 'High' : '高',
          normal: en ? 'Normal' : '普通',
          low: en ? 'Low' : '低',
        }[col] ?? null
      );
    }
    return (
      {
        task: en ? 'Task' : '任务',
        requirement: en ? 'Requirement' : '需求',
        defect: en ? 'Defect' : '缺陷',
      }[col] ?? null
    );
  };
  return (
    <div className="grid min-w-0 gap-4">
      {!investment ? (
        <>
          <section className={cn(ws.appCard, 'min-w-0')}>
            <header className={ws.appCardHeader}>
              <h2 className={ws.appCardTitle}>{en ? 'Member delivery' : '成员交付与负载'}</h2>
              <div className="flex items-center gap-3 text-xs whitespace-nowrap">
                <Link href={scheduleHref} className={link}>
                  {en ? 'Schedule details' : '排期明细'}
                </Link>
                {(who || onlyOverloaded) && (
                  <span>
                    {en ? 'Filtered subtotal' : '已筛选成员小计'}{' '}
                    {days(visible.reduce((n, m) => n + m.assignedDays, 0))} {en ? 'days' : '人天'}
                  </span>
                )}
                <select
                  aria-label={en ? 'Member' : '成员筛选'}
                  className={cn(ws.appSelect, 'w-auto max-w-44')}
                  value={who ?? ''}
                  onChange={(e) => router.push(href({ who: e.target.value }), { scroll: false })}
                >
                  <option value="">{en ? 'All members' : '全部成员'}</option>
                  {rows.map((r) => (
                    <option key={r.assigneeId ?? 'unassigned'} value={r.assigneeId ?? 'unassigned'}>
                      {r.assigneeId ? r.displayName : t('wl.dash.item.unassigned')}
                    </option>
                  ))}
                </select>
              </div>
            </header>
            <MemberSummary
              team
              weeklyRisk={workload.period === 'month' ? weeklyRisk : undefined}
              rows={visible}
              selected={person ?? undefined}
              hrefFor={(person, metric) => href({ person, metric })}
            />
          </section>
          {workload.period === 'month' && (
            <details className="min-w-0 border-t border-border">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold hover:text-primary">
                {en ? 'Weekly schedule' : '周排期'}
                <span className="ml-3 text-xs font-normal text-muted-foreground">
                  {en ? 'Select a week for tasks' : '点击周格查看排期任务'}
                </span>
              </summary>
              <WeeklyHeatmap
                month={workload.month}
                weekColumns={workload.weekColumns}
                members={visible}
                selectedMemberKey={person}
                selectedWeekIdx={null}
                onSelectCell={(key, week) => router.push(scheduleLink(key, week))}
                onSelectMember={(key) => router.push(scheduleLink(key))}
              />
            </details>
          )}
          <details
            className={cn(ws.appCard, 'wl-chart-card min-w-0')}
            onToggle={(e) => setTrendOpen(e.currentTarget.open)}
          >
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold hover:text-primary">
              {en ? 'Daily delivery trend' : '每日交付趋势'}
              <span className="ml-3 text-xs font-normal text-muted-foreground">
                {en ? 'Based on current estimates' : '按当前预估折算，修改预估会影响历史数据'}
              </span>
            </summary>
            {trendOpen && (
              <>
                <div className="px-3">
                  <EChart option={chart} height={190} ariaLabel={en ? 'Daily deliveries' : '每日交付人天'} />
                </div>
                <p className="mx-4 mb-3 text-xs text-muted-foreground">
                  {today >= workload.range.startDate && today < workload.range.endDate
                    ? en
                      ? 'Through today · '
                      : '截至今天 · '
                    : ''}
                  {en ? 'Includes deliveries across iterations' : '含跨迭代交付'}
                </p>
              </>
            )}
          </details>
        </>
      ) : (
        <>
          <section className={ws.appCard}>
            <header className={ws.appCardHeader}>
              <h2 className={ws.appCardTitle}>
                {en ? 'Scheduled across projects' : '项目已排合计'} · {days(total)} {en ? 'days' : '人天'}
              </h2>
              <span className={ws.appCardMeta}>
                {en ? 'FTE = scheduled / standard days' : 'FTE = 已排人天 ÷ 同期标准容量'} ·{' '}
                {days(workload.companyStandardDays)}
              </span>
            </header>
            <div className={ws.wsScrollX}>
              <table className={cn(ws.appTable, 'tabular-nums [&_td]:text-right [&_th:not(:first-child)]:text-right')}>
                <thead>
                  <tr>
                    {(en
                      ? ['Project', 'People', 'Scheduled', 'Share', 'FTE', 'Delivered days']
                      : ['项目', '参与人数', '已排人天', '投入占比', 'FTE', '交付人天']
                    ).map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.projectId}>
                      <th scope="row">
                        <Link scroll={false} className={link} href={projectLink(p.projectId)}>
                          {p.name}
                        </Link>
                      </th>
                      <td>{p.people}</td>
                      <td>{days(p.days)}</td>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          <progress
                            className="h-1.5 w-24 appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
                            aria-hidden="true"
                            max={total || 1}
                            value={p.days}
                          />
                          <span className="w-14">{pct(total ? p.days / total : null)}</span>
                        </span>
                      </td>
                      <td>{p.fte ?? '—'}</td>
                      <td>
                        <Link className={link} scroll={false} href={projectLink(p.projectId, 'delivered')}>
                          {days(p.deliveredDays)}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <details
            open={matrixOpen}
            onToggle={(e) => setMatrixOpen(e.currentTarget.open)}
            className="min-w-0 border-t border-border"
          >
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold hover:text-primary">
              {en ? 'Allocation details' : '投入明细'}
              <span className="ml-3 text-xs font-normal text-muted-foreground">
                {en ? 'By member, project, type or priority' : '按成员、项目、类型或优先级查看'}
              </span>
            </summary>
            <InvestmentMatrixView
              matrix={data.matrix}
              axis={data.axis}
              projects={Object.fromEntries(projects.map((p) => [p.projectId, p.name]))}
              members={Object.fromEntries(rows.filter((m) => m.assigneeId).map((m) => [m.assigneeId, m.displayName]))}
            />
          </details>
        </>
      )}
      {detail && (
        <DetailRail
          label={[
            member ? (member.assigneeId ? member.displayName : t('wl.dash.item.unassigned')) : null,
            source?.name,
            column ? columnLabel(column) : null,
            metricName,
            list.length + (en ? ' items' : ' 项'),
            days(list.reduce((n, i) => n + i.days, 0)) + (en ? ' days' : ' 人天'),
          ]
            .filter(Boolean)
            .join(' · ')}
          onClose={() => router.push(href({}), { scroll: false })}
        >
          <div className="grid gap-3 p-4 text-[13px]">
            <span className="text-muted-foreground">
              {workload.range.startDate} – {workload.range.endDate}
            </span>
            {member && (
              <>
                <strong>{en ? 'Scheduled by project' : '各项目排期（人天）'}</strong>
                {projects
                  .filter((p) => hasScheduled(member.assigneeId, p.projectId))
                  .map((p) => (
                    <Link
                      key={p.projectId}
                      className={link}
                      scroll={false}
                      href={href({ person, metric: 'all', project: p.projectId })}
                    >
                      {p.name} · {projectDays(member.byProject[p.projectId])}
                    </Link>
                  ))}
                <strong>{en ? 'Six months of delivery' : '近六个月交付人天'}</strong>
                <div className="grid grid-cols-6 gap-1">
                  {history.map((h) => (
                    <span key={h.month} className="rounded bg-muted py-2 text-center tabular-nums">
                      {h.month.slice(5)}
                      {en ? '' : '月'}
                      <br />
                      {days(h.days)}
                    </span>
                  ))}
                </div>
              </>
            )}
            {source &&
              !member &&
              !column &&
              metric !== 'delivered' &&
              rows
                .filter((m) => hasScheduled(m.assigneeId, source.projectId))
                .map((m) => (
                  <Link
                    key={m.assigneeId ?? 'unassigned'}
                    className={link}
                    scroll={false}
                    href={href({ metric: 'all', person: m.assigneeId ?? 'unassigned', project })}
                  >
                    {m.assigneeId ? m.displayName : t('wl.dash.item.unassigned')} ·{' '}
                    {projectDays(m.byProject[source.projectId])}
                  </Link>
                ))}
            {list.slice((page - 1) * 30, page * 30).map((i) => (
              <button
                type="button"
                key={i.id}
                className="grid gap-1 border-t border-border py-2 text-left hover:text-primary"
                onClick={() => onOpen(i)}
              >
                <span className="text-xs text-muted-foreground">
                  {names.get(i.projectId)}-{i.number} · {i.owner ?? t('wl.dash.item.unassigned')} · {i.date} ·{' '}
                  {i.missing ? unknown : days(i.days) + (en ? ' days' : ' 人天')}
                </span>
                <span className="break-all">{i.title}</span>
                {'currentName' in i && i.currentName !== i.owner && (
                  <span className="text-xs text-muted-foreground">
                    {en ? 'Current owner' : '当前负责人'} · {i.currentName ?? t('wl.dash.item.unassigned')}
                  </span>
                )}
              </button>
            ))}
            {!list.length && (en ? 'No matching items' : '没有匹配的工作项')}
            {list.length > 30 && (
              <div className="flex gap-4">
                {[page - 1, page + 1]
                  .filter((n) => n > 0 && n <= Math.ceil(list.length / 30))
                  .map((n) => (
                    <Link
                      key={n}
                      scroll={false}
                      className={link}
                      href={href({ person, project, metric, column, page: String(n) })}
                    >
                      {en ? 'Page ' : '第 '}
                      {n}
                      {en ? '' : ' 页'}
                    </Link>
                  ))}
              </div>
            )}
          </div>
        </DetailRail>
      )}
    </div>
  );
}
