'use client';

import React, { useState, useEffect, useRef, useLayoutEffect, useInsertionEffect } from 'react';

export type NavigationBarScrollEvent = {
  container: HTMLElement | 'window';
  position: number;
  clientHeight: number;
  scrollHeight: number;
  uid?: string;
  pageKey?: string;
  scrollPercentage?: number;
  timestamp?: number;
};

export type NavigationModeType = 'normal' | 'float' | 'autohide';

/** What the bar is currently doing, for anything a consumer anchors to it. */
export type NavigationBarVisibility = {
  /** True while the bar is translated out of view. */
  hidden: boolean;
  /** The bar's current CSS height — it shrinks in `float` mode. */
  height: string;
  /** The mode in force, so a consumer can tell "not hidden" from "never hides". */
  mode: NavigationModeType;
};

export interface NavItem {
  id: string;
  text: string;
  svg: React.ReactNode;
}

export interface NavigationBarProps {
  navKeys: NavItem[];
  activeId?: string;
  onChange?: (id: string, item: NavItem) => void;

  /**
   * Fired when the already-active tab is tapped again (a "reselect"), after `onChange`. This is the
   * bar's extension point for the native "tap the active tab to return to its root" gesture — the bar
   * stays navigation-agnostic and doesn't reach into any stack itself. Wire it to your router of choice,
   * e.g. with @academix-admin/navigation-stack: `onReselect={(id) => popStackToRoot(id)}`.
   */
  onReselect?: (id: string, item: NavItem) => void;

  /** Scroll Handler Injection */
  onScroll?: (callback: (event: NavigationBarScrollEvent) => void) => void;
  /**
   * Fired whenever the bar's own presentation changes: it hides, it returns, its height changes.
   *
   * Exists because a consumer often has something ELSE anchored to the bar — a running total, a
   * secondary action, a toast — and until now the only way to keep it in step was to guess. Two
   * ways were tried in the wild and both were wrong: re-implementing the autohide rules in the
   * consumer (two copies of a rule drift, and they did — the two controls ended up on visibly
   * different lines), and listening for `transitionrun` on the bar's DOM node (works, but reaches
   * into another component's internals and breaks the moment the animation is expressed
   * differently).
   *
   * The bar knows its own state. This says so, and stays true whatever moves it — a scroll, a
   * change of page, a tap on the floating button.
   */
  onVisibilityChange?: (state: NavigationBarVisibility) => void;

  /** Colors */
  activeColor?: string;
  inactiveColor?: string;
  hoverColor?: string;
  backgroundColor?: string;

  /** Layout */
  direction?: 'horizontal' | 'vertical';
  normalHeight?: string;
  shrinkHeight?: string;
  itemSpacing?: string;
  iconSize?: string;
  textSize?: string;
  fontWeight?: number | string;
  paddingY?: string;
  paddingX?: string;

  /** Bar Visuals */
  barBorderTop?: string;
  barBorderRadius?: string;
  barShadow?: string;

  /** Mode */
  mode?: NavigationModeType;
  floatScrollThreshold?: number;
  snapPoint?: number;
  breakpointSpacing?: Record<string, string>;

  /** Floating Button */
  floatingButton?: React.ReactNode;
  floatingButtonPosition?: 'left' | 'right';
  floatingButtonBottom?: string;
  floatingButtonHeight?: string;
  floatingButtonPadding?: string;
  floatingButtonColor?: string;
  floatingButtonTextColor?: string;
  floatingButtonRadius?: string;
  floatingButtonShadow?: string;
  floatingButtonVisibility?: 'always' | 'whenHidden' | 'whenVisible';

  /**
   * Show the bar only while this media query matches — e.g. `"(max-width: 800px)"` for an app that
   * uses a side rail on wide screens. While it does not match the bar renders nothing, removes the
   * `--nav-height` it wrote on `<body>` (so the app's own CSS decides it), and reports
   * `{ hidden: true, height: '0px' }` through `onVisibilityChange`, so anything anchored to the bar
   * takes its place. Omit it and the bar is always shown, as before.
   */
  media?: string;

  /** Extra */
  className?: string;
}

/** Whether `query` matches now, following it as it changes. True when there is no query. */
function useMediaShown(query: string | undefined): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (!query || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setShown(true);
      return;
    }
    const list = window.matchMedia(query);
    const update = () => setShown(list.matches);
    update();
    if (typeof list.addEventListener === 'function') {
      list.addEventListener('change', update);
      return () => list.removeEventListener('change', update);
    }
    list.addListener(update);
    return () => list.removeListener(update);
  }, [query]);
  return shown;
}

const getStyles = (id: string) => `
      #${id}.navigation-bar {
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        display: flex;
        justify-content: space-around;
        align-items: center;
        transition: height 0.25s ease, padding 0.25s ease, transform 0.25s ease;
        z-index: 50;
        overflow: hidden;
          box-sizing: border-box;
      }

      #${id} .nav-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: color 0.2s ease, transform 0.2s ease;
        user-select: none;
        min-width: 44px;
        min-height: 44px;
        outline: none;
      }

      #${id} .nav-item:hover {
        color: var(--hoverColor);
      }

      #${id} .nav-item svg {
        margin-bottom: 2px;
        transition: transform 0.2s ease;
      }

      #${id}.fab {
        position: fixed;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 0.2s ease, opacity 0.2s ease;
      }

      #${id}.fab.left { left: 16px; }
      #${id}.fab.right { right: 16px; }
      #${id}.fab.hidden { opacity: 0; transform: scale(0.9); pointer-events: none; }
    `;

const useInjectStyles = (id: string) => {
  // useInsertionEffect runs BEFORE the browser paints, so the style is present on first
  // paint — no flash of unstyled nav on a cold load (useEffect ran after paint).
  useInsertionEffect(() => {
    if (typeof document === 'undefined') return;

    const styleId = `navigation-bar-styles-${id}`;
    let styleTag = document.getElementById(styleId) as HTMLStyleElement | null;

    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = styleId;
      styleTag.innerHTML = getStyles(id);
      document.head.appendChild(styleTag);
    }

    return () => {
      if (styleTag && document.head.contains(styleTag)) {
        document.head.removeChild(styleTag);
      }
    };
  }, [id]);
};

export default function NavigationBar({
  navKeys,
  activeId,
  onChange,
  onReselect,
  onScroll,
  onVisibilityChange,

  /** Colors */
  activeColor = '#166534',
  inactiveColor = '#6b7280',
  hoverColor = '#3b82f6',
  backgroundColor = '#ffffff',

  /** Layout */
  direction = 'horizontal',
  normalHeight = '64px',
  shrinkHeight = '0px',
  itemSpacing = '8px',
  iconSize = '20px',
  textSize = '12px',
  fontWeight = 500,
  paddingY = '6px',
  paddingX = '6px',

  /** Bar visuals */
  barBorderTop = '1px solid rgba(0,0,0,0.05)',
  barBorderRadius = '0px',
  barShadow = '0 -2px 10px rgba(0,0,0,0.05)',

  /** Mode */
  mode = 'normal',
  floatScrollThreshold = 200,
  snapPoint = 0.5,
  breakpointSpacing,

  /** FAB */
  floatingButton,
  floatingButtonPosition = 'right',
  floatingButtonBottom = '80px',
  floatingButtonHeight = '56px',
  floatingButtonPadding = '12px',
  floatingButtonColor = '#2563eb',
  floatingButtonTextColor = '#ffffff',
  floatingButtonRadius = '9999px',
  floatingButtonShadow = '0 4px 8px rgba(0, 0, 0, 0.2)',
  floatingButtonVisibility,

  media,

  /** Extra */
  className = '',
}: NavigationBarProps) {
  const navId = useRef(`nav-${Math.random().toString(36).substr(2, 9)}`).current;
  useInjectStyles(navId);

  const [mounted, setMounted] = useState(false); // ✅ NEW
  const shown = useMediaShown(media);
    useEffect(() => {
      setMounted(true);
    }, []);

  const [internalActive, setInternalActive] = useState<string>(navKeys[0]?.id);
  const controlled = activeId !== undefined;
  const active = controlled ? activeId : internalActive;

  const [shrinkRatio, setShrinkRatio] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [fabClicked, setFabClicked] = useState(false);
  const prevScroll = useRef(0);
  /**
   * Typing: a text field has focus, or the page says a keyboard is open (`html[data-ax-keyboard="open"]`,
   * set by navigation-stack's ViewportInsetsProvider). Opening a keyboard scrolls the page to show the
   * field; in autohide mode that read as "scrolled down" and hid the bar, and closing the keyboard
   * rarely scrolls back up, so the bar stayed hidden behind the floating button. Scroll while typing no
   * longer hides it, and the bar comes back when typing ends.
   */
  const typing = useRef(false);
  /** Which page last reported a scroll, so a change of page can reset the bar. */
  const lastSource = useRef<string | null>(null);

  // Reset hidden state when mode changes
  useEffect(() => {
    setHidden(false);
    setShrinkRatio(0);
  }, [mode]);

  /** Scroll handler - process scroll events from either source */
  const handleScrollEvent = React.useCallback((event: NavigationBarScrollEvent) => {

    if (mode === 'normal') {
      return;
    }

    const { position: current, clientHeight, scrollHeight } = event;

    if (typeof current !== 'number') return;

    /*
     * A new page starts with the bar showing.
     *
     * Scroll state belongs to the page that was scrolled. Carrying a hidden bar across a
     * navigation means arriving somewhere new with no visible navigation — and if the new page
     * does not scroll, nothing will ever reveal it.
     */
    const source = event.pageKey ?? event.uid ?? null;
    if (source != null && source !== lastSource.current) {
      lastSource.current = source;
      prevScroll.current = current;
      setHidden(false);
      return;
    }

    // If page is not scrollable at all, keep navbar visible
    const isScrollable = scrollHeight > clientHeight;
    if (!isScrollable) {
      setHidden(false);
      return;
    }

    const atTop = current <= 0;
    const atBottom = clientHeight + current >= scrollHeight - 2;

    // At the very top the bar must be SHOWING, not merely left as it was.
    //
    // This used to return early, so a jump straight to the top — `scrollTop = 0`, an anchor, a
    // "back to top" control — left an autohidden bar hidden with no way to bring it back: the
    // only thing that reveals it is an upward scroll, and there is nothing left to scroll. On a
    // page whose content then fits the screen, the app is stranded with no navigation at all.
    if (atTop) {
      prevScroll.current = current;
      setHidden(false);
      return;
    }

    if (atBottom) {
      prevScroll.current = current;
      return;
    }

    if (mode === 'float') {
      const rawRatio = Math.min(1, current / floatScrollThreshold);
      const ratio =
        rawRatio >= snapPoint
          ? 1
          : rawRatio <= snapPoint * 0.7
          ? 0
          : rawRatio;
      setShrinkRatio(ratio);
    }

    if (mode === 'autohide') {
      if (typing.current) {
        prevScroll.current = current;
        return;
      }
      // Ignore repeat events at the same position. Scroll can be broadcast more than
      // once per frame (e.g. a page wrapper relayed by two sources); a duplicate at
      // the same position would compute `current > prevScroll` as false and wrongly
      // re-show the bar right after hiding it. Only react when the position changes.
      if (current !== prevScroll.current) {
        setHidden(current > prevScroll.current && current > 50);
        prevScroll.current = current;
      }
    }
  }, [mode, floatScrollThreshold, snapPoint]);

  // Use injected onScroll callback if provided, otherwise fallback to window scroll
  // Keep a ref to the latest handler so broadcaster keeps a stable function reference
  const handlerRef = useRef<(event: NavigationBarScrollEvent) => void>(() => {});

  useEffect(() => {
    handlerRef.current = handleScrollEvent;
  }, [handleScrollEvent]);

  // Subscribe as early as possible on the client using useLayoutEffect to reduce races
  useLayoutEffect(() => {
    if (typeof window === 'undefined' || mode === 'normal') return;

    let unsub: (() => void) | undefined;
    const wrapped = (e: NavigationBarScrollEvent) => handlerRef.current(e);

    if (onScroll) {
      try {
        // Capture unsubscribe if broadcaster returns one
        const res = onScroll(wrapped as any);
        if (typeof res === 'function') unsub = res;
      } catch (err) {
      }
    } else {
      // Fallback: listen to window scroll
      let ticking = false;
      const handleWindowScroll = () => {
        if (!ticking) {
          window.requestAnimationFrame(() => {
            wrapped({
              container: 'window',
              position: window.scrollY,
              clientHeight: window.innerHeight,
              scrollHeight: document.documentElement.scrollHeight,
            });
            ticking = false;
          });
          ticking = true;
        }
      };

      window.addEventListener('scroll', handleWindowScroll, { passive: true });
      unsub = () => {
        window.removeEventListener('scroll', handleWindowScroll);
      };
    }

    return () => {
      try {
        unsub?.();
        // Removed cleanup logs to reduce console spam
      } catch (err) {
      }
    };
  }, [onScroll, mode]);


  // Typing (see `typing`): follow focus in text fields and the keyboard attribute; show the bar when it ends.
  useEffect(() => {
    if (mode !== 'autohide' || typeof document === 'undefined') return;
    const editable = (el: Element | null) =>
      !!el && (el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable ||
        (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(el.type)));
    const keyboardOpen = () => document.documentElement.getAttribute('data-ax-keyboard') === 'open';
    const update = () => {
      const now = editable(document.activeElement) || keyboardOpen();
      if (typing.current && !now) setHidden(false);
      typing.current = now;
    };
    // focusout fires before the next element takes focus; read the result on the next frame.
    const onFocusOut = () => requestAnimationFrame(update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', onFocusOut);
    const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : null;
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ax-keyboard'] });
    update();
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', onFocusOut);
      observer?.disconnect();
    };
  }, [mode]);

  // If no scroll events arrive after mount, ensure nav is visible for non-scrollable pages.
  useEffect(() => {
    if (mode === 'normal' || typeof window === 'undefined') return;

    // Check document scrollability (fallback behavior from original logic)
    const checkContentHeight = () => {
      try {
        const content = document.documentElement;
        const hasScrollableContent = content.scrollHeight > content.clientHeight;
        if (!hasScrollableContent && mode === 'autohide') {
          setHidden(false);
        }
      } catch (err) {}
    };

    checkContentHeight();
    window.addEventListener('resize', checkContentHeight);

    return () => {
      window.removeEventListener('resize', checkContentHeight);
    };
  }, [mode]);


  const handleClick = (item: NavItem) => {
    const isReselect = active === item.id;
    if (!controlled) setInternalActive(item.id);
    onChange?.(item.id, item);
    // Re-tap of the active tab → emit reselect so the consumer can return it to its stack's root.
    if (isReselect) onReselect?.(item.id, item);
  };

  const currentHeight =
    mode === 'float'
      ? `calc(${normalHeight} - (${normalHeight} - ${shrinkHeight}) * ${shrinkRatio})`
      : normalHeight;

  /*
   * Tell the consumer whenever the bar's presentation changes.
   *
   * Fires for EVERY cause — a scroll, a change of page, a tap on the floating button that brings
   * the bar back — because a consumer anchoring something to the bar cares about the outcome, not
   * about which of those happened. That last one is what made this necessary: tapping the floating
   * button reveals the bar with no scroll event at all, so anything watching scrolling kept a
   * stale position and ended up underneath the bar it was meant to sit above.
   *
   * Held in a ref so a consumer passing an inline arrow does not re-fire this on every render.
   */
  const visibilityRef = useRef(onVisibilityChange);
  visibilityRef.current = onVisibilityChange;

  useEffect(() => {
    // Not shown at all (`media`): reported as hidden with no height, so nothing waits above it.
    visibilityRef.current?.(
      shown ? { hidden, height: currentHeight, mode } : { hidden: true, height: '0px', mode },
    );
  }, [hidden, currentHeight, mode, shown]);

  // Helper to extract border thickness from border string (e.g., "1px solid rgba(...)" -> "1px")
  const extractBorderThickness = (borderStyle: string): string => {
    const match = borderStyle.match(/(\d+(?:\.\d+)?)(px|em|rem|%)?/);
    return match ? `${match[1]}${match[2] || 'px'}` : '0px';
  };

  // Update CSS variable for content spacing (nav height + padding + border + safe area + optional breakpoint spacing)
  useEffect(() => {
    if (typeof document === 'undefined') return;

    // Not shown (`media`): the space is the app's to decide, not a bar's that is not there.
    if (!shown) {
      document.body.style.removeProperty('--nav-height');
      return;
    }

    let spacingValue: string;

    // Calculate nav spacing: height + border thickness + safe area + breakpoint additions
    const borderThickness = extractBorderThickness(barBorderTop);
    const navParts = [
      currentHeight,
      borderThickness,
      'env(safe-area-inset-bottom)',
    ];

    // Add breakpoint-specific spacing if defined
    if (breakpointSpacing && Object.keys(breakpointSpacing).length > 0) {
      // Determine current breakpoint using window width
      if (typeof window !== 'undefined') {
        const width = window.innerWidth;
        
        // Find the largest breakpoint that is <= current width
        const breakpointKeys = Object.keys(breakpointSpacing)
          .map(Number)
          .sort((a, b) => b - a); // Sort descending
        
        for (const bp of breakpointKeys) {
          if (width >= bp) {
            const spacing = breakpointSpacing[bp.toString()];
            if (spacing) {
              navParts.push(spacing);
            }
            break;
          }
        }
      }
    }

    // If hidden and showing FAB, use FAB spacing instead of nav spacing
    if (hidden && floatingButton && !fabClicked) {
      const fabParts = [
        floatingButtonBottom,
        floatingButtonHeight,
        `${floatingButtonPadding} * 2`, // top and bottom padding
        'env(safe-area-inset-bottom)',
      ];

      // Add breakpoint-specific spacing to FAB as well
      if (breakpointSpacing && Object.keys(breakpointSpacing).length > 0) {
        if (typeof window !== 'undefined') {
          const width = window.innerWidth;
          const breakpointKeys = Object.keys(breakpointSpacing)
            .map(Number)
            .sort((a, b) => b - a);
          
          for (const bp of breakpointKeys) {
            if (width >= bp) {
              const spacing = breakpointSpacing[bp.toString()];
              if (spacing) {
                fabParts.push(spacing);
              }
              break;
            }
          }
        }
      }

      spacingValue = `calc(${fabParts.join(' + ')})`;
    } else {
      spacingValue = `calc(${navParts.join(' + ')})`;
    }

    document.body.style.setProperty('--nav-height', spacingValue);
  }, [currentHeight, barBorderTop, breakpointSpacing, hidden, floatingButton, floatingButtonBottom, floatingButtonHeight, floatingButtonPadding, fabClicked, shown]);

  /** Decide FAB visibility */
  const shouldShowFab =
    floatingButton &&
    !fabClicked && // hide fab right after click
    (floatingButtonVisibility
      ? floatingButtonVisibility === 'always'
        ? true
        : floatingButtonVisibility === 'whenHidden'
        ? hidden
        : !hidden
      : mode === 'autohide' && hidden);

  // Reset fabClicked when nav hides again
  useEffect(() => {
    if (hidden) setFabClicked(false);
  }, [hidden]);



    if (!mounted || !shown) return null;

  return (
    <>
      <nav
        id={navId}
        role="navigation"
        className={`navigation-bar ${className}`}
        style={{
          background: backgroundColor,
          padding: `${paddingY} ${paddingX}`,
          transform: hidden ? `translateY(calc(100% + ${currentHeight}))` : 'translateY(0)',
          flexDirection: direction === 'vertical' ? 'column' : 'row',
          borderTop: barBorderTop,
          borderRadius: barBorderRadius,
          boxShadow: barShadow,
          paddingBottom: `calc(env(safe-area-inset-bottom))`,
        }}
      >
        {navKeys.map((item) => {
          const isActive = active === item.id;
          return (
            <div
              key={item.id}
              className="nav-item"
              role="button"
              tabIndex={0}
              style={{
                margin: itemSpacing,
                color: isActive ? activeColor : inactiveColor,
                fontSize: textSize,
                fontWeight,
                '--hoverColor': hoverColor,
              } as React.CSSProperties}
              onClick={() => handleClick(item)}
              onKeyDown={(e) => e.key === 'Enter' && handleClick(item)}
            >
              <div
                style={{
                  fontSize: iconSize,
                  transform: `scale(${1 - shrinkRatio * 0.3})`,
                }}
              >
                {item.svg}
              </div>
              <span>{item.text}</span>
            </div>
          );
        })}
      </nav>

      {shouldShowFab && (
        <div
          id={navId}
          className={`fab ${floatingButtonPosition}`}
          style={{
            bottom: `calc(${floatingButtonBottom} + env(safe-area-inset-bottom))`,
            padding: floatingButtonPadding,
            borderRadius: floatingButtonRadius,
            background: floatingButtonColor,
            color: floatingButtonTextColor,
            boxShadow: floatingButtonShadow,
          }}
          role="button"
          tabIndex={0}
          onClick={() => {
            setHidden(false);    // show nav
            setFabClicked(true); // hide fab until nav hides again
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              setHidden(false);
              setFabClicked(true);
            }
          }}
        >
          {floatingButton}
        </div>
      )}
    </>
  );
}