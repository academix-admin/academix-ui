import type { GuardFn, MiddlewareFn, NavActionResult, NavParams, NavStackAPI, NavigationMap, ObjectOptions, RedirectFn, RedirectTarget, StackChangeListener, StackEntry } from '../types';
import { requestNavSection } from '../scroll/sections';
import { DEFAULT_MAX_STACK_SIZE } from '../constants';
import { EnhancedLifecycleManager, PageMemoryManager, TransitionManager } from './managers';
import { _currentPageUidByStack, toGroupRef } from './contexts';
import type { GroupNavigationContextType } from './contexts';
import { getRegistry } from './registry';
import { buildUrlPath, generateCompositeUid, parseRawKey, storageKeyFor, updateNavQueryParamForStack, decodeStackPath, parseUrlPathIntoStacks, parseCombinedNavParam, buildCombinedNavParam, consumeHistoryEntries, stepBackOneAdoptedEntry, reconcileLedgerToDepth, resetPushDepth, getPushDepth, recordEntryDepth, takeEntriesAboveDepth } from './persistence';
import { ownMoveSettled } from './history-moves';
import { recordNavEvent } from '../devtools';
import { globalObjectRegistry } from '../di/object-registry';
import { getOverlayStore, notifyOverlays, disposeOverlays, clampOffset, type OverlayEntryRec } from '../overlay/registry';
import type { OverlayRender, OverlayOptions, OverlayHandle } from '../types';
// createApiFor — the per-stack navigation API factory.
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, Suspense, lazy } from 'react';
import type { ComponentType, ReactNode, ReactElement } from 'react';

export function createApiFor(id: string, navLink: NavigationMap, syncHistory: boolean, parentApi: NavStackAPI | null, currentPath: string, groupContext: GroupNavigationContextType | null = null, groupStackId: string | null, historyPush: boolean = true): NavStackAPI {
  const globalRegistry = getRegistry();
  const transitionManager = new TransitionManager();
  const memoryManager = new PageMemoryManager();
  const lifecycleManager = new EnhancedLifecycleManager(id);

  let safeRegEntry = globalRegistry.get(id);
  if (!safeRegEntry) {
    safeRegEntry = {
      stack: [],
      listeners: new Set(),
      guards: new Set(),
      middlewares: new Set(),
      redirects: new Set(),
      maxStackSize: DEFAULT_MAX_STACK_SIZE,
      historySyncEnabled: false,
      historySyncProp: syncHistory,
      snapshotBuffer: [],
      parentId: parentApi?.id || null,
      childIds: new Set(),
      navLink,
      lifecycleHandlers: new Map(),
      currentState: 'active',
      lastActiveEntry: undefined,
    };
    globalRegistry.set(id, safeRegEntry);

    if (parentApi) {
      const parentReg = globalRegistry.get(parentApi.id);
      if (parentReg) {
        parentReg.childIds.add(id);
      }
    }
  } else {
    safeRegEntry.navLink = navLink;
    safeRegEntry.parentId = parentApi?.id || null;
  }
  safeRegEntry.historySyncProp = syncHistory;
  const regEntry = safeRegEntry;


  function emit(previousStack?: StackEntry[], action?: { type: string; target?: StackEntry }) {
    const stackCopy = regEntry!.stack.slice();
    const regEntryCurrentPath = regEntry.currentPath || (typeof window !== 'undefined' ? window.location.pathname : '');

    const previous = previousStack ? previousStack[previousStack.length - 1] : undefined;
    const current = stackCopy[stackCopy.length - 1];

    if (!previousStack) {
      if (current) {
        lifecycleManager.trigger('onEnter', {
          stack: stackCopy,
          current,
          previous: undefined,
          action
        });
      }
    } else {
      const previousTop = previousStack[previousStack.length - 1];
      const currentTop = stackCopy[stackCopy.length - 1];

      const isDifferentPage = !previousTop || !currentTop || previousTop.uid !== currentTop.uid;

      if (isDifferentPage) {
        if (previousTop) {
          lifecycleManager.trigger('onExit', {
            stack: stackCopy,
            current: currentTop,
            previous: previousTop,
            action
          });
        }

        if (currentTop) {
          lifecycleManager.trigger('onEnter', {
            stack: stackCopy,
            current: currentTop,
            previous: previousTop,
            action
          });
        }
      }
    }

    // Update registry state
    regEntry.lastActiveEntry = current;

    if ((syncHistory || regEntry.historySyncEnabled) && regEntryCurrentPath) {
      if (typeof window !== 'undefined' && window.location.pathname !== regEntryCurrentPath) {
        console.warn(`NavigationStack ${id}: Path changed from ${regEntryCurrentPath} to ${window.location.pathname}, disabling URL updates`);
        regEntry.listeners.forEach((l: StackChangeListener) => {
          try { l(stackCopy); } catch (e) { console.warn(e); }
        });
        return;
      }
    }

    if (syncHistory || regEntry.historySyncEnabled) {
      // Direction comes from the action FAMILY; the count comes from the entry ledger.
      //
      // Depth delta alone gets both wrong at the edges. A pushAndPopUntil that adds one page and
      // pops three has a positive delta and would hand entries back, even though the user moved
      // FORWARD — Back would then overshoot. And a navigation that grows several levels at once
      // (deep link, `go`) creates one entry but changes N levels, so consuming by delta gives back
      // more than we own and desynchronises history from the stack.
      //
      // Family answers "which way did the user move"; the ledger answers "how many entries is that
      // worth". One user action always costs exactly one Back press, however many levels moved.
      const actionType = action?.type;
      const isPopFamily =
        actionType === 'pop' || actionType === 'popUntil' || actionType === 'popToRoot';
      const isReplaceFamily = actionType === 'replace' || actionType === 'replaceParam';
      const grew = stackCopy.length > (previousStack?.length ?? stackCopy.length);

      let mode: 'push' | 'replace' = 'replace';
      let consumed = 0;
      if (historyPush && !regEntry.popstateInFlight) {
        if (isPopFamily) {
          // Stack is already mutated; give back exactly the entries recorded above the new depth.
          // The resulting popstate re-derives an identical stack, so its rebuild is a no-op.
          consumed = consumeHistoryEntries(
            id,
            takeEntriesAboveDepth(id, stackCopy.length),
            stackCopy.length,
          );
          /*
           * Nothing in the ledger, but the browser still has the entry: a reload, mid-stack.
           *
           * Without this the URL write below replaced the entry we are standing on — the one the
           * user had just arrived at — so the browser's Forward led nowhere and the entries behind
           * described a stack that no longer matched. Adopting it steps back through the browser,
           * exactly as a pop before the reload would have.
           */
          if (consumed === 0) consumed = stepBackOneAdoptedEntry(id, stackCopy.length);
        } else if (!isReplaceFamily && (grew || actionType === 'pushAndPopUntil' || actionType === 'pushAndReplace')) {
          mode = 'push';
        }
      }

      // Do NOT write the URL when we just handed entries back.
      //
      // history.go(-n) is asynchronous: it queues the move and returns immediately. A replaceState
      // here therefore lands on the entry we are LEAVING, overwriting that deeper entry's URL with
      // the new shallower path before the browser has moved. The corruption is invisible going
      // back — the target entry is still correct — but it silently rewrites history ahead of us, so
      // Forward later restores the wrong state.
      //
      // The browser restores the target entry's own URL when it completes the move, so there is
      // nothing for us to write.
      if (consumed === 0) {
        try {
          const localPath = buildUrlPath([{ navLink, stack: stackCopy }]);
          updateNavQueryParamForStack(id, localPath, groupContext, groupStackId, mode, stackCopy.length);
        } catch (e) {
          try {
            const fallback = buildUrlPath([{ navLink, stack: stackCopy }]);
            updateNavQueryParamForStack(id, fallback, groupContext, groupStackId, mode, stackCopy.length);
          } catch { }
        }
      }
    }

    // Devtools trace. Guarded internally by devtoolsEnabled(), so this is one boolean check in
    // production. Recorded AFTER the URL write so the captured url matches the resulting state.
    recordNavEvent({
      stackId: id,
      kind: action?.type ?? 'unknown',
      from: previousStack?.length ?? stackCopy.length,
      to: stackCopy.length,
      topKey: stackCopy.length ? stackCopy[stackCopy.length - 1].key : null,
      pushDepth: getPushDepth(id),
    });

    regEntry.listeners.forEach((l: StackChangeListener) => {
      try { l(stackCopy); } catch (e) { console.warn(e); }
    });
  }

  function runMiddlewares(action: Parameters<MiddlewareFn>[0]) {
    regEntry.middlewares.forEach((m: MiddlewareFn) => {
      try { m(action); } catch (e) { console.warn("Nav middleware threw:", e); }
    });
  }

  async function runGuards(action: Parameters<GuardFn>[0]): Promise<boolean> {
    const guards = Array.from(regEntry.guards) as GuardFn[];
    for (const g of guards) {
      try {
        const res = await Promise.resolve(g(action));
        if (!res) return false;
      } catch (e) {
        console.warn("Nav guard threw:", e);
        return false;
      }
    }
    return true;
  }

  // ============ Improved Lock Mechanism (Race Condition Prevention) ============
  let actionLock = false;
  let pendingOperations = 0;

  async function withLock<T>(fn: () => Promise<T>): Promise<T | NavActionResult> {
    if (actionLock) {
      return { ok: false, reason: 'lock' } as unknown as T;
    }

    actionLock = true;
    pendingOperations++;

    /*
     * NOT WHILE A POP OF OURS IS STILL ARRIVING.
     *
     * A pop changes the stack at once and hands its history entries back with `history.go`, which
     * the browser delivers a moment later. A push made in that moment wrote its entry first, and
     * then the late move carried the browser back past it — the page opened and was gone, the stack
     * "restored" to before it. Seen in the shop as a receipt that flashed and vanished after a sale.
     * Apps had to learn to wait for the popstate themselves; now the library does.
     *
     * Bounded: a move the browser never delivers releases this after a second.
     */
    if (syncHistory || regEntry.historySyncEnabled) {
      try { await ownMoveSettled(); } catch { /* never worth refusing a navigation over */ }
    }

    /*
     * A NAVIGATION WE ARE MAKING is never one the platform already animated.
     *
     * `browserDrivenChange` says "the arrival being reconciled is already on screen — iOS's
     * edge-swipe or Android's Back drew it — so mount it at rest instead of sliding it in over the
     * platform's own animation". The reconciler consumes it when it adds an entry, but a popstate
     * that adds nothing (arriving back on a page still being rendered out) leaves it set, and the
     * flag is per-stack and long-lived. The next page the app itself pushed then mounted at rest:
     * no slide, for no reason anybody could reproduce.
     *
     * Every programmatic navigation comes through here, and a popstate does not — it writes the
     * snapshot directly and calls `_notifyExternalStackChange`. So this clears what is stale
     * without ever clearing what is true.
     */
    regEntry.browserDrivenChange = false;

    try {
      const result = await fn();
      return result;
    } catch (err) {
      console.error('[NavStack] Operation failed:', err);
      throw err;
    } finally {
      pendingOperations--;
      actionLock = false;
    }
  }

  /**
   * Wait for all pending navigation operations to complete
   * Useful for ensuring state stability before cleanup
   */
  function awaitPendingOperations(timeoutMs: number = 5000): Promise<void> {
    return new Promise((resolve) => {
      if (pendingOperations === 0) {
        resolve();
        return;
      }

      const startTime = Date.now();
      const checkInterval = setInterval(() => {
        if (pendingOperations === 0) {
          clearInterval(checkInterval);
          resolve();
          return;
        }

        if (Date.now() - startTime > timeoutMs) {
          clearInterval(checkInterval);
          console.warn('[NavStack] Timeout waiting for pending operations', { pendingOperations });
          resolve();
        }
      }, 50);
    });
  }

  // ============ C2: Redirect resolution (runs before guards) ============
  const REDIRECT_LIMIT = 5;
  async function resolveRedirects(
    actionType: 'push' | 'replace' | 'go',
    key: string,
    params: NavParams
  ): Promise<{ ok: true; key: string; params: NavParams } | { ok: false; reason: 'redirect-loop' }> {
    let currentKey = key;
    let currentParams = params;

    for (let hop = 0; hop <= REDIRECT_LIMIT; hop++) {
      const redirects = Array.from(regEntry.redirects ?? []) as RedirectFn[];
      let target: RedirectTarget | null | undefined = null;

      for (const r of redirects) {
        try {
          const res = await r({
            action: actionType,
            from: regEntry.stack[regEntry.stack.length - 1],
            to: { key: currentKey, params: currentParams },
            stackSnapshot: regEntry.stack.slice(),
            location: buildUrlPath([{ navLink, stack: regEntry.stack }]),
          });
          if (res != null) { target = res; break; }
        } catch (e) {
          console.warn('Nav redirect threw:', e);
        }
      }

      if (target == null) return { ok: true, key: currentKey, params: currentParams };
      if (hop === REDIRECT_LIMIT) break;

      if (typeof target === 'string') {
        const parsed = parseRawKey(target, undefined);
        currentKey = parsed.key;
        currentParams = parsed.params;
      } else {
        currentKey = target.key;
        currentParams = target.params;
      }
    }

    console.warn(`[NavStack:${id}] redirect loop detected (limit ${REDIRECT_LIMIT}) — navigation cancelled.`);
    return { ok: false, reason: 'redirect-loop' };
  }

  const api: NavStackAPI = {
    id,
    async push(rawKey, params, metadata) {
      return withLock<boolean | NavActionResult>(async () => {
        const { key, params: p } = parseRawKey(rawKey, params);

        const newEntry: StackEntry = {
          // The place it is about to take, so a rebuild of this stack names it the same way.
          uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, p, regEntry.stack.length),
          key,
          params: p,
          metadata
        };

        const previousStack = regEntry.stack.slice();

        // Before push lifecycle
        await lifecycleManager.trigger('onBeforePush', {
          stack: regEntry.stack.slice(),
          current: regEntry.stack[regEntry.stack.length - 1],
          previous: undefined,
          action: { type: 'push', target: newEntry }
        });

        const action = {
          type: "push" as const,
          from: regEntry.stack[regEntry.stack.length - 1],
          to: newEntry,
          stackSnapshot: regEntry.stack.slice()
        };
        const ok = await runGuards(action);
        if (!ok) return false;
        if (regEntry.maxStackSize && regEntry.stack.length >= regEntry.maxStackSize) {
          regEntry.stack.splice(0, regEntry.stack.length - regEntry.maxStackSize + 1);
        }
        regEntry.stack.push(newEntry);
        runMiddlewares(action);
        emit(previousStack, { type: 'push', target: newEntry });

        // After push lifecycle
        lifecycleManager.trigger('onAfterPush', {
          stack: regEntry.stack.slice(),
          current: newEntry,
          previous: action.from,
          action: { type: 'push', target: newEntry }
        });

        return true;
      });
    },

    async replace(rawKey, params, metadata) {
      return withLock<boolean | NavActionResult>(async () => {
        const { key, params: p } = parseRawKey(rawKey, params);
        const at = Math.max(0, regEntry.stack.length - 1);
        const newEntry: StackEntry = { uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, p, at), key, params: p, metadata };
        const previousEntry = regEntry.stack[regEntry.stack.length - 1];

        // Before replace lifecycle
        await lifecycleManager.trigger('onBeforeReplace', {
          stack: regEntry.stack.slice(),
          current: previousEntry,
          previous: undefined,
          action: { type: 'replace', target: newEntry }
        });

        const action = {
          type: "replace" as const,
          from: previousEntry,
          to: newEntry,
          stackSnapshot: regEntry.stack.slice()
        };

        const ok = await runGuards(action);
        if (!ok) return false;

        const previousStack = regEntry.stack.slice();
        if (regEntry.stack.length === 0) {
          regEntry.stack.push(newEntry);
        } else {
          regEntry.stack[regEntry.stack.length - 1] = newEntry;
        }

        runMiddlewares(action);
        emit(previousStack, { type: 'replace', target: newEntry });

        // After replace lifecycle
        lifecycleManager.trigger('onAfterReplace', {
          stack: regEntry.stack.slice(),
          current: newEntry,
          previous: previousEntry,
          action: { type: 'replace', target: newEntry }
        });

        return true;
      });
    },

    async pop() {
      return withLock<boolean | NavActionResult>(async () => {
        if (regEntry.stack.length === 0) {
          if (regEntry.parentId) return false;
          return false;
        }
        /*
         * A TAB KEEPS ITS FIRST PAGE.
         *
         * Outside a group, popping the last page is how a stack says "I am done" — the parent or
         * `onExitStack` takes over. A tab has nothing to hand over to: the group deliberately does
         * not, so the tab was left EMPTY, drawing nothing until a reload. The shop saw "Money just
         * went blank" — a second tap on Back while the first page was still sliding out is enough.
         */
        if (groupContext && regEntry.stack.length <= 1) return false;
        const top = regEntry.stack[regEntry.stack.length - 1];
        const pageBelow = regEntry.stack[regEntry.stack.length - 2];

        await lifecycleManager.trigger('onBeforePop', {
          stack: regEntry.stack.slice(),
          current: top,
          previous: pageBelow,
          action: { type: 'pop', target: top }
        });

        const action = {
          type: "pop" as const,
          from: top,
          to: pageBelow,
          stackSnapshot: regEntry.stack.slice()
        };
        const ok = await runGuards(action);
        if (!ok) return false;

        const previousStack = regEntry.stack.slice();

        regEntry.stack.pop();
        runMiddlewares(action);
        emit(previousStack, { type: 'pop', target: top });
        
        // After pop lifecycle
        lifecycleManager.trigger('onAfterPop', {
          stack: regEntry.stack.slice(),
          current: regEntry.stack[regEntry.stack.length - 1],
          previous: top,
          action: { type: 'pop', target: top }
        });
        
        // Trigger onResume for the page we're returning to
        if (pageBelow) {
          lifecycleManager.trigger('onResume', {
            stack: regEntry.stack.slice(),
            current: pageBelow,
            previous: top,
            action: { type: 'pop', target: top }
          });
        }
        
        return true;
      });
    },

    async popUntil(predicate) {
      return withLock<boolean | NavActionResult>(async () => {
        if (regEntry.stack.length === 0) {
          if (regEntry.parentId) return false;
          return false;
        }

        const previousStack = regEntry.stack.slice();
        let i = regEntry.stack.length - 1;
        while (i >= 0 && !predicate(regEntry.stack[i], i, regEntry.stack)) i--;
        // Nothing matched: a tab still keeps its first page (see pop).
        if (i < 0 && groupContext) i = 0;

        if (i < regEntry.stack.length - 1) {
          const poppedEntries = regEntry.stack.slice(i + 1);
          const targetEntry = regEntry.stack[i];

          // Before popUntil lifecycle for each popped entry
          for (const poppedEntry of poppedEntries) {
            await lifecycleManager.trigger('onBeforePop', {
              stack: previousStack,
              current: poppedEntry,
              previous: targetEntry,
              action: { type: 'popUntil', target: poppedEntry }
            });
          }

          const action = {
            type: "popUntil" as const,
            stackSnapshot: previousStack
          };

          const ok = await runGuards(action);
          if (!ok) return false;

          regEntry.stack.splice(i + 1);

          runMiddlewares(action);
          emit(previousStack, { type: 'popUntil', target: targetEntry });

          // After popUntil lifecycle
          lifecycleManager.trigger('onAfterPop', {
            stack: regEntry.stack.slice(),
            current: targetEntry,
            previous: poppedEntries[poppedEntries.length - 1],
            action: { type: 'popUntil', target: targetEntry }
          });

          // Trigger onExit for each popped entry
          poppedEntries.forEach((poppedEntry: StackEntry) => {
            lifecycleManager.trigger('onExit', {
              stack: regEntry.stack.slice(),
              current: targetEntry,
              previous: poppedEntry,
              action: { type: 'popUntil', target: poppedEntry }
            });
          });

          // The page we landed on has come back into view, as after a plain pop.
          lifecycleManager.trigger('onResume', {
            stack: regEntry.stack.slice(),
            current: targetEntry,
            previous: poppedEntries[poppedEntries.length - 1],
            action: { type: 'popUntil', target: targetEntry }
          });

          return true;
        }
        return false;
      });
    },

    async popToRoot() {
      return withLock<boolean | NavActionResult>(async () => {
        const action = {
          type: "popToRoot" as const,
          stackSnapshot: regEntry.stack.slice()
        };

        if (regEntry.parentId) return false;

        if (regEntry.stack.length <= 1) return false;

        const previousStack = regEntry.stack.slice();
        const poppedEntries = regEntry.stack.slice(1);
        const targetEntry = regEntry.stack[0];

        // Before popToRoot lifecycle for each popped entry
        for (const poppedEntry of poppedEntries) {
          await lifecycleManager.trigger('onBeforePop', {
            stack: previousStack,
            current: poppedEntry,
            previous: targetEntry,
            action: { type: 'popToRoot', target: poppedEntry }
          });
        }

        const ok = await runGuards(action);
        if (!ok) return false;

        regEntry.stack.splice(1);

        runMiddlewares(action);
        emit(previousStack, { type: 'popToRoot', target: targetEntry });

        // After popToRoot lifecycle
        lifecycleManager.trigger('onAfterPop', {
          stack: regEntry.stack.slice(),
          current: targetEntry,
          previous: poppedEntries[poppedEntries.length - 1],
          action: { type: 'popToRoot', target: targetEntry }
        });

        // Trigger onExit for each popped entry
        poppedEntries.forEach((poppedEntry: StackEntry) => {
          lifecycleManager.trigger('onExit', {
            stack: regEntry.stack.slice(),
            current: targetEntry,
            previous: poppedEntry,
            action: { type: 'popToRoot', target: poppedEntry }
          });
        });

        // The page we landed on has come back into view, as after a plain pop.
        lifecycleManager.trigger('onResume', {
          stack: regEntry.stack.slice(),
          current: targetEntry,
          previous: poppedEntries[poppedEntries.length - 1],
          action: { type: 'popToRoot', target: targetEntry }
        });

        return true;
      });
    },

    async pushAndPopUntil(rawKey, predicate, params, metadata) {
      return withLock<boolean | NavActionResult>(async () => {
        const { key, params: p } = parseRawKey(rawKey, params);
        const newEntry: StackEntry = { uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, p, regEntry.stack.length), key, params: p, metadata };

        const previousStack = regEntry.stack.slice();
        const lastTop = regEntry.stack[regEntry.stack.length - 1];

        // Before push lifecycle
        await lifecycleManager.trigger('onBeforePush', {
          stack: previousStack,
          current: lastTop,
          previous: undefined,
          action: { type: 'pushAndPopUntil', target: newEntry }
        });

        const action = {
          type: "push" as const,
          from: lastTop,
          to: newEntry,
          stackSnapshot: previousStack
        };

        const ok = await runGuards(action);
        if (!ok) return false;

        regEntry.stack.push(newEntry);

        // Pop below the predicate before emitting - single final state
        let i = regEntry.stack.length - 2; // start below newEntry
        const poppedEntries: StackEntry[] = [];

        while (i >= 0 && !predicate(regEntry.stack[i], i, regEntry.stack)) {
          poppedEntries.push(regEntry.stack[i]);
          regEntry.stack.splice(i, 1);
          i--;
        }

        runMiddlewares(action);
        emit(previousStack, { type: 'pushAndPopUntil', target: newEntry });

        // After push lifecycle
        lifecycleManager.trigger('onAfterPush', {
          stack: regEntry.stack.slice(),
          current: newEntry,
          previous: lastTop,
          action: { type: 'pushAndPopUntil', target: newEntry }
        });

        // Trigger onExit for popped entries
        for (const poppedEntry of poppedEntries) {
          lifecycleManager.trigger('onExit', {
            stack: regEntry.stack.slice(),
            current: newEntry,
            previous: poppedEntry,
            action: { type: 'pushAndPopUntil', target: poppedEntry }
          });
        }

        return true;
      });
    },

    async pushAndReplace(rawKey, params, metadata) {
      return withLock<boolean | NavActionResult>(async () => {
        const { key, params: p } = parseRawKey(rawKey, params);
        const at = Math.max(0, regEntry.stack.length - 1);
        const newEntry: StackEntry = { uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, p, at), key, params: p, metadata };
        const previousEntry = regEntry.stack[regEntry.stack.length - 1];

        // Before replace lifecycle
        await lifecycleManager.trigger('onBeforeReplace', {
          stack: regEntry.stack.slice(),
          current: previousEntry,
          previous: undefined,
          action: { type: 'pushAndReplace', target: newEntry }
        });

        const action = {
          type: "replace" as const,
          from: previousEntry,
          to: newEntry,
          stackSnapshot: regEntry.stack.slice()
        };

        const ok = await runGuards(action);
        if (!ok) return false;

        const previousStack = regEntry.stack.slice();
        if (regEntry.stack.length > 0) regEntry.stack.pop();
        regEntry.stack.push(newEntry);

        runMiddlewares(action);
        emit(previousStack, { type: 'pushAndReplace', target: newEntry });

        // After replace lifecycle
        lifecycleManager.trigger('onAfterReplace', {
          stack: regEntry.stack.slice(),
          current: newEntry,
          previous: previousEntry,
          action: { type: 'pushAndReplace', target: newEntry }
        });

        return true;
      });
    },

    async go(rawKey, params, metadata) {
      return withLock<boolean | NavActionResult>(async () => {
        const { key, params: p } = parseRawKey(rawKey, params);
        const at = Math.max(0, regEntry.stack.length - 1);
        const newEntry: StackEntry = { uid: generateCompositeUid(toGroupRef(groupContext), groupStackId, key, p, at), key, params: p, metadata };
        const previousEntry = regEntry.stack[regEntry.stack.length - 1];

        // Before replace lifecycle (go is essentially a replace)
        await lifecycleManager.trigger('onBeforeReplace', {
          stack: regEntry.stack.slice(),
          current: previousEntry,
          previous: undefined,
          action: { type: 'go', target: newEntry }
        });

        const action = {
          type: "replace" as const,
          from: previousEntry,
          to: newEntry,
          stackSnapshot: regEntry.stack.slice(),
        };

        const ok = await runGuards(action);
        if (!ok) return false;

        const previousStack = regEntry.stack.slice();
        const len = regEntry.stack.length;
        regEntry.stack.push(newEntry);
        regEntry.stack.splice(0, len);

        runMiddlewares(action);
        emit(previousStack, { type: 'go', target: newEntry });

        // After replace lifecycle
        lifecycleManager.trigger('onAfterReplace', {
          stack: regEntry.stack.slice(),
          current: newEntry,
          previous: previousEntry,
          action: { type: 'go', target: newEntry }
        });

        return true;
      });
    },

    /*
     * NAME A PAGE. Not a navigation: no lock, no guards, no history entry, no lifecycle.
     *
     * Naming the page you are on is not a thing that can be refused or undone, and routing it
     * through the action lock would mean a title set during a push silently losing to the push.
     * It replaces the entry rather than mutating it, so the uid is untouched — the renderer keys on
     * uid, so nothing remounts and no transition is triggered by a page getting a name.
     *
     * SAFE TO CALL WHILE RENDERING, which is where it is called from — a page names itself as it
     * draws, and a shell like `PageScaffold` does it for every page at once. That is the API this
     * shipped with and it was not honest: telling the listeners runs `setState` on the stack, and
     * doing that during another component's render is something React refuses outright
     * ("Cannot update a component while rendering a different component"). It appeared in the
     * console of every screen in two apps.
     *
     * So the name is written NOW and the telling is deferred by one microtask. The write is what a
     * synchronous read needs; the notification is what React needs to happen after the render. A
     * microtask lands before paint, so nothing is visibly late, and several renames in one pass
     * collapse into one notification.
     */
    title(next: string, uid?: string) {
      const stack = regEntry.stack;
      const i = uid ? stack.findIndex((e) => e.uid === uid) : stack.length - 1;
      if (i < 0) return;

      const current = stack[i];
      // Idempotent, because this is called from render bodies: setting the same name does nothing.
      if (current.metadata?.title === next) return;

      stack[i] = { ...current, metadata: { ...(current.metadata ?? {}), title: next } };

      if (regEntry.titleFlushQueued) return;
      regEntry.titleFlushQueued = true;

      queueMicrotask(() => {
        regEntry.titleFlushQueued = false;

        const copy = regEntry.stack.slice();
        regEntry.listeners.forEach((l: StackChangeListener) => {
          try {
            l(copy);
          } catch (e) {
            console.error('[NavStack] title listener failed:', e);
          }
        });

        /*
         * THE WORDS IN THE URL ARRIVE HERE, NOT AT THE PUSH.
         *
         * A push writes the address immediately; the page names itself while it renders, which is
         * afterwards. So a path written at push time can only say `/product/2d6ab81c-…` — the very
         * shape the slug exists to avoid. Naming the page refreshes the address in place, and the
         * link becomes `/product/gulder-60cl~2d6ab81c-…`.
         *
         * A REPLACE, never a push: naming a page is not a navigation and must not leave an entry in
         * the back button. Only when this stack owns the pathname — otherwise there is nothing in
         * the URL a title could change.
         */
        if (syncHistory && regEntry.pathMode) {
          try {
            updateNavQueryParamForStack(id, buildUrlPath([{ navLink, stack: regEntry.stack }]), groupContext, groupStackId);
          } catch {
            // An address that keeps the old words is worse than one that has none, and neither is
            // worth failing a render over.
          }
        }
      });
    },

    async replaceParam(newParams: NavParams, merge: boolean = true) {
      return withLock<boolean | NavActionResult>(async () => {
        const currentEntry = regEntry.stack[regEntry.stack.length - 1];

        if (!currentEntry) {
          console.warn('replaceParam: No current page in stack');
          return false;
        }

        // Calculate the new parameters
        const finalParams = merge
          ? { ...currentEntry.params, ...newParams }
          : newParams;
        // Check if parameters actually changed
        const paramsChanged = JSON.stringify(currentEntry.params) !== JSON.stringify(finalParams);
        if (!paramsChanged) {
          // No changes needed
          return true;
        }

        // Create updated entry but KEEP THE SAME UID
        // This is the key fix - don't generate new UID for param changes
        const updatedEntry: StackEntry = {
          ...currentEntry, // Keep the same UID and all other properties
          params: finalParams
        };

        // Before replace lifecycle
        await lifecycleManager.trigger('onBeforeReplace', {
          stack: regEntry.stack.slice(),
          current: currentEntry,
          previous: undefined,
          action: { type: 'replaceParam', target: updatedEntry }
        });

        const action = {
          type: "replaceParam" as const,
          from: currentEntry,
          to: updatedEntry,
          stackSnapshot: regEntry.stack.slice()
        };

        // Run guards
        const ok = await runGuards(action);
        if (!ok) return false;

        const previousStack = regEntry.stack.slice();

        // Replace the current entry with updated parameters (same position, same UID)
        regEntry.stack[regEntry.stack.length - 1] = updatedEntry;

        // Run middlewares
        runMiddlewares(action);

        // Emit changes to listeners - this should NOT trigger transitions
        // since the UID remains the same
        emit(previousStack, { type: 'replaceParam', target: updatedEntry });

        // After replace lifecycle
        lifecycleManager.trigger('onAfterReplace', {
          stack: regEntry.stack.slice(),
          current: updatedEntry,
          previous: currentEntry,
          action: { type: 'replaceParam', target: updatedEntry }
        });

        return true;
      });
    },

    provideObject<T>(key: string, getter: () => T, options?: ObjectOptions) {
      const { scope, global = false } = options || {};
      const current = regEntry.stack[regEntry.stack.length - 1];

      return globalObjectRegistry.registerWithOptions(id, key, getter, {
        scopeId: scope || current?.uid,
        isGlobal: global
      });
    },

    getObject<T>(key: string, options?: ObjectOptions): T | undefined {
      const { scope, global = false } = options || {};

      return globalObjectRegistry.getWithOptions<T>(id, key, {
        scopeId: scope,
        isGlobal: global
      });
    },

    hasObject(key: string, options?: ObjectOptions): boolean {
      const { scope, global = false } = options || {};

      return globalObjectRegistry.hasWithOptions(id, key, {
        scopeId: scope,
        isGlobal: global
      });
    },

    removeObject(key: string): void {
      globalObjectRegistry.unregister(id, key); // Changed from remove() to unregister()
    },

    clearObjects(): void {
      globalObjectRegistry.clearStack(id);
    },

    listObjects(): string[] {
      return globalObjectRegistry.getRegisteredKeys(id);
    },

    onObjectProvision<T>(
      key: string,
      callback: (value: T) => void,
      options?: ObjectOptions
    ): () => void {
      const { scope, global = false } = options || {};

      // Build the pattern key
      let patternKey: string;
      if (global) {
        if (scope) {
          patternKey = `global:${scope}:${key}`;
        } else {
          patternKey = `global:${key}`;
        }
      } else if (scope) {
        patternKey = `${scope}:${key}`;
      } else {
        patternKey = `${id}:${key}`;
      }

      // Subscribe to getter registration in message bus model
      // When getter is registered, callback is called (backward compat wrapper for callback signature)
      return globalObjectRegistry.onGetterRegistered(patternKey, () => {
        // In message bus model, getter is now available
        // For backward compatibility, we notify the consumer that something changed
        callback(undefined as T);
      });
    },

    onGetterRegistered(
      key: string,
      callback: () => void,
      options?: ObjectOptions
    ): () => void {
      const { scope, global = false } = options || {};

      // Build the pattern key
      let patternKey: string;
      if (global) {
        if (scope) {
          patternKey = `global:${scope}:${key}`;
        } else {
          patternKey = `global:${key}`;
        }
      } else if (scope) {
        patternKey = `${scope}:${key}`;
      } else {
        patternKey = `${id}:${key}`;
      }

      // Subscribe to getter registration events
      return globalObjectRegistry.onGetterRegistered(patternKey, callback);
    },

    // ============ Optional Request/Response Pattern ============

    provideRequestHandler<TRequest = any, TResponse = any>(
      key: string,
      handler: (request: TRequest) => TResponse | Promise<TResponse>,
      options?: ObjectOptions
    ): () => void {
      const { scope, global = false } = options || {};

      // Build the pattern key
      let patternKey: string;
      if (global) {
        if (scope) {
          patternKey = `global:${scope}:${key}`;
        } else {
          patternKey = `global:${key}`;
        }
      } else if (scope) {
        patternKey = `${scope}:${key}`;
      } else {
        patternKey = `${id}:${key}`;
      }

      return globalObjectRegistry.registerRequestHandler(patternKey, handler);
    },

    async sendRequest<TRequest = any, TResponse = any>(
      key: string,
      request: TRequest,
      options?: ObjectOptions
    ): Promise<TResponse> {
      const { scope, global = false } = options || {};

      // Build the pattern key
      let patternKey: string;
      if (global) {
        if (scope) {
          patternKey = `global:${scope}:${key}`;
        } else {
          patternKey = `global:${key}`;
        }
      } else if (scope) {
        patternKey = `${scope}:${key}`;
      } else {
        patternKey = `${id}:${key}`;
      }

      return globalObjectRegistry.sendRequest<TRequest, TResponse>(patternKey, request);
    },

    onRequestHandlerRegistered(
      key: string,
      callback: () => void,
      options?: ObjectOptions
    ): () => void {
      const { scope, global = false } = options || {};

      // Build the pattern key
      let patternKey: string;
      if (global) {
        if (scope) {
          patternKey = `global:${scope}:${key}`;
        } else {
          patternKey = `global:${key}`;
        }
      } else if (scope) {
        patternKey = `${scope}:${key}`;
      } else {
        patternKey = `${id}:${key}`;
      }

      return globalObjectRegistry.onRequestHandlerRegistered(patternKey, callback);
    },

    // ============ OBJECT-ENABLED NAVIGATION METHODS ============

    async pushWith(
      rawKey: string,
      params?: NavParams,
      options?: {
        requireObjects?: string[];
        provideObjects?: Record<string, () => any>;
        metadata?: StackEntry['metadata'];
      }
    ): Promise<boolean> {
      const { requireObjects = [], provideObjects = {}, metadata } = options || {};

      // Verify required objects exist
      for (const objKey of requireObjects) {
        if (!objectExistsInAnyScope(objKey)) {
          console.warn(
            `[NavStack] Cannot push "${rawKey}": required object "${objKey}" not found ` +
            `in any scope for stack "${id}".`
          );
          return false;
        }
      }

      // Create enhanced params with object references
      const enhancedParams = {
        ...params,
        __providedObjects: Object.keys(provideObjects),
      };

      // Push first
      const success = await api.push(rawKey, enhancedParams, metadata);
      if (!success) return false;

      // Register provided objects on the new page
      const current = regEntry.stack[regEntry.stack.length - 1];
      if (current) {
        Object.entries(provideObjects).forEach(([key, getter]) => {
          globalObjectRegistry.register(id, key, getter, current.uid);
        });
      }

      return true;
    },

    async replaceWith(
      rawKey: string,
      params?: NavParams,
      options?: {
        requireObjects?: string[];
        provideObjects?: Record<string, () => any>;
        metadata?: StackEntry['metadata'];
      }
    ): Promise<boolean> {
      const { requireObjects = [], provideObjects = {}, metadata } = options || {};

      // Verify required objects exist
      for (const objKey of requireObjects) {
        if (!objectExistsInAnyScope(objKey)) {
          console.warn(
            `[NavStack] Cannot replace with "${rawKey}": required object "${objKey}" not found ` +
            `in any scope for stack "${id}".`
          );
          return false;
        }
      }

      // Create enhanced params
      const enhancedParams = {
        ...params,
        __providedObjects: Object.keys(provideObjects),
      };

      // Replace
      const success = await api.replace(rawKey, enhancedParams, metadata);
      if (!success) return false;

      // Register provided objects
      const current = regEntry.stack[regEntry.stack.length - 1];
      if (current) {
        Object.entries(provideObjects).forEach(([key, getter]) => {
          globalObjectRegistry.register(id, key, getter, current.uid);
        });
      }

      return true;
    },

    async goWith(
      rawKey: string,
      params?: NavParams,
      options?: {
        requireObjects?: string[];
        provideObjects?: Record<string, () => any>;
        metadata?: StackEntry['metadata'];
      }
    ): Promise<boolean> {
      const { requireObjects = [], provideObjects = {}, metadata } = options || {};

      // Verify required objects exist
      for (const objKey of requireObjects) {
        if (!objectExistsInAnyScope(objKey)) {
          console.warn(
            `[NavStack] Cannot go with "${rawKey}": required object "${objKey}" not found ` +
            `in any scope for stack "${id}".`
          );
          return false;
        }
      }

      // Create enhanced params
      const enhancedParams = {
        ...params,
        __providedObjects: Object.keys(provideObjects),
      };

      // Replace
      const success = await api.go(rawKey, enhancedParams, metadata);
      if (!success) return false;

      // Register provided objects
      const current = regEntry.stack[regEntry.stack.length - 1];
      if (current) {
        Object.entries(provideObjects).forEach(([key, getter]) => {
          globalObjectRegistry.register(id, key, getter, current.uid);
        });
      }

      return true;
    },


    peek() {
      return regEntry.stack[regEntry.stack.length - 1];
    },

    getStack() {
      return regEntry.stack.slice();
    },

    length() {
      return regEntry.stack.length;
    },

    subscribe(fn) {
      regEntry.listeners.add(fn);
      try { fn(regEntry.stack.slice()); } catch (e) { }
      return () => regEntry.listeners.delete(fn);
    },

    // ============ C3: Location & deep links ============

    getLocation() {
      const path = buildUrlPath([{ navLink, stack: regEntry.stack }]);
      const top = regEntry.stack[regEntry.stack.length - 1];
      let href = '';
      if (typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          const map = parseCombinedNavParam(url.searchParams.get('nav'));
          map[id] = path;
          url.searchParams.set('nav', buildCombinedNavParam(map));
          href = url.toString();
        } catch { /* keep href = '' */ }
      }
      return { path, key: top?.key ?? null, params: top?.params, href };
    },

    async pushLocation(location) {
      // Accept: a full href with ?nav=, or a bare dotted nav path.
      let path = location;
      if (location.includes('://') || location.startsWith('/') || location.includes('?')) {
        try {
          const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
          const url = new URL(location, base);
          const navParam = url.searchParams.get('nav');
          if (navParam) {
            const map = parseCombinedNavParam(navParam);
            path = map[id] ?? Object.values(map)[0] ?? '';
          }
        } catch { /* fall through: treat input as a bare path */ }
      }

      const stacks = parseUrlPathIntoStacks(path);
      const target = stacks[0] ?? [];

      // Skip the leading segments that already match the current stack, so
      // pushing a captured location is idempotent for the shared prefix
      // (deep-linking from anywhere only pushes what's missing).
      let startIdx = 0;
      for (let i = 0; i < target.length && i < regEntry.stack.length; i++) {
        const k = decodeStackPath(navLink, target[i].code);
        if (k && regEntry.stack[i].key === k) startIdx = i + 1;
        else break;
      }

      let last: boolean | NavActionResult = { ok: false, reason: 'empty-stack' };
      for (let i = startIdx; i < target.length; i++) {
        const key = decodeStackPath(navLink, target[i].code);
        if (!key) continue;
        // Sequential pushes rebuild the missing entries in order.
        last = await api.push(key, target[i].params);
      }
      return last;
    },

    registerGuard(fn) {
      regEntry.guards.add(fn);
      return () => regEntry.guards.delete(fn);
    },

    registerMiddleware(fn) {
      regEntry.middlewares.add(fn);
      return () => regEntry.middlewares.delete(fn);
    },

    addRedirect(fn) {
      (regEntry.redirects ??= new Set()).add(fn);
      return () => { regEntry.redirects?.delete(fn); };
    },

    // ============ C1: Overlays ============

    overlay: {
      insert(render: OverlayRender, opts: OverlayOptions = {}): OverlayHandle {
        const store = getOverlayStore(id);
        const oid = opts.id ?? `ov-${Math.random().toString(36).slice(2, 10)}`;
        const rec: OverlayEntryRec = {
          id: oid,
          render,
          abovePage: opts.abovePage ?? null,
          offset: clampOffset(opts.offset),
          barrier: opts.barrier,
          barrierDismiss: opts.barrierDismiss,
        };
        store.entries.set(oid, rec);
        notifyOverlays(id);
        return {
          id: oid,
          remove: () => {
            if (store.entries.delete(oid)) notifyOverlays(id);
          },
          update: (r: OverlayRender) => {
            const e = store.entries.get(oid);
            if (e) { e.render = r; notifyOverlays(id); }
          },
          moveAbove: (pageKeyOrUid: string | null) => {
            const e = store.entries.get(oid);
            if (e) { e.abovePage = pageKeyOrUid; notifyOverlays(id); }
          },
          setOffset: (offset: number) => {
            const e = store.entries.get(oid);
            if (e) { e.offset = clampOffset(offset); notifyOverlays(id); }
          },
        };
      },
      remove(oid: string) {
        const store = getOverlayStore(id);
        if (store.entries.delete(oid)) notifyOverlays(id);
      },
      clear() {
        const store = getOverlayStore(id);
        if (store.entries.size > 0) {
          store.entries.clear();
          notifyOverlays(id);
        }
      },
    },

    /**
     * Fire lifecycle hooks for a stack change the BROWSER made (popstate: back/forward buttons,
     * iOS edge-swipe, Android back gesture).
     *
     * The popstate handler re-derives the stack and assigns it directly, bypassing emit() — which
     * is where lifecycle triggers live. So onExit/onEnter never fired for browser-driven
     * navigation, and anything bound to onExit silently did not run on the MOST COMMON way users
     * leave a page. That is a scope leak by construction (ACADEMIX_PLAN §3b): flow-scoped
     * state-stack scopes are cleared on onExit, so they survived every browser/gesture exit.
     *
     * Deliberately lifecycle-only: no history writes and no URL updates, because the browser
     * already owns both by the time this runs.
     */
    _notifyExternalStackChange(previousStack: StackEntry[]) {
      const stackCopy = regEntry.stack.slice();

      // Before anything else: the browser just moved us across entries this stack owns, and the
      // ledger that decides how far a later pop travels does not know it yet.
      reconcileLedgerToDepth(id, previousStack.length, stackCopy.length);

      const previousTop = previousStack[previousStack.length - 1];
      const currentTop = stackCopy[stackCopy.length - 1];
      if (previousTop?.uid === currentTop?.uid) return;

      const action = { type: 'popstate' as const, target: currentTop };
      if (previousTop) {
        lifecycleManager.trigger('onExit', { stack: stackCopy, current: currentTop, previous: previousTop, action });
      }
      if (currentTop) {
        lifecycleManager.trigger('onEnter', { stack: stackCopy, current: currentTop, previous: previousTop, action });
      }
      // Back onto a page that was underneath: pop() tells it, and the browser's Back or a phone's back gesture must too.
      if (currentTop && previousStack.some((e) => e.uid === currentTop.uid)) {
        lifecycleManager.trigger('onResume', { stack: stackCopy, current: currentTop, previous: previousTop, action });
      }
      regEntry.lastActiveEntry = currentTop;

      // Subscribers live on the same emit() path lifecycle does, so they were equally blind to
      // browser-driven changes. onExitStack is detected by a subscriber watching for length 0, so
      // popping past the root with Back/swipe never reported the stack as exited. Record the event
      // too, so a devtools timeline shows browser navigation alongside programmatic navigation
      // rather than as an unexplained gap.
      recordNavEvent({
        stackId: id,
        kind: 'popstate',
        from: previousStack.length,
        to: stackCopy.length,
        topKey: currentTop?.key ?? null,
        pushDepth: getPushDepth(id),
      });

      regEntry.listeners.forEach((l: StackChangeListener) => {
        try { l(stackCopy); } catch (e) { console.warn(e); }
      });
    },

    syncWithBrowserHistory(enabled) {
      regEntry.historySyncEnabled = enabled;
      if (enabled) {
        try {
          const localPath = buildUrlPath([{ navLink, stack: regEntry.stack }]);
          updateNavQueryParamForStack(id, localPath, groupContext, groupStackId);
        } catch {
          updateNavQueryParamForStack(id, buildUrlPath([{ navLink, stack: regEntry.stack }]), groupContext, groupStackId);
        }
      }
    },

    isTop(uid) {
      if (uid) {
        const top = this.peek();
        return top?.uid === uid;
      }
      const registeredUid = _currentPageUidByStack.get(id);
      if (registeredUid !== undefined) {
        return this.peek()?.uid === registeredUid;
      }
      return false;
    },

    getFullPath() {
      const allStacks: Array<{ navLink: NavigationMap, stack: StackEntry[] }> = [];
      let currentId: string | null = id;
      let currentNavLink = navLink;

      while (currentId) {
        const reg = globalRegistry.get(currentId);
        if (!reg) break;

        if (reg.historySyncEnabled) {
          allStacks.unshift({ navLink: reg.navLink || currentNavLink, stack: reg.stack });
        }

        currentId = reg.parentId;
      }

      if (allStacks.length === 0) {
        allStacks.push({ navLink: navLink, stack: regEntry.stack });
      }

      return buildUrlPath(allStacks);
    },

    getNavLink() {
      return navLink;
    },

    isActiveStack() {
      // `historySyncEnabled` is set ONLY by the imperative syncWithBrowserHistory() API. The
      // `syncHistory` PROP — how virtually every consumer configures this — never touches it.
      //
      // Checking only the flag made this return false for prop-configured stacks, and the popstate
      // handler bails on `if (!api.isActiveStack()) return`. Browser Back therefore changed the URL
      // and the stack never re-derived: Back appeared to do nothing, then left the site. emit()
      // has always tested `syncHistory || regEntry.historySyncEnabled`; this tested half of it.
      if (!(syncHistory || regEntry.historySyncEnabled)) return false;

      const childIds = Array.from(regEntry.childIds || []) as string[];
      for (const childId of childIds) {
        const childReg = globalRegistry.get(childId as string);
        if (childReg?.historySyncEnabled) return false;
      }

      return true;
    },

    isInGroup() {
      return groupContext !== null;
    },

    getGroupId() {
      return groupContext ? groupContext.getGroupId() : null;
    },

    goToGroupId(groupId: string, options?: { section?: string }): Promise<NavStackAPI> {
      if (!groupContext) {
        return Promise.reject(new Error(`Stack ${id} is not in a group`));
      }

      // The groupId IS the stackId - each NavigationStack in the group has a unique id
      const targetStack = globalRegistry.get(groupId);
      const targetApi = targetStack?.api;

      if (!targetApi) {
        return Promise.reject(new Error(`Stack ${groupId} not found in group`));
      }

      // Switch to the group
      return groupContext.goToGroupId(groupId).then(async (success) => {
        if (!success) {
          throw new Error(`Failed to switch to group ${groupId}`);
        }
        if (options?.section) requestNavSection(options.section);

        return targetApi;
      });
    },

    addOnCreate: (handler) => lifecycleManager.addHandler('onCreate', handler),
    addOnDispose: (handler) => lifecycleManager.addHandler('onDispose', handler),
    addOnPause: (handler) => lifecycleManager.addHandler('onPause', handler),
    addOnResume: (handler) => lifecycleManager.addHandler('onResume', handler),
    addOnEnter: (handler) => lifecycleManager.addHandler('onEnter', handler),
    addOnExit: (handler) => lifecycleManager.addHandler('onExit', handler),
    addOnBeforePush: (handler) => lifecycleManager.addHandler('onBeforePush', handler),
    addOnAfterPush: (handler) => lifecycleManager.addHandler('onAfterPush', handler),
    addOnBeforePop: (handler) => lifecycleManager.addHandler('onBeforePop', handler),
    addOnAfterPop: (handler) => lifecycleManager.addHandler('onAfterPop', handler),
    addOnBeforeReplace: (handler) => lifecycleManager.addHandler('onBeforeReplace', handler),
    addOnAfterReplace: (handler) => lifecycleManager.addHandler('onAfterReplace', handler),

    clearAllLifecycleHandlers: (hook) => lifecycleManager.clear(hook),
    getLifecycleHandlers: (hook) => lifecycleManager.getHandlers(hook),
    _getLifecycleManager: () => lifecycleManager,

    dispose() {

      globalObjectRegistry.clearStack(id);

      lifecycleManager.trigger('onDispose', {
        stack: regEntry.stack.slice(),
        current: regEntry.stack[regEntry.stack.length - 1]
      });

      lifecycleManager.dispose();
      transitionManager.dispose();
      memoryManager.dispose();
      disposeOverlays(id); // C1: drop this stack's overlay entries
      // Forget how many history entries this stack pushed. A remounted stack with the same id
      // would otherwise inherit a stale count and could consume entries it never created.
      resetPushDepth(id);
      regEntry.listeners.clear();
      regEntry.guards.clear();
      regEntry.middlewares.clear();

      try {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem(storageKeyFor(id));
        }
      } catch (e) {
        console.warn(`Failed to clear persisted storage for stack ${id}:`, e);
      }

      if (regEntry.parentId) {
        const parentReg = globalRegistry.get(regEntry.parentId);
        if (parentReg) {
          parentReg.childIds.delete(id);
        }
      }

      regEntry.childIds?.forEach((childId: string) => {
        const childReg = globalRegistry.get(childId as string);
        if (childReg) {
          childReg.parentId = null;
        }
      });

      try {
        updateNavQueryParamForStack(id, null, groupContext, groupStackId);
      } catch { }

      globalRegistry.delete(id);
    },

    clearAllPersistedStacks() {
      if (typeof window === "undefined") return;

      try {
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          if (key && key.startsWith('navstack:')) {
            sessionStorage.removeItem(key);
          }
        }
      } catch (e) {
        console.warn('Failed to clear all persisted stacks:', e);
      }
    }
  };

  // Helper to check object existence across all scopes
  function objectExistsInAnyScope(key: string): boolean {
    return (
      globalObjectRegistry.hasWithOptions(id, key, { isGlobal: true }) ||
      globalObjectRegistry.hasWithOptions(id, key, { isGlobal: true, scopeId: undefined }) ||
      globalObjectRegistry.hasWithOptions(id, key, {})
    );
  }

  // Attach helper to API for use in methods
  (api as any).objectExistsInAnyScope = objectExistsInAnyScope;

  regEntry.api = api;
  (api as any).lifecycleManager = lifecycleManager;
  // ============ C2: wrap navigation verbs with redirect resolution ============
  // Kept as a wrapper (not in-body edits) so the original verb implementations
  // stay behavior-identical. Deep links via pushLocation flow through push and
  // are therefore redirected too (go_router semantics).
  {
    const wrap = (
      verb: 'push' | 'replace' | 'go' | 'pushAndReplace',
      action: 'push' | 'replace' | 'go'
    ) => {
      const original = api[verb].bind(api);
      api[verb] = async (rawKey: string, params?: NavParams, metadata?: StackEntry['metadata']) => {
        if ((regEntry.redirects?.size ?? 0) > 0) {
          const parsed = parseRawKey(rawKey, params);
          const resolved = await resolveRedirects(action, parsed.key, parsed.params);
          if (!resolved.ok) return resolved;
          return original(resolved.key, resolved.params, metadata);
        }
        return original(rawKey, params, metadata);
      };
    };
    wrap('push', 'push');
    wrap('replace', 'replace');
    wrap('go', 'go');
    wrap('pushAndReplace', 'push');

    const originalPushAndPopUntil = api.pushAndPopUntil.bind(api);
    api.pushAndPopUntil = async (rawKey, predicate, params, metadata) => {
      if ((regEntry.redirects?.size ?? 0) > 0) {
        const parsed = parseRawKey(rawKey, params);
        const resolved = await resolveRedirects('push', parsed.key, parsed.params);
        if (!resolved.ok) return resolved;
        return originalPushAndPopUntil(resolved.key, predicate, resolved.params, metadata);
      }
      return originalPushAndPopUntil(rawKey, predicate, params, metadata);
    };
  }

  return api;
}
