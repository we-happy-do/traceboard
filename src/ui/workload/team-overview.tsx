'use client';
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
import { useMemo } from 'react';

export function TeamOverviewPanel({
  data,
  investment,
  onOpen,
  onlyOverloaded,
}: {
  data: TeamOverview;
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
  const change = data.deliveredDays - data.previousDays;
  const member = rows.find((r) => (r.assigneeId ?? 'unassigned') === person);
  const source = projects.find((p) => p.projectId === project);
  const visible = rows.filter(
    (m) => (!onlyOverloaded || m.status === 'overloaded') && (!who || (m.assigneeId ?? 'unassigned') === who),
  );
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
          .map((i) => ({ ...i, date: i.completionDate, owner: i.completedName, missing: i.estimateDays === null }))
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
  return (
    <div className={cn('grid min-w-0 gap-4', detail && 'min-[1600px]:pr-[456px]')}>
      {!investment ? (
        <>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(310px,1fr)] gap-4">
            <section className={cn(ws.appCard, 'wl-chart-card min-w-0')}>
              <header className={ws.appCardHeader}>
                <h2 className={ws.appCardTitle}>{en ? 'Delivery trend' : '交付趋势'}</h2>
                <Link
                  href={href({ metric: 'delivered' })}
                  scroll={false}
                  className={cn(link, 'text-sm font-semibold tabular-nums')}
                >
                  {en ? 'Delivered' : '当期交付'} {days(data.deliveredDays)} {en ? 'days' : '人天'} ·{' '}
                  {en ? 'vs prior' : '较上期'} {change > 0 ? '+' : ''}
                  {days(change)}
                </Link>
              </header>
              <div className="px-3">
                <EChart option={chart} height={190} ariaLabel={en ? 'Daily deliveries' : '每日交付人天'} />
              </div>
              <p className="mx-4 mb-3 text-xs text-muted-foreground">
                {today >= workload.range.startDate && today < workload.range.endDate
                  ? en
                    ? 'Through today · '
                    : '截至今天 · '
                  : ''}
                {en
                  ? 'Includes cross-iteration deliveries at current estimates, not logged hours.'
                  : '含跨迭代交付，按当前预估折算。修改预估会影响历史数据。'}
              </p>
            </section>
            <section className={cn(ws.appCard, 'min-w-0')}>
              <header className={ws.appCardHeader}>
                <h2 className={ws.appCardTitle}>{en ? 'Project allocation' : '项目人力投入'}</h2>
                <span className={ws.appCardMeta}>{en ? 'Scheduled days' : '已排人天'}</span>
              </header>
              <div className="max-h-[225px] overflow-y-auto p-2">
                {projects.map((p) => (
                  <Link
                    key={p.projectId}
                    scroll={false}
                    href={projectLink(p.projectId)}
                    className="grid gap-1.5 rounded px-2 py-2 text-[13px] hover:bg-muted"
                  >
                    <span className="flex justify-between gap-3">
                      <span className="truncate">{p.name}</span>
                      <span className="shrink-0 tabular-nums">
                        {days(p.days)} · {pct(total ? p.days / total : null)}
                      </span>
                    </span>
                    <progress
                      className="h-1.5 w-full overflow-hidden rounded-full appearance-none [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
                      aria-hidden="true"
                      value={p.days}
                      max={total || 1}
                    />
                  </Link>
                ))}
              </div>
            </section>
          </div>
          <section className={cn(ws.appCard, 'min-w-0')}>
            <header className={ws.appCardHeader}>
              <h2 className={ws.appCardTitle}>{en ? 'Member delivery' : '成员交付与负载'}</h2>
              <div className="flex items-center gap-3 text-xs">
                {(who || onlyOverloaded) && (
                  <span>
                    {en ? 'Filtered subtotal' : '已筛选成员小计'}{' '}
                    {days(visible.reduce((n, m) => n + m.assignedDays, 0))} {en ? 'days' : '人天'}
                  </span>
                )}
                <select
                  aria-label={en ? 'Member' : '成员筛选'}
                  className={ws.appSelect}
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
              rows={visible}
              selected={person ?? undefined}
              hrefFor={(person, metric) => href({ person, metric })}
            />
          </section>
        </>
      ) : (
        <>
          <section className={ws.appCard}>
            <header className={ws.appCardHeader}>
              <h2 className={ws.appCardTitle}>{en ? 'Project investment' : '项目投入'}</h2>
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
                      <td>{pct(total ? p.days / total : null)}</td>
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
          <InvestmentMatrixView
            matrix={data.matrix}
            axis={data.axis}
            projects={Object.fromEntries(projects.map((p) => [p.projectId, p.name]))}
            members={Object.fromEntries(rows.filter((m) => m.assigneeId).map((m) => [m.assigneeId, m.displayName]))}
          />
        </>
      )}
      {detail && (
        <DetailRail
          label={[
            member?.displayName,
            source?.name,
            column ? names.get(column) : null,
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
