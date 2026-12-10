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
  originAddress?: string | null;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  destinationAddress?: string | null;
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
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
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

  return (await response.json()) as T;
}

export const dispatchApi = {
  estimatePrice: (payload: EstimatePricePayload) =>
    request<EstimatePriceResult>("/api/pricing/estimate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  createRequest: (payload: CreateRequestPayload) =>
    request<CreateRequestResult>("/api/requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getRequest: (id: string) =>
    request<AssistanceRequestDto>(`/api/requests/${id}`),

  listRequests: (status?: AssistanceRequestStatus) =>
    request<AssistanceRequestDto[]>(
      status ? `/api/requests?status=${encodeURIComponent(status)}` : "/api/requests",
    ),

  cancelRequest: (id: string, reason?: string) =>
    request<void>(`/api/requests/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: reason || null }),
    }),

  reopenSearch: (id: string) =>
    request<void>(`/api/requests/${id}/reopen-search`, {
      method: "POST",
    }),

  listOnlineProviders: () => request<ProviderDto[]>("/api/providers"),

  getProvider: (id: string) => request<ProviderDto>(`/api/providers/${id}`),

  checkHealth: async (): Promise<boolean> => {
    try {
      const response = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
      return response.ok;
    } catch {
      return false;
    }
  },
};

export function formatMoney(amount: number, currency = "BRL"): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency,
  }).format(amount);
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
