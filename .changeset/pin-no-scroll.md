---
'@academix-admin/pin-input': patch
---

Moving between boxes never scrolls: every focus PinInput makes itself passes `preventScroll`. A plain
focus() let the browser scroll the box into view after each digit, and on a phone the page jumped with
every digit (academix-web sign-up). Test: `focus-no-scroll.test.tsx`.
