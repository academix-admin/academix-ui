# @academix-admin/pin-input

## 0.2.2

### Patch Changes

- 8025ef8: Moving between boxes never scrolls: every focus PinInput makes itself passes `preventScroll`. A plain
  focus() let the browser scroll the box into view after each digit, and on a phone the page jumped with
  every digit (academix-web sign-up). Test: `focus-no-scroll.test.tsx`.

## 0.2.1

### Patch Changes

- 41a8f7b: Documentation: every export is named in its README (forms and pin-input had no README at all), and each
  package's README lists its parts' class names under "Styling the parts" — a public contract now, held by
  `test/parts.test.ts`, so an app can style any part without reaching into internals. No code changes.
