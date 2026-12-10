"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  dispatchApi,
  isTerminalStatus,
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  type ProviderDto,
  type ServiceType,
} from "@/lib/api";
import {
  DESTINATION_PRESETS,
  ORIGIN_PRESETS,
  type SelectedAddress,
} from "@/lib/address-search";
import { useDispatchHub } from "@/lib/use-dispatch-hub";
import { AppSidebar, type ActiveTab } from "@/components/app-sidebar";
import { DispatchMap } from "@/components/dispatch-map";
import { HistoryPanel } from "@/components/history-panel";
import {
  OperatorDashboard,
  type OperatorFilter,
} from "@/components/operator-dashboard";
import { RequestAssistancePanel } from "@/components/request-assistance-panel";
import { RequestTrackingPanel } from "@/components/request-tracking-panel";

export default function HomePage() {
  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ActiveTab>("request");
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [isTrackingView, setIsTrackingView] = useState(false);

  const [serviceType, setServiceType] = useState<ServiceType>("TowTruck");
  const [origin, setOrigin] = useState<SelectedAddress | null>(ORIGIN_PRESETS[0]);
  const [destination, setDestination] = useState<SelectedAddress | null>(DESTINATION_PRESETS[0]);
  const [activeRequest, setActiveRequest] = useState<AssistanceRequestDto | null>(null);
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [visualStatusOverride, setVisualStatusOverride] = useState<{
    requestId: string;
    status: AssistanceRequestStatus;
  } | null>(null);
  const [allRequests, setAllRequests] = useState<AssistanceRequestDto[]>([]);
  const [providers, setProviders] = useState<ProviderDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<OperatorFilter>("All");
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [focusPoint, setFocusPoint] = useState<{
    lngLat: [number, number];
    nonce: number;
  } | null>(null);
  const [mapResetNonce, setMapResetNonce] = useState(0);

  const activeRequestIdRef = useRef<string | null>(null);
  const requestsFetchSeqRef = useRef(0);

  useEffect(() => {
    activeRequestIdRef.current = activeRequest?.id ?? null;
  }, [activeRequest?.id]);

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
  const activeRequestIsTerminal = activeRequest
    ? isTerminalStatus(activeRequest.status)
    : false;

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
        setActiveRequest(refreshed);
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
          setActiveRequest(refreshed);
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
              setActiveRequest(refreshed);
            }
          })
          .catch(() => {});
      }
    },
  });

  const noProviderAlerts = allRequests.filter((r) => r.status === "NoProviderFound").length;

  function handleSelectTab(tab: ActiveTab) {
    if (tab === activeTab && isPanelOpen) {
      setIsPanelOpen(false);
      return;
    }
    setActiveTab(tab);
    setIsPanelOpen(true);
    if (tab === "request" && !activeRequest) {
      setIsTrackingView(false);
    }
  }

  function handleNewRequest() {
    setIsTrackingView(false);
    setIsLiveTracking(false);
    setVisualStatusOverride(null);
    setActiveRequest(null);
    setOrigin(null);
    setDestination(null);
    setFocusPoint(null);
    setMapResetNonce((prev) => prev + 1);
  }

  function openTrackingForRequest(req: AssistanceRequestDto) {
    setActiveRequest(req);
    setIsLiveTracking(!isTerminalStatus(req.status));
    setVisualStatusOverride(null);
    setServiceType(req.serviceType);
    setOrigin({
      address:
        req.originAddress ??
        `Origin (${req.originLatitude.toFixed(4)}, ${req.originLongitude.toFixed(4)})`,
      latitude: req.originLatitude,
      longitude: req.originLongitude,
    });
    if (req.destinationLatitude != null && req.destinationLongitude != null) {
      setDestination({
        address:
          req.destinationAddress ??
          `Destination (${req.destinationLatitude.toFixed(4)}, ${req.destinationLongitude.toFixed(4)})`,
        latitude: req.destinationLatitude,
        longitude: req.destinationLongitude,
      });
    } else {
      setDestination(null);
    }
    setActiveTab("request");
    setIsTrackingView(true);
    setIsPanelOpen(true);
  }

  const leftInsetPx = !isPanelOpen
    ? 104
    : activeTab === "operations"
      ? 104
      : 560;

  const displayedActiveRequest =
    activeRequest &&
    visualStatusOverride &&
    visualStatusOverride.requestId === activeRequest.id &&
    visualStatusOverride.status !== activeRequest.status
      ? {
          ...activeRequest,
          status: visualStatusOverride.status,
          ...(visualStatusOverride.status !== "Completed"
            ? { completedAt: null, finalAmount: null }
            : {}),
          ...(visualStatusOverride.status === "Accepted"
            ? { startedAt: null }
            : {}),
        }
      : activeRequest;

  const panelKey =
    activeTab === "request" && isTrackingView && activeRequest
      ? `tracking-${activeRequest.id}`
      : activeTab;

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Full-viewport 100vw x 100vh live map */}
      <DispatchMap
        origin={origin}
        destination={destination}
        providers={providers}
        selectedServiceType={serviceType}
        activeRequest={activeRequest}
        isLiveTracking={isLiveTracking}
        onVisualStatusChange={setVisualStatusOverride}
        leftInsetPx={leftInsetPx}
        focusPoint={focusPoint}
        resetNonce={mapResetNonce}
      />

      {/* Floating left Sidebar */}
      <AppSidebar
        activeTab={activeTab}
        isPanelOpen={isPanelOpen}
        connectionState={connectionState}
        apiHealthy={apiHealthy}
        alertCount={noProviderAlerts}
        onSelectTab={handleSelectTab}
        onTogglePanel={() => setIsPanelOpen((prev) => !prev)}
      />

      {/* Floating translucent panel over the full-screen map */}
      <AnimatePresence mode="wait">
        {isPanelOpen && (
          <motion.section
            key={panelKey}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: -12, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: -10, scale: 0.98 }}
            transition={{ type: "spring", duration: 0.34, bounce: 0.1 }}
            className={`scroll-contain fixed top-4 bottom-4 left-[84px] z-20 overflow-y-auto pr-1 ${
              activeTab === "operations"
                ? "right-4 max-w-5xl"
                : "w-[calc(100vw-100px)] max-w-[404px]"
            }`}
          >
            {activeTab === "request" && isTrackingView && displayedActiveRequest ? (
              <RequestTrackingPanel
                request={displayedActiveRequest}
                realStatus={activeRequest?.status}
                onlineProviders={providers}
                onBack={handleNewRequest}
                onRequestUpdated={(updated) => {
                  setActiveRequest(updated);
                  void loadAllRequests();
                }}
                onLocatePoint={(lngLat) =>
                  setFocusPoint({ lngLat, nonce: Date.now() })
                }
              />
            ) : activeTab === "request" ? (
              <RequestAssistancePanel
                serviceType={serviceType}
                onServiceTypeChange={setServiceType}
                origin={origin}
                destination={destination}
                onOriginChange={setOrigin}
                onDestinationChange={setDestination}
                onRequestCreated={(created) => {
                  setActiveRequest(created);
                  setIsLiveTracking(true);
                  setVisualStatusOverride(null);
                  setIsTrackingView(true);
                  void loadAllRequests();
                }}
              />
            ) : activeTab === "history" ? (
              <div className="surface-floating rounded-3xl p-5">
                <HistoryPanel
                  requests={allRequests}
                  onRefresh={() => void loadAllRequests()}
                  onSelectRequest={openTrackingForRequest}
                />
              </div>
            ) : (
              <OperatorDashboard
                requests={allRequests}
                selectedFilter={statusFilter}
                isLoading={isLoadingRequests}
                onFilterChange={setStatusFilter}
                onRefresh={() => void loadAllRequests()}
                onSelectRequest={openTrackingForRequest}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
