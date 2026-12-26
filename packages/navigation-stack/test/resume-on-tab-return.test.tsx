/**
 * Coming back to a tab tells its page, whether or not the page also asked to hear about leaving.
 *
 * The tab switch was only remembered inside the `onPause` branch, so a page with `onResume` alone (the usual way to re-read
 * when somebody looks again) never heard it had come back: a balance stayed as it was until a reload.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import NavigationStack, { GroupNavigationStack, useNav, usePageLifecycle } from '../src/index';

let resumed = 0, paused = 0, hiddenResumed = 0;
let go: (id: string) => Promise<unknown> | unknown = () => {};

function ResumeOnly() {
  const nav = useNav();
  go = (id) => nav.goToGroupId(id);
  usePageLifecycle(nav, { onResume: () => { resumed++; } }, []);
  return <div>resume only</div>;
}
function Both() {
  const nav = useNav();
  go = (id) => nav.goToGroupId(id);
  usePageLifecycle(nav, { onPause: () => { paused++; }, onResume: () => { resumed++; } }, []);
  return <div>both</div>;
}
function Other() {
  const nav = useNav();
  usePageLifecycle(nav, { onResume: () => { hiddenResumed++; } }, []);
  return <div>other</div>;
}

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const tabs = (page: React.ComponentType) => new Map<string, React.ReactElement>([
  ['one', <NavigationStack key="1" id="one" navLink={{ home: page }} entry="home" syncHistory />],
  ['two', <NavigationStack key="2" id="two" navLink={{ home: Other }} entry="home" syncHistory />],
]);
const move = async (id: string) => { await act(async () => { await go(id); }); await settle(); };

describe('coming back to a tab', () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, '', '/app');
    resumed = 0; paused = 0; hiddenResumed = 0;
  });
  afterEach(() => cleanup());

  it('tells a page that only listens for coming back, once each time', async () => {
    render(<GroupNavigationStack id="tabs" navStack={tabs(ResumeOnly)} current="one" preloadAll />);
    await settle(400);
    expect(resumed, 'arriving is not coming back').toBe(0);
    await move('two');
    expect(resumed, 'leaving is not coming back').toBe(0);
    expect(hiddenResumed, 'a tab shown for the first time has not come back').toBe(0);
    await move('one');
    expect(resumed).toBe(1);
    await move('two');
    await move('one');
    expect(resumed).toBe(2);
    expect(hiddenResumed).toBe(1);
  });

  it('is unchanged for a page that listens for both', async () => {
    render(<GroupNavigationStack id="tabs" navStack={tabs(Both)} current="one" preloadAll />);
    await settle(400);
    await move('two');
    await move('one');
    expect([paused, resumed]).toEqual([1, 1]);
  });
});
