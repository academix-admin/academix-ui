# @academix-admin/navigation-bar

## 0.2.2

### Patch Changes

- 26e0850: Autohide no longer hides the bar while someone types. Opening a keyboard scrolls the page to show the
  focused field, which autohide read as "scrolled down"; closing the keyboard rarely scrolls back up, so
  the bar stayed hidden behind the floating button. Now scroll while a text field has focus (or while
  `html[data-ax-keyboard="open"]`, set by navigation-stack's ViewportInsetsProvider) is ignored, and the
  bar shows again when typing ends.

## 0.2.1

### Patch Changes

- 41a8f7b: Documentation: every export is named in its README (forms and pin-input had no README at all), and each
  package's README lists its parts' class names under "Styling the parts" — a public contract now, held by
  `test/parts.test.ts`, so an app can style any part without reaching into internals. No code changes.
