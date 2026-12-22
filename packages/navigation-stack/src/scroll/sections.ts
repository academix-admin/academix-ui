import { useEffect, useRef } from 'react';

/**
 * Sections: go to a part of a page, not just the page.
 *
 * A page marks a part of itself with `useNavSection('friends')` (the ref goes on that element). Anyone
 * can then ask for it, `requestNavSection('friends')` or `nav.goToGroupId('rewards', { section:
 * 'friends' })`, and the moment that element is on screen it is scrolled into view, once. If the page
 * is in a tab that is still hidden, it waits for the tab to show (a few frames) before scrolling.
 *
 * Give the element `scroll-margin-top` when a header sits over the page, so it lands under it.
 */

type Listener = () => void;
let pending: string | null = null;
const listeners = new Set<Listener>();

/** Ask for a section by id; the page that marks it scrolls to it as soon as it can. */
export function requestNavSection(sectionId: string): void {
  pending = sectionId;
  listeners.forEach((l) => l());
}

/**
 * The section that was just brought into view, and when (1.15.0). A tab coming back into view keeps
 * putting its remembered scroll back for a moment (scroll restoration); without this, that undid the
 * jump whenever the tab already had a remembered position, so "go to Friends" worked once and then
 * never again.
 */
let claimed: { el: HTMLElement; at: number } | null = null;
const CLAIM_MS = 1500;

/** True while a section just shown inside `container` owns its scroll; restoration stands down. */
export function sectionClaims(container: Element | null | undefined): boolean {
  if (!claimed || !container) return false;
  if (Date.now() - claimed.at > CLAIM_MS) { claimed = null; return false; }
  return container === claimed.el || container.contains(claimed.el);
}

/** The section waiting to be shown, if any (for tests and devtools). */
export function pendingNavSection(): string | null {
  return pending;
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Mark an element as a section that `requestNavSection(id)` can bring into view. Returns the ref.
 * `frames` is how long to wait for a hidden tab to show (default 90, about 1.5 s at 60 fps).
 */
export function useNavSection<T extends HTMLElement = HTMLElement>(sectionId: string, frames = 90) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    let raf = 0;
    const show = () => {
      if (pending !== sectionId) return;
      let n = 0;
      const attempt = () => {
        const el = ref.current;
        if (pending !== sectionId) return;
        // Hidden (a tab not yet shown, display:none): offsetParent is null and nothing has size.
        const visible = !!el && (el.offsetParent !== null || el.getClientRects().length > 0);
        if (!visible) {
          if (n++ < frames && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(attempt);
          return;
        }
        pending = null;
        claimed = { el, at: Date.now() };
        el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      };
      attempt();
    };
    listeners.add(show);
    show();
    return () => {
      listeners.delete(show);
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [sectionId, frames]);
  return ref;
}
