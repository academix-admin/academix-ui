# @academix-admin/navigation-stack

## 1.15.1

### Patch Changes

- 24d83f3: `onResume` fires on every way back to a page, once. It was missed when a tab was returned to and the page had no `onPause`, on the browser's Back (and a phone's back gesture), and after `popToRoot` and `popUntil`; only `pop` told the page.

## 1.15.0

### Minor Changes

- 025a8ff: Scaffold `contentInset`: room above the content under a travelling app bar, part of the page, so once the bar has snapped away the first section never touches the top edge and nothing is fixed over the content.
- 5cc78b2: Sections go there every time: a tab coming back into view no longer puts its remembered scroll back over a section that was just asked for (it worked only the first time, before the tab had a remembered position).

## 1.14.0

### Minor Changes

- 887e755: Sections: go to a part of a page, not just the page. `useNavSection(id)` marks an element;
  `requestNavSection(id)` (or `nav.goToGroupId(group, { section })`) scrolls it into view once it is on
  screen, waiting for a hidden tab to show. Additive: `goToGroupId` takes an optional second argument.

## 1.13.2

### Patch Changes

- 8025ef8: Browser Back works in React StrictMode (every Next.js app in development). StrictMode mounts, unmounts
  and mounts again; disposing on that first unmount deleted the stack's registry entry, the remount made
  a new one, and the stack's api kept writing to the old one, so the popstate handler restored a stack
  nobody drew: the URL went back and the page stayed (academix-web's login and sign-up). A stack is now
  disposed a microtask after it unmounts unless it mounts again first; a real unmount still disposes
  before anything else runs. Test: `back-to-first-entry-next.test.tsx` (with and without StrictMode,
  persist on and off, a first entry carrying Next.js state).

## 1.13.1

### Patch Changes

- 41a8f7b: `GroupNavigationStack` hydrates on the tab the server drew (`current`) and moves to the URL's `?group=`
  tab right after. Opening a server-rendered app on another tab's URL used to draw two tabs at once: the
  client's first render picked the URL's tab, and React left the server's "active" on the first one.
- Updated dependencies [41a8f7b]
  - @academix-admin/overlay-route@0.1.2

## 1.13.0

### Minor Changes

- `useViewportInsets` / `ViewportInsetsProvider` mounted more than once share one listener. The first copy
  installs the keyboard and visible-viewport listeners, the last to unmount removes them, and the focused
  field is revealed when any copy asks for it (with the widest margin asked). An app shell can now set the
  keyboard handling up itself without fighting an app that also mounts the provider at its root.

  Fix — under `backStaysInTab`, Back moves only the tab it belongs to. Stock → Product 1, People →
  Customer 2, back to Stock, Back: Stock popped to its list as it should, and People was reset to its first
  page as well, because every tab rebuilt from (or was left described by) the older entry Back landed on.
  Now a tab that did not move keeps its pages and corrects its own part of the entry, without claiming the
  entry for itself. Found by the new WebKit/Chromium phone tests (`e2e/`).

## 1.12.1

### Patch Changes

- 3b49003: The keyboard flag (`html[data-ax-keyboard="open"]`) follows the keyboard the visible viewport measures,
  not focus. A field focused from code — refocused after an await, which raises no keyboard on iOS —
  no longer opens it and leaves the tab bar and floating buttons hidden over a page with no keyboard.
  A field the finger touched still opens it at once, for at most a second until the keyboard measures.

## 1.12.0

### Minor Changes

- 9e0c713: `pageScrollerOf(el)`: the page's own scroll region (the `ColumnBody` an element sits in, overflowing or not; else the nearest scrolling ancestor), so apps stop finding it by the package's class name. And `data-ax-keyboard` now needs a focused field: it closes when the field is let go, whatever the visual viewport still measures. On iPhone, Done blurred the field mid-animation and, with no resize at the end, left the tab bar and floating buttons hidden over a page with no keyboard; a pinch-zoom opened it with no field at all.

## 1.11.2

### Patch Changes

- d543517: `data-ax-keyboard` closes when a keyboard that was measured goes away, even if the field keeps focus (swiped down, Android Back, the iPad's hide key). Focus alone still opens it, for iOS's first focus, where no inset is reported.

## 1.11.1

### Patch Changes

- 5b528f9: Scroll restore keeps a position only when a person moved the page (a wheel, touch, pointer or key inside it shortly before, or the momentum after a flick). Safari fires a scroll to 0 when a tab is shown again, before that tab's restore runs; since 1.10.1 it was saved over the real position, so every tab switch on iPhone came back at the top.

## 1.11.0

### Minor Changes

- 2506d10: `revealFocusedField` on `useViewportInsets` / `ViewportInsetsProvider`: keeps the field being typed in above the keyboard, as a native screen does. On focus, and each time the visible viewport gets shorter, the field's own scroller moves by the least amount that shows it. Opt-in; nothing changes without it.

## 1.10.2

### Patch Changes

- 1a0d06d: One scroll, one broadcast. 1.10.1 let the scroll restore hear a Scaffold body, and its listener
  broadcast every scroll a second time under the route key where the page shell uses the uid. A
  NavigationBar in `autohide` shows itself whenever the source changes (a new page), so on every
  Scaffold page the bar never hid. The restore listener now only records; the page shell remains the
  one relay. Scroll restoration is unchanged.

## 1.10.1

### Patch Changes

- 163c01c: A page built on `Scaffold` comes back where it was left on Safari. The scroll restore picked a page's
  scroller once, when the page mounted — the wrapper, which registers first — and the Scaffold body
  that claims the scroll a render later was never listened to, so nothing was recorded. Chrome keeps a
  hidden page's offset through `display: none` and hid it; Safari drops it, so on an iPhone every
  Scaffold page went back to the top after a push and Back. The restore now follows the scroller
  registered now, and hears it in the capture phase from wherever it first attached.

## 1.10.0

- **`Scaffold snap`: a travelling app bar is never left half on screen.** With
  `appBarBehavior="scroll"`, stopping a scroll inside the bar's height used to leave it cut in half.
  `snap` settles it when scrolling stops (on `scrollend`, or 140ms after the last scroll): less than
  half gone, it comes back; half or more, it goes and the sticky section beneath takes the top. Never
  while a finger is down; smooth unless reduced motion is on. Off by default, so nothing changes for
  a page that doesn't ask.
- README: the `appBarBehavior` row said the bar is laid over the body and the body padded; it is the
  first thing in the scroll body. Fixed.

## 1.9.0

- **Scroll positions are only recorded from the page the user is on.** A page covered by a push
  (marked `inert`), a page with no height (hidden), or a page mid-restore no longer records its scroll
  events: each of those reported a clamped offset (often 0) that overwrote the true position, so on a
  browser that drops a hidden element's scroll (iOS Safari) the page came back at the top.
- **Restoring retries until the position holds** (each frame, up to ~0.75s) instead of three tries
  within 20ms, and stops the moment the user touches or scrolls. A page still laying out after a pop
  no longer clamps the restore short.

## 1.8.0

### Minor Changes

- A card tapped in a sideways row finishes the tap fully on screen

  `useRevealTappedInRows()` — mount once near the root — and `revealInRow(el)` for one element. A tap
  inside any sideways-scrolling row moves that row, sideways only, just far enough that the tapped
  control is wholly inside it; the page never moves up or down. A row with its own policy opts out
  with `data-no-reveal`. `sidewaysScrollerOf(el)` finds the row. Asked for by a shop: "any card clicked
  in a row list is scrolled into view, so we do not have a half-hanging selected card".
  `test/row-reveal.test.tsx`.

## 1.7.0

### Minor Changes

- A tab is never blank, and Back never changes tab behind your back

  Reported from a shop running on phones: "Money just went blank", and "I pop on one page, I am on
  another tab". Traced end to end, five faults, each now pinned by a test that fails against 1.6.1
  (`test/tab-never-blank.test.tsx`):

  1. **A tab could be emptied.** `pop()` on a tab's first page — a second tap on Back while the page
     is still sliding out is enough — left the stack with no pages, and a group deliberately does not
     hand an empty tab to anyone, so it drew nothing until a reload. `pop` now refuses in a group,
     `popUntil` keeps the first page, a rebuild from an entry naming none of the tab's pages lands on
     its first page, and a tab that is emptied any other way gets its first page back.
  2. **The app's own Back could change tab.** A pop hands its entries back with `history.go(-n)`;
     when the entry it lands on was last stamped by another tab (a tab switch restamps the entry you
     are on; a reload loses the entry log), the group obeyed it. The library now marks its own moves:
     the tab stays, the popping stack stays, and the entry is restamped to describe it.
  3. **The app's own Back moved the OTHER tabs.** `isActiveStack()` is true for every tab that syncs
     history, so every tab rebuilt from the entry a pop landed on — pop on Stock, and Sell was
     rewound to whatever that older entry recorded. Our own moves are no longer rebuilt from.
  4. **A push straight after a pop was carried away.** The pop's `history.go` arrives after the push
     was written and "restored" the stack to before it — the page opened and vanished. Navigations
     now wait for a pop of ours still arriving (bounded at one second).
  5. **A page reopened while animating out vanished.** Its uid is its position, so it came back
     under the uid its exit timer was about to remove. Such a record is now revived.

  New, opt-in: `<GroupNavigationStack backStaysInTab>` — the platform's Back pops the page of the tab
  on screen, as a native tab bar does, instead of following the browser to another tab's entry. At a
  tab's first page Back still goes where the browser goes, and Forward is never treated as a Back
  (entries now record their position, `axIndex`, so the direction of a move can be told).

## 1.6.1

### Patch Changes

- `useNavTitle` re-applies the name when the stack moves

  Setting it once should be enough: the name lives on the entry, and a pop restores it from there
  without the page re-rendering. But an entry can be REBUILT — from the URL, from a persisted stack,
  on a tab switch — and a rebuild that loses its metadata leaves the page underneath with no name.
  That was invisible while pages named themselves from a render body, because popping re-rendered the
  page and it named itself again. An effect does not re-run on a pop, so the loss showed up as a title
  stuck on the page that had just been closed.

  The hook now also depends on the current location, so it re-applies on every stack change.
  `nav.title()` is idempotent, so the runs that change nothing cost a comparison.

## 1.6.0

### Minor Changes

- `nav.title()` is now genuinely safe to call while rendering, and adds `useNavTitle()`

  `title()` has always been documented as callable from a render body — that is the whole point of it,
  a page naming itself as it draws. It was not: telling the stack's subscribers runs `setState` on
  `NavigationStack`, and React refuses that during another component's render. Any app with the call
  in a shared page shell had this on the console of every screen:

      Cannot update a component (`NavigationStack`) while rendering a different component
      (`PageScaffold`).

  Nothing looked broken, because React warns and then applies the update anyway — which is exactly why
  it survived. The name is now written synchronously, as before, and the notification is deferred by
  one microtask: after the render, before paint. Several renames in one pass collapse into a single
  notification.

  Also new: `useNavTitle(title)`, which applies a name in an effect and does nothing outside a stack,
  so a shell used on both public pages and stack pages can call it without branching on
  `useNavOptional()`.

  No behaviour change for callers. A test that reproduces the warning ships with it — the previous
  tests asserted `document.title` and passed the entire time the bug existed.

## 1.5.0

### Minor Changes

- `resolvePath()` — what a URL means, answered without rendering anything.

  ```ts
  const { top } = resolvePath(pathname, shopRoutes);
  if (top?.key === "product_page") {
    const product = await fetchProduct(top.params.id);
    return {
      title: `${product.name} — ₦${product.price}`,
      openGraph: { images: [product.photo] },
    };
  }
  ```

  Pure: no React, no DOM, no history. It runs in a server component deciding a page's title, in a
  route handler, in a script that builds a sitemap, or in a test.

  **This is what lets the two libraries stay strangers.** A server-rendered, indexable page needs
  routing AND data, and the obvious way to deliver it is a package that knows both — which would have
  made navigation-stack depend on state-stack and broken the rule that each is independent. It is not
  needed. state-stack already exposes `createRequestStore`, `StateStackProvider` and
  `dehydrate`/`hydrate`; navigation-stack exposes the stack and now this. An app joins them in its own
  route file, in about twenty lines, and neither library learns the other exists.

  It is also the answer for metadata without a second render or a title sink: the app resolves the
  address, then uses its own data layer and its own words. Deciding what a page is called is the
  app's business — it owns the copy — and all it needed was a straight answer about what the address
  refers to.

  `buildPath`, `parsePath`, `splitBase`, `slugify` and `soleParamNamesOf` are exported alongside it,
  for anything that wants the codec directly.

## 1.4.0

### Minor Changes

- A stack can be rendered on a server.

  ```tsx
  <NavigationStack
    id="shop"
    navLink={shopRoutes}
    entry="shop_page"
    paths
    location={pathname}
  />
  ```

  ```
  renderToString(…'/s/7R8U2A/shop/product/gulder-60cl~2d6ab81c-…')

    before   ''
    after    <h1>Gulder 60cl</h1><p>₦12,500 · in stock</p>
  ```

  **One line was the reason this was impossible.** The stack started empty and was filled by an
  effect, and a server runs no effects — so it rendered nothing, every public page was a shell, and
  no crawler ever saw a product. The first stack is now worked out while rendering, from the location
  the request supplies.

  It only works because of two decisions made for other reasons. `parsePath` is pure — no DOM, no
  React — and a uid is `group:stack:page:position`, a function of its inputs rather than a counter.
  Both sides compute the same uids from the same URL, so the client's markup matches the server's and
  hydration holds. A counter would have made this impossible.

  **`useLocation()` works on a server too**, which it did not. It asks the api, and the api reads the
  live stack out of the registry — and on a server the registry is a fresh Map for every call, so
  that one request's pages can never leak into another's HTML. There was no stack to ask, so a page
  rendered on a server saw no params. It now falls back to the entry it is being rendered as, which
  is in the tree either way. A page must not have to know where it is running.

  Nothing changes for a stack that has not asked for `paths`: no location, no render-time stack, same
  behaviour. A test asserts a server render without it still produces no page.

  Next: `stackRoute()` for the catch-all, with `load` and `meta` colocated on the page components
  already in `navLink` — so a route needs no list of paths and no second place to keep in step.

## 1.3.0

### Minor Changes

- `paths` — the stack in the address bar, as something a person can read.

  ```tsx
  <NavigationStack
    id="shop"
    navLink={shopRoutes}
    entry="shop_page"
    paths
    syncHistory
  />
  ```

  ```
  before   /s/7R8U2A?nav=shop:1.a1.b1.p:JTdCJTIyaWQlMjIlM0ElMjIyZDZh…
  after    /s/7R8U2A/shop/product/gulder-60cl~2d6ab81c-0e67-4bcd-ae22-38160f0f1965
  ```

  `?nav=` is a codec only this library reads. That is right for the tabs nobody is looking at, and
  wrong for the one they are: a person cannot read it, a crawler cannot index it, and a link pasted
  into a message tells the person receiving it nothing.

  **One prop, and nothing else to declare.** `navLink` already names every route, which makes it both
  the vocabulary for writing a path and the dictionary for reading one — so there is no second map of
  paths to keep in step, and none to drift. Where the stack is mounted is worked out from the URL
  (everything before its own first route) rather than passed in, for the same reason.

  **Words first, identity after**, because ids are as often uuids as numbers: `/product/2d6ab81c-…`
  opens with thirty-six characters of noise, and a search result truncates the tail — losing exactly
  the part worth reading. The words come from `nav.title()`, so a page that names itself for the
  browser tab names itself in the URL at the same time, and they cannot disagree. They are
  decoration: identity lives in the params, so translating or correcting a title changes what the URL
  says and never what it opens.

  **Naming a page refreshes the address.** A push writes the URL immediately, while the page names
  itself as it renders — afterwards. Left alone, a path could only ever say `/product/2d6ab81c-…`,
  which is the shape the slug exists to avoid. So `title()` rewrites the address in place, as a
  replace and never a push: naming a page is not a navigation and must not leave an entry in the back
  button.

  **In a group, only the stack on screen writes the pathname.** There is one address bar and five
  mounted tabs; the others keep their `?nav=` token, which is also what restores them when a tab is
  returned to.

  Opt-in per stack, so every app that has not asked for it is untouched — asserted by a test that
  pushes with `paths` off and finds the URL unchanged.

## 1.2.0

### Minor Changes

- `useNavOptional()` — the stack around this component, or `null` when there is none.

  Found by a real consumer the hour after `nav.title()` shipped. store-manager names pages from one
  shared shell used by 54 of them — which is the whole point, one edit rather than fifty-four — but
  that same shell also renders on a marketing screen outside any stack, where `useNav()` throws.

  Throwing is right for a page: a page without a stack is a bug. It is wrong for a shell, which
  legitimately lives on both sides of the boundary.

  ```tsx
  const nav = useNavOptional();
  nav?.title(title); // names the page where there is one, does nothing where there is not
  ```

  `useNav()` is now the same binding with the throw kept, so both give a page-bound `title` and
  neither can drift from the other.

## 1.1.0

### Minor Changes

- `nav.title('…')` — a page saying what it is called.

  ```tsx
  const nav = useNav();
  nav.title(product ? `${product.name} · Stock` : "Stock");
  ```

  The browser's title follows the top of the stack. Called through `useNav()` it names the page that
  called it — including a page that is not on top — so popping back restores that name without the
  page re-rendering. `StackEntry.metadata.title` has been in the public type since the beginning and
  did nothing; this is what it was for.

  **Only the stack on screen writes the document title.** In a group every tab stays mounted, which
  is what keeps a tab you left three pages deep — so five stacks each setting one string would mean
  the browser saying "Rewards" while somebody looks at Stock. Whether a stack is the active one is
  computed during render rather than inside the effect, or a tab becoming active would never re-run
  it.

  Naming a page takes no lock, runs no guards and writes no history entry. It is not a navigation:
  it cannot be refused, and it must not queue behind a push.

  **A rebuild no longer forgets what an entry knew.** Found while testing the above, and it was a
  real defect on its own: rebuilding a stack — from the URL, on a tab switch, from storage — created
  entries from key and params alone and dropped their metadata. The page does not re-render on the
  way back (that is the point of keeping tabs mounted), so nothing ever put it back. Both rebuild
  paths now carry the metadata of any entry whose uid is unchanged.

## 1.0.0

### Major Changes

- **1.0, and what that promises.**

  Nothing in this release breaks. The version changes because the number was saying something untrue:
  `0.x` tells a reader "this will change under you", and the public surface has been stable for
  months while the changes underneath were fixes to behaviour the surface already described. A
  version that undersells stability costs exactly as much as one that oversells it — it is just
  cheaper to be wrong in this direction, which is not a reason.

  **What is covered.** Everything exported from `@academix-admin/navigation-stack` and its entry
  points `/devtools`, `/testing` and `/playwright`. That surface is not a matter of opinion: it is
  written down in `test/public-api.test.ts`, which fails if a name appears or disappears without
  somebody meaning it.

  - **Patch** — a fix, with the surface unchanged.
  - **Minor** — something added. Existing code keeps working.
  - **Major** — something removed, renamed, or made to behave differently on purpose.

  **What is not covered**, and should not be relied on:

  - Anything under `src/core/*`, `src/scroll/*` and the rest. Tests in this repo import them; your
    app should not.
  - The exact text of an entry's uid. It names a place — group, stack, page, position — and the
    format may change in a major. Stacks persisted by an older version are regenerated by position
    on the way in, so an upgrade does not lose anybody's place.
  - Timing. When an effect runs relative to a transition is not a contract.

  **Deferred rather than done:** `NavigationDevtools` is still exported from the main barrel as well
  as from `/devtools`, which is why the main bundle is 42.1 KB gzipped rather than 38.9 KB. Removing
  it is a breaking change, and the app that imports it that way is eight minor versions behind and
  has no behavioural tests to upgrade against. It goes at 2.0. New code should import it from
  `/devtools`.

## 0.21.0

### Minor Changes

- `renderInStack` — testing a page the way it is used, from `@academix-admin/navigation-stack/testing`.

  A page built on this library cannot be rendered on its own: `useNav`, `useIsTop`,
  `usePageLifecycle` and the scroll helpers all need a stack above them. The usual workaround is to
  mock `useNav`, which proves the page called a function and lets through every failure worth
  catching — the wrong page arrives, the stack does not pop, a param is lost.

  `renderInStack` puts a real stack around the page and hands back the same API the app uses, plus
  `stack()` and `settle()`. Each render gets its own stack id, because the registry is
  process-global and outlives `cleanup()` — two tests sharing an id share a stack, and that failure
  reads as "passes alone, fails in the suite". `forgetStack(id)` is there for a test that passes its
  own id.

  `@testing-library/react` is an optional peer dependency and is never bundled: an app that does not
  import this entry point never needs it.

  [TESTING.md](./TESTING.md) covers the shape of a test, the options, that trap, params and
  lifecycle. Every example in it is run by `test/testing-helper.test.tsx` rather than asserted on a
  documentation page — which is how the `params` prop managed to be wrong until 0.20.1.

## 0.20.1

### Patch Changes

- Documentation, and one documented API that never existed.

  **There is no `params` prop.** The README quick start and two EXAMPLES entries showed a page
  written as `({ params })`, and the stack renders `<Component {...params} />` — so a page written
  the documented way silently receives `undefined`. It is the first thing anybody does with a
  navigation library, and it was wrong in the first code block on the page. Params arrive as their
  own props, or through `useLocation()?.params`. Found by building the example below and watching
  it not work.

  **A runnable example**, at `examples/two-tabs` and openable in StackBlitz: two tabs, each with its
  own stack, where leaving a tab three pages deep and scrolled and then coming back returns you to
  exactly that. Its `verify.mjs` drives the built app and asserts each claim, including that the
  scroll position comes back to the same pixel.

  **A "why this, and when not to" section**, saying plainly who should not use this — documents,
  SEO, file-based routing, server components — and what React Router, TanStack Router and React
  Navigation each do better.

## 0.20.0

### Minor Changes

- Two packaging defects, found by measuring the published artefact rather than reading the source.

  **`sideEffects: false` was not true.** The entry installs the dev inspector on import
  (`src/index.ts` calls `_installNavDevtools()`), which is a side effect — and a package that tells
  a bundler it has none is telling it that dropping any module is safe. The behaviour that follows
  is undefined and consumer-specific, which is the worst kind of bug to receive: it appears in
  somebody else's build, not in ours. The field now names the entry files, so the side effect is
  declared and every other module stays tree-shakeable.

  **The inspector's UI shipped to everyone.** `NavigationDevtools` is a full React panel, bundled
  into the main entry whether an app ever opens it or not. It now has its own entry point:

  ```ts
  import { NavigationDevtools } from "@academix-admin/navigation-stack/devtools";
  ```

  The barrel still exports it, so nothing breaks — which also means the main bundle has NOT shrunk
  yet. Measured, so the plan rests on a number rather than a guess: removing the barrel re-export
  takes the main entry from **42.1 KB to 38.9 KB gzipped**. That removal is a breaking change and
  belongs at 1.0. Consumers should move to the subpath now so it costs nothing then.

## 0.19.2

### Patch Changes

- A page the app pushes itself still animates, after the platform brought the last one.

  `browserDrivenChange` says "the arrival being reconciled is already on screen — iOS's edge-swipe or
  Android's Back drew it — so mount it at rest rather than sliding it in over the platform's own
  animation". The reconciler consumed it only on the pass that ADDS an entry, and a popstate does not
  always add one: arriving back on a page still being rendered out leaves nothing to add, the pass
  returns early, and the flag stays set. It is per-stack and long-lived, so the next page the app
  pushed itself mounted at rest — appearing instantly, with no transition, for no reason anybody
  could reproduce.

  It is cleared now at the action lock, which every programmatic navigation goes through and a
  popstate does not: that clears what is stale without ever clearing what is true.

  Also here: `generateCompositeUid` no longer takes a stack id it never read, and the uid rule takes
  the group as a value (`GroupRef`) rather than the live group context, so it can be tested as
  inputs in, string out.

## 0.13.0

### Minor Changes

- Fix: a pop could land on **another stack's** history entry.

  `_pushDepth` counts entries per stack, but `history.go(-n)` is positional over the browser's single,
  **global** entry list — and entries from different stacks interleave:

  ```
  payment pushes  -> P1
  profile pushes  -> F1
  profile pushes  -> F2
  payment.pop()   -> payment owns 1 entry, so go(-1) ... lands on F2, profile's entry
  ```

  The pop travels exactly as far as asked and arrives at a state belonging to a different stack,
  restoring that stack's URL and (in a tab group) its `group=`. From the outside: _"I popped on one tab
  and ended up on another."_ Intermittent by nature — pop the most recently pushed stack and the count
  happens to be right, which is why it came and went.

  Counting cannot fix this, because "how many entries back" is the wrong question. The library now
  keeps an ordered log of the entries it wrote, each with the nav state it represents, and a pop asks
  **which entry** puts this stack at the target depth. The count remains the fallback for when the log
  cannot answer (after a reload, say), where it is still the best available approximation.

  Also fixed here, both found while building the above:

  - **A crash in scroll tracking with sibling stacks.** `attachScrollListener` is called 33 lines
    before its `const` declaration — a temporal dead zone error. It hid because the synchronous branch
    (container already in the DOM) is uncommon with a single stack; a second mounted stack makes it
    the normal path, killing scroll tracking for that page.
  - **Scroll restoration ignored width changes.** A captured pixel offset only means something at the
    width it was captured at: 200px at 1200px wide is a different place in the document at 430px,
    where narrower columns make content taller. Positions now record the container width and max
    scroll; an unchanged width restores the exact offset, a changed one restores the same _proportion_
    and clamps to the current document. Not perfect — only a content anchor would be — but it keeps
    the user near where they were instead of at an offset that now means something else.

## 0.12.3

### Patch Changes

- Fix: the devtools panel covered the app's bottom navigation bar.

  Default anchor moved from `bottom-right` to `top-right`, and the panel is now capped to the
  viewport (`calc(100vw - 32px)` / `calc(100vh - 32px)`) so it cannot run off the edge of a
  phone-sized window — the part that runs off is the part you cannot scroll to.

  Bottom corners are where app UI actually lives. A mobile-style bottom nav bar sits exactly under a
  bottom-anchored panel, and the panel's high z-index means it _swallows_ those taps rather than
  merely overlapping them. Found when it blocked tab clicks in an E2E probe. A debugging tool that
  breaks the app it is meant to observe is the one failure mode it cannot have.

  New `offset` prop (default 16) for the distance from the anchored corner. `position` still accepts
  all four corners, so the old placement is one prop away.

## 0.12.2

### Patch Changes

- Fix: browser Back left the history ledger over-counting, so a later pop jumped several entries.

  `_pushDepth`/`_entryDepths` track "entries this stack pushed that sit behind us", and every
  programmatic pop hands them back with `history.go(-n)`. Only `consumeHistoryEntries()` decremented
  them — the programmatic path. A browser Back also crosses an owned entry (that entry is now _ahead_
  of us) but left the ledger untouched.

  The error is silent until the next programmatic pop multiplies it: that pop calls `history.go(-n)`
  with an `n` larger than what is actually behind us and travels several entries at once, landing on
  an old URL. In a tab-group app that old URL carries a different `group=`, so the whole app
  re-derives to a different tab — **pressing Back on one tab lands you on another**, which is what
  this looked like from the outside and nothing like a counter being wrong.

  Reconciliation is symmetric: Forward puts those entries back behind us, so they are re-recorded.
  Handling only Back would trade an over-count for an under-count, and an under-count is worse — a pop
  that gives back too few entries leaves the URL describing a page the user already left.

## 0.12.1

### Patch Changes

- Fix: devtools reported `historySyncEnabled: false` for stacks that were syncing.

  `historySyncEnabled` on the registry is only the _imperative_ override set by
  `syncWithBrowserHistory()`. Effective sync is `syncHistory prop || override` — every internal call
  site already tests that OR, but the devtools snapshot reported just the override. So a stack mounted
  with `syncHistory` read as `historySyncEnabled: false`.

  That is the first field anyone checks when Back misbehaves, and it pointed at the wrong conclusion:
  "history sync is off, that's why Back leaves the site" — when sync was on and the cause was
  elsewhere. Found while reading a real timeline for the signup stack, which showed
  `historySyncEnabled: false` next to a URL the same stack had just written.

  The snapshot now reports the effective value, plus `historySyncSource` (`prop` | `runtime` |
  `prop+runtime` | `off`) so the override is still distinguishable from the prop.

## 0.12.0

### Minor Changes

- Add `__NAV_STACK__.trace()` — a live console stream of every navigation.

  `events()` is a ring buffer you read _after_ the fact, which is the wrong shape for the question a
  developer has at the console: "I am about to press Back — show me what fires." Reading a buffer
  afterwards cannot distinguish "no event fired" from "an event fired and I'm looking at the wrong
  entry"; a line appearing the instant you press Back can.

  ```js
  __NAV_STACK__.trace(); // start
  __NAV_STACK__.trace(false); // stop
  ```

  Prints `nav profile-stack popstate 2->1 top=profile_page pushDepth=1`. Lifecycle hooks stream as
  their own `lifecycle:onExit` lines, recorded _before_ the has-handlers check — so a path that fires
  with nothing attached reads differently from one that never fires at all.

  Also: `debug()` reported a hardcoded `version: '0.7.0'` that had drifted several releases behind.
  In a bug report that is worse than no version — it points the reader at the wrong source. It is now
  injected at build time from package.json.

## 0.11.4

### Patch Changes

- Fix: `api.subscribe()` listeners were not notified for browser-driven navigation.

  Same root cause as the lifecycle fix in 0.11.3 — the popstate path bypasses `emit()`, which is
  where both lifecycle triggers AND subscriber notification live. 0.11.3 fixed lifecycle; subscribers
  had the identical blind spot.

  This one has a concrete consequence: `onExitStack` is implemented as a subscriber watching for the
  stack reaching length 0. So a stack could be left via browser Back or the edge-swipe without its
  owner ever being told — which is precisely the "abandon the signup flow with Back" case that
  `onExitStack` exists to catch.

  Browser-driven changes are also recorded in the devtools timeline as `popstate` events, so a
  timeline no longer shows an unexplained gap where the user pressed Back.

  New test asserts a subscriber observes a browser-driven pop.

## 0.11.3

### Patch Changes

- Fix: `onExit`/`onEnter` never fired for browser-driven navigation.

  The popstate handler re-derives the stack and assigns it directly, bypassing `emit()` — which is
  where lifecycle triggers live. So browser Back/Forward, the iOS edge-swipe and the Android back
  gesture changed the stack **without** firing lifecycle hooks, while `pop()`, `popToRoot()` and
  `replace()` all did.

  Anything bound to `onExit` therefore silently skipped the most common ways a user leaves a page.
  Consumers clearing flow-scoped state there (see the ACADEMIX_PLAN §3b pattern) leaked it on every
  gesture and browser exit — stale data surviving into the next visit.

  Lifecycle now fires on the popstate path too, deliberately without any history or URL writes, since
  the browser already owns both by then.

  Also: lifecycle triggers are recorded in the devtools timeline as `lifecycle:onExit` etc., and
  recorded BEFORE the has-handlers check — so an exit path that fires with nothing attached is
  distinguishable from one that never fires at all, which is exactly the question when auditing
  coverage.

  New test asserts `onExit` for pop, popToRoot, replace and browser Back. Browser Back was failing
  before this fix.

## 0.11.2

### Patch Changes

- Fix: browser-driven navigations were animated twice.

  Going back and then forward again showed the destination page and _then_ slid it in — "I have
  already seen the page, then the slide applies very fast".

  The cause is not a paint flash (the previous release's diagnosis). It is that **the platform has
  already animated the navigation**: iOS Safari's edge-swipe, Android's back gesture, and the
  back/forward buttons all animate before `popstate` fires. Our reconciler then saw the page's uid
  reappear in the stack, classified it as newly `added`, and replayed its own enter transition over
  the top of the animation the browser had just finished.

  Arrivals that came from `popstate` now mount at rest instead of animating. Programmatic
  navigation is unaffected and still animates.

  Diagnosed from a screen recording: frame-stepping an iOS Safari capture showed the native
  edge-swipe drag (the outgoing page tracking right across frames 42–47) followed by a separate,
  clean 330ms slide of our own — two animations for one navigation.

## 0.11.1

### Patch Changes

- Fix: a re-entered page flashed at its final position before animating.

  Walking a → b → c, going back to b, then forward to c again showed c already in place and only
  _then_ ran the slide — "I have already seen the page, then the slide applies very fast".

  `useState`'s initial value only applies on a fresh MOUNT, and forward does not remount the page:
  `memoryManager` caches it by uid and the render record is reused, so only `state` flips to `"enter"`
  while `stage` is still `"done"` — the final position. A passive `useEffect` then reset it _after_
  paint, producing: paint at rest (page visibly there) → `init` (snapped off-screen) → `active`
  (slides in).

  Both transitions now set their entering stage in a layout effect, so the off-screen class lands in
  the same frame the page becomes visible. Only affects re-entered pages; a first-time push already
  mounted fresh with the correct initial stage, which is why this never showed on the way forward
  through new pages.

## 0.11.0

### Minor Changes

- The active tab is now recorded in the URL instead of being erased.

  A tab switch called `restUrl()`, which DELETED both `group` and `nav`. That lost on every axis: the
  tab was not shareable, not restorable from the URL, not carried into a new window (sessionStorage is
  per-tab) — and Back did not undo the switch either, so it did not even buy the trade-off. Reading
  already preferred `?group=`; nothing ever wrote it back.

  Switching now writes `?group=<tab>` and **preserves `nav`**, so every tab keeps its depth in the URL.
  Previously one tab's change discarded all of them.

  It **replaces** rather than pushes, deliberately. Switching tabs is lateral navigation while Back is
  a depth operation, and mixing them makes Back ambiguous — "previous page" or "previous tab"?
  Pushing also floods history (toggling two tabs ten times would cost ten Backs to leave) and spends
  history writes against the rate limits browsers enforce (Safari most aggressively), which a drummed
  bottom-nav can realistically hit; once throttled, navigation state silently stops updating.

  For the Android "back from a secondary tab returns home" convention, express it as an explicit app
  policy — when Back fires and the active stack is at its root, switch to the home tab — rather than
  as a side effect of pushed entries. That keeps it inspectable and out of the history stack.

  `history.state` is spread rather than replaced on a tab change, so the entry keeps its own record of
  every stack (and any foreign keys) — a tab change is not a navigation and must not blank it.

## 0.10.0

### Minor Changes

- Navigation state is now carried per history entry, with the URL as a fallback.

  `?nav=` is a single mutable string that every stack **and** the group write to, so a write aimed at
  one of them can clobber another's slice. That is not a hypothetical: it is exactly how a popstate
  handler calling `restUrl()` blanked a neighbouring entry and made browser Forward restore the wrong
  page (fixed in 0.8.5 by removing that call — but the shared-URL design left the door open).

  Each entry now carries its own `{ navStack, group, axSerial }` in `history.state`, and popstate
  reads that first. A write aimed at a different entry cannot reach it, so an entry's record of what
  it was survives whatever else rewrites the URL. The URL stays authoritative for sharing and deep
  links, and remains the fallback for entries with no state (shared links, history written by an
  earlier version, or by another library).

  `axSerial` is a monotonic generation stamp, recorded for diagnosing the ordering that asynchronous
  `history.go(-n)` makes possible. It is deliberately **not** used to skip a rebuild: revisiting an
  entry is normal, so the same serial legitimately arrives when the stack does need rebuilding, and a
  redundant rebuild is already free via the existing isEqual guard.

  Foreign keys on `history.state` are preserved rather than overwritten, so this coexists with other
  libraries writing to the same object.

## 0.9.0

### Minor Changes

- Consistent history-entry state, and opt-in compile-time route-key safety.

  **`state.group` is no longer dropped on replace.** The replace path wrote `replaceState` twice —
  `{ group }` then `{ navStack }` — and the second call replaces state wholesale rather than merging,
  so `group` was silently lost. Pushed entries carried `{ navStack, group }` while replaced entries
  carried only `{ navStack }`, meaning the same logical position had two different state shapes
  depending on how it was reached, and anything branching on `event.state.group` during popstate
  behaved differently for the same page. Now a single write carries both.

  **`RouteKeys` + a generic `useNav`** make route names checkable:

  ```ts
  const routes = { home: Home, detail: Detail } satisfies NavigationMap;
  const nav = useNav<RouteKeys<typeof routes>>();
  nav.push("detial"); // Error: not assignable to 'home' | 'detail'
  ```

  `NavStackAPI<K extends string = string>` defaults to `string`, so this is entirely additive —
  existing consumers compile unchanged and adopt the safety when they choose to.

## 0.8.6

### Patch Changes

- History accounting now uses an entry ledger, closing two edge cases in the pop/push mapping.

  Direction comes from the action family; the count comes from a per-stack ledger recording the depth
  each owned entry was created at. Depth delta alone was wrong at both edges:

  - **A navigation that moves several levels at once** (deep link, `go`) creates ONE browser entry —
    one user action costs one Back press — but changed N levels. Consuming by delta asked for more
    entries than we own, drifting history out of sync with the stack. `popToRoot` after two pushes now
    gives back exactly two, not three.
  - **A net-shrinking forward navigation** — `pushAndPopUntil` that adds one page and pops three — has
    a POSITIVE delta, so a delta-only rule handed entries back even though the user moved forward, and
    Back then overshot. Forward navigations now always cost exactly one forward step.

  The invariant this establishes: one user action is always one Back press, however many stack levels
  it rearranged.

## 0.8.5

### Patch Changes

- Fix: browser Forward restored the wrong page because popstate blanked the entry it landed on.

  `GroupNavigationStack`'s popstate handler called `restUrl()`, which deletes `nav` and `group` from
  the **current** history entry — during popstate that is the entry the browser has just restored.
  The entry was left describing nothing, so navigating back onto it later found no state and fell
  back to the stack root.

  Captured on a three-deep walk (profile → redeem_codes → giveback_page):

  ```
  after push C   depth=3  nav=profile-stack:1.a1.c1.v1
  back -> B      depth=2  nav=null            <-- destroyed here
  back -> A      depth=1  nav=profile-stack:1.a1
  forward        depth=1  top=profile_page    <-- should have been B
  ```

  Hence the reported "Forward once stays on A, Forward twice jumps to C" — the middle entry was
  blanked while the deepest entry, never landed on, kept its state. It also explains the swipe
  variant: forward-swiping to C and then back skipped to A, because B's entry no longer described B.

  Clearing the URL is only meaningful when the app switches tabs itself. On popstate the browser has
  already restored the correct URL, so there is nothing to clean up.

  Found by an authenticated Playwright walk against the real app; the devtools trace showed
  `nav=null` appearing at the exact step.

## 0.8.4

### Patch Changes

- Fix two history-integrity bugs that made Back/Forward skip a page.

  **1. Entries are now decided by the stack's DEPTH DELTA, not the action's name.**

  The rule keyed off `action.type === 'push'`, which looked equivalent and was not: `pushAndPopUntil`,
  `pushAndReplace` and `go` can all GROW the stack, and were classified as "replace" — so they
  silently created no history entry. With `a → b → c` where b arrived via one of those, history held
  only `[a, c]`: one Back skipped straight to a, and Forward jumped straight to c, with b unreachable
  in both directions.

  Depth delta needs no per-action allow-list: grew → add one entry, shrank → hand back that many,
  unchanged → replace in place. One browser step per navigation regardless of how many stack levels
  were rearranged, so Back always means "undo that action".

  **2. Popping no longer corrupts the entry it is leaving.**

  `history.go(-n)` is asynchronous — it queues the move and returns. The `replaceState` that followed
  therefore landed on the entry being LEFT, overwriting that deeper entry's URL with the new shallower
  path before the browser had moved. Invisible going back, because the target entry is still correct,
  but it rewrites history _ahead_ of the cursor, so a later Forward restores the wrong state.

  Nothing needs writing after a consume: the browser restores the target entry's own URL when the
  move completes.

  Tests cover both directions of a three-deep walk (Back c→b→a and Forward a→b→c) standalone and
  inside a group, plus `pushAndPopUntil` creating an entry while `replace` does not.

## 0.8.3

### Patch Changes

- Fix: browser Back left the pushed page on top when returning to the first history entry.

  The popstate handler bailed out whenever the restored URL carried no `?nav=` state for the stack:

  ```js
  if (!navPathCombined) return;
  if (!ourPath) return;
  ```

  But the very first history entry has no `nav` param — it is only written once something has been
  pushed. So Back onto that entry hit the early return, and "no URL state" was treated as "leave the
  stack alone" rather than "this entry is the stack at its root". The URL went back while the stack
  did not, leaving the pushed page on top.

  Both cases now restore the stack to its root. Truncating to the existing first entry, rather than
  re-resolving the `entry` prop, preserves the root's uid and params so nothing needlessly remounts.

  Together with the `isActiveStack` fix in 0.8.2 this completes browser-Back support: 0.8.2 let the
  handler run at all, and this makes it do the right thing on the boundary entry. Verified against a
  real browser with Playwright — jsdom cannot produce a genuine popstate.

## 0.8.2

### Patch Changes

- Fix: browser Back did nothing for stacks configured with the `syncHistory` **prop**.

  `isActiveStack()` consulted only `regEntry.historySyncEnabled`, which is set exclusively by the
  imperative `syncWithBrowserHistory()` API — the `syncHistory` prop never touches it. The popstate
  handler opens with `if (!api.isActiveStack()) return`, so for prop-configured stacks (virtually
  all of them) every popstate was ignored: Back changed the URL while the stack stayed put, which
  presented as "Back does nothing, then leaves the site".

  `emit()` has always tested `syncHistory || regEntry.historySyncEnabled`; `isActiveStack()` tested
  half of it. Now consistent.

  Pre-existing, and independent of the 0.7.0 history work — pushing entries could not help while the
  handler that consumes them was disabled. Found by running the Playwright matrix against a real
  browser; jsdom unit tests never exercised a genuine popstate.

## 0.8.1

### Patch Changes

- Fix: the `EvaluablePage` structural type did not accept Playwright's real `Page`.

  `addInitScript` resolves to `Disposable` in Playwright, not `void`, and `evaluate` has far richer
  overloads than the single shape declared here — so `navStack(page, id)` failed to compile against
  the very library the helper exists for:

  ```
  Argument of type 'Page' is not assignable to parameter of type 'EvaluablePage'.
    Type 'Promise<Disposable>' is not assignable to type 'Promise<void>'.
  ```

  The structural contract is now just "has evaluate and addInitScript", with precise typing kept on
  the helper methods where it actually helps. Caught by wiring the helpers into a real Playwright
  suite rather than only testing them in isolation.

## 0.8.0

### Minor Changes

- Devtools: a visual panel, a console inspector, and first-class Playwright helpers.

  `§4` of the client-architecture plan asked for the equivalent of state-stack's
  `window.__STATE_STACK__`. This follows that pattern rather than inventing a second one, and adds
  the two surfaces that make it useful for building real apps.

  - **`<NavigationDevtools />`** — a floating panel (Alt+N) showing every live stack top-first, a
    colour-coded navigation timeline, history ownership, and overlay registrations, plus push / pop /
    popToRoot controls. Self-contained scoped styles, no dependencies, and no cross-package imports,
    so it cannot restyle or inherit from the app it is debugging. Returns `null` when disabled, so it
    is safe to leave mounted.

    It highlights two conditions that are otherwise invisible: a stack several pages deep that owns
    **zero** history entries (browser Back will leave the site), and a navigation whose depth did not
    change (a pop that did not pop).

  - **`window.__NAV_STACK__`** — `stacks()`, `snapshot()`, `history()`, `events()`, `debug()`, plus
    `push`/`pop`/`popToRoot` for reproducing a bug by hand. `pop()` returns `{ before, after, popped }`
    so a no-op pop is explicit rather than something you have to notice on screen.

  - **`@academix-admin/navigation-stack/playwright`** — `installNavDevtools(page)` and
    `navStack(page, id)` with `expectDepth`, `expectTop`, `expectPoppedCleanly`, `waitForDepth`,
    `ownedHistoryEntries`, `events()` and `debug()`. No Playwright dependency is added: the `Page`
    type is structural, so Puppeteer works too.

    This lets an E2E test assert on navigation state rather than the DOM, which matters because
    rendering and navigation fail independently — a pop can update the stack correctly and still
    leave the old page mounted, and a DOM-only assertion reports the wrong cause.

  Two details that would otherwise bite:

  - Every inspector payload is JSON-serializable, and params are sanitized to primitives. Returning
    a React element or function would throw "could not be cloned" inside `page.evaluate` — a failure
    that appears only under Playwright and never in the console. Covered by a `structuredClone` test.
  - Devtools are enabled outside production, but E2E normally runs against a **production** build, so
    they can be forced on with `window.__NAV_STACK_DEVTOOLS__ = true` (via `addInitScript`, which
    survives the reloads a deep-link test performs).

  See DEVTOOLS.md, which includes the full navigation test matrix as runnable Playwright tests.

## 0.7.0

### Minor Changes

- e3953a8: Real browser history, a group overlay layer, URL-addressable overlays, and native-gesture deference.

  **BEHAVIOUR CHANGE — read before upgrading.** In 0.x the minor slot is the breaking one, so this
  lands as 0.7.0. Any stack that sets `syncHistory` now creates real history entries, so the browser
  Back button (and the platform's back gesture) **pops a page instead of leaving the site**. That is
  the fix — previously the package wrote history with `replaceState` only, so five pages deep still
  left a single history entry — but it is a visible change in how Back behaves. Set
  `historyPush={false}` per stack to keep the old behaviour.

  - **`historyPush` prop (default `true`)** — `push` adds a history entry; `pop`/`popUntil`/
    `popToRoot` hand entries back; everything else still replaces. Only active when `syncHistory` is
    on. Consumes are clamped to entries this stack actually pushed, so a user who deep-linked into a
    nested page (one entry, not four) cannot be walked off the front of history and out of the app.

  - **Group overlay layer** — `getGroupOverlay(groupId)` with `insert`/`remove`/`clear`/`list`, hosted
    by `GroupNavigationStack` as a sibling of the per-tab containers. Because those containers are
    `display:none`'d on tab switch, an overlay hosted inside one would vanish or resurface in the
    wrong tab; this layer survives the switch. Dialogs stay stack-scoped via `nav.overlay`; sheets,
    selectors and pickers belong here.

  - **Overlay state in the URL fragment** — `readOverlayFragment`/`writeOverlayFragment` plus the pure
    `parseFragment`/`buildFragment`/`setInFragment`. The codec owns exactly one `&`-separated segment
    (`ax=…`) and passes every other segment through untouched, so ordinary `#section` anchors keep
    working. Fragment rather than query string: it never round-trips to the server, and each open
    becomes a real history entry — which is what lets the platform's own back gesture close an
    overlay.

  - **Named overlays** — `registerOverlayFactory(key, factory)` plus `serializeOverlays`/
    `parseOverlays`. `nav.overlay.insert` takes a closure and a random id, so an open overlay could
    never be expressed in a URL. A named overlay is addressed by a stable key the app registers up
    front (as it already does for routes), so a reload or deep link can reconstruct it. `parseOverlays`
    treats its input as hostile — it comes from the URL bar — and drops malformed entries and
    non-primitive params rather than throwing.

  - **`respectNativeGesture` swipe-back option (default `true`)** — stands down on iOS/Android, where
    the platform's own gesture occupies the same edge region and, on Android, cannot be
    `preventDefault`ed (running both meant a double pop). Stays enabled in installed/standalone PWAs
    and on desktop, where no native gesture exists. Detection is exported as `hasNativeBackGesture()`.

  The Library Charter is preserved throughout: this package still has no knowledge of any viewer
  component. Callers pass render functions and opaque factories; wiring a specific viewer to a scope
  remains the app's job.

  52 new tests (68 total, up from 16).
