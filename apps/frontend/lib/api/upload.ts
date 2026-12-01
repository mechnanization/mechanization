import { ApiRequestError, API_URL, ANSWERED_401, exchangeStaffToken, type ApiError } from './core';

/** The body of an upload that could not be read: the refusal a screen shows is the generic one. */
const UNREADABLE_REFUSAL = { code: 'UNKNOWN', message: 'تعذّر إتمام الطلب. حاول مرة أخرى.' } as const;

/**
 * Sends a multipart form to a staff route and reports how much of it has gone
 * (`onProgress`, 0 to 1). It is `XMLHttpRequest` and not `fetch` because `fetch`
 * cannot say how far an upload has got, and a ten-megabyte photo over a village
 * connection is a minute of nothing without it.
 *
 * It renews the session the way `apiFetch` does: a 401 that is not an answer
 * exchanges the token and sends the form once more with the new one. A form can
 * go twice. `path` is the route under the municipality, with its query string.
 */
export function uploadWithProgress<T>(
  tenant: string,
  token: string,
  path: string,
  form: FormData,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<T> {
  const url = `${API_URL}/t/${tenant}${path}`;

  const attempt = (bearer: string, exchangesLeft: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('POST', url);
      request.setRequestHeader('Authorization', `Bearer ${bearer}`);
      request.responseType = 'text';

      request.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) options.onProgress?.(event.loaded / event.total);
      };
      request.onerror = () =>
        reject(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال. تحقّق من الشبكة وحاول مرة أخرى.' }));
      request.onabort = () => reject(new DOMException('The upload was cancelled', 'AbortError'));
      request.onload = () => {
        let body: unknown;
        try {
          body = JSON.parse(request.responseText);
        } catch {
          body = undefined;
        }

        if (request.status >= 200 && request.status < 300) {
          resolve(body as T);
          return;
        }

        const refusal = (body as ApiError | undefined) ?? UNREADABLE_REFUSAL;
        if (request.status === 401 && exchangesLeft > 0 && !(refusal.code && ANSWERED_401.has(refusal.code))) {
          exchangeStaffToken(tenant, bearer).then(
            (fresh) =>
              fresh && fresh.token !== bearer
                ? resolve(attempt(fresh.token, 0))
                : reject(new ApiRequestError(request.status, refusal)),
            reject,
          );
          return;
        }
        reject(new ApiRequestError(request.status, refusal));
      };

      options.signal?.addEventListener('abort', () => request.abort(), { once: true });
      request.send(form);
    });

  return attempt(token, 1);
}
