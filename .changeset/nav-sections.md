---
"@academix-admin/navigation-stack": minor
---

Sections: go to a part of a page, not just the page. `useNavSection(id)` marks an element;
`requestNavSection(id)` (or `nav.goToGroupId(group, { section })`) scrolls it into view once it is on
screen, waiting for a hidden tab to show. Additive: `goToGroupId` takes an optional second argument.
