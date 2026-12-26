'use client';

import { ItemTypeIcon, PriorityIcon } from '@/ui/workspace/item-icons';
import { GripVertical } from 'lucide-react';
import type { ProjectRef } from '@/server/projects/access';
import { formatDays, type BoardCard, type CardFieldPrefs } from '@/shared/board-model';
import type { CustomFieldDef, Status } from '@/shared/work-item-types';
import { useLocale } from '@/ui/i18n/locale-context';
import { getPriorityLabels, getTypeLabels } from '../table/config';
import { BlockedBadge } from '../workspace/blocked-badge';
import { CustomFieldTag } from '../workspace/custom-field-tag';
import { cn } from '@/lib/utils';
import { getCardBadgeInfo } from './board-helpers';
import { CardScheduleBadges } from './card-schedule-badges';
import * as bs from './styles';

export function BoardCardOverlay({
  item,
  project,
  statusCategory,
  todayIso,
  cardFields,
  customFields,
}: {
  item: BoardCard;
  project: ProjectRef;
  statusCategory: Status['category'];
  todayIso: string;
  cardFields: CardFieldPrefs;
  customFields: CustomFieldDef[];
}) {
  const { t, locale } = useLocale();
  const short = `${project.code}-${item.number}`;
  const { overdue, selectChips, numberChips, showBadges } = getCardBadgeInfo(
    item,
    statusCategory,
    todayIso,
    cardFields,
    customFields,
  );

  return (
    <div className={bs.cardOverlay} data-testid="board-drag-overlay">
      <div className={bs.cardTop}>
        <span
          className={cn(bs.drag, 'cursor-grabbing text-primary', cardFields.number && 'absolute -top-[3px] -right-1')}
          aria-hidden="true"
        >
          <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className={bs.cardLink}>
          {cardFields.number && <span className={cn(bs.cardNumber, 'mb-1 block pr-6')}>{short}</span>}
          {item.title}
        </span>
      </div>

      {showBadges && (
        <div className={bs.cardBadges}>
          {cardFields.type && (
            <span className={bs.chipType} data-item-type={item.type}>
              <ItemTypeIcon type={item.type} />
              {getTypeLabels(locale)[item.type]}
            </span>
          )}
          {cardFields.priority && (
            <span className={bs.chipPriority} data-priority={item.priority}>
              <PriorityIcon priority={item.priority} />
              {getPriorityLabels(locale)[item.priority]}
            </span>
          )}
          {item.blockedByCount > 0 && <BlockedBadge count={item.blockedByCount} compact />}
          {cardFields.estimateDays && item.estimateDays !== null && (
            <span className={bs.chipEstimate}>
              {formatDays(item.estimateDays)}
              {t('shl.bd.daysUnit')}
            </span>
          )}
          <CardScheduleBadges item={item} cardFields={cardFields} overdue={overdue} withTooltip={false} />
          {cardFields.childProgress && item.childProgress && (
            <span className={bs.chipProgress}>
              {item.childProgress.completed}/{item.childProgress.total}
            </span>
          )}
          {selectChips.map((chip) => (
            <CustomFieldTag key={`${chip.fieldId}:${chip.optionId}`} label={chip.label} color={chip.color} />
          ))}
          {numberChips.map((chip) => (
            <span key={chip.fieldId} className={bs.chipCustom}>
              {chip.fieldName}: {chip.display}
            </span>
          ))}
        </div>
      )}

      {cardFields.assignee && (
        <p className={bs.cardAssignee}>
          {item.assigneeName ?? t('shl.bd.unassigned')}
          {item.assigneeActive === false ? t('shl.bd.inactiveSuffix') : ''}
        </p>
      )}
    </div>
  );
}
