"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Phone,
  Radar,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getKnownAddressLabel } from "@/lib/address-search";
import {
  ApiError,
  dispatchApi,
  formatMoney,
  SERVICE_LABELS,
  STATUS_LABELS,
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
  type ProviderDto,
} from "@/lib/api";
import { StatusBadge } from "./status-badge";

const LIFECYCLE_STEPS = ["Searching", "Accepted", "InProgress", "Completed"] as const;

interface RequestTrackingPanelProps {
  request: AssistanceRequestDto;
  realStatus?: AssistanceRequestStatus;
  onlineProviders: ProviderDto[];
  onBack: () => void;
  onRequestUpdated: (updated: AssistanceRequestDto) => void;
  onLocatePoint: (lngLat: [number, number]) => void;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.min(
    1,
    Math.max(
      0,
      Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2,
    ),
  );
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatTime(iso?: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function formatFallbackPhone(providerId: string): string {
  const digits = providerId.replace(/[^0-9]/g, "").padEnd(8, "4").slice(0, 8);
  return `+55 (11) 9${digits.slice(0, 4)}-${digits.slice(4, 8)}`;
}

export function RequestTrackingPanel({
  request,
  realStatus,
  onlineProviders,
  onBack,
  onRequestUpdated,
  onLocatePoint,
}: RequestTrackingPanelProps) {
  const [fetchedProvider, setFetchedProvider] = useState<ProviderDto | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Prefer live polling data from onlineProviders; fall back to direct fetch only if IDs match
  const matchingFetchedProvider =
    fetchedProvider && fetchedProvider.id === request.acceptedProviderId
      ? fetchedProvider
      : null;

  const liveProvider =
    onlineProviders.find((p) => p.id === request.acceptedProviderId) ??
    matchingFetchedProvider;

  useEffect(() => {
    const providerId = request.acceptedProviderId;
    if (!providerId) {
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
  }, [request.acceptedProviderId]);

  const effectiveBackendStatus = realStatus ?? request.status;
  const canCancel =
    effectiveBackendStatus === "Searching" ||
    effectiveBackendStatus === "Accepted" ||
    effectiveBackendStatus === "NoProviderFound";
  const canReopen = effectiveBackendStatus === "NoProviderFound";

  const currentStepIndex = LIFECYCLE_STEPS.indexOf(
    request.status as (typeof LIFECYCLE_STEPS)[number],
  );

  const originLabel =
    request.originAddress ??
    getKnownAddressLabel(request.originLatitude, request.originLongitude) ??
    `${request.originLatitude.toFixed(4)}, ${request.originLongitude.toFixed(4)}`;

  const destinationLabel =
    request.destinationAddress ??
    (request.destinationLatitude != null && request.destinationLongitude != null
      ? getKnownAddressLabel(request.destinationLatitude, request.destinationLongitude) ??
        `${request.destinationLatitude.toFixed(4)}, ${request.destinationLongitude.toFixed(4)}`
      : "On-site assistance");

  const providerPhone = liveProvider
    ? liveProvider.phoneNumber || formatFallbackPhone(liveProvider.id)
    : null;

  const providerDistanceKm =
    liveProvider?.lastLatitude != null && liveProvider?.lastLongitude != null
      ? haversineKm(
          liveProvider.lastLatitude,
          liveProvider.lastLongitude,
          request.originLatitude,
          request.originLongitude,
        )
      : null;

  const headline = (() => {
    switch (request.status) {
      case "Searching":
        return {
          title: "Finding a nearby provider",
          subtitle: "Offering to available units within expanding radius (5–20 km)",
        };
      case "Accepted":
        return {
          title: liveProvider
            ? `${liveProvider.name.split("(")[0].trim()} is on the way`
            : "Provider is on the way",
          subtitle:
            providerDistanceKm != null
              ? `Currently ~${providerDistanceKm.toFixed(1)} km from pick-up`
              : "Heading to your location",
        };
      case "InProgress":
        return {
          title: "Service in progress",
          subtitle: "Your assigned provider is on site executing the assistance",
        };
      case "Completed":
        return {
          title: "Assistance completed",
          subtitle: "Thank you — final fare calculated below",
        };
      case "NoProviderFound":
        return {
          title: "No provider accepted",
          subtitle: "Maximum search radius reached — you can retry dispatch now",
        };
      case "Cancelled":
        return {
          title: "Request cancelled",
          subtitle: request.cancellationReason ?? "This assistance request was cancelled",
        };
      default:
        return { title: "Request created", subtitle: "Preparing dispatch" };
    }
  })();

  async function handleCopyPhone() {
    if (!providerPhone) return;
    if (!navigator.clipboard?.writeText) {
      toast.error("Clipboard is unavailable in this browser context.");
      return;
    }

    try {
      await navigator.clipboard.writeText(providerPhone);
      setCopiedPhone(true);
      toast.success("Phone number copied");
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedPhone(false);
      }, 1800);
    } catch {
      toast.error("Failed to copy phone number.");
    }
  }

  async function handleCancel() {
    setIsCancelling(true);
    try {
      await dispatchApi.cancelRequest(request.id, "Cancelled by insured");
      const updated = await dispatchApi.getRequest(request.id).catch(
        (): AssistanceRequestDto => ({
          ...request,
          status: "Cancelled",
          cancelledAt: new Date().toISOString(),
          cancellationReason: "Cancelled by insured",
        }),
      );
      onRequestUpdated(updated);
      toast.info("Assistance request cancelled.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to cancel request.");
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleReopen() {
    setIsReopening(true);
    try {
      await dispatchApi.reopenSearch(request.id);
      const updated = await dispatchApi.getRequest(request.id).catch(
        (): AssistanceRequestDto => ({
          ...request,
          status: "Searching",
          acceptedProviderId: null,
          acceptedAt: null,
        }),
      );
      onRequestUpdated(updated);
      toast.success("New dispatch round started.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to reopen search.");
    } finally {
      setIsReopening(false);
    }
  }

  const ServiceIcon = request.serviceType === "Taxi" ? Car : Truck;

  const timelineItems = [
    { label: "Requested", time: formatTime(request.createdAt), done: true },
    {
      label: "Accepted",
      time: formatTime(request.acceptedAt),
      done: Boolean(request.acceptedAt),
    },
    {
      label: "In Progress",
      time: formatTime(request.startedAt),
      done: Boolean(request.startedAt),
    },
    {
      label: "Completed",
      time: formatTime(request.completedAt),
      done: Boolean(request.completedAt),
    },
  ];

  return (
    <div
      className={`surface-floating aurora-panel rounded-3xl p-5 ${
        request.status === "Searching" ? "aurora-searching" : ""
      }`}
    >
      <div className="relative z-10 space-y-5">
        {/* Top bar: Back + ID + Status */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/90 bg-white py-1.5 ps-2.5 pe-3 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950"
          >
            <ArrowLeft size={14} strokeWidth={2} absoluteStrokeWidth />
            New Request
          </button>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] font-medium text-zinc-400">
              #{request.id.slice(0, 8)}
            </span>
            <StatusBadge status={request.status} />
          </div>
        </div>

        {/* Live Headline + Progress Bar */}
        <div>
          <h2 className="text-lg font-bold tracking-tight text-zinc-950">
            {headline.title}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">{headline.subtitle}</p>

          <div className="mt-4 grid grid-cols-4 gap-1.5">
            {LIFECYCLE_STEPS.map((step, idx) => {
              const isDone =
                currentStepIndex > idx || request.status === "Completed";
              const isCurrent = request.status === step;
              return (
                <div key={step} className="space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-colors duration-200 ${
                      isCurrent
                        ? "bg-[#5b50f5]"
                        : isDone
                          ? "bg-emerald-500"
                          : "bg-zinc-200"
                    }`}
                  />
                  <p
                    className={`truncate text-[10px] font-medium ${
                      isCurrent
                        ? "text-zinc-950"
                        : isDone
                          ? "text-emerald-700"
                          : "text-zinc-400"
                    }`}
                  >
                    {STATUS_LABELS[step]}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Assigned Provider Card */}
        {liveProvider ? (
          <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xs font-bold tracking-wide text-white">
                  {getInitials(liveProvider.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-zinc-950">
                    {liveProvider.name.split("(")[0].trim()}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {liveProvider.supportedServices
                      .map((s) => SERVICE_LABELS[s])
                      .join(" · ")}
                  </p>
                </div>
              </div>

              {liveProvider.lastLatitude != null && liveProvider.lastLongitude != null && (
                <button
                  type="button"
                  onClick={() =>
                    onLocatePoint([liveProvider.lastLongitude!, liveProvider.lastLatitude!])
                  }
                  title="Center map on provider"
                  className="btn-press inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 ps-2.5 pe-3 text-xs font-medium text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100"
                >
                  <Crosshair size={13} strokeWidth={2} absoluteStrokeWidth />
                  Locate
                </button>
              )}
            </div>

            {/* Phone + Live GPS row */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
              <div className="flex items-center gap-2">
                <a
                  href={`tel:${providerPhone?.replace(/[^+\d]/g, "")}`}
                  className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 py-1.5 ps-3 pe-3.5 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  <Phone size={13} strokeWidth={2} absoluteStrokeWidth />
                  {providerPhone}
                </a>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  aria-label="Copy phone number"
                  className="btn-press flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
                >
                  {copiedPhone ? (
                    <Check size={13} strokeWidth={2} absoluteStrokeWidth className="text-emerald-600" />
                  ) : (
                    <Copy size={13} strokeWidth={1.75} absoluteStrokeWidth />
                  )}
                </button>
              </div>

              {providerDistanceKm != null && (
                <span className="text-[11px] font-medium tabular-nums text-zinc-500">
                  {providerDistanceKm.toFixed(1)} km away
                </span>
              )}
            </div>
          </div>
        ) : request.status === "Searching" ? (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-[#5b50f5]">
              <Radar
                size={18}
                strokeWidth={2}
                absoluteStrokeWidth
                className="animate-pulse motion-reduce:animate-none"
              />
            </div>
            <div>
              <p className="text-xs font-semibold text-zinc-900">
                Waiting for a provider to accept
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Driver name, phone, and live GPS position will appear here automatically.
              </p>
            </div>
          </div>
        ) : null}

        {/* Route & Vehicle summary */}
        <div className="rounded-2xl border border-zinc-200/80 bg-white/80 p-4">
          <div className="flex items-center justify-between pb-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-900">
              <ServiceIcon size={14} strokeWidth={2} absoluteStrokeWidth />
              {SERVICE_LABELS[request.serviceType]}
            </span>
            {request.vehiclePlate && (
              <span className="text-xs text-zinc-500">
                <span className="font-mono font-semibold text-zinc-800">
                  {request.vehiclePlate}
                </span>
                {request.vehicleModel ? ` · ${request.vehicleModel}` : ""}
              </span>
            )}
          </div>

          <div className="flex items-stretch gap-3 border-t border-zinc-100 pt-3">
            <div className="flex flex-col items-center py-1" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-white" />
              <span className="my-1 w-px flex-1 bg-zinc-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-950" />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5 text-xs">
              <p className="truncate text-zinc-600" title={originLabel}>
                {originLabel}
              </p>
              <p className="truncate font-medium text-zinc-950" title={destinationLabel}>
                {destinationLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Timestamps & Fare */}
        <div className="rounded-2xl border border-zinc-200/80 bg-white/80 p-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {timelineItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <span className={item.done ? "text-zinc-700" : "text-zinc-400"}>
                  {item.label}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {item.time ?? "—"}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-3">
            <span className="text-xs font-medium text-zinc-500">
              {request.finalAmount != null ? "Final Fare" : "Estimated Fare"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-base font-bold tabular-nums text-zinc-950">
              {request.finalAmount != null && (
                <CheckCircle2
                  size={15}
                  strokeWidth={2}
                  absoluteStrokeWidth
                  className="text-emerald-600"
                />
              )}
              {formatMoney(
                request.finalAmount ?? request.estimatedAmount,
                request.currency,
              )}
            </span>
          </div>
        </div>

        {/* Footer actions (gated by real backend status so visual hold never triggers 422) */}
        {canReopen && (
          <button
            type="button"
            onClick={handleReopen}
            disabled={isReopening}
            className="btn-press btn-primary-glow inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 ps-3.5 pe-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <RotateCcw size={15} strokeWidth={2} absoluteStrokeWidth />
            {isReopening ? "Restarting..." : "Retry Dispatch Search"}
          </button>
        )}

        {canCancel && (
          <button
            type="button"
            onClick={handleCancel}
            disabled={isCancelling}
            className="btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 py-3 ps-3 pe-3.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            <XCircle size={16} strokeWidth={2} absoluteStrokeWidth />
            {isCancelling ? "Cancelling..." : "Cancel Request"}
          </button>
        )}
      </div>
    </div>
  );
}
