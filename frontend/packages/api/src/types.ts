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
  estimatedArrivalMinutes?: number | null;
  estimatedArrivalAt?: string | null;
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

export interface RegisterProviderPayload {
  name: string;
  supportedServices: ServiceType[];
  phoneNumber?: string | null;
}

export interface RegisterProviderResult {
  providerId: string;
  name: string;
  isAvailable: boolean;
}

export interface AcceptRequestResult {
  accepted: boolean;
  message: string;
}

export interface CompleteServiceResult {
  requestId: string;
  finalAmount: number;
  currency: string;
}

export interface OfferReceivedEvent {
  requestId: string;
  providerId: string;
  roundNumber: number;
  radiusKilometers: number;
}

export interface RequestStatusChangedEvent {
  requestId: string;
  status: AssistanceRequestStatus;
  providerId?: string | null;
  finalAmount?: number | null;
  currency?: string | null;
}

export interface NoProviderFoundAlertEvent {
  requestId: string;
  occurredAt: string;
}

export interface ProviderLocationUpdatedEvent {
  requestId: string;
  providerId: string;
  latitude: number;
  longitude: number;
  updatedAt: string;
}

export type HubConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";
