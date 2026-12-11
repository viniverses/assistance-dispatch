"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  type AssistanceRequestDto,
  dispatchApi,
  isTerminalStatus,
  type ProviderDto,
  type ProviderLocationUpdatedEvent,
} from "@dispatch/api";
import { useDispatchHub } from "@dispatch/hooks";

interface UseDispatchDataOptions {
  activeRequest: AssistanceRequestDto | null;
  isTrackingView: boolean;
  onActiveRequestChange: (request: AssistanceRequestDto) => void;
}

export function useDispatchData({
  activeRequest,
  isTrackingView,
  onActiveRequestChange,
}: UseDispatchDataOptions) {
  const [allRequests, setAllRequests] = useState<AssistanceRequestDto[]>([]);
  const [providers, setProviders] = useState<ProviderDto[]>([]);
  const [liveProviderLocations, setLiveProviderLocations] = useState<
    Record<string, ProviderLocationUpdatedEvent>
  >({});
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);

  const activeRequestIdRef = useRef<string | null>(null);
  const onActiveRequestChangeRef = useRef(onActiveRequestChange);
  const requestsFetchSeqRef = useRef(0);

  useEffect(() => {
    activeRequestIdRef.current = activeRequest?.id ?? null;
    onActiveRequestChangeRef.current = onActiveRequestChange;
  });

  const loadAllRequests = useCallback(async (signal?: AbortSignal) => {
    const seq = ++requestsFetchSeqRef.current;
    setIsLoadingRequests(true);
    try {
      const data = await dispatchApi.listRequests(undefined, signal);
      if (seq === requestsFetchSeqRef.current) {
        setAllRequests(data);
      }
    } catch {
      // API may be offline or request aborted
    } finally {
      if (seq === requestsFetchSeqRef.current) {
        setIsLoadingRequests(false);
      }
    }
  }, []);

  const loadProviders = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await dispatchApi.listOnlineProviders(signal);
      if (!signal?.aborted) {
        setProviders(data);
      }
    } catch {
      // API may be offline or request aborted
    }
  }, []);

  // Initial load + periodic provider polling (5s) + periodic health check (30s)
  useEffect(() => {
    const controller = new AbortController();

    const fetchInitial = async () => {
      const [healthy, requestsData, providersData] = await Promise.all([
        dispatchApi.checkHealth(controller.signal),
        dispatchApi.listRequests(undefined, controller.signal).catch(() => null),
        dispatchApi.listOnlineProviders(controller.signal).catch(() => null),
      ]);
      if (controller.signal.aborted) return;
      setApiHealthy(healthy);
      if (requestsData) setAllRequests(requestsData);
      if (providersData) setProviders(providersData);
    };

    void fetchInitial();

    const providerInterval = window.setInterval(() => {
      if (document.hidden) return;
      void loadProviders();
    }, 5000);

    const healthInterval = window.setInterval(() => {
      if (document.hidden) return;
      void dispatchApi.checkHealth().then(setApiHealthy);
    }, 30000);

    return () => {
      controller.abort();
      window.clearInterval(providerInterval);
      window.clearInterval(healthInterval);
    };
  }, [loadProviders]);

  // Poll active request every 3s ONLY while tracking a non-terminal request and tab is visible
  const activeRequestId = activeRequest?.id ?? null;
  const activeRequestIsTerminal = activeRequest ? isTerminalStatus(activeRequest.status) : false;

  useEffect(() => {
    if (!activeRequestId || !isTrackingView || activeRequestIsTerminal) return;

    let isCurrent = true;
    let activeController: AbortController | null = null;

    const refreshActiveRequest = async () => {
      if (document.hidden) return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      const refreshed = await dispatchApi
        .getRequest(activeRequestId, controller.signal)
        .catch(() => null);
      if (isCurrent && refreshed && activeRequestIdRef.current === activeRequestId) {
        onActiveRequestChangeRef.current(refreshed);
      }
    };

    void refreshActiveRequest();
    const interval = window.setInterval(() => {
      void refreshActiveRequest();
    }, 3000);

    return () => {
      isCurrent = false;
      activeController?.abort();
      window.clearInterval(interval);
    };
  }, [activeRequestId, isTrackingView, activeRequestIsTerminal]);

  const { connectionState } = useDispatchHub({
    joinOperators: true,
    trackedRequestId: activeRequestId,
    onStatusChanged: async (evt) => {
      const targetId = evt.requestId;
      if (activeRequestIdRef.current === targetId) {
        const refreshed = await dispatchApi.getRequest(targetId).catch(() => null);
        if (refreshed && activeRequestIdRef.current === targetId) {
          onActiveRequestChangeRef.current(refreshed);
        }
      }
      void loadAllRequests();
      void loadProviders();
    },
    onNoProviderFound: (evt) => {
      toast.warning(`No provider found for request #${evt.requestId.slice(0, 6)}`, {
        description: "Open History or Operations to force a new search round.",
      });
      void loadAllRequests();
    },
    onProviderLocationUpdated: (evt) => {
      setLiveProviderLocations((prev) => ({ ...prev, [evt.requestId]: evt }));
    },
    onReconnected: () => {
      void dispatchApi.checkHealth().then(setApiHealthy);
      void loadAllRequests();
      void loadProviders();
      const currentId = activeRequestIdRef.current;
      if (currentId) {
        void dispatchApi
          .getRequest(currentId)
          .then((refreshed) => {
            if (activeRequestIdRef.current === currentId) {
              onActiveRequestChangeRef.current(refreshed);
            }
          })
          .catch(() => {});
      }
    },
  });

  const liveProviderLocation = activeRequestId
    ? (liveProviderLocations[activeRequestId] ?? null)
    : null;

  return {
    allRequests,
    providers,
    liveProviderLocation,
    isLoadingRequests,
    apiHealthy,
    connectionState,
    refreshRequests: loadAllRequests,
  };
}
