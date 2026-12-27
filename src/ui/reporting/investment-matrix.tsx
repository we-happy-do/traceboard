'use client';
import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import type { ProjectMatrix, InvestmentMatrix } from '@/server/reporting/investment';
import { useLocale } from '@/ui/i18n/locale-context';
import * as ws from '@/ui/workspace/styles';
import { cn } from '@/lib/utils';
import { formatDaysValue as days } from '@/ui/charts/chart-options';
import { formatCompletionRate as pct } from './summary';

type Props = {
  matrix: InvestmentMatrix;
  axis: string;
  members: Record<string, string>;
  projects?: Record<string, string>;
  custom?: ProjectMatrix;
};
export function InvestmentMatrixView({ matrix, axis, members, projects, custom }: Props) {
  const en = useLocale().locale === 'en';
  const router = useRouter(),
    pathname = usePathname(),
    search = useSearchParams();
  const share = search.get('share') === '1';
  const dimensions = [
    ...(projects
      ? [
          { id: 'project', label: en ? 'Member × project' : '成员 × 项目' },
          { id: 'projectType', label: en ? 'Project × type' : '项目 × 类型' },
        ]
      : []),
    { id: 'type', label: en ? 'Member × type' : '成员 × 类型' },
    { id: 'priority', label: en ? 'Member × priority' : '成员 × 优先级' },
    ...(custom?.axes ?? []),
  ];
  const labels: Record<string, string> = {
    task: en ? 'Task' : '任务',
    requirement: en ? 'Requirement' : '需求',
    defect: en ? 'Defect' : '缺陷',
    urgent: en ? 'Urgent' : '紧急',
    high: en ? 'High' : '高',
    normal: en ? 'Normal' : '普通',
    low: en ? 'Low' : '低',
    empty: en ? 'Unclassified' : '未分类',
    ...projects,
    ...Object.fromEntries((custom?.options ?? []).map((o) => [o.id, o.label])),
  };
  const cols = Object.keys(matrix.totals).sort((a, b) => matrix.totals[b] - matrix.totals[a]);
  function url(patch: Record<string, string>) {
    const q = new URLSearchParams(search.toString());
    for (const key of ['a', 'completed', 'cursor', 'filter', 'item', 'column', 'person', 'project', 'metric', 'page'])
      q.delete(key);
    for (const [k, v] of Object.entries(patch))
      if (v) q.set(k, v);
      else q.delete(k);
    return pathname + '?' + q.toString();
  }
  const push = (patch: Record<string, string>) => router.push(url(patch), { scroll: false });
  const cell = (row: string, column: string) =>
    url(
      projects ? { [axis === 'projectType' ? 'project' : 'person']: row, column, metric: 'all' } : { a: row, column },
    );
  const val = (v: number, total: number) => (share ? pct(total ? v / total : null) : days(v));
  const rowName = (id: string) => (axis === 'projectType' ? projects : members)?.[id] ?? (en ? 'Unassigned' : '未分配');
  const showTotal = cols.length > 1 || share;
  const totalLabel = en ? 'Total' : '合计';
  return (
    <section className={cn(ws.appCard, 'min-w-0')} aria-label={en ? 'Investment matrix' : '投入矩阵'}>
      <header className={cn(ws.appCardHeader, 'flex-wrap gap-2')}>
        <h2 className={ws.appCardTitle}>{en ? 'Allocation' : '投入分布'}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={en ? 'Dimension' : '分析维度'}
            className={cn(ws.appSelect, 'h-8 w-auto max-w-60 text-[13px]')}
            value={axis}
            onChange={(e) => push({ axis: e.target.value })}
          >
            {dimensions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
          {!!custom?.tags.length && (
            <select
              aria-label={en ? 'Tag filter' : '标签筛选'}
              className={cn(ws.appSelect, 'h-8 w-auto max-w-60 text-[13px]')}
              value={custom.tag ?? ''}
              onChange={(e) => push({ tag: e.target.value })}
            >
              <option value="">{en ? 'All tags' : '全部标签'}</option>
              {custom.tags.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          <div className={ws.reportSegment}>
            {[matrix.unit === 'count' ? (en ? 'Items' : '件数') : en ? 'Days' : '人天', en ? 'Share' : '占比'].map(
              (label, i) => (
                <button
                  type="button"
                  key={label}
                  className={ws.reportSegmentBtn}
                  aria-pressed={share === !!i}
                  data-active={share === !!i ? 'true' : undefined}
                  onClick={() => push({ share: i ? '1' : '' })}
                >
                  {label}
                </button>
              ),
            )}
          </div>
        </div>
      </header>
      {custom && custom.tags.length > 0 && (
        <p className="mx-4 my-2 text-xs text-muted-foreground">
          {en
            ? 'Current tags only. Filters apply to this matrix.'
            : '标签筛选仅影响此矩阵。按当前标签归类，修改后历史分布会变化。'}
        </p>
      )}
      {!cols.length ? (
        <p className="p-4 text-sm text-muted-foreground">
          {en ? 'No matching items' : '没有匹配的工作项'}{' '}
          {custom?.tag && (
            <button className="ml-2 text-primary hover:underline" type="button" onClick={() => push({ tag: '' })}>
              {en ? 'Clear tag' : '清除标签筛选'}
            </button>
          )}
        </p>
      ) : (
        <div className="max-h-[400px] overflow-auto">
          <table
            className={cn(
              ws.appTable,
              'w-full whitespace-nowrap tabular-nums [&_td]:text-right [&_th:not(:first-child)]:text-right',
              cols.length >= 5 && '[&_th]:px-2 [&_td]:px-2',
            )}
          >
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th className="sticky left-0 bg-muted">
                  {axis === 'projectType' ? (en ? 'Project' : '项目') : en ? 'Member' : '成员'}
                </th>
                {cols.map((k) => (
                  <th key={k}>
                    <span
                      className="ml-auto block max-w-28 text-balance whitespace-normal [overflow-wrap:anywhere] leading-4"
                      title={labels[k]}
                    >
                      {labels[k]}
                    </span>
                  </th>
                ))}
                {showTotal && <th className="sticky right-0 bg-muted">{totalLabel}</th>}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((r) => (
                <tr key={r.id}>
                  <td className="sticky left-0 bg-card !text-left font-medium">
                    <span title={rowName(r.id)} className="block max-w-44 truncate">
                      {rowName(r.id)}
                    </span>
                  </td>
                  {cols.map((k) => {
                    const v = r.cells[k];
                    return (
                      <td key={k}>
                        {v === undefined ? (
                          '—'
                        ) : (
                          <Link
                            scroll={false}
                            className={cn(
                              'inline-block min-w-14 rounded px-2 py-1 text-primary hover:underline',
                              v > 0 && v >= r.total / 2 ? 'bg-accent font-semibold' : 'hover:bg-muted',
                            )}
                            href={cell(r.id, k)}
                          >
                            {val(v, r.total)}
                          </Link>
                        )}
                      </td>
                    );
                  })}
                  {showTotal && <td className="sticky right-0 bg-card font-medium">{days(r.total)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-muted font-semibold">
              <tr>
                <th className="sticky left-0 bg-muted">
                  {totalLabel} · {matrix.unit === 'days' ? (en ? 'Days' : '人天') : en ? 'Items' : '件数'}
                </th>
                {cols.map((k) => (
                  <td key={k}>{val(matrix.totals[k], matrix.total)}</td>
                ))}
                {showTotal && <td className="sticky right-0 bg-muted">{days(matrix.total)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
