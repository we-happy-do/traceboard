import { WorkspaceFrame } from '@/app/workspace-frame';
import { getRequestLocale } from '@/app/locale';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DomainError, itemTypeSchema } from '@/shared/contracts';
import { translate, type MessageKey } from '@/shared/i18n';
import { listProjectAuditEvents, listWorkflowTemplates } from '@/server/work-items/templates';
import { CustomFieldsPanel } from '@/ui/settings/custom-fields-panel';
import { ItemTemplatesPanel } from '@/ui/settings/item-templates-panel';
import { IterationFields } from '@/ui/settings/iteration-fields';
import { ProjectDangerPanel } from '@/ui/settings/project-danger-panel';
import { ProjectGeneralPanel } from '@/ui/settings/project-general-panel';
import { ProjectStatusesSection } from '@/ui/settings/project-statuses-section';
import { PendingSubmitButton } from '@/ui/settings/pending-submit-button';
import { SettingsActionForm, SettingsSectionProvider } from '@/ui/settings/settings-action-form';
import { SettingsNavShell, type SettingsNavItem } from '@/ui/settings/settings-nav-shell';
import { IterationRowActions, MemberRowActions } from '@/ui/settings/settings-row-actions';
import { WorkflowSettingsPanel } from '@/ui/settings/workflow-settings-panel';
import { withProjectAccessScope } from '@/server/projects/access';
import { loadProjectWorkspaceMeta } from '@/server/projects/workspace-meta';
import type { Iteration } from '@/server/work-items/types';
import { cn } from '@/lib/utils';
import * as ms from '@/ui/management/styles';
import * as ws from '@/ui/workspace/styles';
import { requirePageActor } from '@/actions/session';
import { changeSettings } from '@/actions/project';

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ error?: string; statusType?: string }>;
}) {
  const [actor, { projectId }, { error, statusType }, locale] = await Promise.all([
    requirePageActor(),
    params,
    searchParams,
    getRequestLocale(),
  ]);
  const [meta, templates, audits] = await withProjectAccessScope(async () => {
    const results = await Promise.all([
      loadProjectWorkspaceMeta(actor, projectId, { includeItemTemplates: true }),
      listWorkflowTemplates(actor, projectId),
      listProjectAuditEvents(actor, projectId),
    ]);
    if (!results[0].isProjectAdmin) throw new DomainError('forbidden');
    return results;
  }).catch((problem) => {
    if (problem instanceof DomainError) notFound();
    throw problem;
  });
  const {
    project,
    iterations,
    statuses,
    members,
    workflow,
    customFields,
    itemTemplates,
    isWorkspaceAdmin: workspaceAdmin,
  } = meta;
  const t = (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params);
  const selectedType = itemTypeSchema.safeParse(statusType).data;
  const action = (operation: string, id?: string) => changeSettings.bind(null, projectId, operation, id);
  const activeMembersCount = members.filter((m) => m.active).length;
  const projectArchived = Boolean(project.archivedAt);
  const navItems: SettingsNavItem[] = [
    { id: 'settings-general', label: t('set.page.navGeneral'), icon: 'general' },
    { id: 'settings-iterations', label: t('set.page.navIterations'), icon: 'iterations' },
    { id: 'settings-statuses', label: t('set.page.navStatuses'), icon: 'statuses' },
    { id: 'settings-members', label: t('set.page.navMembers'), icon: 'members', badge: activeMembersCount },
    { id: 'settings-workflow', label: t('set.page.navWorkflow'), icon: 'audit' },
    { id: 'project-custom-fields', label: t('set.page.navFields'), icon: 'fields' },
    { id: 'settings-templates', label: t('set.page.navTemplates'), icon: 'templates' },
    {
      id: 'settings-tokens',
      label: t('set.page.navTokens'),
      icon: 'tokens',
      href: `/projects/${projectId}/settings/tokens`,
    },
    { id: 'settings-danger', label: t('set.page.navDanger'), icon: 'danger', tone: 'danger' },
  ];

  const iterationFields = (i?: Iteration) => (
    <IterationFields
      iteration={i}
      iterationCount={iterations.length}
      disabled={projectArchived}
      labels={{ name: t('set.page.iterName'), start: t('set.page.startDate'), end: t('set.page.endDate') }}
    />
  );

  return (
    <WorkspaceFrame
      actor={actor}
      projectId={projectId}
      canAdmin={workspaceAdmin}
      className="flex h-dvh flex-col overflow-hidden"
    >
      <header className={cn(ws.appSubbar, 'z-40 min-h-14 shrink-0')}>
        <div className={cn(ws.appSubbarInner, 'min-h-full max-w-[1160px] py-2')}>
          <div className={cn(ws.appSubbarLeft, 'min-w-0')}>
            <Link href={`/projects/${projectId}`} className={cn(ws.appSubbarBack, 'min-h-[36px] px-3 text-sm')}>
              {t('set.page.back')}
            </Link>
            <span className={ws.appSubbarSep} aria-hidden="true">
              /
            </span>
            <h1
              className={cn(ws.appSubbarTitle, 'min-w-0 truncate text-base')}
              title={t('set.page.title', { name: project.name })}
            >
              {t('set.page.title', { name: project.name })}
            </h1>
            <span className={ws.wsProjectCode}>{project.code}</span>
            {projectArchived && <span className={ws.appChip('warn')}>{t('set.page.archived')}</span>}
          </div>
          <div className={ws.appSubbarRight}>
            <Link
              href={`/projects/${projectId}/settings/tokens`}
              className={ws.wsBtn(undefined, 'min-h-[36px] px-3.5 text-sm')}
            >
              {t('set.page.manageTokens')}
            </Link>
          </div>
        </div>
      </header>

      <main className="min-h-0 w-full flex-1 overflow-hidden">
        <SettingsNavShell
          items={navItems}
          initialSectionId={selectedType && !error ? 'settings-statuses' : 'settings-general'}
          autoScrollSectionId={selectedType && !error ? 'settings-statuses' : undefined}
        >
          {error && (
            <p role="alert" className={cn(ws.wsAlert, 'mb-4')}>
              {error === 'conflict' ? t('set.page.errConflict') : t('set.page.errGeneric')}
            </p>
          )}

          {projectArchived && (
            <div role="status" className={ws.appStatusBanner('warn', 'mb-4')}>
              <span>{t('set.page.archivedBanner')}</span>
            </div>
          )}

          <div className={cn(ms.mgmtStack, 'gap-6')}>
            <div id="settings-general" className="scroll-mt-6">
              <ProjectGeneralPanel project={project} />
            </div>

            <fieldset disabled={projectArchived} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
              <section id="settings-iterations" className={cn(ws.appCard, 'scroll-mt-6')}>
                <div className={ws.appCardHeader}>
                  <h2 className={ws.appCardTitle}>{t('set.page.iterations')}</h2>
                  <span className={ws.appCardMeta}>{t('set.page.iterCount', { n: iterations.length })}</span>
                </div>
                <div className={ws.appCardBody}>
                  <SettingsSectionProvider>
                    <div className={ms.mgmtCreateStrip}>
                      <SettingsActionForm action={action('iteration')} resetOnSuccess className={ws.appInlineForm}>
                        {iterationFields()}
                        <PendingSubmitButton
                          className={ws.wsBtn({ variant: 'primary', size: 'inline' })}
                          pendingLabel={t('set.page.creating')}
                        >
                          {t('set.page.createIter')}
                        </PendingSubmitButton>
                      </SettingsActionForm>
                    </div>
                    <ul className={ms.mgmtList}>
                      {iterations.length === 0 ? (
                        <li className={ms.mgmtEmptyRow}>{t('set.page.noIter')}</li>
                      ) : (
                        iterations.map((i) => (
                          <li
                            key={i.id}
                            className={cn(
                              ms.mgmtRow,
                              i.archivedAt && ms.mgmtRowMuted,
                              'flex-col items-stretch gap-3 p-4',
                            )}
                          >
                            <SettingsActionForm
                              action={action('iteration', i.id)}
                              className={cn(ws.appInlineForm, 'w-full')}
                            >
                              {iterationFields(i)}
                              <PendingSubmitButton
                                className={ws.wsBtn({ size: 'inline' })}
                                pendingLabel={t('set.common.saving')}
                              >
                                {t('set.page.saveIter')}
                              </PendingSubmitButton>
                            </SettingsActionForm>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                              <div className="flex items-center gap-2">
                                {i.archivedAt ? (
                                  <span className={ws.appChip('warn')}>{t('set.page.archived')}</span>
                                ) : (
                                  <span className="text-xs text-[var(--ws-text-muted)]">
                                    {t('set.page.activeIter')}
                                  </span>
                                )}
                              </div>
                              <IterationRowActions
                                projectId={projectId}
                                projectCode={project.code}
                                iterationId={i.id}
                                iterationName={i.name}
                                archived={Boolean(i.archivedAt)}
                                projectArchived={projectArchived}
                                archiveAction={action('archive-iteration', i.id)}
                                unarchiveAction={action('unarchive-iteration', i.id)}
                              />
                            </div>
                          </li>
                        ))
                      )}
                    </ul>
                  </SettingsSectionProvider>
                </div>
              </section>

              <ProjectStatusesSection
                projectId={projectId}
                statuses={statuses}
                workflow={workflow}
                selectedType={selectedType}
                projectArchived={projectArchived}
              />

              <section id="settings-members" className={cn(ws.appCard, 'scroll-mt-6')}>
                <div className={ws.appCardHeader}>
                  <h2 className={ws.appCardTitle}>{t('set.page.members')}</h2>
                  <span className={ws.appCardMeta}>{t('set.page.memberCount', { n: activeMembersCount })}</span>
                </div>
                <div className={ws.appCardBody}>
                  <SettingsSectionProvider>
                    <div className={ms.mgmtCreateStrip}>
                      <SettingsActionForm action={action('member-add')} resetOnSuccess className={ws.appInlineForm}>
                        <label className={cn(ws.appField, ms.mgmtFieldGrow)}>
                          <span className={ws.appLabel}>{t('set.page.memberLogin')}</span>
                          <input
                            className={ws.appInput}
                            name="login"
                            maxLength={120}
                            required
                            placeholder={t('set.page.memberLoginPh')}
                          />
                        </label>
                        <PendingSubmitButton
                          className={ws.wsBtn({ variant: 'primary', size: 'inline' })}
                          pendingLabel={t('set.page.adding')}
                        >
                          {t('set.page.addMember')}
                        </PendingSubmitButton>
                      </SettingsActionForm>
                    </div>
                    <ul className={ms.mgmtList}>
                      {members.map((m) => {
                        const roleLabel = m.active
                          ? m.role === 'admin'
                            ? t('set.page.roleAdmin')
                            : t('set.page.roleMember')
                          : t('set.page.roleLeft');
                        return (
                          <li key={m.id} className={cn(ms.mgmtRow, !m.active && ms.mgmtRowMuted)}>
                            <div className={ms.mgmtRowMain}>
                              <span className={ms.mgmtRowTitle}>{m.displayName}</span>
                              <span className={ms.mgmtDotSep}>{' · '}</span>
                              <span
                                className={ws.appChip(!m.active ? 'muted' : m.role === 'admin' ? 'primary' : 'default')}
                              >
                                {roleLabel}
                              </span>
                            </div>
                            {m.active && (
                              <MemberRowActions
                                displayName={m.displayName}
                                isAdmin={m.role === 'admin'}
                                projectArchived={projectArchived}
                                toggleRoleAction={action(m.role === 'admin' ? 'member-normal' : 'member-admin', m.id)}
                                removeAction={action('member-remove', m.id)}
                              />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </SettingsSectionProvider>
                </div>
              </section>
            </fieldset>

            <div id="settings-workflow" className="flex flex-col gap-6 scroll-mt-6">
              <WorkflowSettingsPanel
                {...{ projectId, statuses, workflow, templates, audits, workspaceAdmin }}
                readOnly={projectArchived}
              />
            </div>
            <CustomFieldsPanel
              projectId={projectId}
              fields={customFields}
              requiredBuiltinFields={project.requiredBuiltinFields}
              readOnly={projectArchived}
            />
            <div id="settings-templates" className="scroll-mt-6">
              <ItemTemplatesPanel projectId={projectId} initialTemplates={itemTemplates} readOnly={projectArchived} />
            </div>

            <div id="settings-danger" className="scroll-mt-6">
              <ProjectDangerPanel project={project} workspaceAdmin={workspaceAdmin} />
            </div>
          </div>
        </SettingsNavShell>
      </main>
    </WorkspaceFrame>
  );
}
