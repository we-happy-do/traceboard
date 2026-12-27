import { formatCompletionRate } from './summary';
import Link from 'next/link';
import type { AnalyticsUnit, StatusBreakdownSlice } from '@/server/reporting/analytics';
import { domainLabel } from '@/shared/i18n/domain';
import { useLocale } from '@/ui/i18n/locale-context';
import { formatDaysValue } from '@/ui/charts/chart-options';
import * as ws from '@/ui/workspace/styles';
import * as rs from './styles';
import { cn } from '@/lib/utils';
const tones = {
  completed: '[&::-webkit-progress-value]:bg-[var(--ws-emerald-dot)]',
  started: '[&::-webkit-progress-value]:bg-[var(--ws-blue-dot)]',
  unstarted: '[&::-webkit-progress-value]:bg-[var(--ws-slate-dot)]',
  overdue: '[&::-webkit-progress-value]:bg-[var(--ws-rose-dot)]',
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
    <article className={cn(ws.appCard, rs.reportChartCard)}>
      <div className={ws.appCardHeader}>
        <h2 className={ws.appCardTitle}>{t('ins.rep.dash.statusTitle')}</h2>
        <span className={ws.appCardMeta}>{t('ins.rep.dash.statusMeta')}</span>
      </div>
      <div className="report-status-bars grid gap-1 px-3 py-2">
        {slices.map((s) => (
          <Link
            key={s.key}
            href={hrefFor(s.key)}
            scroll={false}
            className={cn(rs.reportDonutLegendLink, 'flex-col items-stretch gap-2 py-2.5 tabular-nums')}
          >
            <span className="flex items-center gap-2">
              <span className="mr-auto font-medium">{domainLabel(s.label, locale)}</span>
              <span className={s.key === 'overdue' && s.count ? 'font-semibold text-destructive' : ''}>
                {t('ins.rep.dash.legendVal', { days: formatDaysValue(s.days), count: s.count })}
              </span>
              <span className="w-10 text-right text-muted-foreground">
                {total ? formatCompletionRate(s[unit] / total) : '—'}
              </span>
            </span>
            <progress
              aria-hidden="true"
              className={cn(
                'h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted',
                tones[s.key],
              )}
              value={s[unit]}
              max={total || 1}
            />
          </Link>
        ))}
      </div>
    </article>
  );
}
