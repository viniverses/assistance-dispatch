"use client";

import { useState } from "react";
import { Calendar, Car, CheckCircle2, Clock, RefreshCw, Truck, XCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import {
  type AssistanceRequestDto,
  formatMoney,
  SERVICE_LABELS,
  type ServiceType,
  STATUS_LABELS,
} from "@dispatch/api";
import {
  formatBookingDate,
  formatRequestDestination,
  formatRequestOrigin,
  formatShortTime,
  RouteEndpoints,
} from "@dispatch/ui";

interface ProviderHistoryPanelProps {
  requests: AssistanceRequestDto[];
  isLoading: boolean;
  onRefresh: () => void;
  onFocusRequest: (req: AssistanceRequestDto) => void;
}

const SERVICE_BADGE_BG: Record<ServiceType, string> = {
  TowTruck: "bg-zinc-950 text-white",
  Flatbed: "bg-zinc-900 text-white",
  Taxi: "bg-zinc-800 text-white",
};

export function ProviderHistoryPanel({
  requests,
  isLoading,
  onRefresh,
  onFocusRequest,
}: ProviderHistoryPanelProps) {
  const shouldReduceMotion = useReducedMotion();
  const [subTab, setSubTab] = useState<"completed" | "active" | "cancelled">("completed");

  const completedJobs = requests.filter((r) => r.status === "Completed");
  const activeJobs = requests.filter((r) => r.status === "Accepted" || r.status === "InProgress");
  const cancelledJobs = requests.filter((r) => r.status === "Cancelled");

  const totalEarnings = completedJobs.reduce(
    (sum, r) => sum + (r.finalAmount ?? r.estimatedAmount),
    0,
  );
  const currency = completedJobs[0]?.currency ?? "BRL";

  const visible =
    subTab === "completed" ? completedJobs : subTab === "active" ? activeJobs : cancelledJobs;

  return (
    <div className="surface-floating enter-surface flex flex-col rounded-3xl p-5">
      {/* Header + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold tracking-tight text-zinc-950">Job History</h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white py-1.5 ps-2.5 pe-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          <RefreshCw
            size={12}
            strokeWidth={2}
            absoluteStrokeWidth
            className={isLoading ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>

      {/* Summary Earnings Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-zinc-200/80 bg-white/90 p-3.5">
          <p className="text-[11px] font-medium text-zinc-500">Completed Jobs</p>
          <p className="mt-1 font-heading text-xl font-bold tabular-nums text-zinc-950">
            {completedJobs.length}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200/80 bg-white/90 p-3.5">
          <p className="text-[11px] font-medium text-zinc-500">Total Earned</p>
          <p className="mt-1 font-heading text-xl font-bold tabular-nums text-emerald-700">
            {formatMoney(totalEarnings, currency)}
          </p>
        </div>
      </div>

      {/* Crisp underline tabs matching client HistoryPanel */}
      <div
        role="tablist"
        aria-label="Provider job history filter"
        className="mt-4 mb-4 flex items-center gap-5 border-b border-zinc-200/80"
      >
        {(
          [
            { id: "completed", label: "Completed", count: completedJobs.length },
            { id: "active", label: "Active", count: activeJobs.length },
            { id: "cancelled", label: "Cancelled", count: cancelledJobs.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`relative pb-2.5 text-sm font-medium transition-colors duration-150 ${
              subTab === tab.id ? "text-zinc-950" : "text-zinc-400 hover:text-zinc-700"
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className="ml-1.5 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-zinc-700">
                {tab.count}
              </span>
            )}
            {subTab === tab.id && (
              <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-zinc-950" />
            )}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-800">No {subTab} jobs yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            Accepted and completed assistance services for this unit will appear here.
          </p>
        </div>
      ) : (
        <div className="scroll-contain -mx-1.5 max-h-[calc(100vh-320px)] space-y-3 overflow-y-auto px-1.5 pt-1 pb-2">
          {visible.map((req, index) => {
            const Icon = req.serviceType === "Taxi" ? Car : Truck;
            const dateStr = formatBookingDate(req.createdAt);
            const timeStr = formatShortTime(req.createdAt);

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
                onClick={() => onFocusRequest(req)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onFocusRequest(req);
                  }
                }}
                className="surface-card-interactive cursor-pointer rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
              >
                <div className="flex items-center justify-between pb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${SERVICE_BADGE_BG[req.serviceType]}`}
                    >
                      <Icon size={16} strokeWidth={2} absoluteStrokeWidth />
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

                <div className="border-y border-zinc-100 py-3">
                  <RouteEndpoints
                    originText={formatRequestOrigin(req)}
                    destinationText={formatRequestDestination(
                      req,
                      undefined,
                      "On-site assistance (no destination)",
                    )}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3 text-zinc-500 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={13} strokeWidth={1.75} absoluteStrokeWidth />
                      {dateStr}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={13} strokeWidth={1.75} absoluteStrokeWidth />
                      {timeStr}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-semibold tabular-nums text-zinc-950">
                    {formatMoney(req.finalAmount ?? req.estimatedAmount, req.currency)}
                  </span>

                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800">
                    {req.status === "Completed" ? (
                      <CheckCircle2
                        size={15}
                        strokeWidth={2}
                        absoluteStrokeWidth
                        className="text-emerald-600"
                      />
                    ) : req.status === "Cancelled" ? (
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
                        className="text-indigo-600"
                      />
                    )}
                    {STATUS_LABELS[req.status]}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
