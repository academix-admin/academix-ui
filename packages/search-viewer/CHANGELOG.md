# @academix-admin/search-viewer

## 0.4.0

### Minor Changes

- `historyRoute` on `SearchViewer` and `MultipleSearchViewer`, the prop dialog-, bottom- and selection-viewer already have:
  the open search gets its own history entry under that name, so the platform's Back (the iOS edge swipe, Android's
  gesture) closes the search instead of leaving the page under it. Off unless named, so no existing consumer changes.
  Built on `@academix-admin/overlay-route` (new dependency). Also: the package description's garbled dash is fixed.

## 0.3.6

### Patch Changes

- 41a8f7b: Documentation: every export is named in its README (forms and pin-input had no README at all), and each
  package's README lists its parts' class names under "Styling the parts" — a public contract now, held by
  `test/parts.test.ts`, so an app can style any part without reaching into internals. No code changes.
- Updated dependencies [41a8f7b]
  - @academix-admin/modal-sheet@0.3.2
