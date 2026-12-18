import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast, type ToastApi } from '../src';

let api: ToastApi;
function Grab() {
  api = useToast();
  return null;
}
function setup(props: React.ComponentProps<typeof ToastProvider> = {}) {
  return render(
    <ToastProvider {...props}>
      <Grab />
    </ToastProvider>,
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
});

describe('ToastProvider + useToast', () => {
  it('shows a message and returns its id', () => {
    setup();
    let id = '';
    act(() => {
      id = api.show({ message: 'Saved' });
    });
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(id).toMatch(/^ax-toast-/);
  });

  it('announces errors and warnings as alerts, info and success as status', () => {
    setup();
    act(() => {
      api.show({ id: 'a', message: 'Failed', tone: 'error' });
      api.show({ id: 'b', message: 'Careful', tone: 'warning' });
      api.show({ id: 'c', message: 'Done', tone: 'success' });
    });
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Done');
    expect(screen.getAllByRole('alert')[0].closest('.ax-toast-viewport')).toHaveAttribute('aria-label', 'Notifications');
  });

  it('goes by itself after its duration; 0 keeps it', () => {
    setup({ duration: 4000 });
    act(() => {
      api.show({ id: 'gone', message: 'Gone soon' });
      api.show({ id: 'stays', message: 'Stays', duration: 0 });
    });
    act(() => vi.advanceTimersByTime(3999));
    expect(screen.getByText('Gone soon')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Gone soon')).toBeNull();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Stays')).toBeInTheDocument();
  });

  it('the same id replaces the toast, and the old timer cannot remove the new one', () => {
    setup({ duration: 4000 });
    act(() => {
      api.show({ id: 'err', message: 'First' });
    });
    act(() => vi.advanceTimersByTime(3000));
    act(() => {
      api.show({ id: 'err', message: 'Second' });
    });
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getAllByText('Second')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1500)); // the first toast's 4 s have passed
    expect(screen.getByText('Second')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2500)); // the second toast's own 4 s
    expect(screen.queryByText('Second')).toBeNull();
  });

  it('pauses while hovered and resumes with the time that was left', () => {
    setup({ duration: 4000 });
    act(() => {
      api.show({ message: 'Read me' });
    });
    act(() => vi.advanceTimersByTime(3000));
    const toast = screen.getByText('Read me').closest('.ax-toast')!;
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText('Read me')).toBeInTheDocument();
    fireEvent.mouseLeave(toast);
    act(() => vi.advanceTimersByTime(999));
    expect(screen.getByText('Read me')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Read me')).toBeNull();
  });

  it('pauses while focus is inside it', () => {
    setup({ duration: 1000 });
    act(() => {
      api.show({ message: 'Focus me' });
    });
    fireEvent.focus(screen.getByRole('button', { name: 'Close' }));
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByText('Focus me')).toBeInTheDocument();
  });

  it('the close button and Escape close it, and onDismiss runs once each', () => {
    setup({ closeLabel: 'Fermer' });
    const first = vi.fn();
    const second = vi.fn();
    act(() => {
      api.show({ id: 'one', message: 'One', onDismiss: first });
      api.show({ id: 'two', message: 'Two', onDismiss: second });
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Fermer' })[0]);
    expect(screen.queryByText('One')).toBeNull();
    fireEvent.keyDown(screen.getByText('Two'), { key: 'Escape' });
    expect(screen.queryByText('Two')).toBeNull();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a replaced toast is told it went', () => {
    setup();
    const old = vi.fn();
    act(() => {
      api.show({ id: 'x', message: 'Old', onDismiss: old });
      api.show({ id: 'x', message: 'New' });
    });
    expect(old).toHaveBeenCalledTimes(1);
  });

  it('an action runs and closes the toast', () => {
    setup();
    const undo = vi.fn();
    act(() => {
      api.show({ message: 'Deleted', action: { label: 'Undo', onClick: undo } });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Deleted')).toBeNull();
  });

  it('keeps at most `max`, dropping the oldest', () => {
    setup({ max: 2 });
    act(() => {
      api.show({ message: 'A' });
      api.show({ message: 'B' });
      api.show({ message: 'C' });
    });
    expect(screen.queryByText('A')).toBeNull();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();
  });

  it('dismiss and clear', () => {
    setup();
    act(() => {
      api.show({ id: 'a', message: 'A' });
      api.show({ id: 'b', message: 'B' });
    });
    act(() => api.dismiss('a'));
    expect(screen.queryByText('A')).toBeNull();
    act(() => api.clear());
    expect(screen.queryByText('B')).toBeNull();
    expect(document.querySelector('.ax-toast-viewport')).toBeNull();
  });

  it('title, custom icon, no icon, placement and theme', () => {
    setup({ placement: 'bottom', theme: 'dark' });
    act(() => {
      api.show({ id: 'a', title: 'Offline', message: 'Reconnecting', icon: <i data-testid="custom" /> });
      api.show({ id: 'b', message: 'Plain', icon: null });
    });
    expect(screen.getByText('Offline')).toHaveClass('ax-toast__title');
    expect(screen.getByTestId('custom')).toBeInTheDocument();
    expect(screen.getByText('Plain').closest('.ax-toast')!.querySelector('.ax-toast__icon')).toBeNull();
    const viewport = document.querySelector('.ax-toast-viewport')!;
    expect(viewport).toHaveAttribute('data-placement', 'bottom');
    expect(viewport).toHaveAttribute('data-theme', 'dark');
  });

  it('classNames reach every part', () => {
    setup({
      classNames: { viewport: 'v', toast: 't', icon: 'i', body: 'b', message: 'm', close: 'c', action: 'a', title: 'h' },
    });
    act(() => {
      api.show({ title: 'T', message: 'M', action: { label: 'Act', onClick() {} } });
    });
    for (const cls of ['v', 't', 'i', 'b', 'm', 'c', 'a', 'h']) {
      expect(document.querySelector(`.${cls}`)).not.toBeNull();
    }
  });

  it('injects its stylesheet once', () => {
    setup();
    expect(document.head.querySelectorAll('style[data-ax-toast]').length).toBe(1);
  });

  it('useToast outside a provider says so', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Grab />)).toThrow('useToast must be used inside <ToastProvider>.');
    spy.mockRestore();
  });
});
