/**
 * Reported live (academix-web sign-up, 20 Dec): typing a PIN made the page jump with every digit. Each
 * move to the next box was a plain focus(), and the browser scrolled the box into view; on a phone
 * that panned the visible viewport. Every move PinInput makes itself must not scroll.
 */
import React, { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { PinInput } from '../src/index';

function Harness({ error = false }: { error?: boolean }) {
  const [value, setValue] = useState('');
  return <PinInput value={value} onChange={setValue} error={error} autoFocus={false} />;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('moving between boxes never scrolls', () => {
  it('advancing after a digit and stepping back on Backspace pass preventScroll', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const { container } = render(<Harness />);
    const boxes = container.querySelectorAll('input');

    fireEvent.change(boxes[0], { target: { value: '4' } });
    fireEvent.change(boxes[1], { target: { value: '8' } });
    fireEvent.keyDown(boxes[2], { key: 'Backspace' });

    expect(focus).toHaveBeenCalled();
    for (const call of focus.mock.calls) {
      expect(call[0], 'every move passes { preventScroll: true }').toEqual({ preventScroll: true });
    }
  });

  it('a tap on a later box, sent back to the first empty one, does not scroll either', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const { container } = render(<Harness />);
    const boxes = container.querySelectorAll('input');
    fireEvent.focus(boxes[4]);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
