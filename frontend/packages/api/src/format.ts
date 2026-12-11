import type { AssistanceRequestStatus, ServiceType } from "./types";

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
