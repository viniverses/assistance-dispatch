"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  getKnownAddressLabel,
  reverseGeocodeAddress,
} from "@/lib/address-search";
import {
  ApiError,
  dispatchApi,
  formatMoney,
  SERVICE_LABELS,
  STATUS_LABELS,
  type AssistanceRequestDto,
  type ServiceType,
} from "@/lib/api";

interface HistoryPanelProps {
  requests: AssistanceRequestDto[];
  onRefresh: () => void;
  onSelectRequest: (req: AssistanceRequestDto) => void;
}

const SERVICE_BADGE_BG: Record<ServiceType, string> = {
  TowTruck: "bg-zinc-950 text-white",
  Flatbed: "bg-zinc-900 text-white",
  Taxi: "bg-zinc-800 text-white",
};

export function HistoryPanel({
  requests,
  onRefresh,
  onSelectRequest,
}: HistoryPanelProps) {
  const shouldReduceMotion = useReducedMotion();
  const [subTab, setSubTab] = useState<"upcoming" | "past">("upcoming");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolvedAddresses, setResolvedAddresses] = useState<Record<string, string>>({});
  const attemptedKeysRef = useRef<Set<string>>(new Set());

  // Resolve legacy records sequentially through the rate-limited Nominatim queue
  useEffect(() => {
    let cancelled = false;
    const missingCoords: Array<{ key: string; lat: number; lon: number }> = [];

    for (const req of requests) {
      if (!req.originAddress) {
        const key = `${req.originLatitude.toFixed(4)},${req.originLongitude.toFixed(4)}`;
        if (
          !getKnownAddressLabel(req.originLatitude, req.originLongitude) &&
          !attemptedKeysRef.current.has(key)
        ) {
          missingCoords.push({ key, lat: req.originLatitude, lon: req.originLongitude });
        }
      }
      if (
        !req.destinationAddress &&
        req.destinationLatitude != null &&
        req.destinationLongitude != null
      ) {
        const key = `${req.destinationLatitude.toFixed(4)},${req.destinationLongitude.toFixed(4)}`;
        if (
          !getKnownAddressLabel(req.destinationLatitude, req.destinationLongitude) &&
          !attemptedKeysRef.current.has(key)
        ) {
          missingCoords.push({
            key,
            lat: req.destinationLatitude,
            lon: req.destinationLongitude,
          });
        }
      }
    }

    const unique = Array.from(new Map(missingCoords.map((c) => [c.key, c])).values()).slice(0, 6);
    if (unique.length === 0) return;

    for (const item of unique) {
      attemptedKeysRef.current.add(item.key);
    }

    void (async () => {
      for (const item of unique) {
        if (cancelled) return;
        const label = await reverseGeocodeAddress(item.lat, item.lon);
        if (cancelled) return;
        setResolvedAddresses((prev) =>
          prev[item.key] === label ? prev : { ...prev, [item.key]: label },
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [requests]);

  function formatOrigin(req: AssistanceRequestDto): string {
    if (req.originAddress) return req.originAddress;
    const key = `${req.originLatitude.toFixed(4)},${req.originLongitude.toFixed(4)}`;
    return (
      getKnownAddressLabel(req.originLatitude, req.originLongitude) ??
      resolvedAddresses[key] ??
      `${req.originLatitude.toFixed(4)}, ${req.originLongitude.toFixed(4)}`
    );
  }

  function formatDestination(req: AssistanceRequestDto): string {
    if (req.destinationAddress) return req.destinationAddress;
    if (req.destinationLatitude == null || req.destinationLongitude == null) {
      return "On-site assistance (no destination)";
    }
    const key = `${req.destinationLatitude.toFixed(4)},${req.destinationLongitude.toFixed(4)}`;
    return (
      getKnownAddressLabel(req.destinationLatitude, req.destinationLongitude) ??
      resolvedAddresses[key] ??
      `${req.destinationLatitude.toFixed(4)}, ${req.destinationLongitude.toFixed(4)}`
    );
  }

  const upcomingRequests = requests.filter(
    (r) =>
      r.status === "Created" ||
      r.status === "Searching" ||
      r.status === "Accepted" ||
      r.status === "InProgress",
  );

  const pastRequests = requests.filter(
    (r) =>
      r.status === "Completed" ||
      r.status === "Cancelled" ||
      r.status === "NoProviderFound",
  );

  const visible = subTab === "upcoming" ? upcomingRequests : pastRequests;

  async function handleReopen(id: string) {
    setBusyId(id);
    try {
      await dispatchApi.reopenSearch(id);
      toast.success("New dispatch round started.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to reopen search.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="enter-surface flex flex-col">
      {/* Header + crisp underline tabs */}
      <div className="mb-4">
        <h2 className="text-xl font-bold tracking-tight text-zinc-950">History</h2>

        <div
          role="tablist"
          aria-label="Request history filter"
          className="mt-4 flex items-center gap-6 border-b border-zinc-200/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "upcoming"}
            onClick={() => setSubTab("upcoming")}
            className={`relative pb-2.5 text-sm font-medium transition-colors duration-150 ${
              subTab === "upcoming"
                ? "text-zinc-950"
                : "text-zinc-400 hover:text-zinc-700"
            }`}
          >
            Upcoming
            {upcomingRequests.length > 0 && (
              <span className="ml-1.5 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-700">
                {upcomingRequests.length}
              </span>
            )}
            {subTab === "upcoming" && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-zinc-950" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === "past"}
            onClick={() => setSubTab("past")}
            className={`relative pb-2.5 text-sm font-medium transition-colors duration-150 ${
              subTab === "past"
                ? "text-zinc-950"
                : "text-zinc-400 hover:text-zinc-700"
            }`}
          >
            Past
            {pastRequests.length > 0 && (
              <span className="ml-1.5 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-600">
                {pastRequests.length}
              </span>
            )}
            {subTab === "past" && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-zinc-950" />
            )}
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 px-6 py-14 text-center">
          <p className="text-sm font-semibold text-zinc-800">
            No {subTab === "upcoming" ? "active" : "past"} requests yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Requests you dispatch will appear here with live status and fare details.
          </p>
        </div>
      ) : (
        <div className="scroll-contain -mx-1.5 max-h-[calc(100vh-220px)] space-y-3.5 overflow-y-auto px-1.5 pt-1 pb-2">
          {visible.map((req, index) => {
            const Icon = req.serviceType === "Taxi" ? Car : Truck;
            const createdDate = new Date(req.createdAt);
            const dateStr = createdDate.toLocaleDateString("en-US", {
              month: "short",
              day: "2-digit",
              year: "numeric",
            });
            const timeStr = createdDate.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            });
            const originText = formatOrigin(req);
            const destinationText = formatDestination(req);

            return (
              <motion.article
                key={req.id}
                role="button"
                tabIndex={0}
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(index * 0.045, 0.22),
                  ease: [0.23, 1, 0.32, 1],
                }}
                onClick={() => onSelectRequest(req)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectRequest(req);
                  }
                }}
                className="surface-card-interactive cursor-pointer rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
              >
                {/* Service header */}
                <div className="flex items-center justify-between pb-3.5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${SERVICE_BADGE_BG[req.serviceType]}`}
                    >
                      <Icon size={18} strokeWidth={2} absoluteStrokeWidth />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">
                        {SERVICE_LABELS[req.serviceType]}
                      </p>
                      {req.vehiclePlate && (
                        <p className="text-xs text-zinc-500">
                          <span className="font-mono font-medium text-zinc-700">
                            {req.vehiclePlate}
                          </span>
                          {req.vehicleModel ? ` · ${req.vehicleModel}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-500">
                    #{req.id.slice(0, 6)}
                  </span>
                </div>

                {/* Vertical route connector (○ ── ●) */}
                <div className="border-y border-zinc-100 py-3.5">
                  <div className="flex items-stretch gap-3">
                    <div className="flex flex-col items-center py-1" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-white" />
                      <span className="my-1 w-px flex-1 bg-zinc-300" />
                      <span className="h-2.5 w-2.5 rounded-full bg-zinc-950" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                      <p className="truncate font-normal text-zinc-600" title={originText}>
                        {originText}
                      </p>
                      <p
                        className="truncate font-medium text-zinc-900"
                        title={destinationText}
                      >
                        {destinationText}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Date & Time row */}
                <div className="pt-3.5">
                  <div className="flex items-center gap-5 text-xs font-medium text-zinc-800 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar
                        size={14}
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                        className="text-zinc-500"
                      />
                      {dateStr}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock
                        size={14}
                        strokeWidth={1.75}
                        absoluteStrokeWidth
                        className="text-zinc-500"
                      />
                      {timeStr}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Booked {timeStr}, {dateStr}
                  </p>
                </div>

                {/* Footer */}
                <div className="mt-3.5 flex items-center justify-between pt-1">
                  <span className="text-sm font-semibold tabular-nums text-zinc-950">
                    {formatMoney(req.finalAmount ?? req.estimatedAmount, req.currency)}
                  </span>

                  <div className="flex items-center gap-2">
                    {req.status === "NoProviderFound" && (
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleReopen(req.id);
                        }}
                        className="btn-press inline-flex items-center gap-1 rounded-full bg-zinc-950 py-1 ps-2.5 pe-3 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                      >
                        <RotateCcw size={12} strokeWidth={2} absoluteStrokeWidth />
                        Retry
                      </button>
                    )}

                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800">
                      {req.status === "Completed" ? (
                        <CheckCircle2
                          size={15}
                          strokeWidth={2}
                          absoluteStrokeWidth
                          className="text-emerald-600"
                        />
                      ) : req.status === "Cancelled" || req.status === "NoProviderFound" ? (
                        <XCircle
                          size={15}
                          strokeWidth={2}
                          absoluteStrokeWidth
                          className="text-rose-600"
                        />
                      ) : (
                        <Clock
                          size={15}
                          strokeWidth={2}
                          absoluteStrokeWidth
                          className="text-amber-600"
                        />
                      )}
                      {STATUS_LABELS[req.status]}
                    </span>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
