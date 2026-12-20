// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import { LocaleProvider } from '@/ui/i18n/locale-context';
import { StatusColorPicker } from '@/ui/workspace/status-color-picker';
import { StatusTypeFields } from '@/ui/workspace/status-type-fields';

afterEach(cleanup);

describe('StatusColorPicker', () => {
  test('announces resolved category default, selects explicit color, clears back to default, and resets with parent form', () => {
    const { container } = render(
      <LocaleProvider initialLocale="zh-CN">
        <form data-testid="status-form">
          <StatusColorPicker category="started" ariaLabel="颜色" />
        </form>
      </LocaleProvider>,
    );

    const hiddenInput = container.querySelector('input[type="hidden"][name="color"]') as HTMLInputElement;
    const trigger = screen.getByRole('button', { name: '颜色' });

    expect(hiddenInput.value).toBe('');
    expect(trigger.getAttribute('data-color')).toBe('');
    expect(trigger.getAttribute('data-effective-color')).toBe('blue');
    expect(trigger.getAttribute('title')).toBe('按语义默认（晴空蓝）');
    const descId = trigger.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId!)?.textContent).toBe('按语义默认（晴空蓝）');

    // Open popover and select an explicit color
    fireEvent.click(trigger);
    const defaultBtn = screen.getByRole('button', { name: '按语义默认' });
    expect(defaultBtn.getAttribute('title')).toBe('按语义默认（晴空蓝）');

    fireEvent.click(screen.getByRole('button', { name: '珊瑚红' }));
    expect(hiddenInput.value).toBe('rose');
    expect(trigger.getAttribute('data-color')).toBe('rose');
    expect(trigger.getAttribute('data-effective-color')).toBe('rose');
    expect(document.getElementById(descId!)?.textContent).toBe('珊瑚红');

    // Clear back to category default
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: '按语义默认' }));
    expect(hiddenInput.value).toBe('');
    expect(trigger.getAttribute('data-color')).toBe('');
    expect(trigger.getAttribute('data-effective-color')).toBe('blue');

    // Select again, keep popover open, and trigger native form.reset() -> restores defaultValue and closes popover
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: '罗兰紫' }));
    expect(hiddenInput.value).toBe('violet');
    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: '罗兰紫' })).toBeTruthy();

    const form = screen.getByTestId('status-form') as HTMLFormElement;
    fireEvent.reset(form);
    expect(hiddenInput.value).toBe('');
    expect(trigger.getAttribute('data-color')).toBe('');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  test('disables trigger when disabled prop is set', () => {
    render(
      <LocaleProvider initialLocale="en">
        <StatusColorPicker category="completed" ariaLabel="Color" disabled />
      </LocaleProvider>,
    );

    const trigger = screen.getByRole('button', { name: 'Color' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute('title')).toContain('Emerald');
  });
});

describe('StatusTypeFields iconOnly', () => {
  test('renders native accessible checkboxes with nowrap container and disabled cursor guard', () => {
    const { container } = render(
      <LocaleProvider initialLocale="zh-CN">
        <StatusTypeFields types={['task', 'defect']} iconOnly disabled />
      </LocaleProvider>,
    );

    const fieldset = container.querySelector('fieldset')!;
    expect(fieldset.className).toContain('flex-nowrap');
    expect(fieldset.disabled).toBe(true);

    const task = screen.getByRole('checkbox', { name: '任务' }) as HTMLInputElement;
    const req = screen.getByRole('checkbox', { name: '需求' }) as HTMLInputElement;
    const defect = screen.getByRole('checkbox', { name: '缺陷' }) as HTMLInputElement;

    expect(task.checked).toBe(true);
    expect(req.checked).toBe(false);
    expect(defect.checked).toBe(true);
    expect(task.className).toContain('disabled:cursor-not-allowed');
  });
});
