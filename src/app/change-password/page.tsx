import { BrandMark } from '@/ui/brand-mark';
import { LocaleSwitcher } from '@/ui/i18n/locale-switcher';
import { redirect } from 'next/navigation';
import { ChangePasswordForm } from '../login/forms';
import { currentSession } from '@/actions/session';
import { signOut } from '@/actions/auth';
import { translate } from '@/shared/i18n';
import { getRequestLocale } from '../locale';
import * as ws from '@/ui/workspace/styles';

export default async function ChangePasswordPage() {
  const session = await currentSession();
  if (!session) redirect('/login');
  if (!session.mustChangePassword) redirect('/my-tasks');
  const locale = await getRequestLocale();
  return (
    <div className={ws.appAuthShell}>
      <main className={ws.appAuthCard}>
        <div className={ws.appAuthHeader}>
          <BrandMark size={40} className="mb-4" />
          <h1 className={ws.appAuthTitle}>{translate(locale, 'shl.pj.cpTitle')}</h1>
          <p className={ws.appAuthSubtitle}>{translate(locale, 'shl.pj.cpSubtitle')}</p>
        </div>
        <LocaleSwitcher />
        <ChangePasswordForm />
        <div className={ws.appAuthFooter}>
          <form action={signOut}>
            <button type="submit" className={ws.wsBtn({ size: 'full' })}>
              {translate(locale, 'shl.pj.signOut')}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
