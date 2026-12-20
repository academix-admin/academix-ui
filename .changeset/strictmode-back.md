---
'@academix-admin/navigation-stack': patch
---

Browser Back works in React StrictMode (every Next.js app in development). StrictMode mounts, unmounts
and mounts again; disposing on that first unmount deleted the stack's registry entry, the remount made
a new one, and the stack's api kept writing to the old one, so the popstate handler restored a stack
nobody drew: the URL went back and the page stayed (academix-web's login and sign-up). A stack is now
disposed a microtask after it unmounts unless it mounts again first; a real unmount still disposes
before anything else runs. Test: `back-to-first-entry-next.test.tsx` (with and without StrictMode,
persist on and off, a first entry carrying Next.js state).
