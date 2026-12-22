# @academix-admin/app-shell

## 0.2.0

### Minor Changes

- f9b4c4e: FloatingAction and FloatingActionSpacer: a page's main action at the tab bar's line, above the bar while it shows and in its place once it hides, hidden while typing, clear of a desktop scrollbar and of the bar's own floating button; `useFloatingActionPlace()` for anything else that sits at that line.
- 5318822: `pageFoot`: the same room at the foot of every page in the shell (the tab bar or its floating button, whichever reaches higher, plus 16px; 32px on wide screens), so no page ends under them. Opt-in.

## 0.1.0

### Minor Changes

- First release. `AppShell`: one navigation stack per tab, a tab bar on a phone and a sidebar on a wide
  screen fed the same tabs, keyboard-safe sizing (the frame follows the visible area, the document is held
  still, the bar steps aside while typing), safe areas, tap-again-to-go-home, Back that stays in the tab,
  and `immersive` full screen — themed with CSS variables, its CSS rendered with the HTML.
  `useAppShell()` opens another tab from a page; `useAppShellBar()` says where the tab bar is without
  re-rendering the shell.

### Patch Changes

- Updated dependencies
  - @academix-admin/navigation-stack@1.13.0
