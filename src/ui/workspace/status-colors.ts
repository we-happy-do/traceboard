import { accents, type AccentColor } from '../palette';
import type { StatusCategory, StatusColor } from '@/shared/contracts';
import { translate, type MessageKey } from '@/shared/i18n';

export const categoryDefaultColors: Record<StatusCategory, StatusColor> = {
  unstarted: 'slate',
  started: 'blue',
  completed: 'emerald',
};

/** Message keys for the status color names; use with `t()` for locale-aware labels. */
export const statusColorLabelKeys: Record<StatusColor, MessageKey> = {
  slate: 'shl.wk.colorSlate',
  blue: 'shl.wk.colorBlue',
  indigo: 'shl.wk.colorIndigo',
  violet: 'shl.wk.colorViolet',
  emerald: 'shl.wk.colorEmerald',
  amber: 'shl.wk.colorAmber',
  orange: 'shl.wk.colorOrange',
  rose: 'shl.wk.colorRose',
  teal: 'shl.wk.colorTeal',
  lime: 'shl.wk.colorLime',
  pink: 'shl.wk.colorPink',
  brown: 'shl.wk.colorBrown',
};

const zhColorLabel = (color: StatusColor): string => translate('zh-CN', statusColorLabelKeys[color]);

/** `label` is the zh-CN default; prefer `statusColorLabelKeys[value]` with `t()` in components. */
export const statusColorOptions: readonly { value: StatusColor; label: string; swatch: AccentColor }[] = Object.keys(
  accents,
).map((key) => {
  const value = key as StatusColor;
  return { value, label: zhColorLabel(value), swatch: accents[value].dot };
});

export function resolveStatusColor(color: StatusColor | null | undefined, category: StatusCategory): StatusColor {
  return color ?? categoryDefaultColors[category];
}
