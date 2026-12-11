"use client";

import { useMemo } from "react";
import { CheckCircle2, Navigation, Power, Radio, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { type AssistanceRequestDto, formatMoney, type ProviderDto } from "@dispatch/api";
import type { RouteGeometry } from "@dispatch/ui";

import type { CompletedJobReceipt, PendingOffer } from "@/lib/use-provider-dispatch";

interface ProviderStatusBannerProps {
  provider: ProviderDto | null;
  activeJob: AssistanceRequestDto | null;
  isArrivedOnSite: boolean;
  previewedOffer: PendingOffer | null;
  completedReceipt: CompletedJobReceipt | null;
  approachRoute: RouteGeometry | null;
  shouldReduceMotion: boolean;
}

export function ProviderStatusBanner({
  provider,
  activeJob,
  isArrivedOnSite,
  previewedOffer,
  completedReceipt,
  approachRoute,
  shouldReduceMotion,
}: ProviderStatusBannerProps) {
  const banner = useMemo(() => {
    if (!provider) {
      return {
        key: "onboarding",
        title: "Connect a provider unit",
        subtitle: "Register a new vehicle or join an existing unit to receive offers",
        tone: "idle" as const,
        icon: Radio,
      };
    }

    if (activeJob) {
      if (activeJob.status === "Accepted") {
        return isArrivedOnSite
          ? {
              key: `onsite-${activeJob.id}`,
              title: "Arrived at pick-up",
              subtitle: "Start the assistance to cancel the 30-min arrival timer",
              tone: "active" as const,
              icon: Navigation,
            }
          : {
              key: `enroute-${activeJob.id}`,
              title: "En route to pick-up",
              subtitle: approachRoute?.isRoadRoute
                ? `~${approachRoute.distanceKm.toFixed(1)} km · ~${approachRoute.durationMin} min to origin`
                : "Heading to the insured's pick-up location",
              tone: "active" as const,
              icon: Navigation,
            };
      }

      if (activeJob.status === "InProgress") {
        return {
          key: `inprogress-${activeJob.id}`,
          title: "Service in progress",
          subtitle: "Complete the job once finished to calculate final fare",
          tone: "active" as const,
          icon: Navigation,
        };
      }
    }

    if (previewedOffer) {
      return {
        key: `offer-${previewedOffer.requestId}`,
        title: `Incoming offer · Round #${previewedOffer.roundNumber}`,
        subtitle: `${previewedOffer.radiusKilometers} km dispatch radius · ${formatMoney(
          previewedOffer.request.estimatedAmount,
          previewedOffer.request.currency,
        )} est.`,
        tone: "searching" as const,
        icon: Sparkles,
      };
    }

    if (completedReceipt) {
      return {
        key: `done-${completedReceipt.request.id}`,
        title: "Service completed",
        subtitle: `Final fare ${formatMoney(completedReceipt.finalAmount, completedReceipt.currency)} calculated`,
        tone: "done" as const,
        icon: CheckCircle2,
      };
    }

    if (provider.isAvailable) {
      return {
        key: "online-standby",
        title: "Online · Listening for offers",
        subtitle: "GPS heartbeat active every 30s — drag your pin to reposition",
        tone: "searching" as const,
        icon: Radio,
      };
    }

    return {
      key: "offline",
      title: "Unit is offline",
      subtitle: "Switch availability online to start receiving dispatch offers",
      tone: "idle" as const,
      icon: Power,
    };
  }, [provider, activeJob, isArrivedOnSite, previewedOffer, completedReceipt, approachRoute]);

  const Icon = banner.icon;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={banner.key}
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
                  : banner.tone === "active"
                    ? "bg-zinc-950 text-white"
                    : "bg-zinc-200 text-zinc-700"
            }`}
          >
            <Icon size={18} strokeWidth={2} absoluteStrokeWidth />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold tracking-tight text-zinc-950">{banner.title}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{banner.subtitle}</p>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
