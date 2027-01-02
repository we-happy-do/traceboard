'use client';

import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { cn } from '@/lib/utils';
import * as ws from './styles';

export type WorkspacePopoverProps = {
  label: ReactNode;
  icon?: ReactNode;
  iconOnly?: boolean;
  ariaLabel?: string;
  badge?: number;
  align?: 'left' | 'right';
  panelClassName?: string;
  disabled?: boolean;
  onDismiss?: () => void;
  children: (close: () => void) => ReactNode;
};

export function WorkspacePopover({
  label,
  icon,
  iconOnly = false,
  ariaLabel,
  badge,
  align = 'left',
  panelClassName,
  disabled = false,
  onDismiss,
  children,
}: WorkspacePopoverProps) {
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const closeExplicit = useCallback(() => {
    setOpen(false);
  }, []);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    openRef.current = nextOpen;
    setOpen(nextOpen);
    if (!nextOpen) {
      queueMicrotask(() => {
        if (!openRef.current) {
          onDismissRef.current?.();
        }
      });
    }
  }, []);

  const hasBadge = typeof badge === 'number' && badge > 0;
  const triggerTitle = iconOnly ? (typeof label === 'string' ? label : ariaLabel) : undefined;

  return (
    <div className={ws.wsPopover}>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          type="button"
          className={cn(
            ws.wsPopoverTrigger,
            iconOnly
              ? cn(
                  'h-8 justify-center gap-1 [&>svg]:shrink-0',
                  hasBadge
                    ? 'min-w-8 border-primary bg-[var(--ws-primary-soft)] px-2 text-primary hover:border-primary hover:bg-[var(--ws-primary-soft)]'
                    : 'w-8 border-transparent bg-transparent px-0',
                )
              : 'gap-1 px-2 min-[1760px]:gap-1.5 min-[1760px]:px-3',
          )}
          data-active={hasBadge ? 'true' : undefined}
          data-icon-only={iconOnly ? 'true' : undefined}
          title={triggerTitle}
          aria-label={ariaLabel}
          disabled={disabled}
        >
          {icon}
          {iconOnly ? (
            <span className="sr-only">{label}</span>
          ) : (
            <span className={ws.wsPopoverTriggerLabel}>{label}</span>
          )}
          {hasBadge && <span className={ws.wsPopoverBadge}>{badge}</span>}
          {!iconOnly && (
            <span className={ws.wsPopoverCaret} aria-hidden="true">
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent
          align={align === 'right' ? 'end' : 'start'}
          finalFocus={(closeType) => closeType === 'keyboard'}
          className={panelClassName}
        >
          {children(closeExplicit)}
        </PopoverContent>
      </Popover>
    </div>
  );
}
