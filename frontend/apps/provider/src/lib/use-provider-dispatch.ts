"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  ApiError,
  type AssistanceRequestDto,
  dispatchApi,
  formatMoney,
  isTerminalStatus,
  type ProviderDto,
  SERVICE_LABELS,
} from "@dispatch/api";
import { isProviderAtPickup, useDispatchHub } from "@dispatch/hooks";

export const OFFER_ROUND_TIMEOUT_MS = 60_000;
export const ARRIVAL_TIMEOUT_MS = 30 * 60_000;

export interface PendingOffer {
  providerId: string;
  requestId: string;
  roundNumber: number;
  radiusKilometers: number;
  receivedAt: number;
  expiresAt: number;
  request: AssistanceRequestDto;
  closedReason?: string | null;
}

export interface CompletedJobReceipt {
  providerId: string;
  request: AssistanceRequestDto;
  finalAmount: number;
  currency: string;
  actualDistanceKilometers: number;
}

export function useProviderDispatch({
  provider,
  onProviderRefresh,
  onApiHealthyChange,
}: {
  provider: ProviderDto | null;
  onProviderRefresh: () => Promise<ProviderDto | null>;
  onApiHealthyChange: (healthy: boolean) => void;
}) {
  const [rawPendingOffers, setRawPendingOffers] = useState<PendingOffer[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [rawActiveJob, setRawActiveJob] = useState<AssistanceRequestDto | null>(null);
  const [arrivedJobId, setArrivedJobId] = useState<string | null>(null);
  const [rawCompletedReceipt, setRawCompletedReceipt] = useState<CompletedJobReceipt | null>(null);
  const [historyState, setHistoryState] = useState<{
    providerId: string | null;
    items: AssistanceRequestDto[];
  }>({ providerId: null, items: [] });
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const providerId = provider?.id ?? null;
  const providerActiveRequestId = provider?.activeRequestId ?? null;

  // Derive provider-scoped slices without cascading setState-in-effect resets
  const pendingOffers = useMemo(
    () => (providerId ? rawPendingOffers.filter((o) => o.providerId === providerId) : []),
    [providerId, rawPendingOffers],
  );

  const activeJob = useMemo(() => {
    if (!providerId || !rawActiveJob) return null;
    if (rawActiveJob.acceptedProviderId !== providerId) return null;
    if (isTerminalStatus(rawActiveJob.status)) return null;
    if (providerActiveRequestId && rawActiveJob.id !== providerActiveRequestId) {
      return null;
    }
    return rawActiveJob;
  }, [providerId, providerActiveRequestId, rawActiveJob]);

  const completedReceipt =
    providerId && rawCompletedReceipt?.providerId === providerId ? rawCompletedReceipt : null;

  const providerRequests = useMemo(
    () => (providerId && historyState.providerId === providerId ? historyState.items : []),
    [providerId, historyState],
  );

  const activeJobId = activeJob?.id ?? null;

  const providerIdRef = useRef<string | null>(providerId);
  const activeJobIdRef = useRef<string | null>(activeJobId);
  const pendingOffersRef = useRef<PendingOffer[]>(pendingOffers);
  const onProviderRefreshRef = useRef(onProviderRefresh);

  useEffect(() => {
    providerIdRef.current = providerId;
    activeJobIdRef.current = activeJobId;
    pendingOffersRef.current = pendingOffers;
    onProviderRefreshRef.current = onProviderRefresh;
  });

  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    const id = providerIdRef.current;
    if (!id) return;
    setIsLoadingHistory(true);
    try {
      const all = await dispatchApi.listRequests(undefined, signal);
      if (!signal?.aborted && providerIdRef.current === id) {
        setHistoryState({
          providerId: id,
          items: all.filter((r) => r.acceptedProviderId === id),
        });
      }
    } catch {
      // API may be offline
    } finally {
      if (!signal?.aborted) {
        setIsLoadingHistory(false);
      }
    }
  }, []);

  // Load history + restore active job asynchronously when provider connects or activeRequestId changes
  useEffect(() => {
    if (!providerId) return;
    const controller = new AbortController();

    const syncInitial = async () => {
      const historyPromise = dispatchApi
        .listRequests(undefined, controller.signal)
        .then((all) => {
          if (!controller.signal.aborted && providerIdRef.current === providerId) {
            setHistoryState({
              providerId,
              items: all.filter((r) => r.acceptedProviderId === providerId),
            });
          }
        })
        .catch(() => {});

      const activePromise = providerActiveRequestId
        ? dispatchApi
            .getRequest(providerActiveRequestId, controller.signal)
            .then((req) => {
              if (controller.signal.aborted) return;
              if (!isTerminalStatus(req.status) && req.acceptedProviderId === providerId) {
                setRawActiveJob(req);
                setRawPendingOffers((prev) => prev.filter((o) => o.providerId !== providerId));
              } else {
                setRawActiveJob(null);
              }
            })
            .catch(() => {})
        : Promise.resolve();

      await Promise.all([historyPromise, activePromise]);
    };

    void syncInitial();

    return () => {
      controller.abort();
    };
  }, [providerId, providerActiveRequestId]);

  // Poll active job every 4s as resilience fallback alongside SignalR
  useEffect(() => {
    if (!activeJobId || !providerId) return;

    const interval = window.setInterval(async () => {
      if (document.hidden) return;
      const fresh = await dispatchApi.getRequest(activeJobId).catch(() => null);
      if (!fresh || activeJobIdRef.current !== activeJobId) return;

      if (
        fresh.status === "Cancelled" ||
        fresh.status === "Completed" ||
        (fresh.status === "Searching" && fresh.acceptedProviderId !== providerId)
      ) {
        setRawActiveJob(null);
        setArrivedJobId(null);
        void onProviderRefreshRef.current();
        void loadHistory();
        return;
      }

      setRawActiveJob(fresh);
    }, 4000);

    return () => window.clearInterval(interval);
  }, [activeJobId, providerId, loadHistory]);

  // Periodically prune expired offers (RN-03: 60s round window)
  useEffect(() => {
    if (pendingOffers.length === 0) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      setRawPendingOffers((prev) => {
        const next = prev.filter((o) => !o.closedReason && o.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [pendingOffers.length]);

  const trackedRequestIds = useMemo(() => {
    const ids: string[] = [];
    if (activeJobId) ids.push(activeJobId);
    for (const offer of pendingOffers) {
      if (!offer.closedReason) {
        ids.push(offer.requestId);
      }
    }
    return ids;
  }, [activeJobId, pendingOffers]);

  const { connectionState } = useDispatchHub({
    providerId,
    trackedRequestIds,
    onOfferReceived: async (evt) => {
      const currentProviderId = providerIdRef.current;
      if (!currentProviderId || evt.providerId !== currentProviderId) {
        return;
      }

      const request = await dispatchApi.getRequest(evt.requestId).catch(() => null);
      if (!request || request.status !== "Searching") {
        return;
      }

      const now = Date.now();
      setRawPendingOffers((prev) => {
        if (prev.some((o) => o.providerId === currentProviderId && o.requestId === evt.requestId)) {
          return prev;
        }
        return [
          {
            providerId: currentProviderId,
            requestId: evt.requestId,
            roundNumber: evt.roundNumber,
            radiusKilometers: evt.radiusKilometers,
            receivedAt: now,
            expiresAt: now + OFFER_ROUND_TIMEOUT_MS,
            request,
          },
          ...prev,
        ];
      });
      setSelectedOfferId(evt.requestId);
      setRawCompletedReceipt(null);

      toast.info(`New ${SERVICE_LABELS[request.serviceType]} offer`, {
        description: `Round #${evt.roundNumber} (${evt.radiusKilometers} km) · ${formatMoney(request.estimatedAmount, request.currency)}`,
      });
    },
    onStatusChanged: async (evt) => {
      const currentProviderId = providerIdRef.current;

      // 1. Check if this affects an active pending offer (RF-08: offer closed by another provider / cancelled)
      const matchedOffer = pendingOffersRef.current.find((o) => o.requestId === evt.requestId);
      if (matchedOffer && evt.status !== "Searching") {
        setRawPendingOffers((prev) => prev.filter((o) => o.requestId !== evt.requestId));
        if (evt.providerId !== currentProviderId) {
          toast.info(
            evt.status === "Accepted"
              ? `Offer #${evt.requestId.slice(0, 6)} was accepted by another provider.`
              : `Offer #${evt.requestId.slice(0, 6)} is no longer available (${evt.status}).`,
          );
        }
      }

      // 2. Check if this affects the provider's active job
      if (activeJobIdRef.current === evt.requestId) {
        if (evt.status === "Cancelled") {
          setRawActiveJob(null);
          setArrivedJobId(null);
          toast.warning(`Job #${evt.requestId.slice(0, 6)} was cancelled.`);
          void onProviderRefreshRef.current();
          void loadHistory();
          return;
        }

        if (evt.status === "Searching" && evt.providerId !== currentProviderId) {
          setRawActiveJob(null);
          setArrivedJobId(null);
          toast.warning(
            `Job #${evt.requestId.slice(0, 6)} was reassigned back to dispatch search.`,
          );
          void onProviderRefreshRef.current();
          void loadHistory();
          return;
        }

        const refreshed = await dispatchApi.getRequest(evt.requestId).catch(() => null);
        if (refreshed && activeJobIdRef.current === evt.requestId) {
          if (refreshed.status === "Completed") {
            setRawActiveJob(null);
            setArrivedJobId(null);
          } else {
            setRawActiveJob(refreshed);
          }
        }
        void onProviderRefreshRef.current();
        void loadHistory();
      }
    },
    onReconnected: () => {
      void dispatchApi.checkHealth().then(onApiHealthyChange);
      void onProviderRefreshRef.current();
      void loadHistory();
    },
  });

  const acceptOffer = useCallback(
    async (requestId: string, estimatedArrivalMinutes: number): Promise<boolean> => {
      const id = providerIdRef.current;
      if (!id) return false;

      setBusyAction(`accept:${requestId}`);
      try {
        await dispatchApi.acceptRequest(requestId, id, estimatedArrivalMinutes);
        const fullRequest = await dispatchApi.getRequest(requestId);
        setRawActiveJob(fullRequest);
        setArrivedJobId(null);
        setRawCompletedReceipt(null);
        setRawPendingOffers((prev) => prev.filter((o) => o.providerId !== id));
        setSelectedOfferId(null);
        void onProviderRefreshRef.current();
        void loadHistory();
        toast.success(
          `Offer #${requestId.slice(0, 6)} accepted · ETA ${estimatedArrivalMinutes} min.`,
        );
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setRawPendingOffers((prev) => prev.filter((o) => o.requestId !== requestId));
          toast.warning(err.message || "Offer already accepted by another provider.");
          void onProviderRefreshRef.current();
          return false;
        }
        toast.error(err instanceof ApiError ? err.message : "Failed to accept offer.");
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [loadHistory],
  );

  const declineOffer = useCallback(async (requestId: string): Promise<void> => {
    const id = providerIdRef.current;
    if (!id) return;

    setBusyAction(`decline:${requestId}`);
    try {
      await dispatchApi.declineOffer(requestId, id);
      setRawPendingOffers((prev) => prev.filter((o) => o.requestId !== requestId));
      toast.info(`Offer #${requestId.slice(0, 6)} declined. Still available for other units.`);
    } catch (err) {
      setRawPendingOffers((prev) => prev.filter((o) => o.requestId !== requestId));
      if (err instanceof ApiError && err.status !== 409 && err.status !== 422) {
        toast.error(err.message);
      } else {
        toast.info("Offer is no longer active.");
      }
    } finally {
      setBusyAction(null);
    }
  }, []);

  const markArrivedOnSite = useCallback((requestId: string) => {
    setArrivedJobId(requestId);
    toast.success("Marked as arrived at pick-up location.");
  }, []);

  const startService = useCallback(
    async (requestId: string): Promise<boolean> => {
      const id = providerIdRef.current;
      if (!id) return false;

      setBusyAction(`start:${requestId}`);
      try {
        await dispatchApi.startService(requestId, id);
        const refreshed = await dispatchApi.getRequest(requestId).catch(() => null);
        if (refreshed) {
          setRawActiveJob(refreshed);
        } else {
          setRawActiveJob((prev) =>
            prev && prev.id === requestId
              ? { ...prev, status: "InProgress", startedAt: new Date().toISOString() }
              : prev,
          );
        }
        void loadHistory();
        toast.success("Service started. Safe travels!");
        return true;
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "Failed to start service.");
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [loadHistory],
  );

  const completeService = useCallback(
    async (requestId: string, actualDistanceKilometers: number): Promise<boolean> => {
      const id = providerIdRef.current;
      if (!id) return false;

      setBusyAction(`complete:${requestId}`);
      try {
        const result = await dispatchApi.completeService(requestId, id, actualDistanceKilometers);
        const refreshed = await dispatchApi
          .getRequest(requestId)
          .catch((): AssistanceRequestDto | null =>
            activeJob && activeJob.id === requestId
              ? {
                  ...activeJob,
                  status: "Completed",
                  finalAmount: result.finalAmount,
                  completedAt: new Date().toISOString(),
                }
              : null,
          );

        if (refreshed) {
          setRawCompletedReceipt({
            providerId: id,
            request: refreshed,
            finalAmount: result.finalAmount,
            currency: result.currency,
            actualDistanceKilometers,
          });
        }

        setRawActiveJob(null);
        setArrivedJobId(null);
        void onProviderRefreshRef.current();
        void loadHistory();
        toast.success(
          `Service completed · Final fare ${formatMoney(result.finalAmount, result.currency)}`,
        );
        return true;
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "Failed to complete service.");
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [activeJob, loadHistory],
  );

  const previewedOffer = useMemo(() => {
    if (pendingOffers.length === 0) return null;
    return pendingOffers.find((o) => o.requestId === selectedOfferId) ?? pendingOffers[0];
  }, [pendingOffers, selectedOfferId]);

  const isArrivedByGps = Boolean(
    activeJob &&
      isProviderAtPickup({
        status: activeJob.status,
        acceptedAt: activeJob.acceptedAt,
        originLatitude: activeJob.originLatitude,
        originLongitude: activeJob.originLongitude,
        providerLatitude: provider?.lastLatitude,
        providerLongitude: provider?.lastLongitude,
        locationUpdatedAt: provider?.locationUpdatedAt,
      }),
  );

  return {
    connectionState,
    pendingOffers,
    previewedOffer,
    selectedOfferId: previewedOffer?.requestId ?? null,
    setSelectedOfferId,
    activeJob,
    isArrivedOnSite: Boolean(activeJob && (arrivedJobId === activeJob.id || isArrivedByGps)),
    completedReceipt,
    dismissCompletedReceipt: () => setRawCompletedReceipt(null),
    providerRequests,
    isLoadingHistory,
    busyAction,
    refreshHistory: loadHistory,
    acceptOffer,
    declineOffer,
    markArrivedOnSite,
    startService,
    completeService,
  };
}
