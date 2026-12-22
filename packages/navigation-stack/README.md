# @academix-admin/navigation-stack

A powerful client-side navigation **stack** for React — the ergonomics of a
native mobile navigator, in the browser.

- 🧭 **Stack routing** — `push` / `pop` / `replace` / `popUntil` / `popToRoot`
- 🎞️ **Transitions** — built-in `fade` / `slide` / … or bring your own renderer
- 👆 **Swipe-back** — iOS-style edge-swipe gesture, fully configurable
- 📜 **Scroll restoration** — per-page scroll position preserved across navigation
- 💤 **Lazy pages** — code-split routes loaded on demand
- 🪆 **Nested & group navigation** — independent or coordinated child stacks
- 🧩 **Dependency injection** — `provideObject` / `useObject` across pages
- 📨 **Request/response bus** — ask a page for data and await the answer
- ♻️ **Lifecycle hooks** — `onEnter` / `onExit` / `onPause` / `onResume` / before+after push/pop/replace
- 🛡️ **SSR-safe** — guards for `window`, works with Next.js App Router (`'use client'`)

> Zero runtime dependencies beyond React. `react` / `react-dom` are peer deps.

> 🧪 **[Testing pages that live in a stack →](./TESTING.md)** — `renderInStack` puts a real stack
> around a page, so a test pushes and pops the way a person does instead of mocking `useNav`.

> 📖 **[More real-world examples →](./EXAMPLES.md)** — lifecycle, DI, nested
> stacks, request/response and more, adapted from a production app.

> **Working on the library itself?** [EXTRACTION.md](https://github.com/academix-admin/academix-ui/blob/main/packages/navigation-stack/EXTRACTION.md) records the staged plan for
> separating the navigation MODEL from the browser plumbing — what is done, what is deliberately not
> started, and the one product decision that makes the rest worth doing.

## Why this, and when not to

**Try it before reading further:** [two tabs that remember where you were](https://stackblitz.com/github/academix-admin/academix-ui/tree/main/examples/two-tabs)
— open a product, open its history, scroll a long way down, switch tabs, come back. The whole
argument is in those four steps and it does not survive being described.

This is not a router. A router maps a URL to a screen, and rebuilds that screen when you return to
it. This is a **stack**: an ordered list of pages you push onto and pop off, one per tab, each
keeping what it had. The difference shows up as the things people notice on a phone and miss on the
web — a tab you left three pages deep is still three pages deep, a list you scrolled is still
scrolled, and the platform's Back button pops rather than travelling to the previous address.

### Use this if

- Your app is **app-shaped**: tabs, deep flows, screens people return to. A till, a dashboard, an
  admin tool, anything installed to a home screen.
- **Losing someone's place is a bug**, not a cosmetic annoyance.
- You want the platform's back gesture and the browser's Back button to mean *pop*.

### Do not use this if

- Your pages are **documents**: a marketing site, a blog, a catalogue. Routes are correct there, and
  a stack is the wrong model. Use Next's router or React Router.
- You need **file-based routing, server components or data loaders**. This does not have them and is
  not trying to; it runs inside whatever router you already have.
- **SEO matters for the screens in question.** A stack is client-side; its pages are not crawlable.
- You want a large community, a long release history and many maintainers. Two apps use this. Both
  belong to the same author.

### Against the alternatives, honestly

| | What it is better at | What this is better at |
|---|---|---|
| **React Router / Next App Router** | File-based routes, loaders, SSR, RSC, an enormous community, SEO | Per-tab memory, scroll restored per entry, Back that pops, a URL that carries a whole stack rather than one page |
| **TanStack Router** | Type-safe params and search, loaders, devtools, real maintenance | The same: it is a router, and the difference is the model, not the polish |
| **React Navigation** | The same stack model, far more mature | It runs on native. Its web support is not a serious answer |

### On data

`state-stack` is a sibling package, not a replacement for a fetching library. If you are happy with
React Query or SWR, keep them: they are better at requests, mutations and devtools than this is, and
they are not trying to solve the same problem. What `state-stack` adds is **place** — a value that
survives a cold start, a scope a write can invalidate, and a rule that a failed read never blanks a
screen that already has an answer.

Use both. They compose.

## Stability

**1.0 means the surface is settled.** What is covered is everything exported from the package and
its `/devtools`, `/testing` and `/playwright` entry points — written down in `test/public-api.test.ts`,
which fails if a name appears or disappears without somebody meaning it.

- **Patch** — a fix, surface unchanged
- **Minor** — something added; existing code keeps working
- **Major** — something removed, renamed, or deliberately made to behave differently

Not covered, and best not relied on: anything under `src/core/*` and the other internals (the tests
in this repo import them; your app should not), the exact text of an entry's uid, and the timing of
effects relative to transitions. A stack persisted by an older version is regenerated by position on
the way in, so an upgrade never loses somebody's place.

## Install

```bash
npm install @academix-admin/navigation-stack
# peer deps (if not already present)
npm install react react-dom
```

## Quick start

A stack is defined by a **navLink map** (route key → component) and an **entry**
route. Each page receives navigation via the `useNav()` hook.

```tsx
'use client';

import NavigationStack, { useNav } from '@academix-admin/navigation-stack';

function HomePage() {
  const nav = useNav();
  return (
    <div>
      <h1>Home</h1>
      <button onClick={() => nav.push('details', { id: 42 })}>
        Open details
      </button>
    </div>
  );
}

// Params are SPREAD onto the page, so each arrives as its own prop. (There is no `params`
// prop — a page written as `({ params })` receives undefined. `useLocation()?.params` is the
// other way to read them.)
function DetailsPage({ id }: { id?: number }) {
  const nav = useNav();
  return (
    <div>
      <h1>Details #{id}</h1>
      <button onClick={() => nav.pop()}>Back</button>
    </div>
  );
}

const navLink = {
  home: HomePage,
  details: DetailsPage,
};

export default function App() {
  return (
    <NavigationStack
      id="app"
      navLink={navLink}
      entry="home"
      transition="slide"
      swipeBack
    />
  );
}
```

## `<NavigationStack />` props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `id` | `string` | — | **Required.** Unique id for this stack (used for nesting & scroll keys). |
| `navLink` | `Record<string, ComponentType>` | — | **Required.** Route key → page component. |
| `entry` | `string` | — | **Required.** Route key to render first. |
| `transition` | `"fade" \| "slide" \| …` | `"fade"` | Built-in transition. |
| `transitionDuration` | `number` | `300` | Transition duration (ms). |
| `renderTransition` | `TransitionRenderer` | — | Custom transition renderer. |
| `swipeBack` | `boolean \| SwipeBackOptions` | `true` | Edge-swipe-to-go-back. |
| `persist` | `boolean` | `false` | Persist the stack across reloads. |
| `syncHistory` | `boolean` | `false` | Reflect navigation in browser history. |
| `enableScrollRestoration` | `boolean` | `true` | Restore scroll per page. |
| `lazyComponents` | `Record<string, () => Promise<{ default }>>` | — | Code-split route loaders. |
| `maxStackSize` | `number` | — | Cap the stack depth. |
| `autoDispose` | `boolean` | `true` | Dispose pages on pop. |
| `missingRouteConfig` | `MissingRouteConfig` | — | UI/labels for unknown routes. |
| `additionalNavLinks` | `NavigationMap[]` | `[]` | Merge extra route maps (lower priority). |
| `componentTags` | `Record<string, NavigationMap>` | `{}` | Tag-organized component registries. |
| `className` / `style` | — | — | Applied to the stack container. |
| `onExitStack` | `() => void` | — | Called when the root is popped, **instead of** the default leave (the parent stack's pop, or `history.back()`). A handler that only cleans up leaves an empty stack on screen; it must leave the page itself. |
| `historyPush` | `boolean` | `true` | Whether a push writes a real browser history entry, so the platform's Back and the edge-swipe step through the stack. `false` overwrites the current entry instead. Only meaningful with `syncHistory`. |
| `redirect` | `RedirectFn` | — | Runs BEFORE guards on every `push` / `replace` / `go` and on deep links. Return a target to send the navigation elsewhere, or `null` to let it through. See below. |
| `routeOptions` | `Record<string, { redirect?: RedirectFn }>` | — | The same thing per route, for when only one page needs it. |

## Navigation API (`useNav()`)

```ts
const nav = useNav();

await nav.push('route', params?, metadata?);
await nav.replace('route', params?);
await nav.pop();
await nav.popUntil((entry, i, stack) => entry.key === 'home');
await nav.popToRoot();
await nav.pushAndReplace('route', params?);
await nav.pushAndPopUntil('route', predicate, params?);
nav.peek();               // current entry
await nav.replaceParam({ tab: 'settings' }, /* merge */ true);
```

Every mutating call returns `boolean | NavActionResult`, where a failure is
`{ ok: false, reason: 'guard' | 'lock' | 'empty-stack' | 'parent-only' }`.

### Cross-page objects (dependency injection)

Provide a value (or a function) from one page and consume it in another —
scoped, and optionally `global` across nested stacks.

```tsx
// Provider page
useProvideObject<Cart>('cart', () => cart, {
  scope: 'checkout',
  dependencies: [cart],
});

// Consumer page — useObject returns a discriminated result
const result = useObject<Cart>('cart', { scope: 'checkout' });
if (result.isProvided) {
  const cart = result.getter();
}

// Or provide imperatively via the nav API:
nav.provideObject('getById', () => (id: string) => items.find((i) => i.id === id), {
  global: true,
  scope: 'items',
});
```

### Request/response between pages

```ts
// Handler page
useProvideRequestHandler('confirm', async (msg: string) => window.confirm(msg));

// Caller page
const ok = await nav.sendRequest<string, boolean>('confirm', 'Delete item?');
```

## Hooks

| Hook | Purpose |
|------|---------|
| `useNav()` | Access the current stack's navigation API. |
| `useIsTop()` | Whether the calling page is the top of its stack. |
| `usePageLifecycle(nav, callbacks, deps?)` | `onEnter` / `onExit` / `onPause` / `onResume` / `onBefore*` / `onAfter*` per page. |
| `usePageState(nav, key?)` | Read/observe page-scoped state. |
| `useObject<T>(key, opts?)` / `useProvideObject<T>(key, getter, opts?)` | Cross-page DI. |
| `useObjectWithFallback` / `useObjectExists` / `useObjectSync` | DI variants. |
| `useProvideRequestHandler` / `useSendRequest` | Request/response bus. |
| `useSwipeBack(...)` | Low-level swipe-back binding. |
| `useUnifiedScrollRestoration(...)` | Low-level scroll restoration control. |
| `useComponentsByTag(tag)` | Retrieve components registered under a tag. |
| `useIsActiveStack()` | Whether THIS stack is the one on screen. In a group, only one tab is — so a screen that pushes on its own (an alert, a gate) asks this first, or it pushes onto whichever tab the person is actually looking at. |
| `useOverlayRoute(...)` | Give a sheet or dialog its own history entry, so the platform's Back closes the SHEET rather than the page under it. |
| `useViewportInsets()` / `useResizeToAvoidKeyboard()` | Keyboard and safe-area insets. |
| `popStackToRoot(id)` | Pop a stack to its root from OUTSIDE React — what a tab bar calls when the active tab is tapped again. |

### Lists that page, and pull-to-refresh

```tsx
useInfiniteScroll({ onLoadMore, hasMore, loading });   // scroll position
useInfiniteScrollObserver({ onLoadMore, hasMore });    // IntersectionObserver
usePullToRefresh({ onRefresh });                       // returns { pulling, distance, refreshing }
useScrollEvents({ onScroll, onReachEnd, onReachTop });
scrollIntoViewBelow(el, opts) / useScrollIntoViewBelow()  // scroll something clear of a pinned bar
pageScrollerOf(el)                                        // the page's own scroll region (1.12.0)
```

`pageScrollerOf(el)` is the `ColumnBody` an element sits in — whether or not it overflows yet, which
is what an IntersectionObserver `root` or a "walk up to the page" loop needs — else the nearest
ancestor that scrolls; null outside a page that scrolls. Use it instead of the package's class names,
which are not a contract.

These live here rather than in a list library because they need the stack: a page that is not on top
must not react to a scroll it cannot see, and a restored page must not fire "reached the end" while
it is being put back where it was.

## Naming pages — `nav.title()`

One line in the page, and the browser's title follows the top of the stack:

```tsx
function ProductPage({ id }: { id?: string }) {
  const nav = useNav();
  const product = useProduct(id);
  nav.title(product ? `${product.name} · Stock` : 'Stock');
  …
}
```

- **It names the page that called it**, not whatever is on top — so a page deep in the stack keeps
  its name, and popping back to it restores that name without the page re-rendering.
- **Only the stack on screen writes the document title.** In a group every tab stays mounted, so
  five stacks setting one string would leave the browser saying "Rewards" while somebody looks at
  Stock.
- **Safe to call on every render, and from inside one.** Setting the same name twice does nothing —
  no re-render, no history write. It takes no lock and runs no guards, because naming a page is not
  a navigation and must not be refused or queued behind one. The name is written immediately and the
  stack's subscribers are told one microtask later, which is what keeps a call made during a render
  from updating another component mid-render — React refuses that outright, and a shared page shell
  calling `title()` put the warning on every screen of an app. (Fixed in 1.6.0.)
- **A stack whose top has no name** leaves the title as it was when that stack mounted, rather than
  keeping the name of a page that has since been popped.

The name lives on the entry, so it survives what the page does not: a tab switch, a restore from the
URL, a stack rebuilt from storage.

```tsx
nav.title('Receipt 9AU8B');            // names this page
nav.title('Stock', someOtherEntryUid); // names another entry, if you have its uid
```

### `useNavTitle(title)`

The same thing as a hook, for a page or a shared shell that would rather declare its name than call
a method while rendering. It applies the name in an effect, and does nothing at all outside a stack
— so a shell used both on a public page and inside a stack can call it without branching:

```tsx
function PageScaffold({ title, children }) {
  useNavTitle(title);   // no `useNavOptional()`, no `?.`, nothing to get wrong
  …
}
```

Why this matters beyond the tab: the browser's back/forward list, shared links, and analytics all
read the document title. Without it, every screen in the app is one URL with one name.

## Redirects — deciding before the page exists

```tsx
<NavigationStack
  id="main"
  navLink={routes}
  entry="home"
  redirect={({ to, action, stackSnapshot, location }) => {
    if (to.key === 'account' && !session) return 'login';
    if (to.key === 'checkout' && cart.isEmpty) return { key: 'cart', params: { why: 'empty' } };
    return null;                       // let it through
  }}
/>
```

Runs before guards, on `push`, `replace`, `go` and on a deep link arriving through the URL. Returning
a target redirects; returning `null` or `undefined` allows the navigation as it stands. Chains are
resolved with a hop limit of five, and exceeding it fails the navigation with
`{ ok: false, reason: 'redirect-loop' }` rather than looping.

Use `routeOptions` when one route needs it rather than the whole stack:

```tsx
routeOptions={{ account: { redirect: () => (session ? null : 'login') } }}
```

## A keyboard-safe page — `Scaffold`

A page is a column: a bar that stays, a body that scrolls, and a bar at the bottom that rides above
the keyboard instead of being buried by it.

```tsx
import { Scaffold, ColumnBody, RowBody } from '@academix-admin/navigation-stack';

<Scaffold
  appBar={<Header position="static" title="Stock" />}
  bottomBar={<PayButton />}
>
  {rows.map((r) => <Row key={r.id} {...r} />)}
</Scaffold>
```

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `appBar` | `ReactNode` | — | Top bar. |
| `appBarBehavior` | `'pinned' \| 'scroll'` | `'pinned'` | `'pinned'` stays put — right for a screen you read. `'scroll'` travels with the content and returns as you scroll up — right for a screen with its own sticky toolbar beneath, which cannot share the top with a pinned bar. The travelling bar is the first thing in the scroll body, so a `position: sticky` element after it pins to the top once the bar has gone. |
| `snap` | `boolean` | `false` | With `'scroll'`: when scrolling stops with the bar part-way off screen, settle it — less than half gone, it comes back; half or more, it goes and the sticky section beneath takes the top. Never while a finger is down; smooth unless reduced motion is on. (1.10.0) |
| `contentInset` | `number \| string` | — | With `'scroll'`: room above the content, under the travelling bar (px or a CSS length). It belongs to the page, so once the bar has gone the first section still sits that far from the top and nothing is fixed over it. Take the same off the bar's bottom space to keep the gap while the bar shows. (1.15.0) |
| `bottomBar` | `ReactNode` | — | Pinned bottom bar. Rides above the keyboard, never scrolls. |
| `scroll` | `boolean` | `true` | Wrap `children` in a `ColumnBody`. Set `false` to supply your own body — a `RowBody`, for instance. |
| `bodyClassName` / `bodyStyle` | — | — | On the scroll body. Put the page's theme-variant class here so its CSS custom properties are in scope for the content. |

`ColumnBody` and `RowBody` are the scroll regions themselves, for pages that lay themselves out.

### Keyboard and viewport insets

```tsx
useViewportInsets();                    // publish the keyboard/safe-area insets as CSS variables
<ViewportInsetsProvider>…</ViewportInsetsProvider>
useResizeToAvoidKeyboard({ enabled });  // shrink the page instead of letting the keyboard cover it
```

`revealFocusedField` (on both `useViewportInsets({ … })` and `<ViewportInsetsProvider … />`, 1.11.0)
keeps the field being typed in above the keyboard, as a native screen does: on focus, and each time
the visible viewport gets shorter, the field's nearest scrolling ancestor moves by the least amount
that leaves it `margin` px (default 16) clear of the keyboard. A field already in view is left
alone, and nothing moves while the person scrolls with the keyboard up. Off by default, because it
scrolls the page. `true`, or `{ margin }`.

```tsx
<ViewportInsetsProvider revealFocusedField />
```

`<html data-ax-keyboard="open">` — what an app shell reads to step its tab bar and floating buttons
aside — follows the keyboard itself, as the visible viewport measures it, and only while a field has
focus (1.12.0: Done on iPhone, and a pinch-zoom, left it open). Focus alone is not a keyboard
(1.12.1): a field focused from code — `input.focus()` after an await, which raises no keyboard on
iOS — leaves the flag closed until a keyboard is measured. The one head start is a field the finger
touched (the field, its label, or a box around it): that opens the flag at once, for at most a
second, since iOS's first focus measures nothing for a moment; a keyboard measured in that time
takes over, and none measured closes it again. A mouse click never opens it.

## Nested & group stacks

Render a `<NavigationStack />` inside a page of another stack — the child
auto-detects its parent. For coordinated siblings (e.g. a tab bar), wrap them in
`<GroupNavigationStack>`.

```tsx
<GroupNavigationStack
  id="main-group"
  navStack={new Map([['home', <HomeStack />], ['profile', <ProfileStack />]])}
  current={active}
  onCurrentChange={setActive}
  persist
  backStaysInTab
/>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | — | The group's id. |
| `navStack` | `Map<string, ReactElement>` | — | One stack per tab, keyed by tab id. Keep the Map stable (`useMemo`). |
| `current` | `string` | — | The tab to show. The group writes it to the URL (`?group=`) and follows the browser when Back lands on another tab's entry. |
| `onCurrentChange` | `(id) => void` | — | Told when the group changes tab itself — a Back that lands on another tab's entry. |
| `persist` | `boolean` | `false` | Remember the tab across reloads (sessionStorage). |
| `preloadAll` | `boolean` | `true` | Mount every tab up front, so switching is instant and each keeps its pages. |
| `backStaysInTab` | `boolean` | `false` | The platform's Back (Android's button, iOS's edge-swipe) pops the page of the tab on screen, like a native tab bar, instead of following the browser to whichever tab last stood on the entry it lands on. At a tab's first page, Back still goes where the browser goes. |

What a tab can rely on, whatever the props:

- **A tab is never empty.** `pop()` on a tab's first page is refused, `popUntil` that matches nothing
  keeps the first page, and a rebuild from an entry that names none of the tab's pages lands on its
  first page. Outside a group, popping the last page still hands over to the parent or `onExitStack`.
- **The app's own Back never changes tab**, and never moves another tab. A pop hands its history
  entries back with `history.go`, which the browser delivers later; when that arrives, the popping
  stack stays where it is and restamps the entry, and no other stack rebuilds from it.
- **A navigation waits for a pop still arriving.** `push` straight after `pop` is safe: the push is
  written after the browser has finished moving back, so it is not carried away by the late move.
  (It used to be; apps had to wait for the `popstate` themselves.)
- **A page reopened while it is still animating out stays open.**

## Sideways rows: a tapped card is never left hanging

```tsx
useRevealTappedInRows();              // once, near the root: every tap in any sideways row
revealInRow(element);                 // or one element, from your own code
<div className="tabs" data-no-reveal> // a row with its own policy (e.g. centring its active tab)
```

A row of chips, filters or cards that scrolls sideways cuts the one at its edge in half; tapping it
selects it and leaves it half off screen. `useRevealTappedInRows` listens once at the document and,
a frame after any tap inside a sideways-scrolling row (measured after the tap's re-render), moves
that row just far enough that the tapped control is wholly inside it, with a 12px margin.

**Sideways only, and only the row.** `Element.scrollIntoView` also scrolls the page up or down, and
fights any vertical settle running at the same moment; this changes the row's `scrollLeft` and
nothing else. Smooth unless the person prefers reduced motion. What counts as the card is the
control that was tapped (`button`, link, `role="tab"`/`option`/`radio`/`button`, `label`, or
anything marked `data-reveal`), not the icon inside it.

## Sections: go to a part of a page

A page marks a part of itself; anyone can then send people straight to it, across tabs.

```tsx
// On the Rewards page
const friendsRef = useNavSection<HTMLElement>('friends');
return <section ref={friendsRef} style={{ scrollMarginTop: 16 }}>…</section>;

// From Home: switch tab, then scroll to Friends once it is on screen
await nav.goToGroupId('rewards-stack', { section: 'friends' });
// or, within the same tab
requestNavSection('friends');
```

The request waits for the element to be visible (a tab that is still hidden shows a few frames
later), scrolls it into view once (smoothly, or instantly under reduced motion), and is then spent.
For a moment after it scrolls, the section owns its page's scroll: a tab coming back into view does not put its remembered position back over it, so it works every time, not only the first (1.15.0). Give the element `scroll-margin-top` when a header sits over the page. `pendingNavSection()` reads the
waiting request (tests, devtools).

## Scroll restoration

Each page's scroll position is captured as you scroll and restored when you return to it.

Positions are stored with the container **width** and max scroll at capture time, because a pixel
offset only means something at the width it was measured at:

| On return | Restored to |
|---|---|
| Same width | The exact offset — what the user actually saw |
| Different width | The same **proportion** of the document, clamped to its current height |

Without this, an offset captured at 1200px and replayed at 430px lands somewhere the user was never
at: narrower columns make content taller, so the same number is much earlier in the document. And if
it exceeds the new height the browser silently clamps it, so reading the value back cannot tell you
it was wrong.

**Limitation:** proportional position is not *semantic* position. If content reflows unevenly, 10%
down at 1200px is not the same paragraph as 10% down at 430px. Exactness there needs a content
anchor — remembering which element was at the top — which this does not do.

## Devtools

> Import the panel from its own entry point, so an app that never opens it does not carry its UI:
> `import { NavigationDevtools } from '@academix-admin/navigation-stack/devtools';`
> The main barrel still exports it, and will stop at 1.0.


In any non-production build, the library installs `window.__NAV_STACK__` — a JSON-safe inspector
you can use from the browser console.

```js
__NAV_STACK__.stacks()              // ['home-stack', 'profile-stack', ...]
__NAV_STACK__.snapshot('signup')    // depth, entries, top, pushDepth, historySync…
__NAV_STACK__.history()             // browser history vs. entries this library owns
__NAV_STACK__.events()              // recent navigations (ring buffer, oldest first)
__NAV_STACK__.debug()               // one pasteable blob for a bug report
```

**Watching navigation as it happens** — the answer to "I'm about to press Back, what fires?":

```js
__NAV_STACK__.trace()        // start streaming to the console
__NAV_STACK__.trace(false)   // stop
```

```
nav signup push        1->2 top=step2       pushDepth=1
nav signup lifecycle:onExit  2  top=step2   pushDepth=1
nav signup popstate    2->1 top=step1       pushDepth=0
```

Lifecycle triggers are recorded *before* the has-handlers check, so a hook that fires with nothing
attached looks different from one that never fires at all — which is the actual question when you
are auditing whether some exit path reaches your cleanup.

Two fields answer most "Back is behaving strangely" reports:

- **`pushDepth` is 0 while pages are stacked** → nothing was pushed to history, so Back will leave
  the site rather than pop a page. Different bug from Back popping twice.
- **`history().historyLength` vs `ownedEntries`** → how much of the browser's history this library
  believes it owns.

`setHistorySync(stackId, bool)` flips history behaviour at runtime with no rebuild, so you can A/B a
suspected regression on a live page: toggle, repeat the gesture, compare.

In a production build the inspector is absent by default. Set `window.__NAV_STACK_DEVTOOLS__ = true`
before the app boots to force it on — which is how the Playwright helpers (`./playwright`) drive it
against a real production bundle.

## SSR / Next.js

Both the component and its hooks are client-only; the module carries the
`'use client'` directive, so import it from client components. `isBrowser()` and
`safeWindow()` are exported for guarding your own code.

## Every other export

The sections above cover the everyday API. These are the remaining exports, grouped by what they are for. Each is public, locked by `test/public-api.test.ts`, and covered by semver.

**Pages and errors**

| Export | What it does |
|---|---|
| `NavigationErrorBoundary` | Error boundary around lazy-loaded pages, so a page that fails to load doesn't take the stack down with it. |
| `usePageSpecificLifecycle` | A page's lifecycle callbacks, cleaned up when that page leaves the stack. |
| `getGroupOverlay(groupId)` | The overlay controller for a whole group, the layer above every tab. It has the same shape as `nav.overlay`, but is addressed by group id. |
| `useOverlayEntry` | A declarative overlay: inserted on mount, removed on unmount, re-inserted when its `deps` change. By default it is bound above the page that rendered it. |

**Route maps and tags**

| Export | What it does |
|---|---|
| `aggregateNavigationMaps(...maps)` | Merges several route maps into one. |
| `createTaggedNavigation`, `getComponentsByTag`, `getAvailableTags` | A tag registry beside the route map. Tags group pages without affecting routing. |

**Paths (the URL codec, pure: no React, no DOM)**

| Export | What it does |
|---|---|
| `resolvePath` | What a URL means without rendering anything: which pages it names, which is on top, and where the stack is mounted. Use it on a server or in a redirect. |
| `buildPath(stack, navLink)` / `parsePath` | Write a stack as a path, and read it back, including what couldn't be accounted for. |
| `splitBase(path, navLink)` | Where this stack's part of the path begins, for a stack mounted under a prefix such as `/s/7R8U2A`. |
| `slugify` / `soleParamNamesOf` | Readable URL words, and the param names a path segment may omit. |

**Objects passed between pages**

| Export | What it does |
|---|---|
| `createObjectGetter`, `createReactiveObjectGetter`, `createObjectTypeGuard` | Typed, memoized getters and guards for objects passed with `provideObject` / `useObject`. |
| `useDebugObjects` | Lists the objects available in the current stack, for troubleshooting. |

**Scroll and gestures**

| Export | What it does |
|---|---|
| `scrollBroadcaster` / `useScrollBroadcast` | Every page's scroll as one stream. The tab bar's `autohide` reads it (`onScroll={(cb) => scrollBroadcaster.subscribe(cb)}`). |
| `sidewaysScrollerOf(el)` | The nearest ancestor that scrolls sideways and has room to move, or `null`. |
| `hasNativeBackGesture()` | Whether the platform already has a back gesture at the screen edge (iOS, Android), so the stack's own swipe-back steps aside. |

**Named overlays (overlays that survive a reload)**

| Export | What it does |
|---|---|
| `registerOverlayFactory(key, factory)` / `getOverlayFactory` / `clearOverlayFactories` | Register an overlay that can be rebuilt from the URL after a reload. Call it once at startup. It returns an unregister function. |
| `descriptorId`, `parseOverlays`, `serializeOverlays` | The descriptor codec: a stable id, and defensive parse and serialize of the overlay list kept in the URL. |
| `OVERLAY_FRAGMENT_KEY`, `buildFragment`, `parseFragment`, `setInFragment`, `readOverlayFragment`, `writeOverlayFragment`, `settleOverlayFragment`, `claimOverlay`, `releaseOverlay`, `isOverlayClaimed`, `overlayClaims`, `closeUnrestoredOverlay`, `resetOverlayClaims`, `resetOverlaySettle` | Re-exported from `@academix-admin/overlay-route`, where they live and are documented. |

**Devtools and tests**

| Export | What it does |
|---|---|
| `installNavDevtools()` / `navDevtools` / `devtoolsEnabled()` | The navigation recorder (see Devtools above). `devtoolsEnabled()` says whether `window.__NAV_STACK_DEVTOOLS__` turned it on. |
| `getPopHealth()` | How many pops the history log could account for (`named`) and how many fell back to counting (`counted`). An app that keeps falling back has a history writer that isn't declaring its entries. |
| `resetNavigationLedgers(stackIds?)` | Clears every history ledger in one call. Use it between tests, never in an app. |

## License

MIT © Academix
