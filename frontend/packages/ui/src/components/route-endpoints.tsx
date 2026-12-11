export interface RouteEndpointsProps {
  originText: string;
  destinationText: string;
  className?: string;
}

export function RouteEndpoints({
  originText,
  destinationText,
  className = "",
}: RouteEndpointsProps) {
  return (
    <div className={`flex items-stretch gap-3 ${className}`.trim()}>
      <div className="flex flex-col items-center py-1" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-white" />
        <span className="my-1 w-px flex-1 bg-zinc-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-zinc-950" />
      </div>
      <div className="min-w-0 flex-1 space-y-2.5 text-xs">
        <p className="truncate font-normal text-zinc-600" title={originText}>
          {originText}
        </p>
        <p className="truncate font-medium text-zinc-950" title={destinationText}>
          {destinationText}
        </p>
      </div>
    </div>
  );
}
