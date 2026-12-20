import { cn } from '@/lib/utils';

export const wlContainer = 'wl-container mx-auto w-full max-w-[1320px] px-5 pt-5 pb-10';
export const wlShell = 'flex min-w-0 max-w-full flex-col gap-4 [&>*]:min-w-0 [&>*]:max-w-full';
export const wlLinkBtn =
  'cursor-pointer border-0 bg-transparent px-1 py-0.5 text-[12px] font-semibold whitespace-nowrap text-primary enabled:hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground';
export const wlEmptyBlock = 'px-4 py-7 text-center text-[13px] text-muted-foreground';

export const wlKpiCard = 'flex min-w-0 flex-col gap-2 px-[18px] py-0.5 text-left';
export const wlKpiCardBtn =
  'wl-kpi-card-btn w-full cursor-pointer font-[inherit] transition-[border-color,background-color] duration-150 ease-in-out hover:bg-[var(--ws-surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-[3px] focus-visible:outline-primary';
export const wlKpiTop = 'flex flex-wrap items-center justify-between gap-1.5';
export const wlKpiLabel = 'text-[12px] font-semibold text-[var(--ws-text-secondary)]';
export const wlKpiValue = 'text-[20px] leading-[1.2] font-semibold tracking-[-0.02em] text-foreground tabular-nums';
export const wlKpiSub = 'text-[12px] leading-[1.4] text-[var(--ws-text-secondary)]';

export const wlDeltaTone: Record<'positive' | 'negative' | 'neutral', string> = {
  positive: 'font-semibold text-primary',
  negative: 'font-semibold text-[var(--ws-status-completed-fg)]',
  neutral: 'text-muted-foreground',
};

export const wlProgressTone: Record<'available' | 'healthy' | 'overloaded' | 'neutral', string> = {
  available: 'bg-[var(--ws-emerald-dot)]',
  healthy: 'bg-primary',
  overloaded: 'bg-destructive',
  neutral: 'bg-[var(--ws-border-strong)]',
};

export const wlStepperBtn =
  'inline-flex cursor-pointer items-center gap-1 rounded-[4px] border-0 bg-transparent px-2 py-[5px] text-[12px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] hover:bg-muted hover:text-foreground';

export const wlHeatTone = {
  available:
    'border-[var(--ws-status-completed-border)] bg-[var(--ws-status-completed-bg)] text-[var(--ws-status-completed-fg)]',
  zero: 'border-border bg-[var(--ws-surface-subtle)] text-muted-foreground',
  healthy:
    'border-[var(--ws-status-started-border)] bg-[var(--ws-status-started-bg)] text-[var(--ws-status-started-fg)]',
  overloaded: 'wl-heat-overloaded border-danger-border bg-danger-surface text-destructive',
  neutral: 'border-border bg-muted text-[var(--ws-slate-fg)]',
} as const;

export const wlHeatmapTable =
  'wl-heatmap-table w-full min-w-[520px] border-separate border-spacing-0 text-[13px] [&_thead_th]:border-b [&_thead_th]:border-border [&_thead_th]:bg-card [&_thead_th]:px-1 [&_thead_th]:py-2 [&_thead_th]:text-center [&_thead_th]:font-semibold [&_thead_th]:whitespace-nowrap [&_thead_th]:text-[var(--ws-text-secondary)] [&_tbody_tr]:transition-[background-color] [&_tbody_tr]:duration-120 [&_tbody_tr]:ease-in-out [&_tbody_tr:hover]:bg-[var(--ws-surface-subtle)] [&_tbody_th]:border-b [&_tbody_th]:border-border [&_tbody_th]:px-1 [&_tbody_th]:py-[7px] [&_tbody_th]:align-middle [&_tbody_td]:border-b [&_tbody_td]:border-border [&_tbody_td]:px-1 [&_tbody_td]:py-[7px] [&_tbody_td]:align-middle [&_tbody_tr:last-child_th]:border-b-0 [&_tbody_tr:last-child_td]:border-b-0';

export const wlHmMemberBtn =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border-0 bg-transparent px-1 py-0.5 font-[inherit] font-semibold text-foreground hover:bg-muted hover:text-primary';
export const wlMiniTag = 'rounded-[4px] border px-[5px] py-px text-[10px] leading-[1.4] font-semibold';
export const wlMiniTagMuted = `${wlMiniTag} border-border bg-muted text-muted-foreground`;
export const wlMiniTagInfo = `${wlMiniTag} border-[var(--ws-status-started-border)] bg-accent text-primary`;

export const wlHmCell =
  'wl-hm-cell w-full min-w-[58px] cursor-pointer rounded-[var(--ws-radius-sm)] border border-transparent px-1 py-1.5 text-[11.5px] font-semibold whitespace-nowrap tabular-nums transition-[transform,box-shadow] duration-120 ease-in-out hover:brightness-96';

export const wlDonutCard = 'wl-donut-card @container min-w-0 max-w-full';
export const wlDonutBody =
  'grid grid-cols-[160px_minmax(0,1fr)] items-center gap-3 px-4 pt-3.5 pb-[18px] @max-[390px]:grid-cols-1';
export const wlDonutChartWrap = 'relative mx-auto h-[168px] w-[160px]';
export const wlDonutCenter =
  'pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center';
export const wlDonutLegend = 'm-0 flex min-w-0 list-none flex-col gap-1.5 p-0';
export const wlDonutLegendRow =
  'flex w-full items-center gap-2 rounded-[var(--ws-radius-sm)] px-2 py-[5px] text-[13px] text-foreground';
export const wlDonutLegendBtn = `${wlDonutLegendRow} cursor-pointer border border-transparent bg-transparent text-left font-[inherit] hover:bg-muted`;

export const wlLoadBadge =
  'inline-flex items-center rounded-full border px-2 py-0.5 text-[12px] font-semibold tabular-nums';
export const wlLoadBadgeTone = {
  overloaded: 'wl-load-badge-overloaded border-danger-border bg-danger-surface text-destructive',
  healthy:
    'border-[var(--ws-status-started-border)] bg-[var(--ws-status-started-bg)] text-[var(--ws-status-started-fg)]',
  available:
    'border-[var(--ws-status-completed-border)] bg-[var(--ws-status-completed-bg)] text-[var(--ws-status-completed-fg)]',
  neutral: 'border-border bg-muted text-[var(--ws-text-secondary)]',
} as const;

export const wlModalSection = 'flex flex-col gap-2';
export const wlModalSectionTitle = 'm-0 text-[13px] font-bold text-foreground';
export const wlModalBox =
  'rounded-[var(--ws-radius-md)] border border-border bg-[var(--ws-surface-subtle)] px-3.5 py-3';
export const wlModalTable =
  'w-full min-w-[460px] border-collapse text-[13px] [&_:where(th,td)]:border-b [&_:where(th,td)]:border-border [&_:where(th,td)]:px-2.5 [&_:where(th,td)]:py-2 [&_:where(th,td)]:text-left [&_:where(th,td)]:align-middle [&_thead_th]:bg-[var(--ws-surface-subtle)] [&_thead_th]:text-[12px] [&_thead_th]:font-semibold [&_thead_th]:text-[var(--ws-text-secondary)] [&_tbody_tr:last-child_td]:border-b-0';

export function wlHmCellClass(tone: keyof typeof wlHeatTone, selected: boolean): string {
  return cn(wlHmCell, wlHeatTone[tone], selected && 'ring-2 ring-primary');
}
