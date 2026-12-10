"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  Car,
  Radar,
  RefreshCw,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  dispatchApi,
  formatMoney,
  SERVICE_LABELS,
  type AssistanceRequestDto,
  type AssistanceRequestStatus,
} from "@/lib/api";
import { StatusBadge } from "./status-badge";

export type OperatorFilter = AssistanceRequestStatus | "All" | "ActiveJobs";

const STATUS_FILTERS: {
  value: OperatorFilter;
  label: string;
  dot?: string;
}[] = [
  { value: "All", label: "All" },
  { value: "Searching", label: "Searching", dot: "bg-amber-500" },
  { value: "ActiveJobs", label: "Active Jobs", dot: "bg-indigo-500" },
  { value: "Accepted", label: "Accepted", dot: "bg-sky-500" },
  { value: "InProgress", label: "In Progress", dot: "bg-indigo-500" },
  { value: "NoProviderFound", label: "No Provider", dot: "bg-rose-500" },
  { value: "Completed", label: "Completed", dot: "bg-emerald-500" },
  { value: "Cancelled", label: "Cancelled", dot: "bg-zinc-400" },
];

interface OperatorDashboardProps {
  requests: AssistanceRequestDto[];
  selectedFilter: OperatorFilter;
  isLoading: boolean;
  onFilterChange: (filter: OperatorFilter) => void;
  onRefresh: () => void;
  onSelectRequest: (request: AssistanceRequestDto) => void;
}

export function OperatorDashboard({
  requests,
  selectedFilter,
  isLoading,
  onFilterChange,
  onRefresh,
  onSelectRequest,
}: OperatorDashboardProps) {
  const shouldReduceMotion = useReducedMotion();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [spinCount, setSpinCount] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const spinTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) window.clearTimeout(spinTimerRef.current);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);

  function armConfirmation(key: string) {
    setConfirmKey(key);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    confirmTimerRef.current = window.setTimeout(() => {
      confirmTimerRef.current = null;
      setConfirmKey((prev) => (prev === key ? null : prev));
    }, 3500);
  }

  function handleRefreshClick() {
    setSpinCount((c) => c + 1);
    setIsSpinning(true);
    onRefresh();
    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
    }
    spinTimerRef.current = window.setTimeout(() => {
      spinTimerRef.current = null;
      setIsSpinning(false);
    }, 550);
  }

  async function handleReopen(req: AssistanceRequestDto) {
    const key = `reopen:${req.id}`;
    if (req.status === "Accepted" && confirmKey !== key) {
      armConfirmation(key);
      return;
    }

    setConfirmKey(null);
    setBusyId(req.id);
    try {
      await dispatchApi.reopenSearch(req.id);
      toast.success("New dispatch search round started.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to reopen search.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(req: AssistanceRequestDto) {
    const key = `cancel:${req.id}`;
    if (confirmKey !== key) {
      armConfirmation(key);
      return;
    }

    setConfirmKey(null);
    setBusyId(req.id);
    try {
      await dispatchApi.cancelRequest(req.id, "Cancelled by operator");
      toast.info("Request cancelled by operator.");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to cancel request.");
    } finally {
      setBusyId(null);
    }
  }

  // Always compute KPIs from the complete unfiltered request list
  const searchingCount = requests.filter((r) => r.status === "Searching").length;
  const noProviderCount = requests.filter((r) => r.status === "NoProviderFound").length;
  const activeCount = requests.filter(
    (r) => r.status === "Accepted" || r.status === "InProgress",
  ).length;

  const filteredRequests = requests.filter((r) => {
    if (selectedFilter === "All") return true;
    if (selectedFilter === "ActiveJobs") {
      return r.status === "Accepted" || r.status === "InProgress";
    }
    return r.status === selectedFilter;
  });

  return (
    <div className="space-y-4">
      {/* KPI indicators (clickable to filter) */}
      <div className="grid gap-3.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() =>
            onFilterChange(selectedFilter === "Searching" ? "All" : "Searching")
          }
          className={`surface-card-interactive btn-press flex items-center justify-between rounded-2xl p-4 text-left ${
            selectedFilter === "Searching" ? "ring-1 ring-zinc-950" : ""
          }`}
        >
          <div>
            <p className="text-xs font-medium text-zinc-500">Searching</p>
            <p className="mt-1 font-heading text-2xl font-bold tabular-nums tracking-tight text-zinc-950">
              {searchingCount}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">Expanding radius rounds</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
            <Radar size={18} strokeWidth={2} absoluteStrokeWidth />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onFilterChange(selectedFilter === "ActiveJobs" ? "All" : "ActiveJobs")
          }
          className={`surface-card-interactive btn-press flex items-center justify-between rounded-2xl p-4 text-left ${
            selectedFilter === "ActiveJobs" ? "ring-1 ring-zinc-950" : ""
          }`}
        >
          <div>
            <p className="text-xs font-medium text-zinc-500">Active Jobs</p>
            <p className="mt-1 font-heading text-2xl font-bold tabular-nums tracking-tight text-zinc-950">
              {activeCount}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">Accepted or in progress</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
            <Truck size={18} strokeWidth={2} absoluteStrokeWidth />
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onFilterChange(
              selectedFilter === "NoProviderFound" ? "All" : "NoProviderFound",
            )
          }
          className={`surface-card-interactive btn-press flex items-center justify-between rounded-2xl p-4 text-left ${
            selectedFilter === "NoProviderFound"
              ? "ring-1 ring-rose-500"
              : noProviderCount > 0
                ? "ring-1 ring-rose-200/80"
                : ""
          }`}
        >
          <div>
            <p
              className={`text-xs font-medium ${
                noProviderCount > 0 ? "text-rose-600" : "text-zinc-500"
              }`}
            >
              Needs Intervention
            </p>
            <p
              className={`mt-1 font-heading text-2xl font-bold tabular-nums tracking-tight ${
                noProviderCount > 0 ? "text-rose-700" : "text-zinc-950"
              }`}
            >
              {noProviderCount}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">No provider accepted</p>
          </div>
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${
              noProviderCount > 0
                ? "bg-rose-50 text-rose-600 ring-rose-200/80"
                : "bg-zinc-100 text-zinc-500 ring-zinc-200/70"
            }`}
          >
            <AlertCircle size={18} strokeWidth={2} absoluteStrokeWidth />
          </div>
        </button>
      </div>

      {/* Table card */}
      <div className="surface-floating enter-surface overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/70 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((filter) => {
              const active = selectedFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange(filter.value)}
                  className={`btn-press inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    active
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200/90 bg-white text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950"
                  }`}
                >
                  {filter.dot && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? "bg-white/90" : filter.dot
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {filter.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={isLoading}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-white py-1.5 ps-2.5 pe-3 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-60"
          >
            <motion.span
              className="inline-flex items-center justify-center"
              animate={
                shouldReduceMotion
                  ? undefined
                  : { rotate: spinCount * 360 }
              }
              transition={{ duration: 0.55, ease: [0.23, 1, 0.32, 1] }}
            >
              <RefreshCw
                size={13}
                strokeWidth={2}
                absoluteStrokeWidth
                className={isLoading && !shouldReduceMotion ? "animate-spin" : ""}
              />
            </motion.span>
            <span>{isLoading || isSpinning ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        <div className="scroll-contain max-h-[calc(100vh-230px)] overflow-auto">
          {filteredRequests.length === 0 ? (
            <div className="px-6 py-16 text-center text-sm text-zinc-500">
              No assistance requests found for this filter.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-zinc-50/95 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 backdrop-blur-xs">
                <tr className="border-b border-zinc-200/70">
                  <th className="px-5 py-3">Request</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Vehicle</th>
                  <th className="px-4 py-3 text-right">Fare</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredRequests.map((req) => {
                  const isBusy = busyId === req.id;
                  const canReopen =
                    req.status === "NoProviderFound" || req.status === "Accepted";
                  const canCancel =
                    req.status === "Searching" ||
                    req.status === "Accepted" ||
                    req.status === "NoProviderFound";
                  const ServiceIcon = req.serviceType === "Taxi" ? Car : Truck;
                  const confirmingReopen = confirmKey === `reopen:${req.id}`;
                  const confirmingCancel = confirmKey === `cancel:${req.id}`;

                  return (
                    <tr
                      key={req.id}
                      onClick={() => onSelectRequest(req)}
                      className="cursor-pointer transition-colors duration-150 hover:bg-zinc-50/90"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-mono text-xs font-semibold text-zinc-900">
                          #{req.id.slice(0, 8)}
                        </div>
                        <div className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                          {new Date(req.createdAt).toLocaleTimeString("en-US", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800">
                          <ServiceIcon
                            size={14}
                            strokeWidth={1.75}
                            absoluteStrokeWidth
                            className="text-zinc-500"
                          />
                          {SERVICE_LABELS[req.serviceType]}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-zinc-600">
                        {req.vehiclePlate ? (
                          <span>
                            <span className="font-mono font-medium text-zinc-800">
                              {req.vehiclePlate}
                            </span>
                            {req.vehicleModel ? ` · ${req.vehicleModel}` : ""}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-zinc-900">
                        {formatMoney(req.finalAmount ?? req.estimatedAmount, req.currency)}
                      </td>
                      <td
                        className="px-5 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {canReopen && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReopen(req)}
                              className={`btn-press inline-flex items-center gap-1 rounded-lg py-1 ps-2 pe-2.5 text-xs font-medium text-white disabled:opacity-50 ${
                                confirmingReopen
                                  ? "bg-amber-600 hover:bg-amber-700"
                                  : "bg-zinc-950 hover:bg-zinc-800"
                              }`}
                            >
                              <RotateCcw size={12} strokeWidth={2} absoluteStrokeWidth />
                              {confirmingReopen ? "Confirm?" : "Reopen"}
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleCancel(req)}
                              className={`btn-press inline-flex items-center gap-1 rounded-lg border py-1 ps-2 pe-2.5 text-xs font-medium disabled:opacity-50 ${
                                confirmingCancel
                                  ? "border-rose-600 bg-rose-600 text-white hover:bg-rose-700"
                                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              }`}
                            >
                              <XCircle size={12} strokeWidth={2} absoluteStrokeWidth />
                              {confirmingCancel ? "Confirm?" : "Cancel"}
                            </button>
                          )}
                          {!canReopen && !canCancel && (
                            <span className="text-xs text-zinc-400">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
