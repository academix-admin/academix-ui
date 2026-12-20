import type { BuiltinTransition, LazyComponent, MissingRouteConfig, NavStackAPI, NavigationMap, OverlayRender, RedirectFn, RenderRecord, StackEntry, SwipeBackOptions, TransitionRenderer, TransitionState } from './types';
import { parsePath, soleParamNamesOf, splitBase } from './model/paths';
import type { GroupNavigationContextType } from './core/contexts';
import { DEFAULT_MAX_STACK_SIZE, DEFAULT_TRANSITION_DURATION, GROUP_STYLE_CSS, useIsomorphicLayoutEffect } from './constants';
import { NavContext, CurrentEntryContext, CurrentPageContext, GroupNavigationContext, GroupStackIdContext, PageBodyContext, findParentNavContext, useGroupNavigation, useGroupStackId, _currentPageUidByStack, toGroupRef } from './core/contexts';
import { PageMemoryManager, TransitionManager } from './core/managers';
import { getRegistry, type RegistryEntry } from './core/registry';
import { buildUrlPath, decodeStackPath, generateCompositeUid, isEqual, noteAdoptableEntries, parseCombinedNavParam, parseRawKey, parseUrlPathIntoStacks, readPersistedStack, removeNavQueryParamForStack, updateNavQueryParamForStack, writePersistedStack, readAxState } from './core/persistence';
import { writeHistoryEntry } from './core/history-writer';
import { directionOf, markKeptInTab, ownMoveInFlight, wasKeptInTab } from './core/history-moves';
import { createApiFor } from './core/api';
import { scrollBroadcaster, useUnifiedScrollRestoration } from './scroll';
import { useSwipeBack } from './gestures/swipe-back';
import { subscribeOverlays, getOverlayStore, notifyOverlays, clampOffset } from './overlay/registry';
import { settleOverlayFragment } from './overlay/hash';

let _groupStyleMountCount = 0;
// Rendered components: loaders, transitions, error boundary, group + main stack.
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useSyncExternalStore, Suspense, lazy } from 'react';
import type { ComponentType, ReactNode, ReactElement } from 'react';

export function LazyRouteLoader({ lazyComponent }: { lazyComponent: () => LazyComponent }) {
  const LazyComponent = lazy(lazyComponent);
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LazyComponent />
    </Suspense>
  );
}

export function MissingRoute({
  entry,
  isTop,
  api,
  config = {}
}: {
  entry: StackEntry;
  isTop: boolean;
  api: NavStackAPI;
  config?: MissingRouteConfig;
}) {
  const defaultLabels = {
    missingRoute: 'Missing route',
    goBack: 'Go Back',
    goToRoot: 'Go to Root'
  };

  const {
    className = '',
    containerClassName = '',
    textClassName = '',
    buttonClassName = '',
    labels = {}
  } = config;

  const mergedLabels = { ...defaultLabels, ...labels };

  const handleNavigation = () => {
    if (api.length() > 1) {
      api.pop();
    } else {
      api.popToRoot();
    }
  };

  return (
    <div
      className={`navstack-page ${className} ${containerClassName}`}
      inert={!isTop}
      data-nav-uid={entry.uid}
      ref={(el) => {
        if (!el) {
          try {
            scrollBroadcaster.unregisterContainer(entry.uid);
          } catch (e) { }
          return;
        }

        try {
          scrollBroadcaster.registerContainer(entry.uid, el);

          requestAnimationFrame(() => {
            if (!document.contains(el)) return;

            const clientHeight = el.clientHeight;
            const scrollHeight = el.scrollHeight;
            const position = el.scrollTop;
            const max = Math.max(scrollHeight - clientHeight, 0);
            const percentage = max > 0 ? (position / max) * 100 : 0;

            scrollBroadcaster.broadcast({
              uid: entry.uid,
              pageKey: entry.key || entry.uid,
              position,
              scrollPosition: position,
              scrollPercentage: percentage,
              container: el,
              clientHeight,
              scrollHeight,
              timestamp: Date.now(),
            });
          });
        } catch (e) {
          console.error(`[RefCallback] Error for uid=${entry.uid}:`, e);
        }
      }}
    >
      <div className={`navstack-missing-route ${textClassName}`} style={{ padding: 16 }}>
        <strong>{mergedLabels.missingRoute}:</strong> {entry.key}
        <button
          className={`navstack-missing-route-button ${buttonClassName}`}
          onClick={handleNavigation}
        >
          {api.length() > 1 ? mergedLabels.goBack : mergedLabels.goToRoot}
        </button>
      </div>
    </div>
  );
}

/**
 * Shared per-page wrapper used by every transition renderer. It renders the
 * `.navstack-page` div and owns scroll registration. By default it IS the page
 * scroller (current behavior). When a ColumnBody/RowBody inside it claims the
 * scroll (via PageBodyContext), it switches to a keyboard-aware flex column
 * (`overflow:hidden` + `padding-bottom: var(--ax-keyboard-inset)`) so a header/
 * bottom-bar sibling stays pinned and the claimed body scrolls under it — and the
 * claimed element becomes the scroll-restore target instead of the wrapper.
 */
function NavPageShell({
  uid,
  isTop,
  transitionClassName = '',
  children,
}: {
  uid: string;
  isTop: boolean;
  transitionClassName?: string;
  children: React.ReactNode;
}) {
  const [bodyEl, setBodyEl] = useState<HTMLElement | null>(null);
  const claimed = bodyEl != null;

  const claimScroll = useCallback((el: HTMLElement | null) => setBodyEl(el), []);
  const ctxValue = useMemo(() => ({ uid, claimScroll }), [uid, claimScroll]);

  // Attach a scroll relay + registration to a scroll element: registers it as the
  // scroll-restore target and broadcasts every scroll so a NavigationBar in
  // autohide mode keeps getting events. Returns a cleanup.
  const attachScroll = useCallback((el: HTMLElement) => {
    const emit = () => {
      if (!document.contains(el)) return;
      const clientHeight = el.clientHeight;
      const scrollHeight = el.scrollHeight;
      const position = el.scrollTop;
      const max = Math.max(scrollHeight - clientHeight, 0);
      const percentage = max > 0 ? (position / max) * 100 : 0;
      scrollBroadcaster.broadcast({
        uid,
        pageKey: uid,
        position,
        scrollPosition: position,
        scrollPercentage: percentage,
        container: el,
        clientHeight,
        scrollHeight,
        timestamp: Date.now(),
      });
    };
    scrollBroadcaster.registerContainer(uid, el);
    el.addEventListener('scroll', emit, { passive: true });
    const raf = requestAnimationFrame(emit);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', emit);
    };
  }, [uid]);

  // The wrapper's scroll relay is wired via a CALLBACK REF (not a useEffect) so it
  // always re-attaches to the LIVE wrapper element. A plain page's `bodyEl` never
  // changes, so a `[uid, bodyEl]` effect would leave the scroll listener on a
  // stale, detached wrapper after any re-render — which silently broke autohide on
  // every non-Scaffold page. Only relays while NOT claimed (when claimed, the
  // ColumnBody below is the scroller).
  const wrapCleanup = useRef<null | (() => void)>(null);
  const setWrapperEl = useCallback(
    (el: HTMLDivElement | null) => {
      if (wrapCleanup.current) {
        wrapCleanup.current();
        wrapCleanup.current = null;
      }
      if (el && bodyEl == null) {
        wrapCleanup.current = attachScroll(el);
      }
    },
    [attachScroll, bodyEl],
  );

  // When a ColumnBody claims the scroll, it becomes the scroller — relay + register
  // it (overriding the wrapper). `bodyEl` in deps → robustly re-attaches on change.
  useEffect(() => {
    if (!bodyEl) return;
    return attachScroll(bodyEl);
  }, [bodyEl, attachScroll]);

  useEffect(
    () => () => {
      try {
        scrollBroadcaster.unregisterContainer(uid);
      } catch (e) { }
    },
    [uid],
  );

  const style: React.CSSProperties = claimed
    ? {
        // Keyboard-agnostic: the ColumnBody just fills its wrapper as a flex column.
        // Keyboard-awareness belongs to the app shell, which sizes itself to the
        // visible viewport (see academix-web ViewInsetsProvider + mainContainer).
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }
    : {
        overflowY: isTop ? 'auto' : 'hidden',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        width: '100%',
        height: '100%',
      };

  return (
    <PageBodyContext.Provider value={ctxValue}>
      <div
        ref={setWrapperEl}
        className={`navstack-page ${transitionClassName}`.trim()}
        inert={!isTop}
        data-nav-uid={uid}
        style={style}
      >
        {children}
      </div>
    </PageBodyContext.Provider>
  );
}

export function SlideTransitionRenderer({
  children,
  state,
  isTop,
  uid,
  baseClass,
}: {
  children: React.ReactNode;
  state: TransitionState;
  isTop: boolean;
  uid: string;
  baseClass: string;
}) {
  const [stage, setStage] = useState<"init" | "active" | "done">(state === "enter" ? "init" : "done");

  // LAYOUT effect, not a passive one — this is what stops a re-entered page flashing at its final
  // position before it animates.
  //
  // useState's initial value only applies on a fresh MOUNT. Going back from c and then forward to
  // c again does not remount it: memoryManager caches the page by uid and the record is reused, so
  // only `state` flips to "enter" while `stage` is still "done" (final position). A passive effect
  // resets it AFTER paint, giving the sequence: paint at rest (the page is visibly there) → init
  // (snapped off-screen) → active (slides in) — reported as "I have already seen the page, then the
  // slide applies very fast". Running before paint means the off-screen class lands in the same
  // frame the page becomes visible.
  useIsomorphicLayoutEffect(() => {
    if (state === "enter") {
      setStage("init");
      const frame = requestAnimationFrame(() => {
        setStage("active");
        setTimeout(() => setStage("done"), DEFAULT_TRANSITION_DURATION);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [state]);

  const slideCls =
    state === "enter"
      ? stage === "init"
        ? "nav-slide-enter"
        : stage === "active"
          ? "nav-slide-enter-active"
          : ""
      : state === "exit"
        ? "nav-slide-exit nav-slide-exit-active"
        : "";

  return (
    <NavPageShell uid={uid} isTop={isTop} transitionClassName={slideCls}>
      {children}
    </NavPageShell>
  );
}

export function FadeTransitionRenderer({
  children,
  state,
  isTop,
  uid,
  baseClass
}: {
  children: React.ReactNode;
  state: TransitionState;
  isTop: boolean;
  uid: string;
  baseClass: string;
}) {
  const [stage, setStage] = useState<"active" | "done">(state === "enter" ? "active" : "done");

  // Layout effect for the same reason as the slide transition above: a reused (not remounted)
  // record only flips `state`, so a passive effect would apply the entering class a paint late.
  useIsomorphicLayoutEffect(() => {
    if (state === "enter") {
      setStage("active");
      setTimeout(() => setStage("done"), DEFAULT_TRANSITION_DURATION);
    }
  }, [state]);

  const fadeCls =
    state === "enter"
      ? stage === "active"
        ? "nav-fade-enter nav-fade-enter-active"
        : ""
      : state === "exit"
        ? "nav-fade-exit nav-fade-exit-active"
        : "";

  return (
    <NavPageShell uid={uid} isTop={isTop} transitionClassName={fadeCls}>
      {children}
    </NavPageShell>
  );
}

// ==================== Error Boundary & Safety Utilities ====================

/**
 * Error Boundary Component for lazy-loaded components and navigation
 * Prevents crashes from propagating up the component tree
 */
export class NavigationErrorBoundary extends React.Component<
  { children: ReactNode; fallback?: ReactNode; onError?: (error: Error) => void },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[NavigationErrorBoundary] Error caught:', error, errorInfo);
    this.props.onError?.(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div
            style={{
              padding: '20px',
              textAlign: 'center',
              color: '#d32f2f',
              fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
          >
            <h2>Something went wrong</h2>
            <p>{this.state.error?.message}</p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              style={{
                padding: '8px 16px',
                backgroundColor: '#d32f2f',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
              }}
            >
              Reload
            </button>
          </div>
        )
      );
    }

    return this.props.children;
  }
}

/**
 * Check if code is running in browser (not SSR)
 */

export type GroupNavigationStackProps = {
  id: string;
  navStack: Map<string, React.ReactElement>;
  current: string;
  onCurrentChange?: (id: string) => void;
  persist?: boolean;
  preloadAll?: boolean;
  defaultStack?: string;
  /**
   * The platform's Back (Android's button, iOS's edge-swipe, the browser's arrow) pops the page
   * of the tab you are on, the way a native tab bar behaves — instead of following the browser to
   * whichever tab last stood on the entry it lands on.
   *
   * Tabs share one browser history, so the entry behind a deep page is often one another tab
   * stamped (switching tabs restamps the entry you are on). Without this, Back on the second page
   * of one tab can arrive on a different tab. At a tab's first page, Back still goes where the
   * browser goes. Off by default: the browser's own behaviour is the library's default.
   */
  backStaysInTab?: boolean;
};

export const GROUP_STATE_STORAGE_KEY = 'navstack-group-state';

const noSubscription = () => () => {};
const notHydrating = () => false;
const isHydrating = () => true;

const _backKeptBy = new WeakMap<Event, string | null>();

/**
 * Which tab keeps this Back for itself under `backStaysInTab`, or null — decided ONCE per event.
 *
 * Every stack in the group handles the same popstate, in whatever order their listeners were
 * registered, and the answer depends on the depth of the tab on screen, which the keeping tab then
 * changes. Asked twice, it could answer twice; cached on the event, every stack hears the same.
 */
/*
 * A STACK IS DISPOSED A MICROTASK AFTER IT UNMOUNTS, unless it mounts again first.
 *
 * React's StrictMode (every Next.js app in development) mounts a component, unmounts it and mounts
 * it again within the same commit. Disposing on that first unmount deleted the stack's registry
 * entry; the remount made a new one, while the stack's api (made once, in a memo) kept writing to
 * the old one. Pushes went to the old entry and the popstate handler read the new one, so browser
 * Back changed the URL and left the page on screen (academix-web's login and sign-up, 20 Dec).
 *
 * A disposal now waits for the current task's microtasks, and a mount of the same id in that time
 * cancels it: StrictMode's remount, which is synchronous, keeps the entry. A real unmount still
 * disposes before anything else runs (a timer would let the next page write the URL first, and the
 * late disposal would then rewrite it).
 */
const pendingDisposals = new Map<string, { cancelled: boolean }>();

function scheduleDispose(id: string, dispose: () => void) {
  cancelPendingDispose(id);
  const ticket = { cancelled: false };
  pendingDisposals.set(id, ticket);
  queueMicrotask(() => {
    if (ticket.cancelled) return;
    if (pendingDisposals.get(id) === ticket) pendingDisposals.delete(id);
    dispose();
  });
}

function cancelPendingDispose(id: string) {
  const ticket = pendingDisposals.get(id);
  if (ticket) {
    ticket.cancelled = true;
    pendingDisposals.delete(id);
  }
}

function tabKeepingBack(event: PopStateEvent, groupContext: GroupNavigationContextType | null): string | null {
  if (!groupContext?.backStaysInTab) return null;
  if (_backKeptBy.has(event)) return _backKeptBy.get(event) ?? null;

  let keeper: string | null = null;
  const onScreen = groupContext.getCurrent();
  const state = event.state as { group?: unknown } | null;
  const entryTab = state && typeof state.group === 'string' ? state.group : null;
  if (entryTab && entryTab !== onScreen && directionOf(event) === 'back') {
    const groupId = groupContext.getGroupId();
    getRegistry().forEach((reg) => {
      if (
        reg.groupMember?.group === groupId &&
        reg.groupMember.tab === onScreen &&
        !reg.parentId &&
        reg.stack.length > 1
      ) {
        keeper = onScreen;
      }
    });
  }
  _backKeptBy.set(event, keeper);
  return keeper;
}

export function readGroupState(groupId: string): { activeStack: string; } | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = sessionStorage.getItem(`${GROUP_STATE_STORAGE_KEY}:${groupId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed;
  } catch (e) {
    return null;
  }
}

export function writeGroupState(groupId: string, activeStack: string) {
  try {
    if (typeof window === "undefined") return;
    const state = { activeStack, timestamp: Date.now() };
    sessionStorage.setItem(`${GROUP_STATE_STORAGE_KEY}:${groupId}`, JSON.stringify(state));
  } catch (e) { }
}

export function clearGroupState(groupId: string) {
  try {
    if (typeof window === "undefined") return;
    sessionStorage.removeItem(`${GROUP_STATE_STORAGE_KEY}:${groupId}`);
  } catch (e) { }
}

export function GroupNavigationStack({
  id,
  navStack,
  current,
  onCurrentChange,
  persist = false,
  preloadAll = true,
  defaultStack,
  backStaysInTab = false,
}: GroupNavigationStackProps) {

  const [hydrated, setHydrated] = useState(false);
  const previousActiveStackId = useRef<string | null>(null);

  // Group-specific CSS injection
  useEffect(() => {
    if (typeof document === "undefined") return;

    _groupStyleMountCount++;

    let styleEl = document.getElementById("navstack-group-styles") as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "navstack-group-styles";
      styleEl.innerHTML = GROUP_STYLE_CSS;
      document.head.appendChild(styleEl);
    }

    return () => {
      _groupStyleMountCount--;
      if (_groupStyleMountCount === 0) {
        const styleElement = document.getElementById("navstack-group-styles");
        if (styleElement && styleElement.parentNode) {
          styleElement.parentNode.removeChild(styleElement);
        }
      }
    };
  }, []);

  // Get initial active stack from URL or persisted storage
  const getInitialActiveStackId = (): string => {
    if (typeof window === 'undefined') return current;

    try {
      // First priority: URL parameter
      const urlParams = new URLSearchParams(window.location.search);
      const urlGroup = urlParams.get('group');
      if (urlGroup && navStack.has(urlGroup)) {
        return urlGroup;
      }

      // Second priority: Persisted storage
      if (persist) {
        const savedState = readGroupState(id);
        if (savedState?.activeStack && navStack.has(savedState.activeStack)) {
          return savedState.activeStack;
        }
      }

      // Fallback: current prop
      return current;
    } catch (e) {
      console.warn('Failed to parse URL for group navigation:', e);
      return current;
    }
  };
  /*
   * THE FIRST RENDER MATCHES THE SERVER'S (1.13.1). The server cannot read the URL, so it draws
   * `current`; a client that drew the URL's tab in its hydration render (`?group=me-stack`) left the
   * server's "Play is active" in the DOM — React does not repair attributes on hydration — and two
   * tabs were drawn at once (JIMSteps, 13 Nov). Hydrating, the group starts at `current` and the mount
   * effect below moves to the URL's tab; mounted in the browser alone, it starts at the URL's at once.
   * `useSyncExternalStore` answers which: its server snapshot is used only while hydrating.
   */
  const hydrating = useSyncExternalStore(noSubscription, notHydrating, isHydrating);
  /*
   * The tab the URL asked for, read in the FIRST render: the stacks below mount before this group's
   * effects run, and the one on screen may push and restamp the URL (`group=`) on its way in — read in
   * the mount effect, the URL already named that tab and the group stayed on it.
   */
  const askedFor = useRef<string | null>(null);
  if (askedFor.current === null && typeof window !== 'undefined') askedFor.current = getInitialActiveStackId();
  const [activeStackId, setActiveStackId] = useState<string>(() => (hydrating ? current : askedFor.current ?? current));

  // Hydrate on mount
  useEffect(() => {
    const initialActiveStackId = askedFor.current ?? getInitialActiveStackId();

    // Only update if different from current state
    if (initialActiveStackId !== activeStackId) {
      setActiveStackId(initialActiveStackId);
      onCurrentChange?.(initialActiveStackId);
    } else {
      onCurrentChange?.(initialActiveStackId);
    }

    // Mark as hydrated after a small delay to ensure all stacks are initialized
    const timer = setTimeout(() => {
      setHydrated(true);
    }, 50);

    return () => clearTimeout(timer);
  }, []); // Only run once on mount

  // Sync activeStackId with current prop when it changes from external
  useEffect(() => {
    if (current === activeStackId || !hydrated) return;
    writeGroupToUrl(current);
    setActiveStackId(current);
  }, [current]);


  /**
   * Record the active tab in the URL on a switch.
   *
   * Replaces the old `restUrl()`, which DELETED `group` and `nav`. That lost on every axis: the tab
   * was not shareable, not restorable from the URL, not carried into a new window (sessionStorage
   * is per-tab) — and Back did not undo the switch either, so it did not even buy the trade-off.
   * Reading already preferred `?group=` (see getInitialActiveStackId); nothing ever wrote it back.
   *
   * `nav` is deliberately left ALONE: it holds every stack's path, so preserving it keeps each
   * tab's depth in the URL. Deleting it discarded all of them to record a change to one.
   *
   * REPLACE, not push. Switching tabs is lateral navigation; Back is a depth operation, and mixing
   * them makes Back ambiguous ("previous page" or "previous tab"?). Pushing also floods history —
   * toggling two tabs ten times would cost ten Backs to leave — and browsers rate-limit history
   * writes (Safari most aggressively), which a drummed bottom-nav can realistically hit; once
   * throttled, navigation state silently stops updating. The Android "back from a secondary tab
   * returns home" convention is better expressed as an explicit app policy than as a side effect
   * of pushed entries.
   */
  const writeGroupToUrl = (nextStackId: string) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('group', nextStackId);
      const newHref = url.toString();
      if (window.location.href === newHref) return;

      /*
       * A NEW SERIAL MUST BE DECLARED, or the entry log loses its place.
       *
       * This write restamps the current entry with a fresh serial. The log is keyed by serial, so
       * an unrecorded restamp leaves the log naming an entry that no longer answers to that name:
       * `findBackDeltaForDepth` can no longer find where it is standing, returns null, and every
       * pop from then on silently falls back to counting the stack's own entries — the very
       * approximation the log exists to replace. Worse, the next write cannot find its predecessor
       * either, so it treats the log as untrustworthy and resets it to a single record.
       *
       * The visible failure, reported against a tab bar: Stock one page deep, Count one page deep,
       * tap Stock while already on Stock — and the app lands on COUNT, because "one entry back"
       * was Count's entry, not Stock's root. Two tabs and one page each is the smallest case, so
       * this is not an exotic arrangement.
       *
       * Captured before the write, because `history.state` describes the NEW entry afterwards.
       */
      /*
        Declared like every other write, and for the reason this whole mechanism exists: this
        restamps the entry with a fresh serial, and the log is keyed by serial. An undeclared
        restamp renames the entry out from under the log, which then cannot find where it is
        standing — so every later pop falls back to counting, and the count is right about the
        number and wrong about whose entries it counted. The shop pressed Back on one tab and
        arrived on another; two tabs one page deep each is enough.

        The nav param is carried across unchanged, and truthfully: a tab change moves no stack, so
        this entry stands exactly where it did.
      */
      writeHistoryEntry({
        mode: 'replace',
        href: newHref,
        navParam: url.searchParams.get('nav'),
        state: { group: nextStackId },
      });
    } catch (e) { /* URL/history can throw in exotic embedders; a tab change is not worth crashing */ }
  }

  // Group context implementation
  const groupContext: GroupNavigationContextType = useMemo(() => ({
    getGroupId: () => id,

    getCurrent: () => activeStackId,

    goToGroupId: async (groupId: string) => {
      if (navStack.has(groupId)) {
        writeGroupToUrl(groupId);
        setActiveStackId(groupId);
        onCurrentChange?.(groupId);
        return true;
      }
      return false;
    },

    isActiveStack: (stackId: string) => {
      return stackId === activeStackId;
    },

    backStaysInTab,
  }), [id, activeStackId, navStack, persist, backStaysInTab]);

  // Save group state to storage when it changes
  useEffect(() => {
    if (persist && typeof window !== 'undefined') {
      writeGroupState(id, activeStackId);
    }
  }, [id, activeStackId, persist]);


  // Handle back/forward browser buttons
  useEffect(() => {
    if (typeof window === "undefined" || !hydrated) return;

    const handler = (e: PopStateEvent) => {
      /*
       * OUR OWN POP NEVER CHANGES TAB.
       *
       * A pop on a page hands its history back with `history.go`, and the entry that lands is
       * normally the popping tab's own. When it is not — the entry log lost after a reload, an entry
       * restamped by a tab switch — the entry names another tab, and obeying it took the person
       * from the tab they pressed Back on to one they had left. The stack is already where the Back
       * put it; the tab is the one it was pressed on.
       *
       * Read NOW: a move stays "ours" only for the dispatch of its own popstate.
       */
      const ownMove = ownMoveInFlight();
      // Small delay to ensure all stacks are ready
      setTimeout(() => {
        if (ownMove) return;
        // The tab on screen answered this Back by popping its own page (`backStaysInTab`).
        if (wasKeptInTab(e)) return;
        if (e.state && e.state.group && navStack.has(e.state.group)) {
          const newGroupId = e.state.group;
          // DELIBERATELY no restUrl() here.
          //
          // restUrl() deletes `nav` and `group` from the CURRENT entry — which, during popstate,
          // is the entry the browser has just restored. Wiping it leaves that history entry
          // describing nothing, so navigating back onto it later finds no state and falls back to
          // the stack root.
          //
          // Observed on a three-deep walk (profile → redeem_codes → giveback_page): Back onto the
          // middle entry re-derived the stack correctly and then blanked its URL —
          //   after push C   nav=profile-stack:1.a1.c1.v1
          //   back -> B      nav=null          <-- destroyed here
          // so a later Forward onto that entry restored the root instead of B, and the user saw
          // "Forward once stays on A, Forward twice jumps to C".
          //
          // Clearing the URL is only meaningful when the app SWITCHES tabs itself; on popstate the
          // browser already restored the correct URL and there is nothing to clean up.
          setActiveStackId(newGroupId);
          onCurrentChange?.(newGroupId);
        }
      }, 10);
    };
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, [navStack, hydrated]);

  return (
    <GroupNavigationContext.Provider value={groupContext}>
      <div className="group-navigation-stack">
        {Array.from(navStack.entries()).map(([stackId, stackEl]) => {
          const isActive = (hydrated || (!hydrated && current === stackId)) && stackId === activeStackId;

          return (
            <div
              key={stackId}
              className={`group-stack-container ${isActive ? 'group-stack-active' : 'group-stack-hidden'}`}
              style={{
                display: isActive ? "block" : "none",
                visibility: isActive ? "visible" : "hidden"
              }}
              aria-hidden={!isActive}
              data-stack-id={stackId}
              data-active={isActive}
            >
              <GroupStackIdContext.Provider value={stackId}>
                {(isActive || preloadAll) && stackEl}
              </GroupStackIdContext.Provider>
            </div>
          );
        })}
        {/*
          Group-scoped overlays. Deliberately a SIBLING of the per-tab containers rather than a
          child of one: those containers are display:none'd on tab switch, so an overlay hosted
          inside one would vanish (or reappear in the wrong tab) when the user changes tabs.
          Rendering here is what lets a sheet opened in one tab survive a switch.
        */}
        <GroupOverlayHost groupId={id} />
      </div>
    </GroupNavigationContext.Provider>
  );
}

/**
 * Overlay controller for a GROUP scope — the layer that sits above every tab.
 *
 * Same shape as `nav.overlay` (which is stack-scoped), but addressed by group id, so the two
 * layers stay independent: a dialog belongs to a stack and travels with it, while a bottom sheet /
 * selection sheet / picker belongs to the group and outlives a tab switch.
 *
 * This package still has no idea what any of those components ARE. The caller passes a render
 * function; wiring a specific viewer to this is the app's job, per the Library Charter.
 */
export function getGroupOverlay(groupId: string) {
  return {
    insert(render: OverlayRender, opts: { id?: string; offset?: number; barrier?: boolean | string; barrierDismiss?: boolean } = {}) {
      const store = getOverlayStore(groupId);
      const oid = opts.id ?? `gov-${Math.random().toString(36).slice(2, 10)}`;
      store.entries.set(oid, {
        id: oid,
        render,
        abovePage: null, // group overlays are never bound to a page in a child stack
        offset: clampOffset(opts.offset),
        barrier: opts.barrier,
        barrierDismiss: opts.barrierDismiss,
      });
      notifyOverlays(groupId);
      return {
        id: oid,
        remove: () => { if (store.entries.delete(oid)) notifyOverlays(groupId); },
        update: (r: OverlayRender) => {
          const e = store.entries.get(oid);
          if (e) { e.render = r; notifyOverlays(groupId); }
        },
      };
    },
    remove(oid: string) {
      const store = getOverlayStore(groupId);
      if (store.entries.delete(oid)) notifyOverlays(groupId);
    },
    clear() {
      const store = getOverlayStore(groupId);
      if (store.entries.size > 0) { store.entries.clear(); notifyOverlays(groupId); }
    },
    list(): string[] {
      return Array.from(getOverlayStore(groupId).entries.keys());
    },
  };
}

function GroupOverlayHost({ groupId }: { groupId: string }) {
  const [, force] = useState(0);
  useEffect(() => subscribeOverlays(groupId, () => force((n) => n + 1)), [groupId]);

  const entries = Array.from(getOverlayStore(groupId).entries.values());
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map((e) => {
        const content = typeof e.render === 'function' ? e.render() : e.render;
        return (
          <div
            key={e.id}
            data-ax-group-overlay={e.id}
            // pointerEvents:none on the wrapper so an empty/!barrier overlay never swallows taps
            // meant for the app underneath; the content re-enables it for itself.
            style={{ position: 'fixed', inset: 0, zIndex: e.offset, pointerEvents: 'none' }}
          >
            {e.barrier != null && e.barrier !== false && (
              <div
                onClick={e.barrierDismiss ? () => getGroupOverlay(groupId).remove(e.id) : undefined}
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: typeof e.barrier === 'string' ? e.barrier : 'rgba(0,0,0,0.32)',
                  pointerEvents: 'auto',
                }}
              />
            )}
            <div style={{ position: 'relative', width: '100%', height: '100%', pointerEvents: 'auto' }}>
              {content}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ==================== Component Aggregation Utilities ====================

// ============ C1: OverlayHost ============
// Renders this stack's overlay entries above the pages, inside the stack
// container (which is position:relative). Z contract: page-bound overlays at
// bandIndex*1000+offset, stack-level at stack.length*1000+offset. v1 visibility:
// page-bound overlays show while their page is the current top; they are
// auto-removed here when their page leaves the stack.
function OverlayHost({ api, stack }: { api: NavStackAPI; stack: StackEntry[] }) {
  const [, force] = useState(0);

  useEffect(() => subscribeOverlays(api.id, () => force((n) => n + 1)), [api.id]);

  // Auto-cleanup: drop page-bound overlays whose page left the stack.
  useEffect(() => {
    const store = getOverlayStore(api.id);
    let changed = false;
    store.entries.forEach((e, k) => {
      if (e.abovePage && !stack.some((s) => s.uid === e.abovePage || s.key === e.abovePage)) {
        store.entries.delete(k);
        changed = true;
      }
    });
    if (changed) notifyOverlays(api.id);
  }, [api.id, stack]);

  const top = stack[stack.length - 1];
  const entries = Array.from(getOverlayStore(api.id).entries.values());
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map((e) => {
        if (e.abovePage && !(top && (top.uid === e.abovePage || top.key === e.abovePage))) {
          return null;
        }
        const bandIndex = e.abovePage
          ? Math.max(0, stack.findIndex((s) => s.uid === e.abovePage || s.key === e.abovePage))
          : stack.length;
        const z = bandIndex * 1000 + e.offset;
        const content = typeof e.render === 'function' ? e.render() : e.render;
        return (
          <div
            key={e.id}
            data-ax-overlay={e.id}
            style={{ position: 'absolute', inset: 0, zIndex: z, pointerEvents: 'none' }}
          >
            {e.barrier != null && e.barrier !== false && (
              <div
                onClick={e.barrierDismiss ? () => api.overlay.remove(e.id) : undefined}
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'auto',
                  background: typeof e.barrier === 'string' ? e.barrier : 'rgba(0,0,0,0.4)',
                }}
              />
            )}
            <div style={{ display: 'inline-block', pointerEvents: 'auto' }}>{content}</div>
          </div>
        );
      })}
    </>
  );
}

/**
 * IS THIS STACK THE ONE ON SCREEN?
 *
 * In a group of tabs, only one stack is shown at a time; the others stay mounted and hidden. A page
 * that acts on its own — offering a screen, starting a scan, asking a question — has to know which,
 * and `api.isActiveStack()` is NOT that question: it answers whether the stack syncs history, which
 * is true of every tab at once. A consumer reading it as "my tab is showing" pushes a page over
 * whatever the person is actually looking at (reported in store-manager: the till offered its count
 * screen on top of the Money tab during start-up, and that entry then swallowed a Back press).
 *
 * Outside a group there is only one stack, so the answer is yes.
 */
export function useIsActiveStack(): boolean {
  const group = useGroupNavigation();
  const stackId = useGroupStackId();
  if (!group || !stackId) return true;
  return group.isActiveStack(stackId);
}

export default function NavigationStack(props: {
  id: string;
  navLink: NavigationMap;
  entry: string;
  onExitStack?: () => void;
  transition?: BuiltinTransition;
  transitionDuration?: number;
  renderTransition?: TransitionRenderer;
  className?: string;
  style?: React.CSSProperties;
  maxStackSize?: number;
  autoDispose?: boolean;
  syncHistory?: boolean;
  /**
   * Write this stack into the PATH instead of `?nav=`, and read it back from there.
   *
   *     /s/7R8U2A/product/gulder-60cl~2d6ab81c-0e67-4bcd-ae22-38160f0f1965
   *
   * A URL a person can read, send and be sent; one a crawler can index; one a link preview can
   * describe. Nothing else to configure — `navLink` already names every route, which makes it both
   * the vocabulary for writing a path and the dictionary for reading one, and where the stack is
   * mounted is worked out from the URL rather than declared.
   *
   * Off by default, and per stack. In a group only the stack ON SCREEN writes the pathname; the
   * others keep their `?nav=` token, which is what restores them when a tab is returned to.
   */
  paths?: boolean;
  /**
   * The URL to build the first stack from, for a render that has no `window` — a server.
   *
   * A stack normally finds its own location. On a server there is nothing to find it in, so the
   * request supplies it and the stack renders the page that URL names into HTML. That is the whole
   * difference between a crawler receiving a product and a crawler receiving an empty shell.
   *
   * The client uses the same value on its first render, which is what makes hydration match: same
   * location, same pure codec, same uids — and a uid is `group:stack:page:position`, a function of
   * its inputs, so both sides compute the same React keys. Storage is reconciled afterwards, in an
   * effect, never during the first render.
   */
  location?: string;
  /**
   * Whether a `push` creates a real browser history entry (and pop/popUntil/popToRoot give those
   * entries back), so the browser's back/forward — and therefore the platform's own back gesture —
   * step through the stack. Defaults to `true`.
   *
   * Only takes effect when `syncHistory` is enabled; without URL sync there is nothing meaningful
   * to push. Set to `false` to keep the older behaviour where every navigation merely *replaces*
   * the current entry (in which case Back leaves the site rather than popping a page).
   */
  historyPush?: boolean;
  lazyComponents?: Record<string, () => LazyComponent>;
  missingRouteConfig?: MissingRouteConfig;
  persist?: boolean;
  enableScrollRestoration?: boolean;
  /**
   * Additional navLinks to merge with the primary navLink
   * Useful for component aggregation from multiple sources
   * Lower priority than main navLink - will be overridden if keys conflict
   */
  additionalNavLinks?: NavigationMap[];
  /**
   * Tag-based component registry for organizing components
   * Maps tag names to collections of navigation links
   * Allows retrieving related components by tag
   */
  componentTags?: Record<string, NavigationMap>;
  swipeBack?: boolean | SwipeBackOptions;
  /**
   * C2 — go_router-style stack-level redirect. Runs before guards on
   * push/replace/go (and deep links). Return a target to redirect, null to allow.
   */
  redirect?: RedirectFn;
  /**
   * C2 — per-route options. `routeOptions[key].redirect` runs only when
   * navigating to that key. NavigationMap itself stays untouched.
   */
  routeOptions?: Record<string, { redirect?: RedirectFn }>;
}) {
  const {
    id,
    navLink,
    entry,
    onExitStack,
    transition = "fade",
    transitionDuration = DEFAULT_TRANSITION_DURATION,
    renderTransition,
    className,
    style,
    maxStackSize,
    autoDispose = true,
    syncHistory = false,
    paths = false,
    location,
    historyPush = true,
    lazyComponents,
    missingRouteConfig,
    persist = false,
    enableScrollRestoration = true,
    additionalNavLinks = [],
    componentTags = {},
    swipeBack = true,
    redirect,
    routeOptions,
  } = props;

  // Memoize additional navlinks to prevent unnecessary recalculations
  const additionalNavLinksString = useMemo(() => JSON.stringify(additionalNavLinks), [additionalNavLinks]);
  const componentTagsString = useMemo(() => JSON.stringify(componentTags), [componentTags]);

  // Merge navLinks with additionalNavLinks and componentTags
  // Primary navLink takes precedence, then additionalNavLinks, then componentTags
  const mergedNavLink = useMemo(() => {
    const merged = { ...navLink };

    // Apply additional navLinks in order (later ones override earlier)
    for (const additionalMap of additionalNavLinks) {
      Object.entries(additionalMap).forEach(([key, value]) => {
        // Only add if not already in primary navLink
        if (!(key in navLink)) {
          merged[key] = value;
        }
      });
    }

    // Apply tagged components (only if not already defined)
    for (const tagMap of Object.values(componentTags)) {
      Object.entries(tagMap).forEach(([key, value]) => {
        // Only add if not already defined
        if (!(key in navLink) && !(key in merged)) {
          merged[key] = value;
        }
      });
    }

    return merged;
  }, [navLink, additionalNavLinksString, componentTagsString]);

  // Auto-detect parent navigation context
  const parentApi = findParentNavContext();
  const groupContext = useGroupNavigation();
  const groupStackId = useGroupStackId();

  /*
   * THE FIRST STACK, WORKED OUT WHILE RENDERING — not in an effect.
   *
   * This is the single reason a stack could not be server-rendered: it started empty and was filled
   * by an effect, and a server runs no effects. So the server rendered nothing, every public page
   * was a shell, and no crawler ever saw a product.
   *
   * Only when the stack keeps its pages in the path AND there is a location to read. Everything
   * else behaves exactly as before, including every app that has not asked for this.
   */
  const initialFromLocation = useMemo(() => {
    if (!paths) return null;
    const href = location ?? (typeof window !== 'undefined' ? window.location.pathname : null);
    if (!href) return null;

    const { base, rest } = splitBase(href, mergedNavLink);
    const { entries } = parsePath(rest, mergedNavLink);
    if (entries.length === 0) return null;

    return {
      base,
      stack: entries.map((e, i) => ({
        uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, e.key, e.params, i),
        key: e.key,
        params: e.params,
      })) as StackEntry[],
    };
  }, [paths, location, mergedNavLink, groupContext, groupStackId]);

  /*
   * A stack that already has its pages — because the URL said what they were — is initialised.
   *
   * This flag gates the whole render, and it used to be set only by the init effect. On a server
   * there are no effects, so it stayed false and the component returned null however much it knew.
   */
  const [isInitialized, setInitialized] = useState(() => Boolean(initialFromLocation));
  const [stackSnapshot, setStackSnapshot] = useState<StackEntry[]>(() => initialFromLocation?.stack ?? []);
  const swipeContainerRef = useRef<HTMLDivElement>(null);
  const currentPathRef = useRef(
    typeof window !== 'undefined' ? window.location.pathname : ''
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    currentPathRef.current = window.location.pathname;
  }, []);

  const api = useMemo(() => {
    const registry = getRegistry();
    const newApi = createApiFor(id, mergedNavLink, syncHistory || false, parentApi, currentPathRef.current, groupContext, groupStackId, historyPush);

    if (parentApi) {
      const parentReg = registry.get(parentApi.id);
      if (parentReg) {
        parentReg.childIds.add(id);
      }
    }

    return newApi;
  }, [id, mergedNavLink, syncHistory, historyPush, parentApi, groupContext]);

  // C2: register the stack-level redirect + per-route redirects on the api.
  useEffect(() => {
    const disposers: Array<() => void> = [];
    if (redirect) disposers.push(api.addRedirect(redirect));
    if (routeOptions) {
      for (const [routeKey, opts] of Object.entries(routeOptions)) {
        const routeRedirect = opts?.redirect;
        if (routeRedirect) {
          disposers.push(
            api.addRedirect((ctx) => (ctx.to.key === routeKey ? routeRedirect(ctx) : null))
          );
        }
      }
    }
    return () => { disposers.forEach((d) => d()); };
  }, [api, redirect, routeOptions]);

  // Trigger onCreate lifecycle when API is created
  useEffect(() => {
    const lifecycleManager = api._getLifecycleManager();
    lifecycleManager.trigger('onCreate', {
      stack: api.getStack(),
      current: api.peek()
    });
  }, [api]);

  // App state tracking
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const regEntry = getRegistry().get(id);
    if (!regEntry) return;

    const lifecycleManager = api._getLifecycleManager();

    // Enable app state tracking
    const getCurrentContext = () => ({
      stack: regEntry.stack.slice(),
      current: regEntry.stack[regEntry.stack.length - 1]
    });

    const cleanupAppState = lifecycleManager.enableAppStateTracking(getCurrentContext);

    return cleanupAppState;
  }, [api, id]);

  // Update the registry with the current path reference
  useEffect(() => {
    const regEntry = getRegistry().get(id);
    if (regEntry) {
      regEntry.currentPath = currentPathRef.current;
    }
  }, [id]);

  useIsomorphicLayoutEffect(() => {
    // Mounted again before the last unmount's disposal ran (StrictMode): keep the entry the api uses.
    cancelPendingDispose(id);
    const registry = getRegistry();
    let regEntry = registry.get(id);
    if (!regEntry) {
      regEntry = {
        stack: [],
        listeners: new Set(),
        guards: new Set(),
        middlewares: new Set(),
        maxStackSize: DEFAULT_MAX_STACK_SIZE,
        historySyncEnabled: false,
        snapshotBuffer: [],
        parentId: parentApi?.id || null,
        childIds: new Set(),
        navLink: mergedNavLink,
        lifecycleHandlers: new Map(),
        currentState: 'active',
        lastActiveEntry: undefined,
      };
      registry.set(id, regEntry);
    } else {
      regEntry.navLink = mergedNavLink;
      regEntry.parentId = parentApi?.id || null;
    }


    /*
     * PATHS FIRST, when this stack keeps its pages there.
     *
     * The base — everything before this stack's own first route — is worked out from the URL and
     * remembered, so every later write lands after it. A path with nothing of ours in it still
     * establishes the base: that is a stack sitting at its entry route, which is the common case.
     */
    if (paths && typeof window !== 'undefined') {
      const { base, rest } = splitBase(window.location.pathname, mergedNavLink);
      regEntry.pathMode = { base };

      const { entries } = parsePath(rest, mergedNavLink, soleParamNamesOf(regEntry.stack));
      if (entries.length > 0) {
        regEntry.stack = entries.map((e, i) => ({
          uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, e.key, e.params, i),
          key: e.key,
          params: e.params,
        }));
        setStackSnapshot([...regEntry.stack]);
        noteAdoptableEntries(
          id,
          regEntry.stack.length,
          readAxState(window.history.state)?.axPushed === true,
        );
        setInitialized(true);
        return;
      }
    }

    // First priority: Parse from URL
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const navPathCombined = searchParams.get('nav');

      if (navPathCombined) {
        const map = parseCombinedNavParam(navPathCombined);
        const ourPath = map[id];
        if (ourPath) {
          const tokenizedStacks = parseUrlPathIntoStacks(ourPath);

          const ourTokens = tokenizedStacks[0] || [];

          if (ourTokens.length > 0) {
            /*
             * What each entry already knew about itself, kept across the rebuild.
             *
             * A rebuild is the same stack DESCRIBED AGAIN — from the URL, on a tab switch or a
             * restore — not a different one. The URL carries the route and its params and nothing
             * else, so an entry rebuilt from it used to come back stripped of its metadata, and a
             * page that had named itself lost that name the moment its tab was left. The page does
             * not re-render on the way back (that is the point of keeping tabs mounted), so nothing
             * would ever put it back.
             */
            const knownByUid = new Map(regEntry.stack.map((e) => [e.uid, e]));
            regEntry.stack = ourTokens.map((t, i) => {
              const resolvedKey = decodeStackPath(mergedNavLink, t.code) || (t.code.startsWith('k:') ? (() => {
                try { return decodeURIComponent(t.code.slice(2)); } catch { return t.code.slice(2); }
              })() : t.code);
              const uid = generateCompositeUid(toGroupRef(groupContext), groupStackId, resolvedKey, t.params, i);
              return {
                uid,
                key: resolvedKey,
                params: t.params,
                metadata: knownByUid.get(uid)?.metadata,
              } as StackEntry;
            });
            /*
              * Entries from a previous load: counted now, while this entry still carries our mark.
              * Another library writing over it later (Next's router does) must not be able to make
              * a pop think there is nothing behind it.
              */
            noteAdoptableEntries(
              id,
              regEntry.stack.length,
              readAxState(window.history.state)?.axPushed === true,
            );
            setStackSnapshot([...regEntry.stack]);
            setInitialized(true);
            return;
          }
        }
      }
    }

    // Second priority: Fall back to persisted storage
    if (persist) {
      const persisted = readPersistedStack(id, groupContext, groupStackId);
      if (persisted && persisted.length > 0) {
        regEntry.stack = persisted;
        setStackSnapshot([...persisted]);
        setInitialized(true);
        return;
      }
    }

    // Final fallback: Use initial entry
    const { key, params } = parseRawKey(entry);
    if (!mergedNavLink[key]) {
      console.error(`Entry route "${key}" not found in navLink`);
      return;
    }
    // Re-initialising the SAME stack is not the same as a new one: if this entry was already here,
    // it keeps what it knew about itself. Without this, a stack that re-initialises — a tab becoming
    // active again, with nothing in the URL or storage to rebuild from — comes back nameless, and
    // the page does not re-render to say its name a second time.
    const entryUid = generateCompositeUid(toGroupRef(groupContext), groupStackId, key, params, 0);
    const knownEntry = regEntry.stack.find((e) => e.uid === entryUid);
    regEntry.stack = [{
      uid: entryUid,
      key,
      params,
      metadata: knownEntry?.metadata,
    }];
    setStackSnapshot([...regEntry.stack]);
    if (persist) writePersistedStack(id, regEntry.stack);
    setInitialized(true);
  }, [id, entry, mergedNavLink, groupContext, groupStackId, paths]);


  /*
    SETTLE AN OVERLAY THE URL STILL NAMES, once, after the first frames.

    overlay-route's own hook schedules this too, but only when an overlay component is MOUNTED —
    and after a reload the sheet's component may not be. A picker lives inside the page it belongs
    to; come back on a different tab and nothing renders it, so nothing would ever notice that the
    URL is still naming it and that the shop is standing on its entry. The next Back is then spent
    closing a sheet that was never drawn.

    This library is already overlay-route's history writer, so being its "the app is running now"
    signal is part of the same integration rather than knowledge of somebody else's UI. Idempotent:
    a dozen stacks mounting queue one settle, and anything on screen has claimed its name by then.
  */
  useEffect(() => {
    if (syncHistory) settleOverlayFragment();
  }, [syncHistory]);

  useEffect(() => {
    const currentRegEntry = getRegistry().get(id);
    if (!currentRegEntry || !groupContext || !groupStackId) return;
    const active = groupContext.isActiveStack(groupStackId);
    if ((syncHistory || currentRegEntry.historySyncEnabled) && active) {
      const localPath = buildUrlPath([{ navLink: mergedNavLink, stack: currentRegEntry.stack }]);
      updateNavQueryParamForStack(id, localPath, groupContext, groupStackId);
    } else if (!(syncHistory || currentRegEntry.historySyncEnabled)) {
      removeNavQueryParamForStack(id, groupContext, groupStackId)
    }
  }, [id, mergedNavLink, syncHistory, groupContext?.getCurrent]);

  useEffect(() => {
    const unsub = api.subscribe((stack) => {
      setStackSnapshot(stack);
      if (persist) writePersistedStack(id, stack);
    });
    return unsub;
  }, [api, persist, id]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handlePopState = (event: PopStateEvent) => {
      const currentRegEntry = getRegistry().get(id);
      if (!currentRegEntry) return;

      if (!api.isActiveStack()) return;

      /*
       * OUR OWN POP, ARRIVING — and every stack hears it, not only the one that moved.
       *
       * `isActiveStack()` says "this stack syncs history", which every tab does at once, so every
       * tab handles every popstate. For a person's Back that is the design: the entry records every
       * stack, and each rebuilds from it. For OUR move it is not. The stack that popped is already
       * right — it moved first, and this is the browser catching up — and no other stack moved at
       * all. Rebuilding from the entry the pop landed on undid the pop's meaning when that entry
       * disagreed (a lost log, an entry another tab restamped), and rewound every OTHER tab to
       * whatever that older entry said: pop on Stock, and Sell lost the pages it had.
       *
       * So nobody rebuilds, and the stack that moved makes the entry describe where it now is.
       */
      const mover = ownMoveInFlight();
      if (mover !== null) {
        if (mover === id) describeThisEntry(currentRegEntry);
        return;
      }

      /*
       * BACK STAYS IN THE TAB (the group's `backStaysInTab`), decided once for all stacks.
       *
       * The browser went Back onto an entry another tab stamped, while the tab on screen is deep.
       * That Back meant "the page before this one": the tab on screen pops one page and restamps the
       * entry as its own, and no other tab moves. At a tab's first page nothing keeps the Back, and
       * it is handled as the browser's — every stack rebuilds and the group follows the entry.
       */
      const keeper = tabKeepingBack(event, groupContext);
      if (keeper !== null) {
        if (groupStackId === keeper && !currentRegEntry.parentId) {
          const previousStack = currentRegEntry.stack;
          const popped = previousStack.slice(0, -1);
          currentRegEntry.popstateInFlight = true;
          currentRegEntry.browserDrivenChange = true;
          try {
            currentRegEntry.stack = popped;
            setStackSnapshot([...popped]);
            if (persist) writePersistedStack(id, popped);
            api._notifyExternalStackChange(previousStack);
          } finally {
            currentRegEntry.popstateInFlight = false;
          }
          describeThisEntry(currentRegEntry);
          markKeptInTab(event);
        } else if (groupStackId && !currentRegEntry.parentId) {
          // Not the keeper: this tab stays, and the entry must say where it is, or switching back to
          // it later restores it from the older entry (People's Customer 2 lost, 13 Nov).
          describeThisEntry(currentRegEntry, false);
        }
        return;
      }

      /*
       * ONLY THE TAB THE ENTRY BELONGS TO MOVES (`backStaysInTab`, 1.13.0).
       *
       * Every stack in the group hears the popstate, and each rebuilt from the entry it landed on. The
       * entry is older than the other tabs' present: Stock → Product 1, People → Customer 2, back to
       * Stock, Back — Stock popped to its list, as it should, and People went back to its first page
       * too, because the entry Back landed on was written before Customer 2 was opened. A native tab
       * bar never does that. So under `backStaysInTab` a Back moves the tab the entry was stamped by
       * (the tab on screen, for an entry with no tab), and every other tab stays where it is and makes
       * the entry say so.
       */
      if (groupContext?.backStaysInTab && groupStackId && !currentRegEntry.parentId) {
        const stamped = (event.state as { group?: unknown } | null)?.group;
        const owner = typeof stamped === 'string' ? stamped : groupContext.getCurrent();
        if (owner !== groupStackId) {
          describeThisEntry(currentRegEntry, false);
          return;
        }
      }

      // The browser has already moved. Mark the re-derive so emit() does not ALSO hand history
      // entries back for the resulting pop — that would consume a second entry and skip a page.
      currentRegEntry.popstateInFlight = true;
      // The browser has ALREADY animated this navigation (iOS Safari's edge-swipe, Android's back
      // gesture, or the back/forward buttons). Replaying our own enter transition on top shows the
      // page, then slides it in again — reported as "I have already seen the page, then the slide
      // applies very fast". Cleared by the reconciler, which runs after this handler returns.
      currentRegEntry.browserDrivenChange = true;
      try {
        handlePopStateInner(currentRegEntry, event);
      } finally {
        currentRegEntry.popstateInFlight = false;
      }
    };

    /** Make the entry the browser is standing on say where this stack is (a replace). */
    const describeThisEntry = (reg: RegistryEntry, claimGroup = true) => {
      try {
        const localPath = buildUrlPath([{ navLink: mergedNavLink, stack: reg.stack }]);
        updateNavQueryParamForStack(id, localPath, groupContext, groupStackId, 'replace', undefined, claimGroup);
      } catch { /* a description is never worth breaking a navigation for */ }
    };

    const handlePopStateInner = (currentRegEntry: RegistryEntry, event: PopStateEvent) => {

      // Restoring the stack to its ROOT when the URL carries no state for it is the whole point of
      // these two cases, and returning early here was why browser Back appeared to do nothing.
      //
      // The very first history entry has no `?nav=` at all: the param is only written once
      // something has been pushed. So going Back to it lands on a URL with no nav state, and
      // treating that as "leave the stack alone" left the pushed page on top forever — the URL
      // went back while the stack did not.
      //
      // Truncating to the existing first entry (rather than re-resolving the `entry` prop) keeps
      // the root's uid and params exactly as they were, so nothing re-mounts unnecessarily.
      const restoreToRoot = () => {
        // A stack with nothing left has no first entry to keep; its `entry` prop is its root.
        const rootStack = currentRegEntry.stack.length > 0 ? currentRegEntry.stack.slice(0, 1) : rootFromEntryProp();
        if (rootStack.length === 0) return;
        if (!isEqual(currentRegEntry.stack, rootStack)) {
          const previousStack = currentRegEntry.stack;
          currentRegEntry.stack = rootStack;
          setStackSnapshot([...rootStack]);
          if (persist) writePersistedStack(id, rootStack);
          api._notifyExternalStackChange(previousStack);
        }
      };

      // Prefer the ENTRY'S OWN state over the shared `?nav=` URL.
      //
      // The URL is a single mutable string every stack and the group write to, so a write aimed at
      // one of them can clobber another's slice — that is exactly how a popstate handler calling
      // restUrl() blanked a neighbouring entry and made browser Forward restore the wrong page.
      // `history.state` is per-entry: a write aimed at a different entry cannot reach it, so an
      // entry's own record of what it was survives whatever else rewrites the URL.
      //
      // The URL remains the fallback (and stays correct for sharing and deep links): entries
      // predating this, or created by something other than this library, carry no ax state.
      const axState = readAxState(event.state);
      if (axState) {
        // Recorded for diagnostics/ordering only — deliberately NOT used to skip the rebuild.
        //
        // Skipping on a repeated serial looks like a safe optimisation and is not: revisiting an
        // entry is normal. Walk a → b → c, Back to b (applies serial N), Back to a (whose entry
        // predates our writes, so the marker stays N), then Forward to b — the serial is N again,
        // but the stack is now at depth 1 and genuinely needs rebuilding. The skip left it there.
        //
        // A redundant rebuild is already free: the isEqual guard below makes it a no-op.
        currentRegEntry.lastAppliedSerial = axState.axSerial;
      }

      /*
       * An EMPTY record is not an answer — fall back to the URL.
       *
       * An entry can carry ax state whose `navStack` is empty: the stack was unmounted while
       * standing on it (our own teardown clears the param), or something else rewrote it. Reading
       * that as "this entry had no pages" sent Back and Forward to the root — a page the user never
       * asked for — while the URL beside it still said exactly where they were.
       */
      const fromEntry = axState?.navStack ? axState.navStack : null;
      const navPathCombined =
        fromEntry ?? new URLSearchParams(window.location.search).get('nav');
      if (!navPathCombined) { restoreToRoot(); return; }

      const map = parseCombinedNavParam(navPathCombined);
      const ourPath = map[id];
      if (!ourPath) { restoreToRoot(); return; }

      const tokenized = parseUrlPathIntoStacks(ourPath);
      const ourSlice = tokenized[0] || [];

      const newStack = ourSlice.map((t, i) => {
        const resolvedKey = decodeStackPath(mergedNavLink, t.code) || (t.code.startsWith('k:') ? (() => {
          try { return decodeURIComponent(t.code.slice(2)); } catch { return t.code.slice(2); }
        })() : t.code);
        return {
          uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, resolvedKey, t.params, i),
          key: resolvedKey,
          params: t.params,
        };
      });

      // An entry that names none of our pages is "at the root", never "no pages at all".
      if (newStack.length === 0) { restoreToRoot(); return; }

      if (!isEqual(currentRegEntry.stack, newStack)) {
        const previousStack = currentRegEntry.stack;
        currentRegEntry.stack = newStack;
        setStackSnapshot([...newStack]);
        if (persist) writePersistedStack(id, newStack);
        // Assigning the stack directly bypasses emit(), where lifecycle triggers live — so
        // onExit/onEnter never fired for browser Back/Forward, the iOS edge-swipe or the Android
        // back gesture. Anything bound to onExit (flow-scope cleanup, analytics, pausing work)
        // silently skipped the most common way users leave a page.
        api._notifyExternalStackChange(previousStack);
      }
    };

    if (syncHistory) {
      window.addEventListener('popstate', handlePopState);
    }

    // Which group and tab this stack is, so a decision about a tab can find its stack.
    const reg = getRegistry().get(id);
    if (reg && groupContext && groupStackId) {
      reg.groupMember = { group: groupContext.getGroupId(), tab: groupStackId };
    }

    return () => {
      if (syncHistory) {
        window.removeEventListener('popstate', handlePopState);
      }
      if (autoDispose && !groupContext) scheduleDispose(id, () => api.dispose());
    };
  }, [id, mergedNavLink, syncHistory, autoDispose, api, persist, groupContext]);

  const lastLen = useRef(stackSnapshot.length);

  /** The stack's first page as its `entry` prop names it — for a stack with nothing left to keep. */
  function rootFromEntryProp(): StackEntry[] {
    const { key, params } = parseRawKey(entry);
    if (!mergedNavLink[key]) return [];
    return [{
      uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, params, 0),
      key,
      params,
    }];
  }

  useEffect(() => {
    const handleStackEmpty = () => {
      if (onExitStack) {
        try {
          onExitStack();
          return;
        } catch (e) {
          console.warn('onExit error:', e);
        }
      }

      if (parentApi) {
        parentApi.pop().catch(() => {
          if (typeof window !== "undefined" && window.history.length > 0) {
            window.history.back();
          }
        });
        return;
      }

      if (typeof window !== "undefined" && window.history.length > 0) {
        window.history.back();
      }
    };

    const unsub = api.subscribe((stack) => {
      setStackSnapshot(stack);

      if (lastLen.current > 0 && stack.length === 0) {
        if (!groupContext) handleStackEmpty();
        /*
         * A TAB IS NEVER LEFT EMPTY, whatever emptied it. `pop` and `popUntil` refuse to, but a tab
         * with no pages draws nothing at all until a reload, so this is the net under every other
         * way: its first page comes back.
         */
        else queueMicrotask(() => {
          const reg = getRegistry().get(id);
          if (!reg || reg.stack.length > 0) return;
          const root = rootFromEntryProp();
          if (root.length === 0) return;
          reg.stack = root;
          setStackSnapshot([...root]);
          if (persist) writePersistedStack(id, root);
          api._notifyExternalStackChange([]);
        });
      }
      lastLen.current = stack.length;
    });

    return unsub;
  }, [api, onExitStack, parentApi]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const styleId = "navstack-builtins";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    styleEl.innerHTML = `
      .navstack-root {  display: block; width: 100%; height: auto; overflow: hidden;}
      .navstack-page {  display: block; width: 100%; height: auto; overflow: visible; }
      .navstack-page[inert] {  pointer-events: none; display: none !important;}
      .nav-fade-enter { opacity: 0; transform: translateY(6px); }
      .nav-fade-enter-active { opacity: 1; transform: translateY(0); transition: opacity ${transitionDuration}ms ease, transform ${transitionDuration}ms ease; }
      .nav-fade-exit { opacity: 1; transform: translateY(0); }
      .nav-fade-exit-active { opacity: 0; transform: translateY(6px); transition: opacity ${transitionDuration}ms ease, transform ${transitionDuration}ms ease; }
      .nav-slide-enter { opacity: 0; transform: translateX(8%); }
      .nav-slide-enter-active { opacity: 1; transform: translateX(0); transition: transform ${transitionDuration}ms ease, opacity ${transitionDuration}ms ease; }
      .nav-slide-exit { opacity: 1; transform: translateX(0); }
      .nav-slide-exit-active { opacity: 0; transform: translateX(8%); transition: transform ${transitionDuration}ms ease, opacity ${transitionDuration}ms ease; }
      .navstack-missing-route { padding: 1rem; background-color: #f8f9fa; border: 1px solid #dee2e6; border-radius: 0.25rem; display: flex; flex-direction: column}
      .navstack-missing-route-button { margin-top: 0.5rem; padding: 0.375rem 0.75rem; background-color: #0d6efd; color: white; border: none; border-radius: 0.25rem; cursor: pointer; }
      .navstack-missing-route-button:hover { background-color: #0b5ed7; }
    `;
  }, [transitionDuration]);

  const [renders, setRenders] = useState<RenderRecord[]>(
    () => stackSnapshot.map((e) => ({ entry: e, state: "idle", createdAt: Date.now() }))
  );

    useLayoutEffect(() => {
      const topEntry = stackSnapshot[stackSnapshot.length - 1];
      if (topEntry) {
        _currentPageUidByStack.set(id, topEntry.uid);
      } else {
        _currentPageUidByStack.delete(id);
      }

      return () => {
        _currentPageUidByStack.delete(id);
      };
    }, [id, stackSnapshot]);

  const transitionManager = useRef<TransitionManager>(new TransitionManager()).current;
  const memoryManager = useRef<PageMemoryManager>(new PageMemoryManager()).current;
  const swipeBackOptions = typeof swipeBack === 'object'
    ? swipeBack
    : { disabled: swipeBack === false };

  /*
   * THE BROWSER'S TITLE FOLLOWS THE TOP PAGE — but only from the stack that is on screen.
   *
   * In a group every tab is mounted at once (that is what keeps a tab you left three pages deep),
   * so five stacks would be five writers of one string and the last to render would win. Only the
   * active stack writes, which makes the title as unambiguous as the screen.
   *
   * The title a page sets with `nav.title()` lands on its own entry, so popping back to it restores
   * that name without the page having to do anything. A stack whose top has no name leaves the
   * document at whatever it was when this stack mounted, rather than at the name of some page that
   * has since been popped.
   */
  const titleBaseline = useRef<string | null>(null);
  // Computed during RENDER, not inside the effect: whether this stack is the one on screen is a
  // function call on the group, so an effect that only watched the snapshot would never re-run when
  // a tab became active — the newly shown stack would keep the previous tab's title.
  const isActiveStack = groupContext ? groupContext.isActiveStack(groupStackId || '') : true;
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (titleBaseline.current === null) titleBaseline.current = document.title;
    if (!isActiveStack) return;

    const top = stackSnapshot[stackSnapshot.length - 1];
    const wanted = top?.metadata?.title ?? titleBaseline.current;
    if (wanted && document.title !== wanted) document.title = wanted;
  }, [stackSnapshot, isActiveStack]);

  useUnifiedScrollRestoration(api, renders, stackSnapshot, groupContext, groupStackId, enableScrollRestoration);
  useSwipeBack(swipeContainerRef, api, swipeBackOptions);


  useEffect(() => {
    const handleTransitionEnd = (uid: string) => {
      setRenders(prev => prev.filter(r => r.entry.uid !== uid));
      memoryManager.delete(uid);
    };

    const old = renders.map((r) => r.entry.uid);
    const cur = stackSnapshot.map((s) => s.uid);

    const added = stackSnapshot.filter((s) => !old.includes(s.uid));
    const removed = renders.filter((r) => !cur.includes(r.entry.uid)).map((r) => r.entry.uid);

    /*
     * BACK BEFORE IT HAD GONE.
     *
     * A page's uid is its place in the stack, so popping a page and opening the same one again
     * inside the exit animation gives it back its old uid. It was never "added" — its render record
     * was still there, animating out — and the exit timer then removed the page the person had just
     * opened: on the stack, and not on the screen. Such a record comes back in, and the new timer
     * for its uid replaces the one that would have removed it.
     */
    const revived = renders
      .filter((r) => r.state === 'exit' && cur.includes(r.entry.uid))
      .map((r) => r.entry.uid);
    if (revived.length > 0) {
      setRenders((prev) => prev.map((r) =>
        revived.includes(r.entry.uid) ? { ...r, state: 'enter', createdAt: Date.now() } : r,
      ));
      revived.forEach((uid) => transitionManager.start(uid, transitionDuration, () => { }));
    }

    if (added.length === 0 && removed.length === 0) {
      if (stackSnapshot.length > 0 && renders.length > 0) {
        const topSnap = stackSnapshot[stackSnapshot.length - 1];
        const topRender = renders[renders.length - 1];
        if (topRender && topSnap.uid !== topRender.entry.uid) {
          const newRenders = renders.slice(0, -1)
            .concat([{ entry: topRender.entry, state: "exit", createdAt: Date.now() }, { entry: topSnap, state: "enter", createdAt: Date.now() }]);
          setRenders(newRenders);
          transitionManager.start(topRender.entry.uid, transitionDuration, () => { });
          transitionManager.start(topSnap.uid, transitionDuration, () => { });
        }
      }
      return;
    }

    if (added.length > 0) {
      // A browser-driven arrival is already on screen — the platform animated it. Mount it at rest
      // ("idle") rather than replaying the slide over the top of the browser's own animation.
      const reg = getRegistry().get(id);
      const browserDriven = reg?.browserDrivenChange === true;
      const arrivalState = browserDriven ? ("idle" as const) : ("enter" as const);

      const newRecords = added.map((a) => ({ entry: a, state: arrivalState, createdAt: Date.now() }));
      setRenders((prev) => prev.concat(newRecords));
      if (!browserDriven) {
        added.forEach(a => transitionManager.start(a.uid, transitionDuration, () => { }));
      }
      if (reg) reg.browserDrivenChange = false;
    }

    if (removed.length > 0) {
      setRenders((prev) => prev.map((r) => removed.includes(r.entry.uid) ? { ...r, state: "exit", createdAt: Date.now() } : r));
      removed.forEach(uid => transitionManager.start(uid, transitionDuration, () => handleTransitionEnd(uid)));
    }
  }, [stackSnapshot, transitionDuration, transitionManager, memoryManager]);

  function renderEntry(rec: RenderRecord, idx: number) {
    const topEntry = stackSnapshot[stackSnapshot.length - 1];
    const isTop = topEntry ? rec.entry.uid === topEntry.uid : false;
    const pageOrComp = mergedNavLink[rec.entry.key];

    // 🔥 CRITICAL: Always get the FRESH entry from current stack
    const currentEntry = stackSnapshot.find(s => s.uid === rec.entry.uid) || rec.entry;
    const currentParams = currentEntry.params ?? {};

    // 🔥 Check if params changed since last render
    const cached = memoryManager.get(rec.entry.uid);
    const cachedMeta = memoryManager.getMeta(rec.entry.uid);
    const hasParamChanges = cached && cachedMeta
      ? JSON.stringify(currentParams) !== JSON.stringify(cachedMeta.params)
      : false;

    let child: ReactNode = null;

    // 🔥 ONLY use cache if NO parameter changes
    if (cached && !hasParamChanges) {
      child = cached;
    } else {
      // 🔥 ALWAYS create fresh component when params changed or no cache
      if (!pageOrComp) {
        child = (
          <MissingRoute
            entry={currentEntry}
            isTop={isTop}
            api={api}
            config={missingRouteConfig}
          />
        );
      } else if (typeof pageOrComp === 'function') {
        if (currentEntry.metadata?.lazy) {
          child = <LazyRouteLoader lazyComponent={currentEntry.metadata.lazy} />;
        } else if (lazyComponents?.[currentEntry.key]) {
          child = <LazyRouteLoader lazyComponent={lazyComponents[currentEntry.key]} />;
        } else {
          const Component = pageOrComp as ComponentType<any>;
          // 🔥 ALWAYS use currentParams (fresh from stack)
          child = <Component {...currentParams} />;
        }
      }

      // 🔥 ONLY cache if no parameter changes
      if (child && !hasParamChanges) {
        memoryManager.set(rec.entry.uid, child);
      } else if (hasParamChanges) {
        // 🔥 Remove stale cache when params change
        memoryManager.delete(rec.entry.uid);
      }
    }

    const builtInRenderer: TransitionRenderer = ({ children, state: s, isTop: t, index }) => {
      const baseClass = "navstack-page";
      const uid = currentEntry.uid;

      if (transition === "slide" && index > 0) {
        return (
          <SlideTransitionRenderer state={s} isTop={t} uid={uid} baseClass={baseClass}>
            {children}
          </SlideTransitionRenderer>
        );
      }

      if (transition === "fade" && index > 0) {
        return (
          <FadeTransitionRenderer state={s} isTop={t} uid={uid} baseClass={baseClass}>
            {children}
          </FadeTransitionRenderer>
        );
      }

      return (
        <NavPageShell uid={uid} isTop={t}>
          {children}
        </NavPageShell>
      );
    };

    const renderer = renderTransition ?? builtInRenderer;
    return (
      <CurrentEntryContext.Provider value={currentEntry}>
      <CurrentPageContext.Provider value={currentEntry.uid}>
        {renderer({
          children: (
            <CurrentPageContext.Provider value={currentEntry.uid}>
              {child}
            </CurrentPageContext.Provider>
          ),
          state: rec.state,
          index: idx,
          isTop
        })}
      </CurrentPageContext.Provider>
      </CurrentEntryContext.Provider>
    );
  }

  if (!isInitialized) {
    return null;
  }

  return (
    <NavContext.Provider value={api}>
      <div
        ref={swipeContainerRef}
        className={`navstack-root ${className ?? ""}`}
        style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", ...style }}
      >
        {renders.map((r, idx) => (
          <React.Fragment key={r.entry.uid}>
            {renderEntry(r, idx)}
          </React.Fragment>
        ))}
        <OverlayHost api={api} stack={stackSnapshot} />
      </div>
    </NavContext.Provider>
  );
}

// Dev-only HMR cleanup. Guarded so it is inert in a bundled/published library
// (no bundler `module.hot` shim present) and never touches Node's `module`.
{
  const hotModule = (globalThis as { module?: { hot?: { dispose: (cb: () => void) => void } } }).module;
  if (hotModule?.hot) {
    hotModule.hot.dispose(() => {
      getRegistry().forEach((_, id) => {
        const api = createApiFor(id, {}, false, null, '', null, null);
        api.dispose();
      });
    });
  }
}
