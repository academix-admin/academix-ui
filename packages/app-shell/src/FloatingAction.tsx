import React, { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useAppShellBar, useInAppShell } from './AppShell';

/**
 * FLOATING ACTION: a page's one main action, always in reach, never under the tab bar.
 *
 * A button at the end of a long page is out of sight until you scroll to it, and on a phone the tab
 * bar sits over the end of the page. This floats the action instead, at the bar's line: above the bar
 * while the bar shows, in the bar's place once it hides (`mode: 'autohide'`), moving with the bar's
 * own 0.3s slide. On a wide screen, where the bar is not drawn, it sits at the foot of the page.
 *
 * - Hidden while the keyboard is up (the keyboard has the screen's foot; it comes back with the bar).
 * - Clears a desktop scrollbar: a page that slides in with a transform becomes the box `position:
 *   fixed` is measured from, scrollbar included.
 * - `align="center"` with `wide` is a page's main action (Join, Pay, Save); `align="end"` is a pill in
 *   the corner that takes you somewhere else (store-manager's Count, Take payment).
 * - Under the bar in z-order (40 against the bar's 50): the tabs are never blocked.
 *
 * Put a `FloatingActionSpacer` at the end of the page so its last content can scroll clear of it.
 * Works outside an <AppShell> too (it then sits 16px from the foot).
 *
 * Colours: `--ax-shell-accent` / `--ax-shell-on-accent` (the shell's), or pass a `className`.
 */
export interface FloatingActionProps {
  /** What the tap does, in words ("Join for 300"). Also the accessible name unless `ariaLabel`. */
  label: React.ReactNode;
  onClick: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  /** A spinner in place of the icon, and no taps. */
  loading?: boolean;
  /** `'end'` (default): the corner. `'center'`: the middle of the foot. */
  align?: 'end' | 'center';
  /** As wide as the page allows (up to `maxWidth`), for a page's main action. */
  wide?: boolean;
  /** With `wide`. Default 520px. */
  maxWidth?: string;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  /** A second line over the label (store-manager: the customer, over Take payment). */
  caption?: React.ReactNode;
}

const GAP = 16;

/** How wide the scrollbar is on the scroll box `ref` sits in (0 where scrollbars take no space). */
function useScrollbarGutter(ref: RefObject<HTMLElement | null>): number {
  const [gutter, setGutter] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let box: HTMLElement | null = el.parentElement;
    while (box) {
      const oy = getComputedStyle(box).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && box.clientWidth > 0) break;
      box = box.parentElement;
    }
    if (!box) return;
    const scroller = box;
    const measure = () => {
      const cs = getComputedStyle(scroller);
      const borders = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
      setGutter(Math.max(0, scroller.offsetWidth - scroller.clientWidth - borders));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [ref]);
  return gutter;
}

/**
 * Where the pill sits: its foot above the bar while the bar shows, in the bar's place once it hides;
 * and whether the bar's own floating button (the one that brings the tabs back, at the bar's line)
 * is out, so a wide pill leaves it room. A bar hidden by a wide screen (`media`) reports height 0
 * and draws no button.
 */
export function useFloatingActionPlace(): { bottom: string; barButtonOut: boolean } {
  const inShell = useInAppShell();
  const bar = useAppShellBar();
  if (!inShell) return { bottom: `calc(${GAP}px + env(safe-area-inset-bottom, 0px))`, barButtonOut: false };
  // Not reported yet: assume it is showing, which is what it does at rest, so the first paint is
  // never on top of it.
  const showing = bar === null || !bar.hidden;
  const height = bar?.height ?? 'var(--ax-shell-bar-height, 72px)';
  return {
    bottom: showing
      ? `calc(${GAP}px + ${height} + env(safe-area-inset-bottom, 0px))`
      : `calc(${GAP}px + env(safe-area-inset-bottom, 0px))`,
    barButtonOut: !!bar && bar.hidden && parseFloat(bar.height) > 0,
  };
}

const CSS = `
.ax-fab{position:fixed;z-index:40;display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;
padding:10px 22px;box-sizing:border-box;border:none;border-radius:999px;background:var(--ax-shell-accent,#2563eb);
color:var(--ax-shell-on-accent,#fff);font:inherit;font-size:16px;font-weight:700;cursor:pointer;
box-shadow:var(--ax-shell-fab-shadow,0 8px 24px rgba(0,0,0,.22));transition:bottom .3s ease,background-color .12s ease,opacity .12s ease}
.ax-fab:disabled{cursor:not-allowed;opacity:.55;box-shadow:0 2px 8px rgba(0,0,0,.16)}
.ax-fab:focus-visible{outline:2px solid var(--ax-shell-accent,#2563eb);outline-offset:3px}
.ax-fab__text{display:grid;justify-items:center;line-height:1.2}
.ax-fab__caption{font-size:12px;font-weight:600;opacity:.85}
.ax-fab__spin{width:18px;height:18px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ax-fab-spin .8s linear infinite}
@keyframes ax-fab-spin{to{transform:rotate(360deg)}}
html[data-ax-keyboard='open'] .ax-fab{display:none}
@media (prefers-reduced-motion:reduce){.ax-fab{transition:none}.ax-fab__spin{animation-duration:2s}}
`;

export function FloatingAction({
  label, onClick, icon, disabled = false, loading = false, align = 'end', wide = false, maxWidth = '520px',
  ariaLabel, className, style, caption,
}: FloatingActionProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const gutter = useScrollbarGutter(ref);
  const { bottom, barButtonOut } = useFloatingActionPlace();
  const edge = `calc(${GAP}px + ${gutter}px)`;
  // The bar's button holds the bottom-left corner while the bar is hidden (app-shell's default):
  // a wide pill starts after it then.
  const start = barButtonOut ? 'var(--ax-shell-fab-clear, 84px)' : `${GAP}px`;
  const place: React.CSSProperties = align === 'center'
    ? wide
      ? { left: start, right: edge, marginInline: 'auto', width: `min(${maxWidth}, calc(100% - ${start} - ${GAP}px - ${gutter}px))` }
      : { left: '50%', transform: `translateX(calc(-50% - ${gutter / 2}px))` }
    : { right: edge, ...(wide ? { width: `min(${maxWidth}, calc(100% - ${GAP * 2}px - ${gutter}px))` } : null) };
  return (
    <>
      <style>{CSS}</style>
      <button
        ref={ref}
        type="button"
        className={className ? `ax-fab ${className}` : 'ax-fab'}
        style={{ bottom, ...place, ...style }}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        aria-label={ariaLabel}
        onClick={onClick}
        data-align={align}
      >
        {loading ? <span className="ax-fab__spin" aria-hidden="true" /> : icon}
        {caption ? (
          <span className="ax-fab__text"><span className="ax-fab__caption">{caption}</span><span>{label}</span></span>
        ) : (
          <span>{label}</span>
        )}
      </button>
    </>
  );
}

/**
 * Room at the end of a page for a FloatingAction, so the page's last content scrolls clear of it.
 * Its height is the pill (52px) and its gaps; pass `height` for a taller one (with a caption).
 */
export function FloatingActionSpacer({ height = 52 + GAP * 2 }: { height?: number }) {
  return <div aria-hidden="true" className="ax-fab-spacer" style={{ height, flex: '0 0 auto' }} />;
}
