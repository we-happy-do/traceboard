import { WorkspaceFrame } from '@/app/workspace-frame';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DomainError } from '@/shared/contracts';
import { loadItemDetailPayload } from '@/server/work-items/detail';
import { cn } from '@/lib/utils';
import { ItemDetailEditor } from '@/ui/item-detail/item-detail-editor';
import * as ds from '@/ui/item-detail/styles';
import * as ws from '@/ui/workspace/styles';
import { getPageWorkspaceAdmin, requirePageActor } from '@/actions/session';
import { getRequestLocale } from '@/app/locale';
import { translate } from '@/shared/i18n';
import { changeArchiveInlineAction, saveItemInlineAction } from '@/actions/project';

export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; itemId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [actor, workspaceAdmin, locale, { projectId, itemId }, { error }] = await Promise.all([
    requirePageActor(),
    getPageWorkspaceAdmin(),
    getRequestLocale(),
    params,
    searchParams,
  ]);
  const initialDetail = await loadItemDetailPayload(actor, projectId, itemId).catch((problem) => {
    if (problem instanceof DomainError && problem.code === 'not_found') notFound();
    throw problem;
  });

  const { item, project, iterations } = initialDetail;
  const scopeValue = item.scope.kind === 'iteration' ? item.scope.iterationId : 'backlog';
  const currentIteration = scopeValue === 'backlog' ? undefined : iterations.find((i) => i.id === scopeValue);
  const scopeLabel =
    scopeValue === 'backlog'
      ? translate(locale, 'dtl.scope.backlog')
      : (currentIteration?.name ?? translate(locale, 'dtl.scope.iteration'));
  const initialError = error
    ? error === 'conflict'
      ? translate(locale, 'dtl.page.conflict')
      : translate(locale, 'dtl.page.saveFailed')
    : null;

  return (
    <WorkspaceFrame
      actor={actor}
      projectId={projectId}
      canAdmin={workspaceAdmin}
      className="flex h-dvh flex-col overflow-hidden"
    >
      <header className={cn(ws.appSubbar, 'z-40 min-h-14 shrink-0')}>
        <div className={cn(ws.appSubbarInner, 'min-h-full py-2')}>
          <div className={cn(ws.appSubbarLeft, 'min-w-0')}>
            <Link
              href={`/projects/${projectId}?scope=${scopeValue}`}
              className={cn(ws.appSubbarBack, 'min-h-[36px] px-3 text-sm')}
            >
              {translate(locale, 'dtl.page.backTo', { scope: scopeLabel })}
            </Link>
            <span className={ws.appSubbarSep} aria-hidden="true">
              /
            </span>
            <span className={ws.wsProjectCode}>{project.code}</span>
            <span className={ds.itemSubbarProject}>{project.name}</span>
            {project.archivedAt && <span className={ws.wsBadgeArchived}>{translate(locale, 'dtl.archived')}</span>}
            <span className={ws.appSubbarSep} aria-hidden="true">
              /
            </span>
            <span className={ds.itemSubbarKey}>
              {project.code}-{item.number}
            </span>
          </div>
        </div>
      </header>

      <main className={cn(ws.appContainerWide, ds.itemPageMain)}>
        <ItemDetailEditor
          key={item.id}
          mode="page"
          initialDetail={initialDetail}
          initialError={initialError}
          saveAction={saveItemInlineAction.bind(null, projectId)}
          archiveAction={changeArchiveInlineAction.bind(null, projectId)}
        />
      </main>
    </WorkspaceFrame>
  );
}
