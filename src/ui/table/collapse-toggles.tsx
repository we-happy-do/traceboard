'use client';

import { ChevronsDownUp, ChevronsUpDown, FoldVertical, UnfoldVertical } from 'lucide-react';
import { useLocale } from '@/ui/i18n/locale-context';
import { wsToolbarIconBtn } from '@/ui/workspace/styles';

const collapseBtnClass = wsToolbarIconBtn(false, '@max-[900px]:w-7');

export type GroupCollapseToggleProps = {
  anyExpanded: boolean;
  onToggle: (expand: boolean) => void;
};

export function GroupCollapseToggle({ anyExpanded, onToggle }: GroupCollapseToggleProps) {
  const { t } = useLocale();
  const label = anyExpanded ? t('tbl.row.collapseAllGroups') : t('tbl.row.expandAllGroups');

  return (
    <button
      type="button"
      className={collapseBtnClass}
      aria-label={label}
      title={label}
      data-state={anyExpanded ? 'expanded' : 'collapsed'}
      onClick={() => onToggle(!anyExpanded)}
    >
      {anyExpanded ? (
        <FoldVertical size={16} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <UnfoldVertical size={16} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}

export type ParentCollapseToggleProps = {
  anyExpanded: boolean;
  disabled?: boolean;
  onToggle: (expand: boolean) => void;
};

export function ParentCollapseToggle({ anyExpanded, disabled = false, onToggle }: ParentCollapseToggleProps) {
  const { t } = useLocale();
  const label = anyExpanded ? t('tbl.row.collapseAll') : t('tbl.row.expandAll');

  return (
    <button
      type="button"
      className={collapseBtnClass}
      aria-label={label}
      title={label}
      data-state={anyExpanded ? 'expanded' : 'collapsed'}
      disabled={anyExpanded && disabled}
      onClick={() => onToggle(!anyExpanded)}
    >
      {anyExpanded ? (
        <ChevronsDownUp size={16} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <ChevronsUpDown size={16} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
