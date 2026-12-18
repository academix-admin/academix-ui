# @academix-admin/toast

Short messages that come and go: "Saved", "Couldn't send the code", "Reconnecting…". One provider,
one hook, no dependencies beyond React.

- **One toast per id.** Showing an id that is already up replaces it, and its time starts again.
- **A timer belongs to its toast.** An old toast's timer can never remove the one that replaced it.
- **Readable.** The timer pauses while the toast is hovered or has focus (WCAG 2.2.1). Escape or the
  close button dismisses it.
- **Announced.** `error` and `warning` are alerts (assertive); `info` and `success` are status
  messages (polite).
- **Themed by CSS variables**, with neutral light and dark fallbacks. The package knows nothing
  about your brand.

```bash
npm install @academix-admin/toast
```

## Use

```tsx
import { ToastProvider, useToast } from '@academix-admin/toast';

// Once, near the root:
<ToastProvider placement="top" duration={4000} theme={isDark ? 'dark' : 'light'} closeLabel={t('close')}>
  <App />
</ToastProvider>

// Anywhere under it:
function SaveButton() {
  const toast = useToast();
  return (
    <button
      onClick={async () => {
        const ok = await save();
        toast.show(
          ok
            ? { message: 'Saved', tone: 'success' }
            : { id: 'save-error', message: "Couldn't save. Check your connection and try again.", tone: 'error' },
        );
      }}
    >
      Save
    </button>
  );
}
```

## API

### `<ToastProvider>`

Holds the toasts and draws them into `<body>` (nothing on the server).

| Prop | Default | |
|---|---|---|
| `placement` | `'top'` | `'top'` or `'bottom'` |
| `duration` | `4000` | Default time on screen, in ms |
| `max` | `3` | Most toasts at once; the oldest goes first |
| `theme` | `'light'` | Switches the fallback colours; your CSS variables still win |
| `closeLabel` | `'Close'` | The close button's accessible name (translate it) |
| `label` | `'Notifications'` | The region's accessible name |
| `classNames` | | `{ viewport, toast, icon, body, title, message, action, close }` |

### `useToast()`

Returns `{ show, dismiss, clear }`. It throws if there is no `ToastProvider` above it.

- `show(options): string` shows a toast and returns its id. `options`:

  | Option | |
  |---|---|
  | `message` | Required. Text or any node |
  | `title` | A bold line above the message |
  | `tone` | `'info'` (default), `'success'`, `'warning'` or `'error'` |
  | `id` | Reuse an id to replace the toast that has it (for example one id per form's error) |
  | `icon` | Replaces the tone's icon; `null` shows none |
  | `duration` | ms on screen; `0` keeps it until it is closed |
  | `action` | `{ label, onClick }`: one button; pressing it runs `onClick` and closes the toast |
  | `onDismiss` | Runs once when it goes, however it goes (timer, close, action, replaced, cleared) |

- `dismiss(id)` closes that toast.
- `clear()` closes them all.

Types: `ToastOptions`, `ToastApi`, `ToastTone`, `ToastPlacement`, `ToastProviderProps`,
`ToastClassNames`.

### `TOAST_CSS`

The stylesheet as a string. The provider injects it once; export it if you render on a server and
want it in your own `<style>`.

## Theming

Set any of these on `:root` (or on `.ax-toast-viewport`):

| Variable | Fallback (light / dark) |
|---|---|
| `--ax-toast-bg`, `--ax-toast-fg` | `#fff` / `#16181d`, `#111418` / `#f3f4f6` |
| `--ax-toast-muted`, `--ax-toast-border`, `--ax-toast-hover` | the close button and a title's message; the outline; button hover |
| `--ax-toast-radius`, `--ax-toast-shadow`, `--ax-toast-width` | `16px`, a soft shadow, `560px` |
| `--ax-toast-offset`, `--ax-toast-gap`, `--ax-toast-z`, `--ax-toast-font` | `12px` from the edge (safe areas respected), `8px`, `10000`, `inherit` |
| `--ax-toast-error`, `--ax-toast-error-soft` | the error icon and its circle |
| `--ax-toast-success`, `--ax-toast-success-soft` | the success icon and its circle |
| `--ax-toast-warning`, `--ax-toast-warning-soft` | the warning icon and its circle |
| `--ax-toast-info`, `--ax-toast-info-soft` | the info icon and its circle |

```css
:root {
  --ax-toast-bg: var(--bg);
  --ax-toast-fg: var(--ink);
  --ax-toast-border: var(--line);
  --ax-toast-error: var(--danger);
  --ax-toast-error-soft: var(--danger-soft);
}
```

## For AI assistants

[`llms.txt`](llms.txt) is the whole API and its rules on one page.

## Styling the parts

Each part carries a stable class name you can style from your own CSS. These names are public: a release that renames or removes one is a breaking change (`test/parts.test.ts` holds them).

- `.ax-toast-viewport`
- `.ax-toast`
- `.ax-toast__icon`
- `.ax-toast__body`
- `.ax-toast__title`
- `.ax-toast__message`
- `.ax-toast__action`
- `.ax-toast__close`

## License

MIT
