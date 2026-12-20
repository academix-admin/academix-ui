/**
 * Reported live (academix-web, 20 Dec): a standalone stack under Next.js (the login and sign-up flows)
 * — push one page, then the browser's Back — changed the URL to the page's first entry but left the
 * pushed page on screen. That first entry carries Next.js's own history state and no `?nav=`.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import NavigationStack from '../src/index';
import { getRegistry } from '../src/core/registry';

const A = () => <div>A</div>;
const B = () => <div>B</div>;

async function settle(ms = 120) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
}

const NEXT_STATE = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ['', { children: ['page', {}] }] };

describe('Back onto a first entry the app framework wrote (no ?nav=)', () => {
  afterEach(() => cleanup());

  for (const [name, state] of [['empty state', {}], ['Next.js state', NEXT_STATE]] as const) {
    for (const persist of [false, true]) for (const strict of [false, true]) {
      it(`a → b, Back lands on a (${name}, persist ${persist}, StrictMode ${strict})`, async () => {
        sessionStorage.clear();
        localStorage.clear();
        window.history.replaceState(state, '', '/signup');
        const stack = <NavigationStack id={`f-${name}-${persist}-${strict}`} navLink={{ a: A, b: B }} entry="a" syncHistory persist={persist} />;
        render(strict ? <React.StrictMode>{stack}</React.StrictMode> : stack);
        await settle();
        const api = getRegistry().get(`f-${name}-${persist}-${strict}`)!.api!;

        await act(async () => { await api.push('b'); });
        await settle();
        expect(api.length()).toBe(2);

        await act(async () => { window.history.back(); });
        await settle(300);

        expect(window.location.search, 'the URL went back to the first entry').toBe('');
        expect(api.length(), 'and the stack with it').toBe(1);
        expect(api.peek()?.key).toBe('a');
      });
    }
  }
});
