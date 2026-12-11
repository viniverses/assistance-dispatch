"use client";

import { useEffect, useMemo, useState } from "react";
import { Radio } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import type { AssistanceRequestStatus } from "@dispatch/api";
import { formatShortTime, type RouteGeometry } from "@dispatch/ui";

interface DispatchStatusBannerProps {
  effectiveStatus: AssistanceRequestStatus | undefined;
  visibleApproachRoute: RouteGeometry | null;
  estimatedArrivalMinutes?: number | null;
  estimatedArrivalAt?: string | null;
  isWaitingAtOrigin: boolean;
  isWaitingAtDestination: boolean;
  shouldReduceMotion: boolean;
}

export function DispatchStatusBanner({
  effectiveStatus,
  visibleApproachRoute,
  estimatedArrivalMinutes,
  estimatedArrivalAt,
  isWaitingAtOrigin,
  isWaitingAtDestination,
  shouldReduceMotion,
}: DispatchStatusBannerProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (effectiveStatus !== "Accepted" || !estimatedArrivalAt) return;
    const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [effectiveStatus, estimatedArrivalAt]);

  const banner = useMemo(() => {
    if (!effectiveStatus) return null;
    switch (effectiveStatus) {
      case "Searching":
        return {
          title: "Looking for a provider nearby...",
          subtitle: "Expanding dispatch radius (5 → 10 → 15 → 20 km)",
          tone: "searching" as const,
        };
      case "Accepted": {
        if (isWaitingAtOrigin) {
          return {
            title: "Provider arrived at pick-up",
            subtitle: "Preparing to start assistance...",
            tone: "active" as const,
          };
        }

        const remainingMin =
          estimatedArrivalAt && nowMs !== null
            ? Math.max(0, Math.ceil((Date.parse(estimatedArrivalAt) - nowMs) / 60_000))
            : (estimatedArrivalMinutes ?? null);

        const arrivalSubtitle =
          remainingMin !== null
            ? remainingMin <= 0
              ? "Arriving at pick-up shortly"
              : `Provider ETA ~${remainingMin} min${
                  estimatedArrivalAt ? ` (around ${formatShortTime(estimatedArrivalAt)})` : ""
                }`
            : visibleApproachRoute?.isRoadRoute
              ? `Heading to pick-up (~${visibleApproachRoute.durationMin} min)`
              : "Assigned and heading to your location";

        return {
          title: "Your provider is on the way",
          subtitle: arrivalSubtitle,
          tone: "active" as const,
        };
      }
      case "InProgress":
        return isWaitingAtDestination
          ? {
              title: "Arrived at destination",
              subtitle: "Finalizing assistance...",
              tone: "active" as const,
            }
          : {
              title: "Service in progress",
              subtitle: "Moving along route to destination",
              tone: "active" as const,
            };
      case "Completed":
        return {
          title: "Assistance completed",
          subtitle: "Final fare has been calculated",
          tone: "done" as const,
        };
      case "NoProviderFound":
        return {
          title: "No provider accepted in range",
          subtitle: "Operators have been alerted to reopen search",
          tone: "warn" as const,
        };
      default:
        return null;
    }
  }, [
    effectiveStatus,
    visibleApproachRoute,
    estimatedArrivalMinutes,
    estimatedArrivalAt,
    nowMs,
    isWaitingAtOrigin,
    isWaitingAtDestination,
  ]);

  return (
    <AnimatePresence mode="wait">
      {banner && (
        <motion.div
          key={`${effectiveStatus}-${isWaitingAtOrigin ? "origin" : isWaitingAtDestination ? "dest" : "moving"}`}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
          transition={{ type: "spring", duration: 0.42, bounce: 0.14 }}
          className={`surface-floating aurora-panel fixed right-4 bottom-12 z-20 w-full max-w-sm rounded-2xl px-5 py-4 ${
            banner.tone === "searching" ? "aurora-searching" : ""
          }`}
        >
          <div className="relative z-10 flex items-center gap-3.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                banner.tone === "searching"
                  ? "bg-[#5b50f5] text-white"
                  : banner.tone === "done"
                    ? "bg-emerald-600 text-white"
                    : banner.tone === "warn"
                      ? "bg-rose-600 text-white"
                      : "bg-zinc-950 text-white"
              }`}
            >
              <Radio size={18} strokeWidth={2} absoluteStrokeWidth />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold tracking-tight text-zinc-950">{banner.title}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{banner.subtitle}</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
