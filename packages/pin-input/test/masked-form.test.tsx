/**
 * Reported live (academix-web Google sign-up, 23 Dec): with the PIN hidden, "Create account" did nothing
 * but show "Please match the requested format". A hidden box holds `*` and every box carried
 * pattern="[0-9]*", so the form around it could not submit until the PIN was revealed.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { PinInput } from '../src/index';

afterEach(cleanup);

const inForm = (props: { mask?: boolean; revealed?: boolean }) =>
  render(<form><PinInput value="048291" onChange={() => {}} autoFocus={false} {...props} /></form>);

describe('a hidden PIN never blocks its form', () => {
  it('masked: the boxes show * and the form is valid', () => {
    const { container } = inForm({ mask: true });
    const boxes = Array.from(container.querySelectorAll('input'));
    expect(boxes.map((b) => b.value).join('')).toBe('******');
    expect(boxes.every((b) => !b.hasAttribute('pattern'))).toBe(true);
    expect(container.querySelector('form')!.checkValidity()).toBe(true);
  });

  it('revealed or unmasked: digits only still applies', () => {
    for (const props of [{ mask: true, revealed: true }, {}]) {
      const { container } = inForm(props);
      const boxes = Array.from(container.querySelectorAll('input'));
      expect(boxes.every((b) => b.getAttribute('pattern') === '[0-9]*')).toBe(true);
      expect(container.querySelector('form')!.checkValidity()).toBe(true);
      cleanup();
    }
  });
});
