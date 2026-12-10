"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  dispatchApi,
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  type ProviderDto,
  type ServiceType,
} from "@/lib/api";
import type { SelectedAddress } from "@/lib/address-search";
import { useDispatchHub } from "@/lib/use-dispatch-hub";
import { AppSidebar, type ActiveTab } from "@/components/app-sidebar";
import { DispatchMap } from "@/components/dispatch-map";
import { HistoryPanel } from "@/components/history-panel";
import { OperatorDashboard } from "@/components/operator-dashboard";
import {
  DESTINATION_PRESETS,
  ORIGIN_PRESETS,
  RequestAssistancePanel,
} from "@/components/request-assistance-panel";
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
  const [requests, setRequests] = useState<AssistanceRequestDto[]>([]);
  const [providers, setProviders] = useState<ProviderDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<AssistanceRequestStatus | "All">("All");
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [focusPoint, setFocusPoint] = useState<{
    lngLat: [number, number];
    nonce: number;
  } | null>(null);
  const [mapResetNonce, setMapResetNonce] = useState(0);

  const loadRequests = useCallback(async (filter: AssistanceRequestStatus | "All") => {
    setIsLoadingRequests(true);
    try {
      const data = await dispatchApi.listRequests(filter === "All" ? undefined : filter);
      setRequests(data);
    } catch {
      // API may be offline
    } finally {
      setIsLoadingRequests(false);
    }
  }, []);

  const loadProviders = useCallback(async () => {
    try {
      const data = await dispatchApi.listOnlineProviders();
      setProviders(data);
    } catch {
      // API may be offline
    }
  }, []);

  useEffect(() => {
    dispatchApi.checkHealth().then(setApiHealthy);
    loadRequests(statusFilter);
    loadProviders();

    const interval = window.setInterval(loadProviders, 5000);
    return () => window.clearInterval(interval);
  }, [loadRequests, loadProviders, statusFilter]);

  useEffect(() => {
    const requestId = activeRequest?.id;
    if (!requestId || !isTrackingView) return;

    let isCurrent = true;
    const refreshActiveRequest = async () => {
      const refreshed = await dispatchApi.getRequest(requestId).catch(() => null);
      if (isCurrent && refreshed) {
        setActiveRequest(refreshed);
      }
    };

    void refreshActiveRequest();
    const interval = window.setInterval(refreshActiveRequest, 3000);
    return () => {
      isCurrent = false;
      window.clearInterval(interval);
    };
  }, [activeRequest?.id, isTrackingView]);

  const { connectionState } = useDispatchHub({
    joinOperators: true,
    trackedRequestId: activeRequest?.id ?? null,
    onStatusChanged: async (evt) => {
      if (activeRequest && evt.requestId === activeRequest.id) {
        const refreshed = await dispatchApi.getRequest(evt.requestId).catch(() => null);
        if (refreshed) {
          setActiveRequest(refreshed);
        }
      }
      loadRequests(statusFilter);
      loadProviders();
    },
    onNoProviderFound: (evt) => {
      toast.warning(`No provider found for request #${evt.requestId.slice(0, 6)}`, {
        description: "Open History or Operations to force a new search round.",
      });
      loadRequests(statusFilter);
    },
  });

  const noProviderAlerts = requests.filter((r) => r.status === "NoProviderFound").length;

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
    setIsLiveTracking(req.status !== "Completed");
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

      {/* Floating left Sidebar with Hugeicons */}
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
                onlineProviders={providers}
                onBack={handleNewRequest}
                onRequestUpdated={(updated) => {
                  setActiveRequest(updated);
                  loadRequests(statusFilter);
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
                activeRequest={null}
                onRequestCreated={(created) => {
                  setActiveRequest(created);
                  setIsLiveTracking(true);
                  setVisualStatusOverride(null);
                  setIsTrackingView(true);
                  loadRequests(statusFilter);
                }}
                onRequestUpdated={(updated) => {
                  setActiveRequest(updated);
                  loadRequests(statusFilter);
                }}
              />
            ) : activeTab === "history" ? (
              <div className="surface-floating rounded-3xl p-5">
                <HistoryPanel
                  requests={requests}
                  onRefresh={() => loadRequests(statusFilter)}
                  onSelectRequest={openTrackingForRequest}
                />
              </div>
            ) : (
              <OperatorDashboard
                requests={requests}
                selectedFilter={statusFilter}
                isLoading={isLoadingRequests}
                onFilterChange={setStatusFilter}
                onRefresh={() => loadRequests(statusFilter)}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
