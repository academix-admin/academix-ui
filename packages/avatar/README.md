# @academix-admin/avatar

A person or a topic, in a picture. The picture when there is one; the initials when there is not, and
when the picture fails to load (never a broken-image icon). Inline styles, so it renders right on the
server with no stylesheet; theme colours by CSS variables. React 18 and 19.

```bash
npm install @academix-admin/avatar
```

```tsx
import { Avatar, AvatarStack, initials } from '@academix-admin/avatar';

<Avatar src={user.image} name={user.name} />                       // a person: a circle, 40px
<Avatar src={topic.image} name={topic.title} shape="rounded" size={48} />  // a topic
<Avatar name={user.name} alt="" />   // decorative: the name is written beside it
<AvatarStack people={members.map((m) => ({ src: m.image, name: m.name }))} max={4} />  // faces, then +N
initials('Irekanmi Ajibewa');        // "IA"
```

## Avatar

| Prop | Default | |
|---|---|---|
| `src` | | The picture. Empty, null or failing: the initials show |
| `name` | | The initials, and the accessible name unless `alt` |
| `size` | `40` | Width and height, px |
| `shape` | `'circle'` | `'rounded'` for topics and things |
| `alt` | `name` | `''` when the name is already written beside it (then it is hidden from screen readers) |
| `ring` | `false` | A ring round it, for stacks and coloured backgrounds |
| `className`, `style`, `imgClassName` | | |

A new `src` is tried again after an earlier one failed. Images load lazily.

## AvatarStack

`people` (`{ src, name, key? }[]`), `max` (4), `size` (28), `overlap` (0.3 of `size`), `label` (the
row's accessible name; default the names shown, then `+N`).

## Theme

| Variable | Fallback |
|---|---|
| `--ax-avatar-bg` | `--accent-soft`, then `#e6f1e8` |
| `--ax-avatar-fg` | `--accent`, then `#1b6b2a` |
| `--ax-avatar-ring` | `--bg`, then `#fff` |
| `--ax-avatar-more-bg` / `--ax-avatar-more-fg` | `--sunken` / `--muted` |

## License

MIT
