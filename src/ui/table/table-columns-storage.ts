import type { Id } from '@/shared/contracts';
import {
  columnKeys,
  customFieldColumnKey,
  parseCustomFieldKey,
  type BuiltinColumnKey,
  type ColumnKey,
  type ViewConfig,
} from '@/shared/view-config';
import type { CustomFieldDef } from '@/shared/work-item-types';
import { getSafeLocalStorage, syncTableCookie } from './table-storage';

export const TABLE_COLUMNS_COOKIE = 'tb_table_cols';
export const TABLE_COLUMNS_STORAGE_PREFIX = 'kanban:table-columns:';

export type StoredTableColumnsPref = {
  v: 1;
  columns: ColumnKey[];
  titlePinned: boolean;
  knownCustomFieldIds: Id[];
};

const BUILTIN_COLUMN_SET = new Set<string>(columnKeys);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const listenersByProject = new Map<Id, Set<() => void>>();
const snapshotCache = new Map<Id, { raw: string | null; snapshot: StoredTableColumnsPref | null }>();

export function tableColumnsStorageKey(projectId: Id): string {
  return `${TABLE_COLUMNS_STORAGE_PREFIX}${projectId}`;
}

function normalizeColumnKey(raw: unknown): ColumnKey | null {
  if (typeof raw !== 'string') return null;
  if (BUILTIN_COLUMN_SET.has(raw)) return raw as BuiltinColumnKey;
  const fieldId = parseCustomFieldKey(raw);
  return fieldId ? customFieldColumnKey(fieldId) : null;
}

function normalizeColumns(raw: unknown): ColumnKey[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const columns: ColumnKey[] = [];
  for (const item of raw) {
    const key = normalizeColumnKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    columns.push(key);
  }
  return columns.length > 0 ? columns : null;
}

function normalizeKnownCustomFieldIds(raw: unknown): Id[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids: Id[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !UUID_PATTERN.test(item)) continue;
    const id = item.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function parseStoredTableColumns(raw: string | null): StoredTableColumnsPref | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const candidate = parsed as Record<string, unknown>;
  if (candidate.v !== 1) return null;
  if (typeof candidate.titlePinned !== 'boolean') return null;
  const columns = normalizeColumns(candidate.columns);
  if (!columns) return null;
  return {
    v: 1,
    columns,
    titlePinned: candidate.titlePinned,
    knownCustomFieldIds: normalizeKnownCustomFieldIds(candidate.knownCustomFieldIds),
  };
}

export function serializeStoredTableColumns(pref: Omit<StoredTableColumnsPref, 'v'>): string {
  const columns = normalizeColumns(pref.columns) ?? ['title'];
  const payload: StoredTableColumnsPref = {
    v: 1,
    columns,
    titlePinned: Boolean(pref.titlePinned),
    knownCustomFieldIds: normalizeKnownCustomFieldIds(pref.knownCustomFieldIds),
  };
  return JSON.stringify(payload);
}

export function collectKnownCustomFieldIds(
  columns: readonly ColumnKey[],
  customFields: readonly CustomFieldDef[],
): Id[] {
  const seen = new Set<string>();
  const ids: Id[] = [];
  for (const field of customFields) {
    if (!field.enabled || !field.showInTable) continue;
    const id = field.id.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  for (const col of columns) {
    const fieldId = parseCustomFieldKey(col);
    if (!fieldId || seen.has(fieldId)) continue;
    seen.add(fieldId);
    ids.push(fieldId);
  }
  return ids;
}

export function applyStoredTableColumns(
  baseConfig: ViewConfig,
  stored: StoredTableColumnsPref | null,
  customFields: readonly CustomFieldDef[],
): ViewConfig {
  if (!stored) return baseConfig;

  const enabledById = new Map<Id, CustomFieldDef>();
  for (const field of customFields) {
    if (field.enabled) {
      enabledById.set(field.id.toLowerCase(), field);
    }
  }

  const columns: ColumnKey[] = [];
  const seen = new Set<string>();
  for (const col of stored.columns) {
    const fieldId = parseCustomFieldKey(col);
    if (fieldId !== null) {
      const def = enabledById.get(fieldId);
      if (!def) continue;
      const canonical = customFieldColumnKey(def.id);
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      columns.push(canonical);
    } else if (BUILTIN_COLUMN_SET.has(col)) {
      if (seen.has(col)) continue;
      seen.add(col);
      columns.push(col);
    }
  }

  const knownSet = new Set(stored.knownCustomFieldIds.map((id) => id.toLowerCase()));
  const tableFields = customFields
    .filter((def) => def.enabled && def.showInTable)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  for (const def of tableFields) {
    const key = customFieldColumnKey(def.id);
    if (!seen.has(key) && !knownSet.has(def.id.toLowerCase())) {
      seen.add(key);
      columns.push(key);
    }
  }

  if (!seen.has('title')) {
    columns.unshift('title');
  }

  return {
    ...baseConfig,
    columns,
    titlePinned: stored.titlePinned,
  };
}

function notifyTableColumnsListeners(projectId: Id): void {
  snapshotCache.delete(projectId);
  const listeners = listenersByProject.get(projectId);
  if (!listeners) return;
  for (const listener of listeners) {
    listener();
  }
}

export function readStoredTableColumns(
  projectId: Id,
  storage?: Pick<Storage, 'getItem'> | null,
): StoredTableColumnsPref | null {
  if (!storage) return null;
  try {
    return parseStoredTableColumns(storage.getItem(tableColumnsStorageKey(projectId)));
  } catch {
    return null;
  }
}

export function writeStoredTableColumns(
  projectId: Id,
  pref: Omit<StoredTableColumnsPref, 'v'>,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(tableColumnsStorageKey(projectId), serializeStoredTableColumns(pref));
  } catch {
    // Ignore storage quota or private-mode security errors.
  }
}

export function subscribeTableColumns(projectId: Id, listener: () => void): () => void {
  let set = listenersByProject.get(projectId);
  if (!set) {
    set = new Set();
    listenersByProject.set(projectId, set);
  }
  set.add(listener);

  const storageKey = tableColumnsStorageKey(projectId);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey) {
      snapshotCache.delete(projectId);
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    set.delete(listener);
    if (set.size === 0) {
      listenersByProject.delete(projectId);
    }
    window.removeEventListener('storage', onStorage);
  };
}

export function getTableColumnsSnapshot(projectId: Id): StoredTableColumnsPref | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(tableColumnsStorageKey(projectId));
  } catch {
    return null;
  }
  const cached = snapshotCache.get(projectId);
  if (cached && cached.raw === raw) {
    return cached.snapshot;
  }
  const snapshot = parseStoredTableColumns(raw);
  snapshotCache.set(projectId, { raw, snapshot });
  return snapshot;
}

export function syncTableColumnsCookieFromStorage(projectId: Id): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const pref = readStoredTableColumns(projectId, storage);
  syncTableCookie(
    TABLE_COLUMNS_COOKIE,
    `/projects/${encodeURIComponent(projectId)}`,
    pref ? serializeStoredTableColumns(pref) : null,
  );
}

export function saveDefaultTableColumns(
  projectId: Id,
  columns: readonly ColumnKey[],
  titlePinned: boolean,
  customFields: readonly CustomFieldDef[],
): void {
  const storage = getSafeLocalStorage();
  const knownCustomFieldIds = collectKnownCustomFieldIds(columns, customFields);
  writeStoredTableColumns(
    projectId,
    {
      columns: [...columns],
      titlePinned,
      knownCustomFieldIds,
    },
    storage,
  );
  syncTableColumnsCookieFromStorage(projectId);
  notifyTableColumnsListeners(projectId);
}
