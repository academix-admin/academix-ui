/**
 * FloatingAction: a page's main action in reach, at the tab bar's line, never under the bar.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AppShell, FloatingAction, FloatingActionSpacer, type AppShellTab } from '../src';

afterEach(() => cleanup());

const tabs = (page: React.ReactNode): AppShellTab[] => [
  { id: 'one', label: 'One', icon: <svg aria-hidden="true" />, stack: <div>{page}</div> },
];

describe('FloatingAction', () => {
  it('outside a shell, sits 16px from the foot and does what it says', () => {
    const onClick = vi.fn();
    render(<FloatingAction label="Join for 300" onClick={onClick} align="center" wide />);
    const b = screen.getByRole('button', { name: 'Join for 300' });
    expect(b.style.bottom).toContain('16px');
    expect(b.style.bottom).not.toContain('72px');
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('on a phone, sits above the tab bar while it shows', () => {
    const before = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    render(<AppShell tabs={tabs(<FloatingAction label="Pay" onClick={() => {}} />)} />);
    window.matchMedia = before;
    const b = screen.getByRole('button', { name: 'Pay' });
    // 16px above the 72px bar (jsdom folds the calc: 16 + 72 = 88).
    expect(b.style.bottom).toMatch(/88px|72px/);
    expect(b.className).toContain('ax-fab');
  });

  it('on a wide screen (no tab bar), takes the foot of the page', () => {
    render(<AppShell tabs={tabs(<FloatingAction label="Pay" onClick={() => {}} />)} />);
    const b = screen.getByRole('button', { name: 'Pay' });
    expect(b.style.bottom).not.toMatch(/88px|72px/);
  });

  it('takes no taps while disabled or loading, and says it is busy', () => {
    const onClick = vi.fn();
    const { rerender } = render(<FloatingAction label="Save" onClick={onClick} disabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    rerender(<FloatingAction label="Save" onClick={onClick} loading />);
    const b = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(b.getAttribute('aria-busy')).toBe('true');
  });

  it('steps aside for the keyboard (the stylesheet hides it while one is up)', () => {
    render(<FloatingAction label="Go" onClick={() => {}} />);
    const css = Array.from(document.querySelectorAll('style')).map((s) => s.textContent).join('');
    expect(css).toContain("html[data-ax-keyboard='open'] .ax-fab{display:none}");
  });

  it('a spacer leaves the page room for it at the end', () => {
    const { container } = render(<FloatingActionSpacer />);
    expect((container.firstChild as HTMLElement).style.height).toBe('84px');
  });
});

describe('AppShell pageFoot', () => {
  it('gives every page the same room at its foot, only when asked', () => {
    const { unmount } = render(<AppShell tabs={tabs(<p>page</p>)} pageFoot />);
    const css = document.querySelector('style[data-ax-shell-style]')?.textContent ?? '';
    expect(css).toContain('.navstack-column-body::after');
    expect(css).toContain(':not(:has(.navstack-column-body))::after');
    expect(css).toContain('--ax-shell-page-foot');
    unmount();
    render(<AppShell tabs={tabs(<p>page</p>)} />);
    expect(document.querySelector('style[data-ax-shell-style]')?.textContent ?? '').not.toContain('::after');
  });
});
