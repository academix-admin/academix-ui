---
"@academix-admin/navigation-bar": patch
---

Autohide no longer hides the bar while someone types. Opening a keyboard scrolls the page to show the
focused field, which autohide read as "scrolled down"; closing the keyboard rarely scrolls back up, so
the bar stayed hidden behind the floating button. Now scroll while a text field has focus (or while
`html[data-ax-keyboard="open"]`, set by navigation-stack's ViewportInsetsProvider) is ignored, and the
bar shows again when typing ends.
