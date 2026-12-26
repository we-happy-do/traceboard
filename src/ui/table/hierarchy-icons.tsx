import { ChevronRight, CornerLeftUp } from 'lucide-react';

export function ParentToggleIcon({ expanded }: { expanded: boolean }) {
  return (
    <ChevronRight
      size={14}
      strokeWidth={2.25}
      className={`shrink-0 motion-safe:transition-transform${expanded ? ' rotate-90' : ''}`}
      aria-hidden="true"
    />
  );
}

export function SubtaskBranchIcon() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 2.5V8a3 3 0 0 0 3 3h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12.5" cy="11" r="1.75" fill="currentColor" />
    </svg>
  );
}

export function ParentRefIcon() {
  return <CornerLeftUp size={14} strokeWidth={2} className="shrink-0 text-muted-foreground" aria-hidden="true" />;
}
