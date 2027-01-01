// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { statusColorSchema, type StatusColor } from '@/shared/contracts';
import { StatusColorPicker } from '@/ui/workspace/status-color-picker';
import { StatusBadge, StatusSelect } from '@/ui/workspace/status-select';
import { CustomFieldTag } from '@/ui/workspace/custom-field-tag';
import { makeStatus } from '../support/ui-fixtures';

it('自定义选项能回显新增颜色并恢复默认，不额外提交工作流颜色', async () => {
  function Field() {
    const [value, setValue] = useState<StatusColor | ''>('brown');
    return (
      <form>
        <StatusColorPicker ariaLabel="选项颜色" value={value} onChange={setValue} />
      </form>
    );
  }
  const user = userEvent.setup();
  const { container } = render(<Field />);
  const trigger = screen.getByRole('button', { name: /选项颜色/ });
  expect(trigger).toHaveAttribute('title', '暖棕');
  await user.click(trigger);
  expect(document.querySelectorAll('[data-color-option]')).toHaveLength(12);
  for (const [label, key] of [
    ['青绿', 'teal'],
    ['青柠', 'lime'],
    ['玫红', 'pink'],
    ['暖棕', 'brown'],
  ] as const) {
    await user.click(screen.getByRole('button', { name: label }));
    expect(statusColorSchema.parse(trigger.dataset.color)).toBe(key);
    await user.click(trigger);
  }
  await user.click(screen.getByRole('button', { name: '默认颜色' }));
  expect(trigger).toHaveAttribute('data-color', '');
  expect(new FormData(container.querySelector('form')!).has('color')).toBe(false);
});

it('表格状态胶囊带色点，字段标签只显示文字和底色', () => {
  const status = makeStatus({ name: '待验收', color: 'blue' });
  const { container } = render(
    <>
      <StatusSelect compact lazy statuses={[status]} value={status.id} ariaLabel="状态" onValueChange={() => {}} />
      <CustomFieldTag label="前端" color="rose" />
    </>,
  );
  expect(container.querySelector('.work-status-badge[data-status-color="blue"] .ws-status-dot')).toBeVisible();
  expect(container.querySelector('[data-status-color="rose"]')).toHaveTextContent('前端');
  expect(container.querySelector('[data-status-color="rose"] .ws-status-dot')).toBeNull();
});

it('表格只读、编辑和下拉选项的状态胶囊均固定为 12px，不随根字号缩放', async () => {
  const user = userEvent.setup();
  const status = makeStatus({ name: '待验收', color: 'blue' });
  render(
    <>
      <StatusBadge label="只读状态" color="blue" />
      <StatusSelect compact lazy statuses={[status]} value={status.id} ariaLabel="状态" onValueChange={() => {}} />
    </>,
  );

  function expectFixedSize(badge: Element | null) {
    expect(badge).toHaveClass('text-[12px]');
    expect(badge).not.toHaveClass('text-xs');
  }

  expectFixedSize(screen.getByTitle('只读状态'));
  const trigger = screen.getByRole('combobox', { name: '状态' });
  expectFixedSize(trigger.querySelector('.work-status-badge'));
  await user.click(trigger);
  const option = await screen.findByRole('option', { name: '待验收' });
  expectFixedSize(option.querySelector('.work-status-badge'));
});
