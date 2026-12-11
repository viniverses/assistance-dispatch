"use client";

import { useMemo, useState } from "react";
import { Clock, LayoutGrid, Navigation } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import {
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  isTerminalStatus,
  type ServiceType,
} from "@dispatch/api";
import {
  AppSidebar,
  DESTINATION_PRESETS,
  formatRequestDestination,
  formatRequestOrigin,
  ORIGIN_PRESETS,
  type SelectedAddress,
  type SidebarNavItem,
} from "@dispatch/ui";

import { DispatchMap } from "@/components/dispatch-map";
import { HistoryPanel } from "@/components/history-panel";
import { OperatorDashboard, type OperatorFilter } from "@/components/operator-dashboard";
import { RequestAssistancePanel } from "@/components/request-assistance-panel";
import { RequestTrackingPanel } from "@/components/request-tracking-panel";
import { useDispatchData } from "@/lib/use-dispatch-data";

type ActiveTab = "request" | "history" | "operations";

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
  const [statusFilter, setStatusFilter] = useState<OperatorFilter>("All");
  const [focusPoint, setFocusPoint] = useState<{
    lngLat: [number, number];
    nonce: number;
  } | null>(null);
  const [mapResetNonce, setMapResetNonce] = useState(0);

  const {
    allRequests,
    providers,
    liveProviderLocation,
    isLoadingRequests,
    apiHealthy,
    connectionState,
    refreshRequests,
  } = useDispatchData({
    activeRequest,
    isTrackingView,
    onActiveRequestChange: setActiveRequest,
  });

  const noProviderAlerts = allRequests.filter((r) => r.status === "NoProviderFound").length;

  const navItems = useMemo<SidebarNavItem<ActiveTab>[]>(
    () => [
      { id: "request", label: "Request", icon: Navigation },
      { id: "history", label: "History", icon: Clock },
      {
        id: "operations",
        label: "Operations",
        icon: LayoutGrid,
        badgeCount: noProviderAlerts,
        badgeTone: "rose",
      },
    ],
    [noProviderAlerts],
  );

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
      address: formatRequestOrigin(req),
      latitude: req.originLatitude,
      longitude: req.originLongitude,
    });
    if (req.destinationLatitude != null && req.destinationLongitude != null) {
      setDestination({
        address: formatRequestDestination(req),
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

  const leftInsetPx = !isPanelOpen ? 104 : activeTab === "operations" ? 104 : 560;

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
          ...(visualStatusOverride.status === "Accepted" ? { startedAt: null } : {}),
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
        liveProviderLocation={liveProviderLocation}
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
        brandTitle="Assistance Dispatch"
        navItems={navItems}
        activeTab={activeTab}
        isPanelOpen={isPanelOpen}
        connectionState={connectionState}
        apiHealthy={apiHealthy}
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
                  void refreshRequests();
                }}
                onLocatePoint={(lngLat) => setFocusPoint({ lngLat, nonce: Date.now() })}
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
                  void refreshRequests();
                }}
              />
            ) : activeTab === "history" ? (
              <div className="surface-floating rounded-3xl p-5">
                <HistoryPanel
                  requests={allRequests}
                  onRefresh={() => void refreshRequests()}
                  onSelectRequest={openTrackingForRequest}
                />
              </div>
            ) : (
              <OperatorDashboard
                requests={allRequests}
                selectedFilter={statusFilter}
                isLoading={isLoadingRequests}
                onFilterChange={setStatusFilter}
                onRefresh={() => void refreshRequests()}
                onSelectRequest={openTrackingForRequest}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
