import { describe, it, expect, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import NavigationBar from '../src/index';

// 0.2.2: in autohide mode, scrolling while a text field has focus (the keyboard brings the field into
// view) must not hide the bar, and the bar comes back when typing ends. It used to stay hidden behind
// the floating button after the keyboard closed (academix-web and store-manager, 21 Dec 2026).
describe('autohide while typing', () => {
  const items = [{ id: 'home', text: 'Home', svg: null }, { id: 'me', text: 'Me', svg: null }];
  const setup = () => {
    let send: (e: { container: string; position: number; clientHeight: number; scrollHeight: number }) => void = () => {};
    const seen: boolean[] = [];
    const utils = render(
      <div>
        <input aria-label="field" />
        <NavigationBar
          navKeys={items}
          activeId="home"
          mode="autohide"
          onScroll={(cb) => { send = cb as typeof send; }}
          onVisibilityChange={(v) => seen.push(v.hidden)}
        />
      </div>,
    );
    const scroll = (position: number) => act(() => send({ container: 'page', position, clientHeight: 600, scrollHeight: 3000 }));
    return { ...utils, scroll, last: () => seen[seen.length - 1] };
  };

  it('still hides on an ordinary scroll down', () => {
    const { scroll, last } = setup();
    scroll(100); scroll(300);
    expect(last()).toBe(true);
  });

  it('does not hide while a text field has focus, and shows again when it loses focus', async () => {
    const { scroll, last, getByLabelText } = setup();
    const field = getByLabelText('field') as HTMLInputElement;
    act(() => { field.focus(); });
    scroll(100); scroll(400);
    expect(last()).toBe(false);
    await act(async () => { field.blur(); await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(last()).toBe(false);
  });

  it('shows the bar when the keyboard attribute closes', async () => {
    const { scroll, last } = setup();
    scroll(100); scroll(300);
    expect(last()).toBe(true);
    await act(async () => {
      document.documentElement.setAttribute('data-ax-keyboard', 'open');
      await Promise.resolve();
    });
    await act(async () => {
      document.documentElement.setAttribute('data-ax-keyboard', 'closed');
      await Promise.resolve();
    });
    expect(last()).toBe(false);
    document.documentElement.removeAttribute('data-ax-keyboard');
  });
});
