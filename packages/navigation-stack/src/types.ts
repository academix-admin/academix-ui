import type { EnhancedLifecycleManager } from './core/managers';
// Shared type definitions for @academix-admin/navigation-stack.
import type { ComponentType, ReactNode, ReactElement } from 'react';

export type ScrollBroadcastEvent = {
  uid: string;
  pageKey: string;
  position: number;
  scrollPosition: number;
  scrollPercentage: number;
  container: HTMLElement | 'window';
  clientHeight: number;
  scrollHeight: number;
  timestamp: number;
};

export type ScrollListener = (event: ScrollBroadcastEvent) => void;

export type SwipeBackOptions = {
  edgeWidth?: number;
  threshold?: number;
  maxTranslate?: number | string;
  cancelDuration?: number;
  commitDuration?: number;
  disabled?: boolean;
  /**
   * Stand down where the platform already provides a back gesture. Defaults to `true`.
   *
   * iOS Safari's edge-swipe and Android's system back gesture occupy the same screen region this
   * hook binds, so running both means fighting for the same touch or popping twice. With real
   * history entries (see `historyPush`) the platform gesture already pops the stack correctly, so
   * the custom gesture is only needed where no native one exists — installed/standalone PWAs and
   * desktop. That is progressive enhancement rather than competition.
   *
   * Set `false` to always run the custom gesture (e.g. to keep one identical animation on every
   * platform).
   */
  respectNativeGesture?: boolean;
};

// ==================== Types ====================
export type NavParams = Record<string, any> | undefined;
export type LazyComponent = Promise<{ default: ComponentType<any> }>;
export type TransitionState = "enter" | "idle" | "exit" | "done";
export type ParsedStack = { code: string; params?: NavParams }[];
export type NavActionResult =
  | { ok: true }
  | { ok: false; reason: 'guard' | 'lock' | 'empty-stack' | 'parent-only' | 'redirect-loop' };

/** C2 — Where a redirect points: a route key, or a key with params. */
export type RedirectTarget = string | { key: string; params?: NavParams };

/**
 * C2 — go_router-style redirect resolver. Runs BEFORE guards on push/replace/
 * go (and deep links via pushLocation). Return a target to redirect, or
 * null/undefined to allow the navigation as-is. Redirect chains are resolved
 * with a hop limit (5); exceeding it fails with `{ ok:false, reason:'redirect-loop' }`.
 */
export type RedirectFn = (ctx: {
  action: 'push' | 'replace' | 'go';
  from?: StackEntry | undefined;
  to: { key: string; params?: NavParams };
  stackSnapshot: StackEntry[];
  /** Current location path (same codec as `?nav=`). */
  location: string;
}) => RedirectTarget | null | undefined | Promise<RedirectTarget | null | undefined>;

// ============ C1: Overlay entries (Flutter OverlayEntry-style) ============

/** Overlay content: a node, or a function returning one (re-run on update()). */
export type OverlayRender = ReactNode | (() => ReactNode);

/**
 * Z-band contract: stack entry `i` owns band `i*1000`; its overlays sit at
 * `i*1000 + offset (1..999)`. Stack-level overlays (no `abovePage`) sit above
 * all pages at `stack.length*1000 + offset`.
 */
export interface OverlayOptions {
  /** Stable id (auto-generated when omitted). */
  id?: string;
  /**
   * Bind the overlay above a page (route key or uid). Bound overlays are
   * visible while their page is the current top, and are auto-removed when the
   * page leaves the stack. Omit for a stack-level overlay above all pages.
   */
  abovePage?: string;
  /** Slot within the 1000-wide band (clamped to 1..999). Default 500. */
  offset?: number;
  /** Backdrop behind the content: true = default dim, string = CSS color. */
  barrier?: boolean | string;
  /** Clicking the barrier removes the overlay. Default false. */
  barrierDismiss?: boolean;
}

export interface OverlayHandle {
  id: string;
  remove: () => void;
  update: (render: OverlayRender) => void;
  /** Re-bind above another page (key/uid), or null for stack-level. */
  moveAbove: (pageKeyOrUid: string | null) => void;
  setOffset: (offset: number) => void;
}

export interface NavOverlayAPI {
  insert: (render: OverlayRender, opts?: OverlayOptions) => OverlayHandle;
  remove: (id: string) => void;
  clear: () => void;
}

/**
 * C3 — Location snapshot for a stack. `path` uses the same versioned dotted
 * codec as the `?nav=` query param (the stable deep-link contract), so a
 * location captured here can be fed back to `pushLocation`/`?nav=` later.
 */
export type NavLocation = {
  /** Versioned dotted nav path for this stack (same codec as `?nav=`). */
  path: string;
  /** Key of the current top entry (null when the stack is empty). */
  key: string | null;
  /** Params of the current top entry. */
  params?: NavParams;
  /** Full href with the `?nav=` param applied. Empty string during SSR. */
  href: string;
};

export type StackEntry = {
  // uid format: "groupId:stackId:pageUid" (composite key for scroll restoration)
  uid: string;
  key: string;
  params?: NavParams;
  metadata?: {
    title?: string;
    icon?: ReactNode;
    breadcrumb?: string;
    lazy?: () => LazyComponent;
  };
};

export type StackChangeListener = (stack: StackEntry[]) => void;
export type RenderRecord = {
  entry: StackEntry;
  state: TransitionState;
  createdAt: number;
};

export type MissingRouteConfig = {
  className?: string;
  containerClassName?: string;
  textClassName?: string;
  buttonClassName?: string;
  labels?: {
    missingRoute?: string;
    goBack?: string;
    goToRoot?: string;
  };
};

/**
 * Union of route keys for a given navLink, so `push` can reject typos at compile time.
 *
 *   const routes = { home: Home, detail: Detail } satisfies NavigationMap;
 *   const nav = useNav<RouteKeys<typeof routes>>();
 *   nav.push('detial');   // Error: not assignable to 'home' | 'detail'
 */
/**
 * WHAT THE UID RULE NEEDS TO KNOW ABOUT A GROUP — which is a value, not a live object.
 *
 * The rule is "an entry is named by its group, its stack, which page it is, and its position". It
 * used to be handed the whole `GroupNavigationContextType` — four callbacks, one of which it called
 * — so a rule that needs a string depended on a thing only a mounted React tree can produce.
 *
 * `null` and `{ id: null }` are DIFFERENT and both happen: no group at all, versus a group that has
 * not named itself yet. The first is `root:root`; the second is not. Collapsing them to a nullable
 * string would quietly rename every entry in an unnamed group.
 */
export type GroupRef = { id: string | null } | null;

export type RouteKeys<T extends NavigationMap> = Extract<keyof T, string>;

/**
 * `K` defaults to `string`, so every existing consumer type-checks unchanged and the safety is
 * opt-in. Supply the union (usually via RouteKeys) to have route names validated.
 */
export type NavStackAPI<K extends string = string> = {
  id: string;
  push: (rawKey: K, params?: NavParams, metadata?: StackEntry['metadata']) => Promise<boolean | NavActionResult>;
  replace: (rawKey: K, params?: NavParams, metadata?: StackEntry['metadata']) => Promise<boolean | NavActionResult>;
  pop: () => Promise<boolean | NavActionResult>;
  popUntil: (predicate: (entry: StackEntry, idx: number, stack: StackEntry[]) => boolean) => Promise<boolean | NavActionResult>;
  popToRoot: () => Promise<boolean | NavActionResult>;
  pushAndPopUntil: (rawKey: K, predicate: (entry: StackEntry, idx: number, stack: StackEntry[]) => boolean, params?: NavParams, metadata?: StackEntry['metadata']) => Promise<boolean | NavActionResult>;
  pushAndReplace: (rawKey: K, params?: NavParams, metadata?: StackEntry['metadata']) => Promise<boolean | NavActionResult>;
  peek: () => StackEntry | undefined;
  go: (rawKey: K, params?: NavParams, metadata?: StackEntry['metadata']) => Promise<boolean | NavActionResult>;
  replaceParam: (params: NavParams, merge?: boolean) => Promise<boolean | NavActionResult>;
  /**
   * Internal: fire lifecycle hooks for a browser-driven (popstate) stack change. Called by the
   * popstate handler, which assigns the stack directly and so bypasses the normal emit path.
   */
  _notifyExternalStackChange: (previousStack: StackEntry[]) => void;

  // ============ C3: Location & deep links ============

  /** Snapshot of this stack's location (path/key/params/href). */
  getLocation: () => NavLocation;

  /**
   * Push a location produced by `getLocation().path`, a full href containing a
   * `?nav=` param, or a bare dotted nav path. Rebuilds intermediate entries by
   * pushing each segment in order. Resolves with the last push's result.
   */
  pushLocation: (location: string) => Promise<boolean | NavActionResult>;

  // ============ The page's name ============

  /**
   * NAME THIS PAGE. Sets the browser's title while the page is on top, and puts the name on the
   * history entry so the back/forward list reads like the app rather than like one URL repeated.
   *
   * ```tsx
   * const nav = useNav();
   * nav.title(product ? `${product.name} · Stock` : 'Stock');
   * ```
   *
   * Called through `useNav()`, it names the page that called it — including a page that is not on
   * top, so the right name comes back when the stack pops to it. Called on a bare api (outside a
   * page) it names whatever is on top.
   *
   * Only the ACTIVE stack writes the document title. In a group every tab is mounted at once, so
   * five stacks each setting it would be five writers of one string, and the winner would be
   * whichever rendered last.
   *
   * Safe to call on every render: setting the same name twice does nothing.
   */
  title: (next: string, uid?: string) => void;

  // ============ C2: Redirects ============

  /** Register a redirect resolver (runs before guards). Returns an unsubscribe. */
  addRedirect: (fn: RedirectFn) => () => void;

  // ============ C1: Overlays ============

  /** Overlay entries for this stack (see OverlayOptions for the z-band contract). */
  overlay: NavOverlayAPI;

  provideObject: <T>(
    key: string,
    getter: () => T,
    options?: ObjectOptions
  ) => () => void;

  getObject: <T>(
    key: string,
    options?: ObjectOptions
  ) => T | undefined;

  hasObject: (
    key: string,
    options?: ObjectOptions
  ) => boolean;

  removeObject: (key: string) => void;
  clearObjects: () => void;
  listObjects: () => string[];

  // Subscribe to object provision events
  onObjectProvision: <T>(
    key: string,
    callback: (value: T) => void,
    options?: ObjectOptions
  ) => () => void;

  // Subscribe to getter registration - called when a new getter is registered
  onGetterRegistered?: (
    key: string,
    callback: () => void,
    options?: ObjectOptions
  ) => () => void;

  // ============ Optional Request/Response Pattern ============

  provideRequestHandler?: <TRequest = any, TResponse = any>(
    key: string,
    handler: (request: TRequest) => TResponse | Promise<TResponse>,
    options?: ObjectOptions
  ) => () => void;

  sendRequest?: <TRequest = any, TResponse = any>(
    key: string,
    request: TRequest,
    options?: ObjectOptions
  ) => Promise<TResponse>;

  onRequestHandlerRegistered?: (
    key: string,
    callback: () => void,
    options?: ObjectOptions
  ) => () => void;

  pushWith: (
    rawKey: string,
    params?: NavParams,
    options?: {
      requireObjects?: string[];
      provideObjects?: Record<string, () => any>;
      metadata?: StackEntry['metadata'];
    }
  ) => Promise<boolean | NavActionResult>;

  replaceWith: (
    rawKey: string,
    params?: NavParams,
    options?: {
      requireObjects?: string[];
      provideObjects?: Record<string, () => any>;
      metadata?: StackEntry['metadata'];
    }
  ) => Promise<boolean | NavActionResult>;

  goWith: (
    rawKey: string,
    params?: NavParams,
    options?: {
      requireObjects?: string[];
      provideObjects?: Record<string, () => any>;
      metadata?: StackEntry['metadata'];
    }
  ) => Promise<boolean | NavActionResult>;

  getStack: () => StackEntry[];
  length: () => number;
  subscribe: (fn: StackChangeListener) => () => void;
  registerGuard: (guard: GuardFn) => () => void;
  registerMiddleware: (middleware: MiddlewareFn) => () => void;
  dispose: () => void;
  clearAllPersistedStacks: () => void;
  syncWithBrowserHistory: (enabled: boolean) => void;
  isTop: (uid?: string) => boolean;
  getFullPath: () => string;
  getNavLink: () => NavigationMap;
  isActiveStack: () => boolean;
  isInGroup: () => boolean;
  getGroupId: () => string | null;
  /** Switch to a tab; `section` then scrolls that page to a part marked with `useNavSection`. */
  goToGroupId(groupId: string, options?: { section?: string }): Promise<NavStackAPI>;
  addOnCreate: (handler: LifecycleHandler) => () => void;
  addOnDispose: (handler: LifecycleHandler) => () => void;
  addOnPause: (handler: LifecycleHandler) => () => void;
  addOnResume: (handler: LifecycleHandler) => () => void;
  addOnEnter: (handler: LifecycleHandler) => () => void;
  addOnExit: (handler: LifecycleHandler) => () => void;
  addOnBeforePush: (handler: AsyncLifecycleHandler) => () => void;
  addOnAfterPush: (handler: LifecycleHandler) => () => void;
  addOnBeforePop: (handler: AsyncLifecycleHandler) => () => void;
  addOnAfterPop: (handler: LifecycleHandler) => () => void;
  addOnBeforeReplace: (handler: AsyncLifecycleHandler) => () => void;
  addOnAfterReplace: (handler: LifecycleHandler) => () => void;
  clearAllLifecycleHandlers: (hook?: LifecycleHook) => void;
  getLifecycleHandlers: (hook: LifecycleHook) => LifecycleHandler[];
  _getLifecycleManager: () => EnhancedLifecycleManager;
};

export type NavigationMap = Record<string, ComponentType<any> | (() => LazyComponent)>;
export type BuiltinTransition = "fade" | "slide" | "none";
export type TransitionRenderer = (props: {
  children: ReactNode;
  state: TransitionState;
  index: number;
  isTop: boolean;
  style?: React.CSSProperties;
}) => ReactNode;

export type GuardFn = (action: {
  type: "push" | "replace" | 'replaceParam' | "pop" | "popUntil" | "popToRoot";
  from?: StackEntry | undefined;
  to?: StackEntry | undefined;
  stackSnapshot: StackEntry[];
}) => boolean | Promise<boolean>;

export type MiddlewareFn = (action: {
  type: "push" | "replace" | 'replaceParam' | "pop" | "popUntil" | "popToRoot" | "init";
  from?: StackEntry | undefined;
  to?: StackEntry | undefined;
  stackSnapshot: StackEntry[];
}) => void;

export type LifecycleHook =
  | 'onCreate'
  | 'onDispose'
  | 'onPause'
  | 'onResume'
  | 'onEnter'
  | 'onExit'
  | 'onBeforePush'
  | 'onAfterPush'
  | 'onBeforePop'
  | 'onAfterPop'
  | 'onBeforeReplace'
  | 'onAfterReplace';

export type LifecycleHandler = (context: {
  stack: StackEntry[];
  current?: StackEntry;
  previous?: StackEntry;
  action?: {
    type: 'push' | 'pop' | 'replace' | 'replaceParam' | 'popUntil' | 'popToRoot';
    target?: StackEntry;
  };
}) => void | Promise<void>;

export type AsyncLifecycleHandler = (context: {
  stack: StackEntry[];
  current?: StackEntry;
  previous?: StackEntry;
  action?: {
    type: 'push' | 'pop' | 'replace' | 'replaceParam' | 'popUntil' | 'popToRoot';
    target?: StackEntry;
  };
}) => Promise<void> | void;

export type ObjectKey = string | string[];

export type ObjectOptions = {
  scope?: string;
  global?: boolean;
};

