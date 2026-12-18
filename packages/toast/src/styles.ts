// The toast's look. Every colour, size and shadow is a CSS variable with a neutral fallback, so an app
// themes it without overriding selectors:
//
//   --ax-toast-bg, --ax-toast-fg, --ax-toast-muted, --ax-toast-border, --ax-toast-hover
//   --ax-toast-radius, --ax-toast-shadow, --ax-toast-width, --ax-toast-offset, --ax-toast-gap,
//   --ax-toast-z, --ax-toast-font
//   --ax-toast-error / --ax-toast-error-soft, --ax-toast-success / --ax-toast-success-soft,
//   --ax-toast-warning / --ax-toast-warning-soft, --ax-toast-info / --ax-toast-info-soft
//
// `theme="dark"` on ToastProvider switches the fallbacks to a dark set.

export const TOAST_CSS = `
.ax-toast-viewport {
  position: fixed;
  left: 50%;
  z-index: var(--ax-toast-z, 10000);
  display: flex;
  flex-direction: column;
  gap: var(--ax-toast-gap, 8px);
  width: min(var(--ax-toast-width, 560px), calc(100vw - 32px));
  margin: 0;
  padding: 0;
  list-style: none;
  transform: translateX(-50%);
  pointer-events: none;
}
.ax-toast-viewport[data-placement="top"] { top: max(var(--ax-toast-offset, 12px), env(safe-area-inset-top)); }
.ax-toast-viewport[data-placement="bottom"] {
  bottom: max(var(--ax-toast-offset, 12px), env(safe-area-inset-bottom));
  flex-direction: column-reverse;
}
.ax-toast {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  padding: 12px 6px 12px 14px;
  border: 1px solid var(--ax-toast-border, #e5e7eb);
  border-radius: var(--ax-toast-radius, 16px);
  background: var(--ax-toast-bg, #ffffff);
  color: var(--ax-toast-fg, #111418);
  font: var(--ax-toast-font, inherit);
  box-shadow: var(--ax-toast-shadow, 0 4px 16px rgba(0, 0, 0, 0.08));
  pointer-events: auto;
  animation: ax-toast-in 0.22s ease-out;
}
.ax-toast-viewport[data-placement="bottom"] .ax-toast { animation-name: ax-toast-in-bottom; }
.ax-toast__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--ax-toast-info-soft, #f1f2f4);
  color: var(--ax-toast-info, #111418);
}
.ax-toast__icon svg { width: 20px; height: 20px; }
.ax-toast[data-tone="error"] .ax-toast__icon { background: var(--ax-toast-error-soft, #fdecea); color: var(--ax-toast-error, #b42318); }
.ax-toast[data-tone="success"] .ax-toast__icon { background: var(--ax-toast-success-soft, #e3f0e3); color: var(--ax-toast-success, #1c6b1e); }
.ax-toast[data-tone="warning"] .ax-toast__icon { background: var(--ax-toast-warning-soft, #fef0c7); color: var(--ax-toast-warning, #93370d); }
.ax-toast__body { flex: 1; min-width: 0; }
.ax-toast__title { margin: 0; font-size: 15px; font-weight: 700; line-height: 1.35; }
.ax-toast__message { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.ax-toast__title + .ax-toast__message { font-weight: 400; color: var(--ax-toast-muted, #4f5663); }
.ax-toast__action {
  flex: none;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.ax-toast__close {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ax-toast-muted, #4f5663);
  cursor: pointer;
}
.ax-toast__close svg { width: 20px; height: 20px; }
.ax-toast__action:hover, .ax-toast__close:hover { background: var(--ax-toast-hover, rgba(0, 0, 0, 0.05)); }
.ax-toast__action:focus-visible, .ax-toast__close:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.ax-toast-viewport[data-theme="dark"] .ax-toast {
  border-color: var(--ax-toast-border, #2e323a);
  background: var(--ax-toast-bg, #16181d);
  color: var(--ax-toast-fg, #f3f4f6);
  box-shadow: var(--ax-toast-shadow, 0 4px 16px rgba(0, 0, 0, 0.4));
}
.ax-toast-viewport[data-theme="dark"] .ax-toast__close,
.ax-toast-viewport[data-theme="dark"] .ax-toast__title + .ax-toast__message { color: var(--ax-toast-muted, #b4b9c2); }
.ax-toast-viewport[data-theme="dark"] .ax-toast__action:hover,
.ax-toast-viewport[data-theme="dark"] .ax-toast__close:hover { background: var(--ax-toast-hover, rgba(255, 255, 255, 0.08)); }
.ax-toast-viewport[data-theme="dark"] .ax-toast__icon { background: var(--ax-toast-info-soft, #262a31); color: var(--ax-toast-info, #f3f4f6); }
.ax-toast-viewport[data-theme="dark"] .ax-toast[data-tone="error"] .ax-toast__icon { background: var(--ax-toast-error-soft, #3a1513); color: var(--ax-toast-error, #ff8a80); }
.ax-toast-viewport[data-theme="dark"] .ax-toast[data-tone="success"] .ax-toast__icon { background: var(--ax-toast-success-soft, #12301a); color: var(--ax-toast-success, #4ade80); }
.ax-toast-viewport[data-theme="dark"] .ax-toast[data-tone="warning"] .ax-toast__icon { background: var(--ax-toast-warning-soft, #3a2a0c); color: var(--ax-toast-warning, #f0b45e); }
@keyframes ax-toast-in { from { opacity: 0; transform: translateY(-12px); } to { opacity: 1; transform: none; } }
@keyframes ax-toast-in-bottom { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ax-toast { animation: none; } }
`;

let injected = false;

/** Adds the stylesheet once, on the client. */
export function ensureToastStyles(): void {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const el = document.createElement('style');
  el.setAttribute('data-ax-toast', '');
  el.textContent = TOAST_CSS;
  document.head.appendChild(el);
}
