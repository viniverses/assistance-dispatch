"use client";

import { useCallback, useMemo, useState } from "react";
import { Clock, Radio, SlidersHorizontal, Truck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { AppSidebar, type SidebarNavItem } from "@dispatch/ui";

import { ProviderConsolePanel } from "@/components/provider-console-panel";
import { ProviderHistoryPanel } from "@/components/provider-history-panel";
import { ProviderMap } from "@/components/provider-map";
import { ProviderOnboardingPanel } from "@/components/provider-onboarding-panel";
import { ProviderProfilePanel } from "@/components/provider-profile-panel";
import { useProviderDispatch } from "@/lib/use-provider-dispatch";
import { useProviderLocation } from "@/lib/use-provider-location";
import { useProviderSession } from "@/lib/use-provider-session";

type ProviderTab = "dispatch" | "history" | "profile";

export default function ProviderHomePage() {
  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ProviderTab>("dispatch");
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [focusPoint, setFocusPoint] = useState<{
    lngLat: [number, number];
    nonce: number;
  } | null>(null);
  const [mapResetNonce, setMapResetNonce] = useState(0);
  const [approachEtaMin, setApproachEtaMin] = useState<number | null>(null);
  const [serviceRouteDistanceKm, setServiceRouteDistanceKm] = useState<number | null>(null);

  const {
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
  } = useProviderSession();

  const handleLocationSynced = useCallback(
    (lat: number, lng: number, syncedAtIso: string) => {
      setProvider((prev) =>
        prev
          ? {
              ...prev,
              lastLatitude: lat,
              lastLongitude: lng,
              locationUpdatedAt: syncedAtIso,
            }
          : prev,
      );
    },
    [setProvider],
  );

  const {
    location,
    setLocation,
    setLocationAndSync,
    updateFromCoordinates,
    syncLocationNow,
    useBrowserGeolocation,
    ageSeconds,
    isFresh,
    isSyncing,
    isLocatingBrowser,
    canSendLocation,
  } = useProviderLocation({
    provider,
    onLocationSynced: handleLocationSynced,
  });

  const {
    connectionState,
    pendingOffers,
    previewedOffer,
    selectedOfferId,
    setSelectedOfferId,
    activeJob,
    isArrivedOnSite,
    completedReceipt,
    dismissCompletedReceipt,
    providerRequests,
    isLoadingHistory,
    busyAction,
    refreshHistory,
    acceptOffer,
    declineOffer,
    markArrivedOnSite,
    startService,
    completeService,
  } = useProviderDispatch({
    provider,
    onProviderRefresh: refreshProvider,
    onApiHealthyChange: setApiHealthy,
  });

  const navItems = useMemo<SidebarNavItem<ProviderTab>[]>(
    () => [
      {
        id: "dispatch",
        label: "Dispatch",
        icon: Radio,
        badgeCount: pendingOffers.length,
        badgeTone: "indigo",
      },
      { id: "history", label: "History", icon: Clock },
      { id: "profile", label: "Unit & GPS", icon: SlidersHorizontal },
    ],
    [pendingOffers.length],
  );

  function handleSelectTab(tab: ProviderTab) {
    if (tab === activeTab && isPanelOpen) {
      setIsPanelOpen(false);
      return;
    }
    setActiveTab(tab);
    setIsPanelOpen(true);
  }

  function handleLocatePoint(lngLat: [number, number]) {
    setFocusPoint({ lngLat, nonce: Date.now() });
  }

  const leftInsetPx = !isPanelOpen ? 104 : 520;

  const panelKey = !provider
    ? "onboarding"
    : activeTab === "dispatch" && activeJob
      ? `job-${activeJob.id}`
      : activeTab;

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Full-viewport live provider map */}
      <ProviderMap
        provider={provider}
        providerLocation={location}
        onDragLocation={(lat, lng) => {
          void updateFromCoordinates(lat, lng, { silent: false });
        }}
        gpsAgeSeconds={ageSeconds}
        gpsIsFresh={isFresh}
        activeJob={activeJob}
        isArrivedOnSite={isArrivedOnSite}
        previewedOffer={previewedOffer}
        completedReceipt={completedReceipt}
        leftInsetPx={leftInsetPx}
        focusPoint={focusPoint}
        resetNonce={mapResetNonce}
        onApproachRouteDurationChange={setApproachEtaMin}
        onServiceRouteDistanceChange={setServiceRouteDistanceKm}
      />

      {/* Shared floating left sidebar */}
      <AppSidebar
        brandTitle="Provider Console — Assistance Dispatch"
        brandIcon={Truck}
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
            className="scroll-contain fixed top-4 bottom-4 left-[84px] z-20 w-[calc(100vw-100px)] max-w-[404px] overflow-y-auto pr-1"
          >
            {isRestoring ? (
              <div className="surface-floating rounded-3xl p-6 text-center">
                <p className="text-sm font-semibold text-zinc-900">Restoring provider session...</p>
                <p className="mt-1 text-xs text-zinc-500">Connecting to live dispatch hub</p>
              </div>
            ) : !provider ? (
              <ProviderOnboardingPanel
                onlineProviders={onlineProviders}
                recentProviders={recentProviders}
                location={location}
                isSubmitting={isMutating}
                onLocationChange={setLocation}
                onRefreshOnline={() => void refreshOnlineProviders()}
                onRegister={async (params) => {
                  const created = await registerProvider(params);
                  if (created) {
                    setLocation(params.initialLocation);
                    setActiveTab("dispatch");
                  }
                  return created;
                }}
                onConnectById={async (id) => {
                  const found = await connectById(id);
                  if (found) setActiveTab("dispatch");
                  return found;
                }}
              />
            ) : activeTab === "dispatch" ? (
              <ProviderConsolePanel
                provider={provider}
                location={location}
                gpsAgeSeconds={ageSeconds}
                gpsIsFresh={isFresh}
                isSyncingGps={isSyncing}
                isMutatingSession={isMutating}
                activeJob={activeJob}
                isArrivedOnSite={isArrivedOnSite}
                pendingOffers={pendingOffers}
                selectedOfferId={selectedOfferId}
                completedReceipt={completedReceipt}
                suggestedApproachEtaMin={approachEtaMin}
                suggestedDistanceKm={serviceRouteDistanceKm}
                busyAction={busyAction}
                onToggleAvailability={(next) => {
                  void toggleAvailability(next, location);
                }}
                onSyncGpsNow={() => void syncLocationNow()}
                onLocatePoint={handleLocatePoint}
                onSelectOffer={setSelectedOfferId}
                onAcceptOffer={(id, etaMin) => void acceptOffer(id, etaMin)}
                onDeclineOffer={(id) => void declineOffer(id)}
                onMarkArrived={markArrivedOnSite}
                onSyncGpsToPickup={(lat, lng) => {
                  void updateFromCoordinates(lat, lng, { silent: true });
                }}
                onStartService={startService}
                onCompleteService={completeService}
                onDismissReceipt={dismissCompletedReceipt}
              />
            ) : activeTab === "history" ? (
              <ProviderHistoryPanel
                requests={providerRequests}
                isLoading={isLoadingHistory}
                onRefresh={() => void refreshHistory()}
                onFocusRequest={(req) =>
                  handleLocatePoint([req.originLongitude, req.originLatitude])
                }
              />
            ) : (
              <ProviderProfilePanel
                provider={provider}
                location={location}
                canSendLocation={canSendLocation}
                isSyncingGps={isSyncing}
                isLocatingBrowser={isLocatingBrowser}
                onSelectLocation={(addr) => void setLocationAndSync(addr)}
                onUseBrowserGps={useBrowserGeolocation}
                onSyncGpsNow={() => void syncLocationNow()}
                onSwitchProvider={() => {
                  disconnectProvider();
                  setActiveTab("dispatch");
                  setMapResetNonce((prev) => prev + 1);
                }}
              />
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
