'use client';

import { useEffect } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ApiRequestError, logApiError } from './api/core';
import { refusalOf } from './use-staff-query';

/**
 * One read on a console screen: the staff screens' `useStaffQuery`, for the operator's session.
 *
 * What differs is what is *not* here. There is no tenant in the key and no token passed in: the access
 * token is the console's own, in memory, and `platformFetch` reads it and renews it (once, on a 401) itself.
 * A read that still comes back 401 means the renewal was refused and the session is already cleared, so the
 * gate (`usePlatformGate`) is what sends the operator to the sign-in page; this hook only stops asking.
 *
 * The key always starts with `'platform'`, so a write can invalidate every console read by that prefix
 * and nothing here can collide with a municipality's keys in a shared client.
 */
export interface PlatformQueryResult<T> {
  data: T | undefined;
  /** True only while there is nothing to show: the first load. */
  loading: boolean;
  /** True whenever a request is outstanding, a background refresh included. */
  fetching: boolean;
  /** The caller's own message, or null. Never the API's text. */
  error: string | null;
  /** The API's own words for a refusal it gave a specific code for, else null. */
  refusal: string | null;
  /** The read never reached the server (status 0): a connection problem, not a refusal. */
  offline: boolean;
  /** The refusal's status, when the server answered. */
  status: number | null;
  refetch: () => void;
}

export function usePlatformQuery<T>({
  queryKey,
  queryFn,
  errorMessage,
  keepPrevious = false,
  refreshMs,
  enabled = true,
}: {
  /** Every parameter that changes the answer. `'platform'` is put in front of it. */
  queryKey: readonly unknown[];
  queryFn: (signal: AbortSignal) => Promise<T>;
  /** What the screen says if the read fails. */
  errorMessage: string;
  /** Keeps the last page on screen while the next one loads: for a server-paged table. */
  keepPrevious?: boolean;
  /**
   * Re-reads this many milliseconds apart (paused in a hidden tab): for a status that moves on its own.
   * A function decides from the last answer, so a read stops asking once what it waits for has happened.
   */
  refreshMs?: number | false | ((data: T | undefined) => number | false);
  enabled?: boolean;
}): PlatformQueryResult<T> {
  const query = useQuery({
    queryKey: ['platform', ...queryKey],
    queryFn: ({ signal }) => queryFn(signal),
    enabled,
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    ...(refreshMs
      ? { refetchInterval: typeof refreshMs === 'function' ? (current: { state: { data: T | undefined } }) => refreshMs(current.state.data) : refreshMs }
      : {}),
  });

  const { error } = query;
  useEffect(() => {
    if (error) logApiError(error);
  }, [error]);

  return {
    data: query.data,
    loading: query.isPending && enabled,
    fetching: query.isFetching,
    error: error ? errorMessage : null,
    refusal: refusalOf(error),
    offline: error instanceof ApiRequestError && error.status === 0,
    status: error instanceof ApiRequestError ? error.status : null,
    refetch: () => void query.refetch(),
  };
}
