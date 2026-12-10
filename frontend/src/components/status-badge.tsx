import { STATUS_LABELS, type AssistanceRequestStatus } from "@/lib/api";

const STATUS_STYLES: Record<
  AssistanceRequestStatus,
  { dot: string; badge: string }
> = {
  Created: {
    dot: "bg-zinc-400",
    badge: "bg-zinc-100 text-zinc-700 border-zinc-200/80",
  },
  Searching: {
    dot: "bg-amber-500 animate-pulse motion-reduce:animate-none",
    badge: "bg-amber-50 text-amber-800 border-amber-200/80",
  },
  Accepted: {
    dot: "bg-sky-500",
    badge: "bg-sky-50 text-sky-800 border-sky-200/80",
  },
  InProgress: {
    dot: "bg-indigo-500 animate-pulse motion-reduce:animate-none",
    badge: "bg-indigo-50 text-indigo-800 border-indigo-200/80",
  },
  Completed: {
    dot: "bg-emerald-500",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  },
  NoProviderFound: {
    dot: "bg-rose-500",
    badge: "bg-rose-50 text-rose-800 border-rose-200/80",
  },
  Cancelled: {
    dot: "bg-zinc-400",
    badge: "bg-zinc-100 text-zinc-600 border-zinc-200/80",
  },
};

export function StatusBadge({ status }: { status: AssistanceRequestStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.Created;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
