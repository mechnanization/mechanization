import type { RequestFormRef, RequestType } from '@mechanization/shared-schemas';

/**
 * What a request is called on a screen: its form's name in the page's language, falling back to Arabic (every request is on
 * a form since the built-in types went, open decisions §29 F1). The type label stands in only for a request that has no
 * form to name it — never one filed after 0120.
 */
export function requestTitle(
  request: { form: Pick<RequestFormRef, 'nameAr' | 'nameEn'> | null; requestType: RequestType },
  locale: string,
  typeLabels: Record<RequestType, string>,
): string {
  const { form } = request;
  if (form) return locale === 'en' && form.nameEn ? form.nameEn : form.nameAr;
  return typeLabels[request.requestType];
}

/**
 * A request number inside a sentence: isolated left to right, and joined at its hyphens so a narrow dialog never breaks
 * it over two lines, which in Arabic read as two numbers.
 */
export function unbrokenNumber(requestNumber: string): string {
  return `\u2066${requestNumber.replace(/-/g, '\u2060-\u2060')}\u2069`;
}
