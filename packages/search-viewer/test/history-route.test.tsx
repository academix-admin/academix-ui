import React, { useState } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { readOverlayFragment, resetOverlayClaims, resetOverlaySettle } from '@academix-admin/overlay-route';
import { SearchViewer, MultipleSearchViewer, EachViewer } from '../src/index';

/**
 * `historyRoute`: the platform's Back closes the search, not the page under it — the same prop
 * dialog-, bottom- and selection-viewer have. Off unless named, so no existing consumer changes.
 */
async function settle(ms = 120) {
  await act(async () => { await new Promise((r) => setTimeout(r, ms)); });
}

/** What the browser does on Back: the previous entry's URL, then a popstate. */
async function back() {
  await act(async () => {
    const url = new URL(window.location.href);
    url.hash = '';
    window.history.replaceState({}, '', url.toString());
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  });
  await settle();
}

function Single({ historyRoute }: { historyRoute?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>open</button>
      <span>{open ? 'OPEN' : 'CLOSED'}</span>
      <SearchViewer<string, unknown>
        id="t-search"
        isOpen={open}
        onClose={() => setOpen(false)}
        historyRoute={historyRoute}
        onInitialData={() => ['Ada']}
        localDataDeps={[]}
        queryData={async () => ({ data: [] })}
      >
        <div>Ada</div>
      </SearchViewer>
    </>
  );
}

function Multiple({ historyRoute }: { historyRoute?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>open</button>
      <span>{open ? 'OPEN' : 'CLOSED'}</span>
      <MultipleSearchViewer id="t-multi" isOpen={open} onClose={() => setOpen(false)} historyRoute={historyRoute}>
        <EachViewer<string, unknown>
          id="each"
          onInitialData={() => ['Ada']}
          queryData={async () => ({ data: [] })}
        >
          {() => <div>Ada</div>}
        </EachViewer>
      </MultipleSearchViewer>
    </>
  );
}

describe('search-viewer historyRoute', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/app');
    resetOverlayClaims();
    resetOverlaySettle();
  });
  afterEach(cleanup);

  for (const [name, View] of [['SearchViewer', Single], ['MultipleSearchViewer', Multiple]] as const) {
    it(`${name}: open with a route gets its own entry, and Back closes it`, async () => {
      const view = render(<View historyRoute="search:customers" />);
      await settle();
      const before = window.history.length;
      await act(async () => { view.getByText('open').click(); });
      await settle();
      expect(view.getByText('OPEN')).toBeTruthy();
      expect(readOverlayFragment(), 'named in the URL').toBe('search:customers');
      expect(window.history.length, 'a real entry for Back to take').toBe(before + 1);

      await back();
      expect(view.getByText('CLOSED'), 'Back closed the search').toBeTruthy();
    });

    it(`${name}: without a route, opening writes no history at all`, async () => {
      const view = render(<View />);
      await settle();
      const before = window.history.length;
      await act(async () => { view.getByText('open').click(); });
      await settle();
      expect(readOverlayFragment()).toBeNull();
      expect(window.history.length).toBe(before);
    });
  }
});
