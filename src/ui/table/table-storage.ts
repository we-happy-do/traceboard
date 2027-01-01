import type { Id } from '@/shared/contracts';
import type { ColumnKey } from '@/shared/view-config';
import type { CustomFieldDef } from '@/shared/work-item-types';
import {
  COLUMN_WIDTHS_STORAGE_KEY,
  clampColumnWidth,
  parseStoredColumnWidths,
  serializeStoredColumnWidths,
  type ColumnWidthsMap,
} from './column-sizing';

const ROW_CLICK_IGNORE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="combobox"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [role="menuitemradio"], [role="dialog"], [role="separator"], [data-slot="popover-content"], [data-slot="combobox-content"], [data-slot="select-content"], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-row-click-ignore]';

export const TABLE_WIDTHS_COOKIE = 'tb_table_widths';

export function syncTableCookie(name: string, path: string, raw: string | null): void {
  if (typeof document === 'undefined') return;
  try {
    const encoded = raw ? encodeURIComponent(raw) : '';
    // 超限时移除旧镜像，避免刷新时短暂显示过期偏好。
    const value = encoded.length <= 3500 ? encoded : '';
    const current = document.cookie.split('; ').find((pair) => pair.startsWith(name + '='));
    if (current === (value ? name + '=' + value : undefined)) return;
    document.cookie = `${name}=${value}; Path=${path}; Max-Age=${value ? 31536000 : 0}; SameSite=Lax`;
  } catch {
    // 禁用 Cookie 时仍保留本地偏好。
  }
}

export function syncColumnWidthsCookieFromStorage(): void {
  const storage = getSafeLocalStorage();
  if (storage)
    syncTableCookie(TABLE_WIDTHS_COOKIE, '/projects', serializeStoredColumnWidths(readStoredColumnWidths(storage)));
}

const EMPTY_WIDTHS: ColumnWidthsMap = {};
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cachedSnapshot: ColumnWidthsMap = EMPTY_WIDTHS;

function notifyColumnWidthsListeners(): void {
  cachedRaw = undefined;
  for (const listener of listeners) {
    listener();
  }
}

export function getSafeLocalStorage(host?: { localStorage?: Storage } | null): Storage | null {
  try {
    const resolvedHost = host !== undefined ? host : typeof window !== 'undefined' ? window : null;
    return resolvedHost?.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readStoredColumnWidths(storage?: Pick<Storage, 'getItem'> | null): ColumnWidthsMap {
  if (!storage) return {};
  try {
    return parseStoredColumnWidths(storage.getItem(COLUMN_WIDTHS_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeStoredColumnWidths(
  widths: ColumnWidthsMap,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null,
): void {
  if (!storage) return;
  try {
    const serialized = serializeStoredColumnWidths(widths);
    if (serialized === null) {
      storage.removeItem(COLUMN_WIDTHS_STORAGE_KEY);
    } else {
      storage.setItem(COLUMN_WIDTHS_STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or private-mode security errors.
  }
}

export function subscribeColumnWidths(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COLUMN_WIDTHS_STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function getColumnWidthsSnapshot(): ColumnWidthsMap {
  const storage = getSafeLocalStorage();
  if (!storage) return EMPTY_WIDTHS;
  let raw: string | null = null;
  try {
    raw = storage.getItem(COLUMN_WIDTHS_STORAGE_KEY);
  } catch {
    return EMPTY_WIDTHS;
  }
  if (raw === cachedRaw) {
    return cachedSnapshot;
  }
  cachedRaw = raw;
  const parsed = parseStoredColumnWidths(raw);
  cachedSnapshot = Object.keys(parsed).length === 0 ? EMPTY_WIDTHS : parsed;
  return cachedSnapshot;
}

export function getServerColumnWidthsSnapshot(): ColumnWidthsMap {
  return EMPTY_WIDTHS;
}

export function updateStoredColumnWidth(
  column: ColumnKey,
  width: number | null,
  customFieldById?: ReadonlyMap<Id, CustomFieldDef>,
): void {
  const storage = getSafeLocalStorage();
  const current = readStoredColumnWidths(storage);
  const next: ColumnWidthsMap = { ...current };
  if (width === null) {
    delete next[column];
  } else {
    next[column] = clampColumnWidth(column, width, customFieldById);
  }
  writeStoredColumnWidths(next, storage);
  syncColumnWidthsCookieFromStorage();
  notifyColumnWidthsListeners();
}

export function resetAllStoredColumnWidths(): void {
  const storage = getSafeLocalStorage();
  writeStoredColumnWidths({}, storage);
  syncColumnWidthsCookieFromStorage();
  notifyColumnWidthsListeners();
}

export function shouldIgnoreRowClick(
  target: EventTarget | null,
  hasTextSelection = false,
  currentTarget?: Pick<Node, 'contains'> | null,
): boolean {
  if (hasTextSelection) return true;
  if (!target || typeof target !== 'object') return false;
  if (currentTarget && typeof currentTarget.contains === 'function' && !currentTarget.contains(target as Node)) {
    return true;
  }
  const candidate = target as { closest?: (selector: string) => unknown };
  if (typeof candidate.closest !== 'function') return false;
  return Boolean(candidate.closest(ROW_CLICK_IGNORE_SELECTOR));
}
