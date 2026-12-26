'use client';

import { itemTypeSchema, type ItemType } from '@/shared/contracts';
import { useLocale } from '@/ui/i18n/locale-context';
import { getTypeLabelsT } from '@/ui/table/config';
import { ItemTypeIcon } from './item-icons';
import { wsStatusTypes } from './styles';

export function StatusTypeFields({
  types = itemTypeSchema.options,
  disabled = false,
  iconOnly = false,
}: {
  types?: readonly ItemType[];
  disabled?: boolean;
  iconOnly?: boolean;
}) {
  const { t } = useLocale();
  const labels = getTypeLabelsT(t);
  return (
    <fieldset
      className={
        iconOnly ? 'ws-status-types m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0' : wsStatusTypes
      }
      disabled={disabled}
    >
      <legend>{t('shl.wk.applicableTypes')}</legend>
      {itemTypeSchema.options.map((type) =>
        iconOnly ? (
          <label
            key={type}
            title={labels[type]}
            className="relative inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--ws-radius-sm)] border border-border bg-card transition-colors hover:border-[var(--ws-border-strong)] hover:bg-[var(--ws-surface-subtle)] has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:shadow-[var(--ws-focus-ring)] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
          >
            <input
              type="checkbox"
              name="applicableTypes"
              value={type}
              defaultChecked={types.includes(type)}
              className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
            />
            <ItemTypeIcon type={type} className="peer-[:not(:checked)]:text-muted-foreground" />
            <span className="sr-only">{labels[type]}</span>
          </label>
        ) : (
          <label key={type}>
            <input type="checkbox" name="applicableTypes" value={type} defaultChecked={types.includes(type)} />
            <ItemTypeIcon type={type} />
            {labels[type]}
          </label>
        ),
      )}
    </fieldset>
  );
}
