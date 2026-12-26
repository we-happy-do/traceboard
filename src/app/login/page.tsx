import { redirect } from 'next/navigation';
import { SignInForm } from './forms';
import { currentSession } from '@/actions/session';
import { getRequestLocale } from '@/app/locale';
import { translate } from '@/shared/i18n';
import { BrandMark } from '@/ui/brand-mark';
import { LocaleSwitcher } from '@/ui/i18n/locale-switcher';
import * as ws from '@/ui/workspace/styles';

export default async function LoginPage() {
  const [session, locale] = await Promise.all([currentSession(), getRequestLocale()]);
  if (session) redirect(session.mustChangePassword ? '/change-password' : '/my-tasks');
  const demoLogin = process.env.DEMO_AUTO_LOGIN?.trim() || undefined;
  const demoPassword = process.env.DEMO_AUTO_PASSWORD?.trim() || undefined;
  return (
    <div className={ws.appAuthShell}>
      <div className="fixed top-4 right-4">
        <LocaleSwitcher />
      </div>
      <main className={ws.appAuthCard}>
        <div className={ws.appAuthHeader}>
          <BrandMark size={40} className="mb-4" />
          <h1 className={ws.appAuthTitle}>{translate(locale, 'auth.loginTitle')}</h1>
          <p className={ws.appAuthSubtitle}>{translate(locale, 'auth.loginSubtitle')}</p>
        </div>
        {demoLogin && demoPassword && (
          <p className="mb-3 rounded-md border border-border bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
            {translate(locale, 'auth.demoBanner')}
          </p>
        )}
        <SignInForm demoLogin={demoLogin} demoPassword={demoPassword} />
        <p className={ws.appAuthNote}>
          {translate(locale, 'auth.loginNoteLine1')}
          <br />
          {translate(locale, 'auth.loginNoteLine2')}
        </p>
      </main>
    </div>
  );
}
