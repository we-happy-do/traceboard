import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { desktopViewports } from '../../tests/e2e/evidence-routes';
import { describeScene, matchItem, type ScenarioId } from './catalog';
import type { RequestV1 } from './request';

export type PlanBody = NonNullable<RequestV1['prior_plan']>;
export type Scene = PlanBody['scenes'][number];
export type Slot = Pick<RequestV1['gaps'][number], 'scene_id' | 'viewport_id'>;
type Item = RequestV1['scope']['items'][number];

export function planDigest(body: PlanBody) {
  const canonical = JSON.stringify(body, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
  return createHash('sha256').update(canonical).digest('hex');
}

function viewports(id: ScenarioId) {
  return desktopViewports
    .filter(({ width }) => (id === 'desktop-small' ? width === 1280 : id === 'desktop-large' ? width === 1920 : true))
    .map(({ width, height }) => ({ id: width + 'x' + height, width, height }));
}

function batch(items: Item[], start = 0): PlanBody {
  const scenes: Scene[] = [];
  const uncovered: string[] = [];
  const pair = items.filter((i) => i.id === 'applied' || i.id === 'hidden');
  const merge =
    pair.length === 2 &&
    pair.every(matchItem) &&
    (!pair[0].exclusive_group || pair[0].exclusive_group !== pair[1].exclusive_group);
  for (const item of items) {
    const key = matchItem(item);
    if (!key) {
      uncovered.push(item.id);
      continue;
    }
    const combined = merge && pair.includes(item);
    if (combined && item === pair[1]) continue;
    const id = combined ? 'applied-hidden' : key;
    const { title, region } = describeScene(id);
    const group = combined ? pair : [item];
    scenes.push({
      id,
      title,
      region,
      state: title,
      expected: group.map((i) => i.expected).join(''),
      item_ids: group.map((i) => i.id),
      order: start + scenes.length,
      viewports: viewports(id),
    });
  }
  return { scenes, uncovered };
}

function slots(scenes: Scene[]): Slot[] {
  return scenes.flatMap((s) => s.viewports.map((v) => ({ scene_id: s.id, viewport_id: v.id })));
}

function select(r: RequestV1) {
  const {
    scope: { items },
    prior_plan: prior,
    prior_plan_sha256,
    additions,
    gaps,
  } = r;
  if (r.attempt === 0) {
    if (gaps.length || prior_plan_sha256 !== null || prior || additions) throw Error('首拍不得携带补拍字段');
    const body = batch(items);
    return { body, targets: slots(body.scenes) };
  }
  if (!prior || !additions || (!gaps.length && !additions.length) || prior_plan_sha256 !== planDigest(prior))
    throw Error('补拍请求或旧计划摘要无效');
  // 工厂将新增项原序追加至 scope，同时可能撤销原非视觉理由。只按旧条目校验旧场景。
  const boundary = items.length - additions.length;
  if (boundary <= 0 || !isDeepStrictEqual(items.slice(boundary), additions)) throw Error('新增项与范围不符');
  if (prior.uncovered.length || !isDeepStrictEqual(prior, batch(items.slice(0, boundary))))
    throw Error('旧计划与原要求不符');
  const missing = new Set(gaps.map((g) => JSON.stringify([g.scene_id, g.viewport_id])));
  const retainedGaps = slots(prior.scenes).filter((s) => missing.has(JSON.stringify([s.scene_id, s.viewport_id])));
  if (retainedGaps.length !== gaps.length) throw Error('重复或未知的补拍槽位');
  const extra = batch(additions, prior.scenes.length);
  return {
    body: { scenes: [...prior.scenes, ...extra.scenes], uncovered: extra.uncovered },
    targets: [...retainedGaps, ...slots(extra.scenes)],
  };
}

export function planRequest(r: RequestV1) {
  const result = select(r);
  return { ...result, plan_sha256: planDigest(result.body) };
}
