"use client";

export interface AddressSuggestion {
  id: string;
  primaryText: string;
  secondaryText: string;
  fullAddress: string;
  latitude?: number;
  longitude?: number;
  source: "google" | "osm";
}

export interface SelectedAddress {
  address: string;
  latitude: number;
  longitude: number;
}

interface GoogleMapsGlobal {
  maps?: {
    places?: {
      AutocompleteService: new () => {
        getPlacePredictions: (
          request: {
            input: string;
            componentRestrictions?: { country: string };
            language?: string;
          },
          callback: (
            predictions:
              | Array<{
                  place_id: string;
                  description: string;
                  structured_formatting?: {
                    main_text?: string;
                    secondary_text?: string;
                  };
                }>
              | null,
            status: string,
          ) => void,
        ) => void;
      };
    };
    Geocoder: new () => {
      geocode: (
        request: { placeId: string },
        callback: (
          results:
            | Array<{
                formatted_address: string;
                geometry: { location: { lat: () => number; lng: () => number } };
              }>
            | null,
          status: string,
        ) => void,
      ) => void;
    };
  };
}

const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";

let googleLoadPromise: Promise<boolean> | null = null;

export function hasGoogleMapsKey(): boolean {
  return GOOGLE_MAPS_KEY.length > 0;
}

function getGoogle(): GoogleMapsGlobal | undefined {
  return (window as unknown as { google?: GoogleMapsGlobal }).google;
}

function loadGoogleMapsPlaces(): Promise<boolean> {
  if (!GOOGLE_MAPS_KEY || typeof window === "undefined") {
    return Promise.resolve(false);
  }

  if (getGoogle()?.maps?.places) {
    return Promise.resolve(true);
  }

  if (googleLoadPromise) {
    return googleLoadPromise;
  }

  googleLoadPromise = new Promise<boolean>((resolve) => {
    const finish = (loaded: boolean) => {
      if (!loaded) {
        googleLoadPromise = null;
      }
      resolve(loaded);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-google-maps-places="true"]',
    );
    if (existing) {
      if (existing.dataset.googleMapsState === "loaded") {
        finish(Boolean(getGoogle()?.maps?.places));
        return;
      }
      if (existing.dataset.googleMapsState === "error") {
        existing.remove();
      } else {
        const timer = window.setTimeout(() => finish(Boolean(getGoogle()?.maps?.places)), 8000);
        existing.addEventListener(
          "load",
          () => {
            window.clearTimeout(timer);
            finish(Boolean(getGoogle()?.maps?.places));
          },
          { once: true },
        );
        existing.addEventListener(
          "error",
          () => {
            window.clearTimeout(timer);
            finish(false);
          },
          { once: true },
        );
        return;
      }
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      GOOGLE_MAPS_KEY,
    )}&libraries=places&language=pt-BR`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMapsPlaces = "true";
    script.dataset.googleMapsState = "loading";

    const timer = window.setTimeout(() => {
      script.dataset.googleMapsState = "error";
      finish(false);
    }, 8000);

    script.onload = () => {
      window.clearTimeout(timer);
      script.dataset.googleMapsState = "loaded";
      finish(Boolean(getGoogle()?.maps?.places));
    };
    script.onerror = () => {
      window.clearTimeout(timer);
      script.dataset.googleMapsState = "error";
      finish(false);
    };
    document.head.appendChild(script);
  });

  return googleLoadPromise;
}

export async function searchAddresses(
  query: string,
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3 || signal?.aborted) {
    return [];
  }

  const googleReady = await loadGoogleMapsPlaces();
  if (signal?.aborted) {
    return [];
  }

  if (googleReady) {
    const google = getGoogle();
    if (google?.maps?.places) {
      const googleResult = await new Promise<{ ok: boolean; items: AddressSuggestion[] }>((resolve) => {
        if (signal?.aborted) {
          resolve({ ok: true, items: [] });
          return;
        }

        const service = new google.maps!.places!.AutocompleteService();
        service.getPlacePredictions(
          {
            input: trimmed,
            componentRestrictions: { country: "br" },
            language: "pt-BR",
          },
          (predictions, status) => {
            if (status === "ZERO_RESULTS") {
              resolve({ ok: true, items: [] });
              return;
            }
            if (status !== "OK" || !predictions) {
              // Fall back to OpenStreetMap Nominatim when Google returns REQUEST_DENIED / OVER_QUERY_LIMIT
              resolve({ ok: false, items: [] });
              return;
            }

            resolve({
              ok: true,
              items: predictions.map((p) => ({
                id: p.place_id,
                primaryText: p.structured_formatting?.main_text ?? p.description,
                secondaryText: p.structured_formatting?.secondary_text ?? "",
                fullAddress: p.description,
                source: "google",
              })),
            });
          },
        );
      });

      if (googleResult.ok) {
        return googleResult.items;
      }
    }
  }

  if (signal?.aborted) {
    return [];
  }

  // Fallback: OpenStreetMap Nominatim (Brazil) when no Google Maps key is configured or Google fails
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=5&q=` +
    encodeURIComponent(trimmed);

  const response = await fetch(url, {
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    return [];
  }

  const items = (await response.json()) as Array<{
    place_id: number;
    display_name: string;
    lat: string;
    lon: string;
  }>;

  const parsed: AddressSuggestion[] = [];
  for (const item of items) {
    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      continue;
    }

    const parts = item.display_name.split(",").map((p) => p.trim());
    parsed.push({
      id: String(item.place_id),
      primaryText: parts.slice(0, 2).join(", "),
      secondaryText: parts.slice(2, 5).join(", "),
      fullAddress: item.display_name,
      latitude,
      longitude,
      source: "osm",
    });
  }

  return parsed;
}

export async function resolveAddressSuggestion(
  suggestion: AddressSuggestion,
): Promise<SelectedAddress | null> {
  if (
    suggestion.source === "osm" &&
    typeof suggestion.latitude === "number" &&
    typeof suggestion.longitude === "number" &&
    Number.isFinite(suggestion.latitude) &&
    Number.isFinite(suggestion.longitude)
  ) {
    return {
      address: suggestion.fullAddress,
      latitude: suggestion.latitude,
      longitude: suggestion.longitude,
    };
  }

  const google = getGoogle();
  if (!google?.maps?.Geocoder) {
    return null;
  }

  return new Promise<SelectedAddress | null>((resolve) => {
    const geocoder = new google.maps!.Geocoder();
    geocoder.geocode({ placeId: suggestion.id }, (results, status) => {
      if (status !== "OK" || !results || results.length === 0) {
        resolve(null);
        return;
      }

      const first = results[0];
      resolve({
        address: first.formatted_address || suggestion.fullAddress,
        latitude: first.geometry.location.lat(),
        longitude: first.geometry.location.lng(),
      });
    });
  });
}

export const KNOWN_LANDMARKS: Array<{ lat: number; lon: number; label: string }> = [
  { lat: -23.55052, lon: -46.633308, label: "Praca da Se, Se, Sao Paulo - SP" },
  { lat: -23.561414, lon: -46.655882, label: "Av. Paulista, 1578 - Bela Vista, Sao Paulo - SP" },
  { lat: -23.626111, lon: -46.656389, label: "Aeroporto de Congonhas, Vila Congonhas, Sao Paulo - SP" },
  { lat: -23.5673, lon: -46.6939, label: "Pinheiros, Sao Paulo - SP" },
];

export const ORIGIN_PRESETS: SelectedAddress[] = [
  {
    address: KNOWN_LANDMARKS[0].label,
    latitude: KNOWN_LANDMARKS[0].lat,
    longitude: KNOWN_LANDMARKS[0].lon,
  },
  {
    address: KNOWN_LANDMARKS[1].label,
    latitude: KNOWN_LANDMARKS[1].lat,
    longitude: KNOWN_LANDMARKS[1].lon,
  },
];

export const DESTINATION_PRESETS: SelectedAddress[] = [
  {
    address: KNOWN_LANDMARKS[1].label,
    latitude: KNOWN_LANDMARKS[1].lat,
    longitude: KNOWN_LANDMARKS[1].lon,
  },
  {
    address: KNOWN_LANDMARKS[2].label,
    latitude: KNOWN_LANDMARKS[2].lat,
    longitude: KNOWN_LANDMARKS[2].lon,
  },
  {
    address: KNOWN_LANDMARKS[3].label,
    latitude: KNOWN_LANDMARKS[3].lat,
    longitude: KNOWN_LANDMARKS[3].lon,
  },
];

const MAX_REVERSE_CACHE_SIZE = 200;
const NOMINATIM_MIN_INTERVAL_MS = 1100;

const reverseGeocodeCache = new Map<string, string>();
const reverseGeocodeInFlight = new Map<string, Promise<string>>();
let nominatimQueueTail: Promise<void> = Promise.resolve();
let lastNominatimCallAt = 0;

function setBoundedCache(key: string, value: string): void {
  if (reverseGeocodeCache.has(key)) {
    reverseGeocodeCache.delete(key);
  } else if (reverseGeocodeCache.size >= MAX_REVERSE_CACHE_SIZE) {
    const oldestKey = reverseGeocodeCache.keys().next().value;
    if (oldestKey !== undefined) {
      reverseGeocodeCache.delete(oldestKey);
    }
  }
  reverseGeocodeCache.set(key, value);
}

function enqueueNominatim<T>(task: () => Promise<T>): Promise<T> {
  const run = nominatimQueueTail.then(async () => {
    const elapsed = Date.now() - lastNominatimCallAt;
    const waitMs = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    }
    lastNominatimCallAt = Date.now();
    return task();
  });

  nominatimQueueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function getKnownAddressLabel(lat: number, lon: number): string | null {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = reverseGeocodeCache.get(key);
  if (cached) return cached;

  for (const landmark of KNOWN_LANDMARKS) {
    if (Math.abs(landmark.lat - lat) < 0.002 && Math.abs(landmark.lon - lon) < 0.002) {
      setBoundedCache(key, landmark.label);
      return landmark.label;
    }
  }

  return null;
}

export async function reverseGeocodeAddress(lat: number, lon: number): Promise<string> {
  const known = getKnownAddressLabel(lat, lon);
  if (known) return known;

  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const pending = reverseGeocodeInFlight.get(key);
  if (pending) return pending;

  const fallback = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

  const promise = enqueueNominatim(async () => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=16`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (response.ok) {
        const data = (await response.json()) as {
          display_name?: string;
          address?: {
            road?: string;
            house_number?: string;
            suburb?: string;
            city?: string;
          };
        };
        const road = data.address?.road;
        const number = data.address?.house_number;
        const suburb = data.address?.suburb;
        const city = data.address?.city;
        const concise = [
          road ? (number ? `${road}, ${number}` : road) : null,
          suburb,
          city,
        ]
          .filter(Boolean)
          .join(" - ");

        const resolved = concise || data.display_name;
        if (resolved) {
          setBoundedCache(key, resolved);
          return resolved;
        }
      }
    } catch {
      // Do not cache transient network / 429 failures so future attempts can succeed
    }

    return fallback;
  });

  reverseGeocodeInFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    reverseGeocodeInFlight.delete(key);
  }
}
