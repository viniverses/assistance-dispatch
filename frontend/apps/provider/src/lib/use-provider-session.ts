"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ApiError, dispatchApi, type ProviderDto, type ServiceType } from "@dispatch/api";
import type { SelectedAddress } from "@dispatch/ui";

const STORAGE_PROVIDER_ID_KEY = "dispatch:provider:active-id";
const STORAGE_RECENT_PROVIDERS_KEY = "dispatch:provider:recent";

export interface RecentProviderEntry {
  id: string;
  name: string;
  supportedServices: ServiceType[];
}

function readRecentProviders(): RecentProviderEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_RECENT_PROVIDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RecentProviderEntry[]) : [];
  } catch {
    return [];
  }
}

function saveRecentProvider(provider: ProviderDto): RecentProviderEntry[] {
  if (typeof window === "undefined") return [];
  const next: RecentProviderEntry[] = [
    {
      id: provider.id,
      name: provider.name,
      supportedServices: provider.supportedServices,
    },
    ...readRecentProviders().filter((item) => item.id !== provider.id),
  ].slice(0, 6);

  try {
    window.localStorage.setItem(STORAGE_RECENT_PROVIDERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

function getInitialProviderIdFromClient(): string | null {
  if (typeof window === "undefined") return null;
  const fromUrl = new URLSearchParams(window.location.search).get("providerId")?.trim();
  if (fromUrl) return fromUrl;
  try {
    return window.localStorage.getItem(STORAGE_PROVIDER_ID_KEY);
  } catch {
    return null;
  }
}

export function useProviderSession() {
  const [provider, setProvider] = useState<ProviderDto | null>(null);
  const [onlineProviders, setOnlineProviders] = useState<ProviderDto[]>([]);
  const [recentProviders, setRecentProviders] = useState<RecentProviderEntry[]>([]);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);

  const providerRef = useRef<ProviderDto | null>(null);
  useEffect(() => {
    providerRef.current = provider;
  });

  const persistActiveId = useCallback((id: string | null) => {
    if (typeof window === "undefined") return;
    try {
      const hasUrlOverride = new URLSearchParams(window.location.search).has("providerId");
      if (hasUrlOverride) {
        const url = new URL(window.location.href);
        if (id) {
          url.searchParams.set("providerId", id);
        } else {
          url.searchParams.delete("providerId");
        }
        window.history.replaceState(null, "", url.toString());
      }
      if (id) {
        window.localStorage.setItem(STORAGE_PROVIDER_ID_KEY, id);
      } else {
        window.localStorage.removeItem(STORAGE_PROVIDER_ID_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshOnlineProviders = useCallback(async (signal?: AbortSignal) => {
    try {
      const list = await dispatchApi.listOnlineProviders(signal);
      if (!signal?.aborted) {
        setOnlineProviders(list);
      }
    } catch {
      // API may be offline
    }
  }, []);

  const refreshProvider = useCallback(async (idOverride?: string) => {
    const targetId = idOverride ?? providerRef.current?.id;
    if (!targetId) return null;
    try {
      const fresh = await dispatchApi.getProvider(targetId);
      setProvider(fresh);
      setRecentProviders(saveRecentProvider(fresh));
      return fresh;
    } catch {
      return null;
    }
  }, []);

  // Initial restore + health check + online provider list
  useEffect(() => {
    const controller = new AbortController();

    const init = async () => {
      const savedId = getInitialProviderIdFromClient();
      const [healthy, list, restored] = await Promise.all([
        dispatchApi.checkHealth(controller.signal),
        dispatchApi.listOnlineProviders(controller.signal).catch(() => null),
        savedId
          ? dispatchApi.getProvider(savedId, controller.signal).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (controller.signal.aborted) return;

      setRecentProviders(readRecentProviders());
      setApiHealthy(healthy);
      if (list) setOnlineProviders(list);
      if (restored) {
        setProvider(restored);
        setRecentProviders(saveRecentProvider(restored));
      } else if (savedId && healthy) {
        // Provider ID no longer exists in DB (e.g. fresh DB reset)
        persistActiveId(null);
      }
      setIsRestoring(false);
    };

    void init();

    const healthInterval = window.setInterval(() => {
      if (document.hidden) return;
      void dispatchApi.checkHealth().then(setApiHealthy);
    }, 30000);

    return () => {
      controller.abort();
      window.clearInterval(healthInterval);
    };
  }, [persistActiveId]);

  const registerProvider = useCallback(
    async (params: {
      name: string;
      phoneNumber?: string | null;
      supportedServices: ServiceType[];
      initialLocation: SelectedAddress;
      goOnlineImmediately: boolean;
    }): Promise<ProviderDto | null> => {
      setIsMutating(true);
      try {
        const created = await dispatchApi.registerProvider({
          name: params.name.trim(),
          phoneNumber: params.phoneNumber?.trim() || null,
          supportedServices: params.supportedServices,
        });

        if (params.goOnlineImmediately) {
          await dispatchApi.updateProviderAvailability(created.providerId, true);
          await dispatchApi.updateProviderLocation(
            created.providerId,
            params.initialLocation.latitude,
            params.initialLocation.longitude,
          );
        }

        const full = await dispatchApi.getProvider(created.providerId);
        setProvider(full);
        persistActiveId(full.id);
        setRecentProviders(saveRecentProvider(full));
        void refreshOnlineProviders();
        toast.success(
          params.goOnlineImmediately
            ? `${full.name} is registered and online.`
            : `${full.name} registered (currently offline).`,
        );
        return full;
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "Failed to register provider.");
        return null;
      } finally {
        setIsMutating(false);
      }
    },
    [persistActiveId, refreshOnlineProviders],
  );

  const connectById = useCallback(
    async (providerId: string): Promise<ProviderDto | null> => {
      const trimmed = providerId.trim();
      if (!trimmed) {
        toast.error("Please enter a valid Provider ID.");
        return null;
      }

      setIsMutating(true);
      try {
        const found = await dispatchApi.getProvider(trimmed);
        setProvider(found);
        persistActiveId(found.id);
        setRecentProviders(saveRecentProvider(found));
        toast.success(`Connected as ${found.name}`);
        return found;
      } catch (err) {
        toast.error(
          err instanceof ApiError && err.status === 404
            ? "Provider not found. Check the ID or register a new unit."
            : err instanceof ApiError
              ? err.message
              : "Failed to connect to provider.",
        );
        return null;
      } finally {
        setIsMutating(false);
      }
    },
    [persistActiveId],
  );

  const toggleAvailability = useCallback(
    async (nextAvailable: boolean, currentLocation?: SelectedAddress | null): Promise<boolean> => {
      const current = providerRef.current;
      if (!current) return false;

      setIsMutating(true);
      try {
        await dispatchApi.updateProviderAvailability(current.id, nextAvailable);

        if (nextAvailable && currentLocation) {
          await dispatchApi.updateProviderLocation(
            current.id,
            currentLocation.latitude,
            currentLocation.longitude,
          );
        }

        const refreshed = await dispatchApi.getProvider(current.id).catch((): ProviderDto => ({
          ...current,
          isAvailable: nextAvailable,
          ...(nextAvailable && currentLocation
            ? {
                lastLatitude: currentLocation.latitude,
                lastLongitude: currentLocation.longitude,
                locationUpdatedAt: new Date().toISOString(),
              }
            : {}),
        }));

        setProvider(refreshed);
        void refreshOnlineProviders();
        toast.success(
          nextAvailable
            ? "You are now online and eligible for offers."
            : current.activeRequestId
              ? "Availability turned off for new offers after this job."
              : "You are now offline.",
        );
        return true;
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "Failed to update availability.");
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [refreshOnlineProviders],
  );

  const disconnectProvider = useCallback(() => {
    setProvider(null);
    persistActiveId(null);
    void refreshOnlineProviders();
  }, [persistActiveId, refreshOnlineProviders]);

  return {
    provider,
    setProvider,
    onlineProviders,
    recentProviders,
    isRestoring,
    isMutating,
    apiHealthy,
    setApiHealthy,
    registerProvider,
    connectById,
    refreshProvider,
    refreshOnlineProviders,
    toggleAvailability,
    disconnectProvider,
  };
}
