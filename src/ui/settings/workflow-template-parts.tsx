'use client';

import { cn } from '@/lib/utils';
import { useLocale } from '@/ui/i18n/locale-context';
import * as ms from '@/ui/management/styles';
import * as ws from '@/ui/workspace/styles';

export function TemplateFields({
  name,
  description,
  disabled,
}: {
  name?: string;
  description?: string;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <label className={ws.appField}>
        <span className={ws.appLabel}>{t('set.wf.tplName')}</span>
        <input name="name" className={ws.appInput} required maxLength={120} defaultValue={name} disabled={disabled} />
      </label>
      <label className={cn(ws.appField, ms.mgmtFieldGrow)}>
        <span className={ws.appLabel}>{t('set.wf.tplDesc')}</span>
        <input
          name="description"
          className={ws.appInput}
          maxLength={2000}
          defaultValue={description}
          disabled={disabled}
        />
      </label>
    </>
  );
}

export function PreviewList({ title, values }: { title: string; values: string[] }) {
  const { t } = useLocale();
  return (
    <div>
      <h3 className={ws.appCardTitle}>{title}</h3>
      {values.length ? (
        <ul className="my-1 list-disc space-y-1 pl-5 text-[13px]">
          {values.map((value, index) => (
            <li key={`${index}:${value}`}>{value}</li>
          ))}
        </ul>
      ) : (
        <p className={ws.appCardMeta}>{t('set.wf.none')}</p>
      )}
    </div>
  );
}
