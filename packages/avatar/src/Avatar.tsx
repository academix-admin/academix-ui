import React, { useEffect, useState } from 'react';

/**
 * AVATAR: a person or a topic, in a picture.
 *
 * The picture when there is one; the initials when there is not, AND when the picture fails to load
 * (a dead link must never show a broken-image icon). Styled inline, so it renders right on the server
 * and needs no stylesheet; colours come from CSS variables, so a theme switch is a variable change:
 *
 *   --ax-avatar-bg   (fallback --accent-soft, then #e6f1e8)   initials background
 *   --ax-avatar-fg   (fallback --accent, then #1b6b2a)        initials colour
 *   --ax-avatar-ring (fallback --bg, then #fff)               the ring between stacked faces
 */

/** Up to `max` initials from a name ("Irekanmi Ajibewa" → "IA"; "@ire" → "I"; "" → "?"). */
export function initials(name?: string | null, max = 2): string {
  const words = (name ?? '').replace(/^@+/, '').trim().split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, max).map((w) => Array.from(w)[0]?.toUpperCase() ?? '').join('');
  return letters || '?';
}

export interface AvatarProps {
  /** The picture. Empty, null or failing to load: the initials show instead. */
  src?: string | null;
  /** Whose (or which topic's) picture: the initials, and the accessible name unless `alt`. */
  name?: string | null;
  /** Width and height in px. Default 40. */
  size?: number;
  /** `'circle'` (people, default) or `'rounded'` (topics, things). */
  shape?: 'circle' | 'rounded';
  /** The image's accessible text. Default: `name`. Pass `''` when the name is already written beside it. */
  alt?: string;
  /** A ring round it (for stacks and over coloured backgrounds). */
  ring?: boolean;
  className?: string;
  style?: React.CSSProperties;
  imgClassName?: string;
}

export function Avatar({ src, name, size = 40, shape = 'circle', alt, ring = false, className, style, imgClassName }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const showImage = !!src && !failed;
  const label = alt ?? name ?? '';
  const radius = shape === 'circle' ? '50%' : `${Math.round(size * 0.28)}px`;
  const box: React.CSSProperties = {
    width: size,
    height: size,
    flex: 'none',
    borderRadius: radius,
    overflow: 'hidden',
    display: 'inline-grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    background: 'var(--ax-avatar-bg, var(--accent-soft, #e6f1e8))',
    color: 'var(--ax-avatar-fg, var(--accent, #1b6b2a))',
    fontSize: Math.max(10, Math.round(size * 0.38)),
    fontWeight: 800,
    lineHeight: 1,
    letterSpacing: '0.02em',
    userSelect: 'none',
    boxShadow: ring ? '0 0 0 2px var(--ax-avatar-ring, var(--bg, #fff))' : undefined,
    ...style,
  };
  return (
    <span className={className ? `ax-avatar ${className}` : 'ax-avatar'} style={box} data-shape={shape}
      role={showImage ? undefined : label ? 'img' : undefined} aria-label={showImage ? undefined : label || undefined}
      aria-hidden={!label || undefined}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={label}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className={imgClassName}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}

export interface AvatarStackProps {
  people: { src?: string | null; name?: string | null; key?: string }[];
  /** How many faces before "+N". Default 4. */
  max?: number;
  size?: number;
  /** How much each face overlaps the one before, as a share of `size`. Default 0.3. */
  overlap?: number;
  /** The whole stack's accessible name ("Ire, Ola and 3 more"). Default: the names, then the count. */
  label?: string;
  className?: string;
}

/** A row of faces with "+N" for the rest: who is in a game, who liked a quiz. */
export function AvatarStack({ people, max = 4, size = 28, overlap = 0.3, label, className }: AvatarStackProps) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const names = shown.map((p) => p.name).filter(Boolean) as string[];
  const auto = names.length ? (rest > 0 ? `${names.join(', ')} +${rest}` : names.join(', ')) : undefined;
  return (
    <span className={className ? `ax-avatar-stack ${className}` : 'ax-avatar-stack'} role="img" aria-label={label ?? auto}
      style={{ display: 'inline-flex', alignItems: 'center' }}>
      {shown.map((p, i) => (
        <Avatar key={p.key ?? `${p.name}-${i}`} src={p.src} name={p.name} size={size} alt="" ring
          style={{ marginLeft: i === 0 ? 0 : -Math.round(size * overlap) }} />
      ))}
      {rest > 0 && (
        <span aria-hidden="true" style={{
          marginLeft: -Math.round(size * overlap), minWidth: size, height: size, padding: '0 6px', boxSizing: 'border-box',
          borderRadius: 999, display: 'inline-grid', placeItems: 'center', fontSize: Math.max(10, Math.round(size * 0.36)),
          fontWeight: 800, background: 'var(--ax-avatar-more-bg, var(--sunken, #eef0f2))', color: 'var(--ax-avatar-more-fg, var(--muted, #5b6168))',
          boxShadow: '0 0 0 2px var(--ax-avatar-ring, var(--bg, #fff))',
        }}>+{rest}</span>
      )}
    </span>
  );
}
