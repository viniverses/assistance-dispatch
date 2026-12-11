"use client";

import { useEffect, useMemo, useState } from "react";

import { dispatchApi, type ProviderDto } from "@dispatch/api";

/**
 * Resolves a provider by ID from the live onlineProviders list, falling back to
 * a direct GET /api/providers/{id} lookup when the provider isn't in the list.
 */
export function useResolvedProvider(
  providerId: string | null | undefined,
  onlineProviders: ProviderDto[],
): ProviderDto | null {
  const [fetchedProvider, setFetchedProvider] = useState<ProviderDto | null>(null);

  const fromList = useMemo(
    () => (providerId ? (onlineProviders.find((p) => p.id === providerId) ?? null) : null),
    [providerId, onlineProviders],
  );

  useEffect(() => {
    if (!providerId || fromList) {
      return;
    }

    const controller = new AbortController();
    dispatchApi
      .getProvider(providerId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setFetchedProvider(data);
        }
      })
      .catch(() => {});

    return () => {
      controller.abort();
    };
  }, [providerId, fromList]);

  if (fromList) return fromList;
  if (fetchedProvider && fetchedProvider.id === providerId) return fetchedProvider;
  return null;
}
