// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

/*
  DR-20: a dialog opened by state has no `DialogTrigger`, so Radix had nowhere to return the focus and a keyboard user
  landed at the top of the page after «رفض الطلب» or «إلغاء الطلب».
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Page({ autoFocus }: { autoFocus: boolean }) {
  const [open, setOpen] = useState(false);
  return createElement(
    'div',
    null,
    createElement('button', { type: 'button', id: 'opener', onClick: () => setOpen(true) }, 'Reject'),
    // Mounted only while open, as the request sheet mounts its dialogs.
    open
      ? createElement(Dialog, {
          open: true,
          onOpenChange: setOpen,
          children: createElement(
            DialogContent,
            null,
            createElement(DialogTitle, null, 'Title'),
            createElement(DialogDescription, null, 'Description'),
            createElement('textarea', { autoFocus }),
          ),
        })
      : null,
  );
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a dialog with no trigger', () => {
  it.each([true, false])('gives the focus back to what opened it (autoFocus: %s)', async (autoFocus) => {
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    await act(async () => root.render(createElement(Page, { autoFocus })));
    const opener = document.getElementById('opener') as HTMLButtonElement;
    opener.focus();
    await act(async () => opener.click());
    await settle();
    expect(document.querySelector('[role="dialog"]')?.contains(document.activeElement)).toBe(true);

    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
    act(() => root.unmount());
  });
});
