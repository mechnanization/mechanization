// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStaffQuery } from '@/lib/use-staff-query';

/*
  D3-201: `enabled` makes no read for a list that belongs to a feature the platform has not enabled, whose API answers
  404. It is not a null token: the token is there, and the read still must not go out.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {}, replace() {}, prefetch() {} }) }));

const roots: Root[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

async function mountRead(enabled: boolean | undefined, token: string | null = 'tok') {
  const read = vi.fn(async () => ({ zones: ['a'] }));
  const seen: { data: unknown; loading: boolean }[] = [];
  function Probe() {
    const result = useStaffQuery({
      queryKey: ['zones', `t-${String(enabled)}-${String(token)}`],
      queryFn: read,
      tenant: 't',
      base: '/t/ar/admin',
      token,
      errorMessage: 'failed',
      ...(enabled === undefined ? {} : { enabled }),
    });
    seen.push({ data: result.data, loading: result.loading });
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(createElement(QueryClientProvider, { client, children: createElement(Probe) })));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  return { read, last: seen[seen.length - 1]! };
}

describe('useStaffQuery’s enabled', () => {
  it('reads by default and when enabled', async () => {
    for (const enabled of [undefined, true]) {
      const { read, last } = await mountRead(enabled);
      expect(read, String(enabled)).toHaveBeenCalledTimes(1);
      expect(last.data).toEqual({ zones: ['a'] });
    }
  });

  it('makes no read when disabled, even with a session', async () => {
    const { read, last } = await mountRead(false);
    expect(read).not.toHaveBeenCalled();
    expect(last.data).toBeUndefined();
  });

  it('still waits for the token when enabled', async () => {
    const { read } = await mountRead(true, null);
    expect(read).not.toHaveBeenCalled();
  });
});
