import { cn } from '@/lib/utils';
import * as ws from '@/ui/workspace/styles';

export function AppTopBar({ title }: { title: string }) {
  return (
    <header className={cn(ws.appTopbar, 'sticky top-0 z-40')}>
      <div className={ws.appTopbarInner}>
        <span className={ws.appTopbarTitle}>{title}</span>
      </div>
    </header>
  );
}
