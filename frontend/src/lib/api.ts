export type ServiceType = "TowTruck" | "Flatbed" | "Taxi";

export type AssistanceRequestStatus =
  | "Created"
  | "Searching"
  | "Accepted"
  | "InProgress"
  | "Completed"
  | "NoProviderFound"
  | "Cancelled";

export interface EstimatePricePayload {
  serviceType: ServiceType;
  originLatitude: number;
  originLongitude: number;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
}

export interface EstimatePriceResult {
  distanceKilometers: number;
  estimatedAmount: number;
  currency: string;
}

export interface CreateRequestPayload {
  insuredId: string;
  serviceType: ServiceType;
  originLatitude: number;
  originLongitude: number;
  originAddress?: string | null;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  destinationAddress?: string | null;
  vehiclePlate?: string | null;
  vehicleModel?: string | null;
  vehicleColor?: string | null;
}

export interface CreateRequestResult {
  requestId: string;
  status: AssistanceRequestStatus;
  estimatedAmount: number;
  currency: string;
}

export interface AssistanceRequestDto {
  id: string;
  insuredId: string;
  serviceType: ServiceType;
  status: AssistanceRequestStatus;
  originLatitude: number;
  originLongitude: number;
  originAddress?: string | null;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  destinationAddress?: string | null;
  vehiclePlate?: string | null;
  vehicleModel?: string | null;
  vehicleColor?: string | null;
  estimatedAmount: number;
  finalAmount?: number | null;
  currency: string;
  acceptedProviderId?: string | null;
  createdAt: string;
  acceptedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
}

export interface ProviderDto {
  id: string;
  name: string;
  phoneNumber?: string | null;
  isAvailable: boolean;
  activeRequestId?: string | null;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  locationUpdatedAt?: string | null;
  supportedServices: ServiceType[];
}

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const problem = (await response.json()) as {
        detail?: string;
        title?: string;
        message?: string;
      };
      message = problem.detail ?? problem.message ?? problem.title ?? message;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("json")) {
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  return (await response.json()) as T;
}

export const dispatchApi = {
  estimatePrice: (payload: EstimatePricePayload, signal?: AbortSignal) =>
    request<EstimatePriceResult>("/api/pricing/estimate", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    }),

  createRequest: (payload: CreateRequestPayload, signal?: AbortSignal) =>
    request<CreateRequestResult>("/api/requests", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    }),

  getRequest: (id: string, signal?: AbortSignal) =>
    request<AssistanceRequestDto>(`/api/requests/${encodeURIComponent(id)}`, { signal }),

  listRequests: (status?: AssistanceRequestStatus, signal?: AbortSignal) =>
    request<AssistanceRequestDto[]>(
      status ? `/api/requests?status=${encodeURIComponent(status)}` : "/api/requests",
      { signal },
    ),

  cancelRequest: (id: string, reason?: string, signal?: AbortSignal) =>
    request<void>(`/api/requests/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: reason || null }),
      signal,
    }),

  reopenSearch: (id: string, signal?: AbortSignal) =>
    request<void>(`/api/requests/${encodeURIComponent(id)}/reopen-search`, {
      method: "POST",
      signal,
    }),

  listOnlineProviders: (signal?: AbortSignal) =>
    request<ProviderDto[]>("/api/providers", { signal }),

  getProvider: (id: string, signal?: AbortSignal) =>
    request<ProviderDto>(`/api/providers/${encodeURIComponent(id)}`, { signal }),

  checkHealth: async (signal?: AbortSignal): Promise<boolean> => {
    try {
      const timeoutSignal = AbortSignal.timeout(5000);
      const combinedSignal = signal
        ? AbortSignal.any([signal, timeoutSignal])
        : timeoutSignal;
      const response = await fetch(`${API_BASE_URL}/health`, {
        cache: "no-store",
        signal: combinedSignal,
      });
      return response.ok;
    } catch {
      return false;
    }
  },
};

const moneyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency = "BRL"): string {
  const normalizedCurrency = currency.trim().toUpperCase() || "BRL";
  let formatter = moneyFormatters.get(normalizedCurrency);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: normalizedCurrency,
      });
      moneyFormatters.set(normalizedCurrency, formatter);
    } catch {
      return `${normalizedCurrency} ${amount.toFixed(2)}`;
    }
  }
  return formatter.format(amount);
}

export const STATUS_LABELS: Record<AssistanceRequestStatus, string> = {
  Created: "Created",
  Searching: "Searching",
  Accepted: "Accepted",
  InProgress: "In Progress",
  Completed: "Completed",
  NoProviderFound: "No Provider",
  Cancelled: "Cancelled",
};

export const SERVICE_LABELS: Record<ServiceType, string> = {
  TowTruck: "Tow Truck",
  Flatbed: "Flatbed",
  Taxi: "Taxi",
};

export function isTerminalStatus(status: AssistanceRequestStatus): boolean {
  return status === "Completed" || status === "Cancelled";
}
