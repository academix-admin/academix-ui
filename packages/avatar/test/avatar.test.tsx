import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Avatar, AvatarStack, initials } from '../src';

describe('initials', () => {
  it('takes the first letter of up to two words', () => {
    expect(initials('Irekanmi Ajibewa Johnson')).toBe('IA');
    expect(initials('champions league')).toBe('CL');
    expect(initials('@ire')).toBe('I');
    expect(initials('jide_ola')).toBe('JO');
    expect(initials('')).toBe('?');
    expect(initials(null)).toBe('?');
    expect(initials('Élodie')).toBe('É');
  });
});

describe('Avatar', () => {
  it('shows the picture, named', () => {
    render(<Avatar src="https://example.com/a.jpg" name="Ola Ade" />);
    const img = screen.getByRole('img', { name: 'Ola Ade' });
    expect(img.tagName).toBe('IMG');
    expect(img).toHaveAttribute('loading', 'lazy');
  });

  it('shows the initials when there is no picture, and when the picture fails', () => {
    const { rerender } = render(<Avatar name="Ola Ade" />);
    expect(screen.getByRole('img', { name: 'Ola Ade' }).textContent).toBe('OA');
    rerender(<Avatar src="https://example.com/dead.jpg" name="Ola Ade" />);
    fireEvent.error(screen.getByRole('img', { name: 'Ola Ade' }));
    expect(screen.getByRole('img', { name: 'Ola Ade' }).textContent).toBe('OA');
  });

  it('tries a new picture again after one failed', () => {
    const { rerender } = render(<Avatar src="https://example.com/dead.jpg" name="Ola" />);
    fireEvent.error(screen.getByRole('img'));
    rerender(<Avatar src="https://example.com/new.jpg" name="Ola" />);
    expect(screen.getByRole('img').tagName).toBe('IMG');
  });

  it('is circle for people and rounded for topics, at the size asked', () => {
    const { container, rerender } = render(<Avatar name="A" size={56} />);
    const el = container.firstChild as HTMLElement;
    expect(el.style.width).toBe('56px');
    expect(el.style.borderRadius).toBe('50%');
    rerender(<Avatar name="A" size={50} shape="rounded" />);
    expect((container.firstChild as HTMLElement).style.borderRadius).toBe('14px');
  });

  it('stays out of the accessibility tree when its name is written beside it', () => {
    const { container } = render(<Avatar name="Ola" alt="" />);
    expect((container.firstChild as HTMLElement).getAttribute('aria-hidden')).toBe('true');
  });
});

describe('AvatarStack', () => {
  it('shows up to max faces, then +N, with one name for the whole row', () => {
    render(<AvatarStack people={[{ name: 'Ola' }, { name: 'Ire' }, { name: 'Ade' }, { name: 'Bimpe' }, { name: 'Tunde' }]} max={3} />);
    const stack = screen.getByRole('img', { name: 'Ola, Ire, Ade +2' });
    expect(stack.textContent).toContain('+2');
  });
});
