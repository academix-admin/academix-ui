# @academix-admin/overlay-route

## 0.1.3

### Patch Changes

- The boot settle runs once per document. On a boot with no sheet named it returned early without marking
  itself done, so it stayed armed: the first sheet component to mount later (a picker that appears after a
  choice) ran it while another sheet was in the fragment and closing, took that for an unrestored sheet from
  a reload, and stepped back; with the closing sheet's own step that left the page (academix-web Top up:
  choosing a payment method threw the person out to Payment, 23 Dec 2026). Test: "settles only at boot".
- A closing sheet steps off its entry once even when two cleanups land in one tick. Test: "steps back only
  once when two cleanups of the same entry land in one tick".

## 0.1.2

### Patch Changes

- 41a8f7b: Documentation: every export is named in its README (forms and pin-input had no README at all), and each
  package's README lists its parts' class names under "Styling the parts" — a public contract now, held by
  `test/parts.test.ts`, so an app can style any part without reaching into internals. No code changes.
