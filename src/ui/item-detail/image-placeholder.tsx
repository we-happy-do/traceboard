import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ImagePlaceholder({ message, inline = false }: { message: string; inline?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]',
        inline
          ? 'my-1.5 rounded-[var(--ws-radius-sm)] border border-border bg-[var(--ws-surface-subtle)] px-2.5 py-1.5'
          : 'm-auto flex-col px-2 text-center',
      )}
    >
      <ImageOff size={inline ? 14 : 20} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </span>
  );
}
