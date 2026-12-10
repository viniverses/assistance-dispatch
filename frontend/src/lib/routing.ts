export interface RouteGeometry {
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
  isRoadRoute: boolean;
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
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

export async function fetchRoadRoute(
  from: [number, number],
  to: [number, number],
  signal: AbortSignal,
): Promise<RouteGeometry> {
  const fallback: RouteGeometry = {
    coordinates: [from, to],
    distanceKm: 0,
    durationMin: 0,
    isRoadRoute: false,
  };

  if (signal.aborted) {
    return fallback;
  }

  const timeoutController = new AbortController();
  const onParentAbort = () => timeoutController.abort();
  signal.addEventListener("abort", onParentAbort, { once: true });
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 3500);

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: timeoutController.signal });
    if (!res.ok) return fallback;

    const data = await res.json();
    const firstRoute = data?.routes?.[0];
    if (firstRoute?.geometry?.coordinates?.length > 1) {
      return {
        coordinates: firstRoute.geometry.coordinates as [number, number][],
        distanceKm: firstRoute.distance / 1000,
        durationMin: Math.max(1, Math.round(firstRoute.duration / 60)),
        isRoadRoute: true,
      };
    }
  } catch {
    // fallback to straight line
  } finally {
    window.clearTimeout(timeoutId);
    signal.removeEventListener("abort", onParentAbort);
  }

  return fallback;
}
