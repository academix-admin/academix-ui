import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ensureToastStyles } from './styles';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';
export type ToastPlacement = 'top' | 'bottom';

export interface ToastOptions {
  /** A toast with an id already showing replaces it (and its timer starts again). Default: a new id. */
  id?: string;
  message: React.ReactNode;
  title?: React.ReactNode;
  /** Sets the icon tint and how it is announced: error/warning as an alert, info/success as a status. */
  tone?: ToastTone;
  /** Replaces the tone's icon; `null` shows none. */
  icon?: React.ReactNode | null;
  /** How long it shows, in ms. `0` keeps it until it is closed. Default: the provider's `duration`. */
  duration?: number;
  /** One action button; pressing it runs `onClick` and closes the toast. */
  action?: { label: React.ReactNode; onClick: () => void };
  /** Called once when the toast goes, however it goes (timer, close, action, replaced, cleared). */
  onDismiss?: () => void;
}

export interface ToastApi {
  /** Shows a toast and returns its id. */
  show: (options: ToastOptions) => string;
  /** Closes the toast with this id, if it is showing. */
  dismiss: (id: string) => void;
  /** Closes every toast. */
  clear: () => void;
}

export interface ToastClassNames {
  viewport?: string;
  toast?: string;
  icon?: string;
  body?: string;
  title?: string;
  message?: string;
  action?: string;
  close?: string;
}

export interface ToastProviderProps {
  children?: React.ReactNode;
  /** Where toasts appear. Default `'top'`. */
  placement?: ToastPlacement;
  /** Default time on screen, in ms. Default 4000. */
  duration?: number;
  /** Most toasts at once; the oldest goes first. Default 3. */
  max?: number;
  /** Switches the fallback colours; CSS variables still win. Default `'light'`. */
  theme?: 'light' | 'dark';
  /** The close button's accessible name. Default `'Close'`. */
  closeLabel?: string;
  /** The region's accessible name. Default `'Notifications'`. */
  label?: string;
  classNames?: ToastClassNames;
}

interface Entry {
  id: string;
  version: number;
  options: ToastOptions;
}

const ToastContext = createContext<ToastApi | null>(null);

let counter = 0;
const nextId = () => `ax-toast-${++counter}`;

// Inject at module evaluation on the client, so the first toast is already styled.
ensureToastStyles();

/**
 * Holds the toasts and draws them into <body>. Put it once near the app's root; call `useToast()`
 * anywhere under it.
 */
export function ToastProvider({
  children,
  placement = 'top',
  duration = 4000,
  max = 3,
  theme = 'light',
  closeLabel = 'Close',
  label = 'Notifications',
  classNames = {},
}: ToastProviderProps) {
  useInsertionEffect(ensureToastStyles, []);
  const [entries, setEntries] = useState<Entry[]>([]);
  const entriesRef = useRef<Entry[]>([]);
  entriesRef.current = entries;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const update = useCallback((next: (list: Entry[]) => Entry[]) => {
    const before = entriesRef.current;
    const after = next(before);
    entriesRef.current = after;
    setEntries(after);
    // onDismiss for every entry (or entry version) that is gone.
    for (const old of before) {
      if (!after.some((e) => e.id === old.id && e.version === old.version)) old.options.onDismiss?.();
    }
  }, []);

  const dismiss = useCallback((id: string) => update((list) => list.filter((e) => e.id !== id)), [update]);

  const show = useCallback(
    (options: ToastOptions) => {
      const id = options.id ?? nextId();
      update((list) => {
        const at = list.findIndex((e) => e.id === id);
        if (at >= 0) {
          const copy = list.slice();
          copy[at] = { id, version: list[at].version + 1, options };
          return copy;
        }
        const added = [...list, { id, version: 0, options }];
        return added.length > max ? added.slice(added.length - max) : added;
      });
      return id;
    },
    [max, update],
  );

  const clear = useCallback(() => update(() => []), [update]);

  const api = useMemo<ToastApi>(() => ({ show, dismiss, clear }), [show, dismiss, clear]);

  const viewport =
    mounted && entries.length > 0
      ? createPortal(
          <section
            className={join('ax-toast-viewport', classNames.viewport)}
            data-placement={placement}
            data-theme={theme}
            aria-label={label}
          >
            {entries.map((entry) => (
              <ToastItem
                key={`${entry.id}:${entry.version}`}
                entry={entry}
                duration={entry.options.duration ?? duration}
                closeLabel={closeLabel}
                classNames={classNames}
                onClose={() => dismiss(entry.id)}
              />
            ))}
          </section>,
          document.body,
        )
      : null;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {viewport}
    </ToastContext.Provider>
  );
}

/** The toasts of the nearest `ToastProvider`. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>.');
  return api;
}

function ToastItem({
  entry,
  duration,
  closeLabel,
  classNames,
  onClose,
}: {
  entry: Entry;
  duration: number;
  closeLabel: string;
  classNames: ToastClassNames;
  onClose: () => void;
}) {
  const { options } = entry;
  const tone = options.tone ?? 'info';
  const urgent = tone === 'error' || tone === 'warning';
  const [paused, setPaused] = useState(false);
  const remaining = useRef(duration);
  const startedAt = useRef(0);
  const close = useRef(onClose);
  close.current = onClose;

  // The timer belongs to this toast only (the key changes when it is replaced), and it pauses while
  // the toast is hovered or focused so it can be read (WCAG 2.2.1).
  useEffect(() => {
    if (duration <= 0 || paused) return;
    startedAt.current = Date.now();
    const timer = setTimeout(() => close.current(), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    };
  }, [duration, paused]);

  const icon = options.icon === undefined ? TONE_ICONS[tone] : options.icon;

  return (
    <div
      className={join('ax-toast', classNames.toast)}
      data-tone={tone}
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      {icon !== null && (
        <span className={join('ax-toast__icon', classNames.icon)} aria-hidden="true">
          {icon}
        </span>
      )}
      <div className={join('ax-toast__body', classNames.body)}>
        {options.title != null && <p className={join('ax-toast__title', classNames.title)}>{options.title}</p>}
        <p className={join('ax-toast__message', classNames.message)}>{options.message}</p>
      </div>
      {options.action && (
        <button
          type="button"
          className={join('ax-toast__action', classNames.action)}
          onClick={() => {
            options.action!.onClick();
            onClose();
          }}
        >
          {options.action.label}
        </button>
      )}
      <button type="button" className={join('ax-toast__close', classNames.close)} aria-label={closeLabel} onClick={onClose}>
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
        </svg>
      </button>
    </div>
  );
}

const svg = (d: string) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d={d} />
  </svg>
);

const TONE_ICONS: Record<ToastTone, React.ReactNode> = {
  error: svg('M11 15h2v2h-2zm0-8h2v6h-2zm.99-5C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z'),
  success: svg('M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z'),
  warning: svg('M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z'),
  info: svg('M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'),
};

function join(...names: (string | undefined)[]) {
  return names.filter(Boolean).join(' ');
}
