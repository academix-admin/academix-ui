import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requestNavSection, useNavSection, pendingNavSection } from '../src';

function Section({ id }: { id: string }) {
  const ref = useNavSection<HTMLDivElement>(id, 5);
  return <div ref={ref} data-testid={id}>{id}</div>;
}

describe('sections: go to a part of a page', () => {
  beforeEach(() => {
    // jsdom lays nothing out: treat every element as on screen.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('scrolls the marked section into view when asked, once', () => {
    const { getByTestId } = render(<><Section id="top" /><Section id="friends" /></>);
    act(() => requestNavSection('friends'));
    expect(getByTestId('friends').scrollIntoView).toHaveBeenCalledTimes(1);
    expect(pendingNavSection()).toBeNull();
  });

  it('waits for a section that mounts later', () => {
    act(() => requestNavSection('later'));
    expect(pendingNavSection()).toBe('later');
    const { getByTestId } = render(<Section id="later" />);
    expect(getByTestId('later').scrollIntoView).toHaveBeenCalledTimes(1);
    expect(pendingNavSection()).toBeNull();
  });
});
