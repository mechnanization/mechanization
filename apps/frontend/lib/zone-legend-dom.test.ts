// @vitest-environment jsdom
import { createElement, type ComponentProps } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZoneLegend } from '@/components/admin/zone-legend';
import type { ZoneSummary } from '@/lib/api-client';
import en from '@/messages/en.json';

const zone = (id: string, name: string, parcelCount: number): ZoneSummary => ({
  id, name, parcelCount, code: id, color: '#2563eb', description: null, createdAt: '2026-01-01', updatedAt: '2026-01-01',
});

const handlers = {
  onVisibleChange: vi.fn(), onLabelsVisibleChange: vi.fn(), onSelectZone: vi.fn(), onOpenZoneInfo: vi.fn(), onClose: vi.fn(),
};
let shortScreen = false;

const panel = (props: Partial<ComponentProps<typeof ZoneLegend>> = {}) =>
  render(
    createElement(
      NextIntlClientProvider,
      { locale: 'en', messages: en } as never,
      createElement(ZoneLegend, {
        zones: [zone('n', 'North', 1), zone('s', 'South', 1280)],
        visible: true, labelsVisible: true, activeZoneId: null, ...handlers, ...props,
      }),
    ),
  );

beforeEach(() => {
  shortScreen = false;
  vi.stubGlobal('matchMedia', () => ({ matches: shortScreen }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('the sectors panel on the map', () => {
  it('cuts the map to a sector and puts all of them back', () => {
    panel({ activeZoneId: 's' });
    expect(button(/South.*1,280 parcels/).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button(/North.*1 parcel$/));
    fireEvent.click(button('All sectors'));
    expect(handlers.onSelectZone.mock.calls).toEqual([['n'], [null]]);
  });

  it('draws no names without their sectors', () => {
    panel({ visible: false });
    const names = button('Names') as HTMLButtonElement;
    expect([names.disabled, names.getAttribute('aria-pressed')]).toEqual([true, 'false']);
    fireEvent.click(button('On the map'));
    expect(handlers.onVisibleChange).toHaveBeenCalledWith(true);
  });

  it('folds and closes without touching the map', () => {
    panel();
    const heading = button(/^Sectors/);
    fireEvent.click(heading);
    expect(heading.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button('Close the sectors panel'));
    expect(handlers.onClose).toHaveBeenCalledOnce();
    expect(handlers.onVisibleChange).not.toHaveBeenCalled();
    expect(handlers.onSelectZone).not.toHaveBeenCalled();
  });

  it('starts folded on a screen too short for it', () => {
    shortScreen = true;
    panel();
    expect(button(/^Sectors/).getAttribute('aria-expanded')).toBe('false');
  });

  it('says so when there are none', () => {
    panel({ zones: [] });
    expect(screen.getByText('No sectors yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Names' })).toBeNull();
  });
});
