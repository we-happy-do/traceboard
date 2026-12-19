'use client';

import { useActionState, useId, useRef, useState } from 'react';
import { issueProjectToken, revokeProjectToken } from '@/actions/project-tokens';
import { cn } from '@/lib/utils';
import { DateTimePicker } from '@/ui/date/date-time-picker';
import { useLocale } from '@/ui/i18n/locale-context';
import * as ms from '@/ui/management/styles';
import { ConfirmDialog } from '@/ui/settings/confirm-action-button';
import * as ws from '@/ui/workspace/styles';

export function IssueToken({ projectId }: { projectId: string }) {
  const { t } = useLocale();
  const expiresAtId = useId();
  const [state, action, pending] = useActionState(issueProjectToken.bind(null, projectId), {});
  const [hidden, setHidden] = useState<string>();

  return (
    <form action={action} className={ms.mgmtTokenForm}>
      <div className={ws.appInlineForm}>
        <label className={cn(ws.appField, ms.mgmtFieldGrow)}>
          <span className={ws.appLabel}>{t('tokens.nameLabel')}</span>
          <input className={ws.appInput} name="name" maxLength={120} required disabled={pending} />
        </label>
        <label className={cn(ws.appField, 'sm:min-w-[14rem]')}>
          <span className={ws.appLabel}>{t('tokens.scopeLabel')}</span>
          <select className={ws.appSelect} name="scope" defaultValue="read_only" disabled={pending}>
            <option value="read_only">{t('tokens.scopeReadOnly')}</option>
            <option value="read_write">{t('tokens.scopeReadWrite')}</option>
          </select>
        </label>
        <div className={cn(ws.appField, ms.mgmtFieldGrow, 'sm:min-w-[16.5rem]')}>
          <label htmlFor={expiresAtId} className={ws.appLabel}>
            {t('tokens.expiresAtLabel')}
          </label>
          <DateTimePicker
            id={expiresAtId}
            name="expiresAt"
            placeholder="2027-01-01T00:00:00+08:00"
            maxLength={40}
            required
            disabled={pending}
            ariaLabel={t('tokens.expiresAtLabel')}
          />
        </div>
        <label className={ms.mgmtWorkflowCheck}>
          <input type="checkbox" name="allowComments" disabled={pending} /> {t('tokens.allowComments')}
        </label>
        <button type="submit" className={ws.wsBtn({ variant: 'primary' })} disabled={pending}>
          {pending ? t('tokens.issuing') : t('tokens.create')}
        </button>
      </div>
      {state.error && (
        <p role="alert" className={cn(ws.wsAlert, ms.mgmtFormFeedback)}>
          {state.error}
        </p>
      )}
      {state.secret && state.secret !== hidden && (
        <div role="status" className={cn(ws.appSecretBox, ms.mgmtFormFeedback)}>
          <div className={ws.appSecretBoxHead}>
            <span>{t('tokens.secretNotice')}</span>
            <button type="button" className={ws.wsBtn()} onClick={() => setHidden(state.secret)}>
              {t('tokens.hideSecret')}
            </button>
          </div>
          <code className={ws.appSecretValue}>{state.secret}</code>
        </div>
      )}
    </form>
  );
}

export function RevokeToken({
  projectId,
  tokenId,
  tokenName,
}: {
  projectId: string;
  tokenId: string;
  tokenName?: string;
}) {
  const { locale, t } = useLocale();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [state, action, pending] = useActionState(revokeProjectToken.bind(null, projectId, tokenId), {});
  const formattedName = tokenName ? (locale === 'zh-CN' ? `「${tokenName}」` : ` "${tokenName}"`) : '';

  return (
    <form ref={formRef} action={action} className={ms.mgmtRevokeForm}>
      <button
        type="button"
        className={ws.wsBtn({ variant: 'danger' })}
        disabled={pending || state.revoked}
        onClick={() => setConfirmOpen(true)}
      >
        {pending ? t('tokens.revoking') : t('tokens.revoke')}
      </button>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('tokens.revokeConfirmTitle')}
        description={t('tokens.revokeConfirmDesc', { name: formattedName })}
        confirmLabel={t('tokens.revokeConfirmBtn')}
        pendingLabel={t('tokens.revoking')}
        confirmVariant="danger"
        pending={pending}
        onConfirm={() => {
          setConfirmOpen(false);
          formRef.current?.requestSubmit();
        }}
      />
      {state.error && (
        <p role="alert" className={cn(ws.wsAlert, ms.mgmtFormFeedback)}>
          {state.error}
        </p>
      )}
    </form>
  );
}
