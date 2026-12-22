import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { requestNavSection, useNavSection, pendingNavSection } from '../src';
import { sectionClaims } from '../src/scroll/sections';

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

  it('goes there every time it is asked, not only the first (1.15.0)', () => {
    const { getByTestId } = render(<div data-testid="page"><Section id="again" /></div>);
    act(() => requestNavSection('again'));
    act(() => requestNavSection('again'));
    expect(getByTestId('again').scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it("owns its page's scroll for a moment, so a remembered position is not put back over it", () => {
    const { getByTestId } = render(<><div data-testid="page"><Section id="owned" /></div><div data-testid="other" /></>);
    act(() => requestNavSection('owned'));
    expect(sectionClaims(getByTestId('page'))).toBe(true);
    expect(sectionClaims(getByTestId('other'))).toBe(false);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 2000);
    expect(sectionClaims(getByTestId('page'))).toBe(false);
    vi.restoreAllMocks();
  });
});
