// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarList } from '@/components/admin/dashboard/bar-list';

/* DR-11 (D3-719): the bar list the dashboard's cards share. The number carries the value; the bar is a picture of it. */

const draw = (rows: Array<{ key: string; label: string; value: number }>) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(createElement(BarList, { rows }));
  return host;
};
const widths = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('[aria-hidden] > span')].map((bar) => bar.style.width);

describe('BarList', () => {
  it('pairs each name with its count, and measures the bars against the largest', () => {
    const host = draw([
      { key: 'a', label: 'Rented out', value: 1200 },
      { key: 'b', label: 'Vacant', value: 300 },
    ]);
    expect([...host.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Rented out', 'Vacant']);
    expect([...host.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['1,200', '300']);
    expect(widths(host)).toEqual(['100%', '25%']);
  });

  it('measures against a given ceiling, shows the words it is handed, and says «—» for no value', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(
      createElement(BarList, { max: 100, rows: [{ key: 'a', label: 'A', value: 25, shown: '25%' }, { key: 'b', label: 'B', value: null, shown: '—' }] }),
    );
    expect([...host.querySelectorAll('dd')].map((dd) => dd.textContent)).toEqual(['25%', '—']);
    expect(widths(host)).toEqual(['25%', '0%']);
  });

  it('draws empty bars, not broken ones, when every count is zero', () => {
    expect(widths(draw([{ key: 'a', label: 'Vacant', value: 0 }]))).toEqual(['0%']);
  });
});
