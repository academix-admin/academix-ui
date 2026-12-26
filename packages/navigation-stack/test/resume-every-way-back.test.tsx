/**
 * Every way back onto a page tells it, once: the app's own Back, the browser's Back (also a phone's back gesture), and the
 * jumps back over several pages. Only the first of these used to.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import NavigationStack, { usePageLifecycle, useNav } from '../src/index';
import { getRegistry } from '../src/core/registry';

const resumed: Record<string, number> = {};
const Page = (name: string) => function Watched() {
  const nav = useNav();
  usePageLifecycle(nav, { onResume: () => { resumed[name] = (resumed[name] ?? 0) + 1; } }, []);
  return <div>{name}</div>;
};
const links = { a: Page('a'), b: Page('b'), c: Page('c') };

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const api = () => getRegistry().get('back')!.api!;
const open = async (...keys: string[]) => {
  render(<NavigationStack id="back" navLink={links} entry="a" syncHistory />);
  await settle();
  for (const k of keys) { await act(async () => { await api().push(k); }); await settle(); }
  expect(resumed, 'going forward is not coming back').toEqual({});
};

describe('coming back to a page', () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, '', '/app');
    for (const k of Object.keys(resumed)) delete resumed[k];
  });
  afterEach(() => cleanup());

  it("by the app's Back", async () => {
    await open('b');
    await act(async () => { await api().pop(); });
    await settle();
    expect(resumed).toEqual({ a: 1 });
  });

  it("by the browser's Back, and not by its Forward", async () => {
    await open('b', 'c');
    await act(async () => { window.history.back(); });
    await settle();
    expect(resumed).toEqual({ b: 1 });
    await act(async () => { window.history.forward(); });
    await settle();
    expect(resumed).toEqual({ b: 1 });
  });

  it('by going to the first page', async () => {
    await open('b', 'c');
    await act(async () => { await api().popToRoot(); });
    await settle();
    expect(resumed).toEqual({ a: 1 });
  });

  it('by going back to a chosen page', async () => {
    await open('b', 'c');
    await act(async () => { await api().popUntil((e) => e.key === 'a'); });
    await settle();
    expect(resumed).toEqual({ a: 1 });
  });
});
