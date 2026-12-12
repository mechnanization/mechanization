// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { BillFineView } from '@mechanization/shared-schemas';
import { FineBillMark } from '@/components/fine-bill-mark';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  «غرامة مخالفة» on a bill (BF-41): the chip, the type in the page's language, the report it rests on, the property and the
  «FIN-» number. A bill that is not a fine draws nothing, so a list can mount it on every row.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FINE: BillFineView = {
  number: 'FIN-2612-0001',
  typeNameAr: 'بناء مخالف',
  typeNameEn: 'Unlicensed construction',
  referenceNumber: '125/2026',
  referenceDate: null,
  violationDate: '2026-11-20',
  propertyNumber: '1553',
  unitCode: 'B1-3',
};

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(locale: 'ar' | 'en', fine: BillFineView | null | undefined, invoiceNumber?: string): Promise<void> {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(FineBillMark, { fine, invoiceNumber }),
      }),
    );
  });
}

describe('the fine’s mark on a bill', () => {
  it('says what it is, in Arabic: the chip, the type, the report, the parcel and the unit', async () => {
    await render('ar', FINE, 'FIN-2612-0001');
    const text = container.textContent ?? '';
    expect(text).toContain('غرامة مخالفة');
    expect(text).toContain('بناء مخالف');
    expect(text).toContain('محضر 125/2026');
    expect(text).toContain('عقار 1553');
    expect(text).toContain('B1-3');
    expect(text).toContain('FIN-2612-0001');
  });

  it('says it in English with the English name of the type', async () => {
    await render('en', FINE);
    const text = container.textContent ?? '';
    expect(text).toContain('Violation fine');
    expect(text).toContain('Unlicensed construction');
    expect(text).toContain('report 125/2026');
    expect(text).toContain('Parcel 1553');
    // Without the bill's number, none is drawn.
    expect(text).not.toContain('FIN-');
  });

  it('falls back to the Arabic name of a type with no English one', async () => {
    await render('en', { ...FINE, typeNameEn: null });
    expect(container.textContent).toContain('بناء مخالف');
  });

  it('draws nothing for a bill that is not a fine', async () => {
    await render('ar', null);
    expect(container.innerHTML).toBe('');
    await render('ar', undefined);
    expect(container.innerHTML).toBe('');
  });
});
