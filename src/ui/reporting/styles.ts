export const reportMain = 'flex flex-col gap-4 [&>*]:min-w-0 [&>*]:max-w-full';
export const reportFilterBar = 'report-filter-bar py-1';
export const reportControlsGroup = 'flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2';
export const reportStepper =
  'inline-flex max-w-full items-center gap-0.5 rounded-[var(--ws-radius-sm)] border border-border bg-card p-0.5';
export const reportStepperLink =
  'inline-flex items-center rounded-[4px] px-2 py-1 text-[12px] font-medium whitespace-nowrap text-[var(--ws-text-secondary)] no-underline hover:bg-muted hover:text-foreground';
export const reportStepperLabel = 'px-2 text-[12px] font-semibold whitespace-nowrap text-foreground tabular-nums';

export const reportKpiCard = 'report-kpi-card flex min-w-0 flex-col gap-2 px-[18px] py-0.5';
export const reportKpiTop = 'flex flex-wrap items-center justify-between gap-2';
export const reportKpiLabel = 'text-[12px] font-semibold text-[var(--ws-text-secondary)]';
export const reportKpiValueRow = 'flex flex-wrap items-baseline justify-between gap-2';
export const reportKpiValue = 'text-[20px] leading-[1.2] font-semibold tracking-[-0.02em] text-foreground tabular-nums';
export const reportKpiUnit = 'ml-1 text-[13px] font-medium text-[var(--ws-text-secondary)]';
export const reportKpiSub = 'text-[12px] text-muted-foreground tabular-nums';

export const reportDeltaBadge =
  'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums data-[tone=negative]:border-danger-border data-[tone=negative]:bg-danger-surface data-[tone=negative]:text-destructive data-[tone=neutral]:border-border data-[tone=neutral]:bg-muted data-[tone=neutral]:text-[var(--ws-text-secondary)] data-[tone=positive]:border-[var(--ws-status-completed-border)] data-[tone=positive]:bg-[var(--ws-status-completed-bg)] data-[tone=positive]:text-[var(--ws-status-completed-fg)]';

export const reportChartCard = 'report-chart-card @container min-w-0 max-w-full';
export const reportDonutLayout = 'grid grid-cols-[176px_minmax(0,1fr)] items-center gap-4';
export const reportDonutBox = 'relative mx-auto size-[176px]';
export const reportDonutCenter =
  'pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center';
export const reportDonutCenterValue = 'text-[20px] leading-[1.2] font-bold text-foreground tabular-nums';
export const reportDonutCenterLabel = 'mt-0.5 text-[11px] text-muted-foreground';
export const reportDonutLegend = 'm-0 flex min-w-0 list-none flex-col gap-1.5 p-0';
export const reportDonutLegendRow =
  'flex items-center justify-between gap-2.5 rounded-[var(--ws-radius-sm)] px-2 py-1.5 text-[13px] text-foreground no-underline';
export const reportDonutLegendLink = `report-donut-legend-link ${reportDonutLegendRow} hover:bg-muted`;
export const reportLegendLeft = 'inline-flex min-w-0 items-center gap-2';
export const reportLegendDot = 'size-2 shrink-0 rounded-full';
export const reportLegendName = 'truncate font-medium text-foreground';
export const reportLegendVal =
  'text-[12px] whitespace-nowrap text-[var(--ws-text-secondary)] tabular-nums data-[danger=true]:font-semibold data-[danger=true]:text-destructive';

export const reportProgress = 'h-1.5 w-full overflow-hidden rounded-full bg-muted';
export const reportProgressFill = 'h-full rounded-full bg-primary transition-[width] duration-200 ease-in-out';

export const reportNumCol = '!text-right whitespace-nowrap tabular-nums';
export const reportCountLink =
  'inline-flex min-w-7 items-center justify-end rounded-[var(--ws-radius-sm)] px-1.5 py-0.5 font-semibold text-primary no-underline hover:bg-accent hover:underline';
export const reportLoadRate =
  'text-[12px] font-semibold tabular-nums data-[tone=available]:text-[var(--ws-text-secondary)] data-[tone=healthy]:text-primary data-[tone=muted]:text-muted-foreground data-[tone=overloaded]:rounded-full data-[tone=overloaded]:border data-[tone=overloaded]:border-danger-border data-[tone=overloaded]:bg-danger-surface data-[tone=overloaded]:px-1.5 data-[tone=overloaded]:py-px data-[tone=overloaded]:text-destructive';
export const reportAvatar =
  'report-avatar inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--ws-status-started-border)] bg-accent text-[12px] font-semibold text-primary data-[inactive=true]:border-border data-[inactive=true]:bg-muted data-[inactive=true]:text-muted-foreground data-[unassigned=true]:border-border data-[unassigned=true]:bg-muted data-[unassigned=true]:text-muted-foreground';

export const reportEmptyText = 'm-0 text-[13px] text-muted-foreground';
export const reportNextLink =
  'inline-flex items-center gap-1 text-[13px] font-semibold text-primary no-underline hover:underline';
export const reportAlertLink = 'font-semibold text-warning underline underline-offset-2 hover:text-foreground';
