import { cn } from '@/lib/utils';
import { DatePicker } from '@/ui/date/date-picker';
import type { Iteration } from '@/server/work-items/types';
import * as ws from '@/ui/workspace/styles';

export type IterationFieldsProps = {
  iteration?: Iteration;
  iterationCount: number;
  disabled: boolean;
  labels: { name: string; start: string; end: string };
};

export function IterationFields({ iteration: i, iterationCount, disabled, labels }: IterationFieldsProps) {
  const prefix = i ? `iter-${i.id}` : 'iter-new';
  const startsOnId = `${prefix}-starts-on`;
  const endsOnId = `${prefix}-ends-on`;
  return (
    <>
      <label className={cn(ws.appField, 'min-w-[160px] flex-1')}>
        <span className={ws.appLabel}>{labels.name}</span>
        <input className={ws.appInput} name="name" defaultValue={i?.name} required maxLength={120} />
      </label>
      <div className={cn(ws.appField, 'w-full sm:w-[144px] sm:flex-none')}>
        <label htmlFor={startsOnId} className={ws.appLabel}>
          {labels.start}
        </label>
        <DatePicker
          key={i ? `iter-${i.id}-starts-${i.startsOn}` : `iter-new-starts-${iterationCount}`}
          id={startsOnId}
          name="startsOn"
          defaultValue={i?.startsOn ?? ''}
          ariaLabel={labels.start}
          required
          disabled={disabled}
        />
      </div>
      <div className={cn(ws.appField, 'w-full sm:w-[144px] sm:flex-none')}>
        <label htmlFor={endsOnId} className={ws.appLabel}>
          {labels.end}
        </label>
        <DatePicker
          key={i ? `iter-${i.id}-ends-${i.endsOn}` : `iter-new-ends-${iterationCount}`}
          id={endsOnId}
          name="endsOn"
          defaultValue={i?.endsOn ?? ''}
          ariaLabel={labels.end}
          required
          disabled={disabled}
        />
      </div>
    </>
  );
}
