import { formatCompletionRate } from './summary';
import Link from 'next/link';
import type { AnalyticsUnit, StatusBreakdownSlice } from '@/server/reporting/analytics';
import { domainLabel } from '@/shared/i18n/domain';
import { useLocale } from '@/ui/i18n/locale-context';
import { formatDaysValue } from '@/ui/charts/chart-options';
import { cn } from '@/lib/utils';
const tones = {
  completed: 'fill-[var(--ws-emerald-dot)]',
  started: 'fill-[var(--ws-blue-dot)]',
  unstarted: 'fill-[var(--ws-slate-dot)]',
  overdue: 'fill-[var(--ws-rose-dot)]',
};
export function StatusDistribution({
  slices,
  unit,
  hrefFor,
}: {
  slices: StatusBreakdownSlice[];
  unit: AnalyticsUnit;
  hrefFor: (key: StatusBreakdownSlice['key']) => string;
}) {
  const { t, locale } = useLocale();
  const total = slices.reduce((n, s) => n + s[unit], 0);
  return (
    <section aria-label={t('ins.rep.dash.statusTitle')} className="report-status-bars min-w-0 px-3">
      <svg
        className="h-1.5 w-full rounded-full bg-muted"
        viewBox="0 0 100 1"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {total > 0 &&
          slices.map((s, index) => (
            <rect
              key={s.key}
              className={tones[s.key]}
              x={(100 * slices.slice(0, index).reduce((n, row) => n + row[unit], 0)) / total}
              y={0}
              height={1}
              width={(100 * s[unit]) / total}
            />
          ))}
      </svg>
      <div className="grid grid-cols-4 gap-1 py-1 text-xs tabular-nums">
        {slices.map((s) => (
          <Link
            key={s.key}
            href={hrefFor(s.key)}
            scroll={false}
            title={t('ins.rep.dash.statusMeta')}
            className="flex flex-wrap items-center gap-x-2 rounded px-1.5 py-2 hover:bg-muted"
          >
            <span
              className={cn(
                'inline-flex items-center gap-1.5 font-semibold',
                s.key === 'overdue' && s.count > 0 && 'text-destructive',
              )}
            >
              <svg className="size-2" aria-hidden="true">
                <circle cx="50%" cy="50%" r="48%" className={tones[s.key]} />
              </svg>
              {domainLabel(s.label, locale)}
            </span>
            {t('ins.rep.dash.legendVal', { days: formatDaysValue(s.days), count: s.count })}
            <span className="text-muted-foreground">{total ? formatCompletionRate(s[unit] / total) : '—'}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
