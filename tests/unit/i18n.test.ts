import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, parseLocale, resolveLocale, translate } from '../../src/shared/i18n';

describe('shared i18n helpers', () => {
  it('parses zh and en locale variants', () => {
    expect(parseLocale('en')).toBe('en');
    expect(parseLocale('en-US')).toBe('en');
    expect(parseLocale('zh')).toBe('zh-CN');
    expect(parseLocale('zh-CN')).toBe('zh-CN');
    expect(parseLocale('fr')).toBeNull();
    expect(parseLocale(undefined)).toBeNull();
  });

  it('resolves cookie over env default and falls back to zh-CN', () => {
    expect(resolveLocale('en', 'zh-CN')).toBe('en');
    expect(resolveLocale(undefined, 'en')).toBe('en');
    expect(resolveLocale(undefined, undefined)).toBe(DEFAULT_LOCALE);
  });

  it('translates keys with parameter interpolation in both locales', () => {
    expect(translate('zh-CN', 'projects.membersCount', { count: 5 })).toBe('5 人');
    expect(translate('en', 'projects.membersCount', { count: 5 })).toBe('5 members');
    expect(translate('en', 'projects.membersCount', { count: 1 })).toBe('1 member');
    expect(translate('en', 'projects.progressRatio', { completed: 3, total: 8 })).toBe('Progress 3/8');
  });
});

import { englishError } from '../../src/shared/i18n/errors';
import { statusLabel } from '../../src/shared/i18n/status';
import { enMessages, zhCNMessages, type MessageKey } from '../../src/shared/i18n/messages';
it('keeps placeholders aligned and English messages free of untranslated Chinese', () => {
  for (const key of Object.keys(enMessages) as MessageKey[]) {
    const fields = (s: string) => s.match(/\{\w+\}/g)?.sort() ?? [];
    expect(fields(enMessages[key]), key).toEqual(fields(zhCNMessages[key]));
    if (!['app.localeSwitchTo', 'app.localeShort'].includes(key))
      expect(enMessages[key], key).not.toMatch(/\p{Script=Han}/u);
  }
});
it('localizes built-in values and keeps custom names intact', () => {
  expect(statusLabel('已完成', (key) => translate('en', key))).toBe('Done');
  expect(statusLabel('客户验收', (key) => translate('en', key))).toBe('客户验收');
  expect(englishError('必填字段「负责人」不能为空')).toBe('“Assignee” is required.');
  expect(englishError('字段「预算」仅支持有效数字')).toBe('Enter a valid number for “预算”.');
  expect(englishError('登录失败，请检查凭据或稍后再试。')).toContain('Sign-in failed');
  expect(englishError('不支持的附件文件类型')).toBe('Unsupported attachment type.');
  expect(englishError('附件扩展名与文件内容不匹配')).toBe('File extension does not match its contents.');
  expect(englishError('单个工作项最多上传 20 个附件')).toBe('An item can have up to 20 attachments.');
});

it('translates status deletion copy and error messages in both locales', () => {
  expect(translate('zh-CN', 'shl.wk.deletedStatus')).toBe('已删除状态');
  expect(translate('en', 'shl.wk.deletedStatus')).toBe('Deleted status');
  expect(translate('zh-CN', 'set.page.disabledSectionToggle', { n: 2 })).toBe('已停用状态（2）');
  expect(translate('en', 'set.page.disabledSectionToggle', { n: 2 })).toBe('Disabled statuses (2)');
  expect(translate('zh-CN', 'set.page.statusMetaWithDisabled', { enabled: 4, disabled: 2 })).toBe(
    '启用 4 个 · 已停用 2 个 · 按看板列顺序展示',
  );
  expect(translate('en', 'set.page.statusMetaWithDisabled', { enabled: 4, disabled: 2 })).toBe(
    '4 enabled · 2 disabled · shown in board column order',
  );

  const fixedErrors = [
    '状态不存在或已被删除',
    '该状态当前为默认状态，无法删除。请先在工作流规则中为对应类型切换其他默认状态后再删除。',
    '该状态仍有活跃工作项使用，无法永久删除；如需停用，请先将相关工作项转移到其他状态后再停用。',
    '该状态已被归档工作项或历史变更记录引用，无法永久删除；可改为「停用状态」将其收起，同时保留历史统计与归档恢复能力。',
    '该状态已被归档工作项或历史变更记录引用，无法永久删除；请保留其停用状态以维持归档恢复与历史统计准确。',
  ];
  for (const msg of fixedErrors) {
    const translated = englishError(msg);
    expect(translated, msg).not.toBe(msg);
    expect(translated, msg).not.toMatch(/\p{Script=Han}/u);
  }

  const transitionMsg =
    '该状态参与「任务、需求」当前生效的受限流转规则，无法删除。请先在「工作流与审计」中调整对应类型的流转规则后再删除。';
  const translatedTransition = englishError(transitionMsg);
  expect(translatedTransition).toContain('Task, Feature');
  expect(translatedTransition).not.toMatch(/\p{Script=Han}/u);
});

it('translates unified drag-reorder copy in both locales', () => {
  expect(translate('zh-CN', 'set.row.dragAria', { name: '待处理' })).toBe('拖动排序 待处理');
  expect(translate('en', 'set.row.dragAria', { name: 'Todo' })).toBe('Drag to reorder Todo');
  expect(translate('zh-CN', 'set.page.reorderFilteredHint')).toBe('当前按类型筛选，切回「全部」后可拖动排序启用状态。');
  expect(translate('en', 'set.page.reorderFilteredHint')).toBe(
    'Filtered by type. Switch to "All" to drag and reorder enabled statuses.',
  );
  expect(translate('zh-CN', 'set.page.reorderSwitchAll')).toBe('切回全部');
  expect(translate('en', 'set.page.reorderSwitchAll')).toBe('Switch to all');
  expect(translate('zh-CN', 'set.row.reorderFailed')).toBe('状态排序保存失败，已恢复原顺序。');
  expect(translate('en', 'set.row.reorderFailed')).toBe('Could not save status order. Reverted to previous order.');

  expect(translate('zh-CN', 'shl.bd.colDragAria', { name: '进行中' })).toBe('拖动排序 进行中列');
  expect(translate('en', 'shl.bd.colDragAria', { name: 'In Progress' })).toBe('Drag to reorder In Progress column');
  expect(translate('zh-CN', 'shl.bd.colReorderFailed')).toBe('列顺序保存失败，已恢复原顺序。');
  expect(translate('en', 'shl.bd.colReorderFailed')).toBe('Could not save column order. Reverted to previous order.');
  expect(translate('zh-CN', 'shl.bd.a11y.colPickup', { col: '进行中' })).toContain('进行中');
  expect(translate('en', 'shl.bd.a11y.colPickup', { col: 'In Progress' })).toContain('In Progress');

  expect(translate('zh-CN', 'tbl.tb.group.drag', { n: 1, label: '状态' })).toBe('拖动排序第 1 级分组 状态');
  expect(translate('en', 'tbl.tb.group.drag', { n: 1, label: 'Status' })).toBe('Drag to reorder group level 1: Status');
  expect(translate('zh-CN', 'tbl.tb.sort.drag', { label: '优先级' })).toBe('拖动排序 优先级排序规则');
  expect(translate('en', 'tbl.tb.sort.drag', { label: 'Priority' })).toBe('Drag to reorder sort rule Priority');

  expect(translate('zh-CN', 'shl.wk.sort.pickup', { item: '待处理' })).toContain('待处理');
  expect(translate('en', 'shl.wk.sort.pickup', { item: 'Todo' })).toContain('Todo');
  expect(translate('zh-CN', 'shl.wk.sort.dropped', { item: '待处理', target: '已完成' })).toContain('已完成');
  expect(translate('en', 'shl.wk.sort.dropped', { item: 'Todo', target: 'Done' })).toContain('Done');
});
