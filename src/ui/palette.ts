import type { StatusColor } from '@/shared/contracts';

// 业务色只有标记、文字、底色、边框四种用途。颜色键与已保存的项目、状态和标签兼容。
export const accents = {
  slate: { dot: '#526882', fg: '#243447', bg: '#dce4ee', border: '#9bb0c7' },
  blue: { dot: '#2063b0', fg: '#123e73', bg: '#cfe3fc', border: '#88b6ef' },
  indigo: { dot: '#156f8a', fg: '#0d4a5e', bg: '#cbeaf4', border: '#7ec4db' },
  teal: { dot: '#0f766e', fg: '#0b4f4a', bg: '#c9efe9', border: '#72ccc0' },
  emerald: { dot: '#16794f', fg: '#0f4f34', bg: '#cbeee0', border: '#78cca9' },
  lime: { dot: '#527a12', fg: '#36530a', bg: '#e1f2c2', border: '#a7cf67' },
  amber: { dot: '#8f6500', fg: '#5c4100', bg: '#fce8ad', border: '#dfb853' },
  orange: { dot: '#b54f00', fg: '#783400', bg: '#fddcc2', border: '#eda36b' },
  rose: { dot: '#c22e25', fg: '#851b15', bg: '#fcd4d1', border: '#ee9089' },
  pink: { dot: '#b32d73', fg: '#78194b', bg: '#fbd4e8', border: '#e88eb9' },
  violet: { dot: '#803bb0', fg: '#532178', bg: '#e6d6f7', border: '#bc95e4' },
  brown: { dot: '#855330', fg: '#57331b', bg: '#ecd9c9', border: '#cca587' },
} as const satisfies Record<StatusColor, Record<'dot' | 'fg' | 'bg' | 'border', string>>;

const ink = '#20334b';

// ECharts 导出需要实际颜色值，透明层也必须从色板派生。
function tint(hex: string, alpha: number) {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  return `rgba(${channels.join(', ')}, ${alpha})`;
}

export const palette = {
  bg: '#eff4f9',
  surface: '#ffffff',
  'surface-subtle': '#f6f9fc',
  'surface-hover': '#e7eff7',
  border: '#d5e0eb',
  'border-strong': accents.slate.border,
  text: ink,
  'text-secondary': '#384e68',
  'text-muted': '#52667d',
  primary: accents.blue.fg,
  'primary-hover': '#193f68',
  'primary-soft': '#dfedfc',
  'danger-bg': accents.rose.bg,
  'danger-fg': accents.rose.fg,
  'danger-border': accents.rose.border,
  'warn-bg': accents.amber.bg,
  'warn-fg': accents.amber.fg,
  'warn-border': accents.amber.border,
  overlay: tint(ink, 0.35),
  'shadow-light': tint(ink, 0.06),
  'shadow-dark': tint(ink, 0.12),
  'shadow-drawer': tint(ink, 0.16),
  'focus-tint': tint(accents.blue.dot, 0.2),
  'chart-highlight': tint(accents.blue.dot, 0.08),
  'chart-completed': tint(accents.emerald.dot, 0.08),
} as const;

export type AccentColor = (typeof accents)[StatusColor]['dot'];
