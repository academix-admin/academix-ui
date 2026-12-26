---
"@academix-admin/navigation-stack": patch
---

`onResume` fires on every way back to a page, once. It was missed when a tab was returned to and the page had no `onPause`, on the browser's Back (and a phone's back gesture), and after `popToRoot` and `popUntil`; only `pop` told the page.
