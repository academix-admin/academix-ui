/**
 * THE PARTS ARE PUBLIC. Apps style these class names (README, "Styling the parts"), so renaming or
 * dropping one breaks them silently — no type error, just an unstyled screen. This fails first.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PARTS = ['ax-toast-viewport', 'ax-toast', 'ax-toast__icon', 'ax-toast__body', 'ax-toast__title', 'ax-toast__message', 'ax-toast__action', 'ax-toast__close'];

function source(dir: string): string {
  return readdirSync(dir)
    .map((f) => join(dir, f))
    .map((p) => (statSync(p).isDirectory() ? source(p) : /\.(tsx?|css)$/.test(p) ? readFileSync(p, 'utf8') : ''))
    .join('\n');
}

describe('styling the parts', () => {
  const src = source(join(__dirname, '..', 'src'));
  it.each(PARTS)('still draws .%s', (part) => {
    expect(src).toMatch(new RegExp(`["'\`\\s.]${part}(?![\\w-])`));
  });
});
