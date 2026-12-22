/**
 * THE PUBLIC SURFACE, LOCKED. Adding or removing an export is a decision: change this on purpose.
 */
import { describe, it, expect } from 'vitest';
import * as api from '../src/index';

const PUBLIC_EXPORTS = ['Avatar', 'AvatarStack', 'initials'];

describe('public API', () => {
  it('exports exactly what the README documents', () => {
    expect(Object.keys(api).sort()).toEqual([...PUBLIC_EXPORTS].sort());
  });
});
