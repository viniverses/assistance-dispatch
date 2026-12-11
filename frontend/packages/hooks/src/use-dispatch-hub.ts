"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as signalR from "@microsoft/signalr";

import {
  API_BASE_URL,
  type HubConnectionState,
  type NoProviderFoundAlertEvent,
  type OfferReceivedEvent,
  type ProviderLocationUpdatedEvent,
  type RequestStatusChangedEvent,
} from "@dispatch/api";

export type {
  HubConnectionState,
  NoProviderFoundAlertEvent,
  OfferReceivedEvent,
  ProviderLocationUpdatedEvent,
  RequestStatusChangedEvent,
};

export interface UseDispatchHubOptions {
  joinOperators?: boolean;
  providerId?: string | null;
  trackedRequestId?: string | null;
  trackedRequestIds?: string[];
  onOfferReceived?: (evt: OfferReceivedEvent) => void;
  onStatusChanged?: (evt: RequestStatusChangedEvent) => void;
  onNoProviderFound?: (evt: NoProviderFoundAlertEvent) => void;
  onProviderLocationUpdated?: (evt: ProviderLocationUpdatedEvent) => void;
  onReconnected?: () => void;
}

const RETRY_DELAYS_MS = [2000, 5000, 10000, 15000];

export function useDispatchHub({
  joinOperators = false,
  providerId = null,
  trackedRequestId = null,
  trackedRequestIds,
  onOfferReceived,
  onStatusChanged,
  onNoProviderFound,
  onProviderLocationUpdated,
  onReconnected,
}: UseDispatchHubOptions) {
  const [connectionState, setConnectionState] = useState<HubConnectionState>("connecting");
  const [connectionEpoch, setConnectionEpoch] = useState(0);

  const normalizedRequestIdsKey = useMemo(() => {
    const set = new Set<string>();
    if (trackedRequestId) set.add(trackedRequestId);
    if (trackedRequestIds) {
      for (const id of trackedRequestIds) {
        if (id) set.add(id);
      }
    }
    return Array.from(set).sort().join(",");
  }, [trackedRequestId, trackedRequestIds]);

  const normalizedRequestIds = useMemo(
    () => (normalizedRequestIdsKey ? normalizedRequestIdsKey.split(",") : []),
    [normalizedRequestIdsKey],
  );

  const connectionRef = useRef<signalR.HubConnection | null>(null);
  const providerIdRef = useRef<string | null>(providerId);
  const requestIdsRef = useRef<string[]>(normalizedRequestIds);
  const joinedRequestsRef = useRef<Set<string>>(new Set());
  const offerCallbackRef = useRef(onOfferReceived);
  const statusCallbackRef = useRef(onStatusChanged);
  const alertCallbackRef = useRef(onNoProviderFound);
  const providerLocationCallbackRef = useRef(onProviderLocationUpdated);
  const reconnectedCallbackRef = useRef(onReconnected);

  useEffect(() => {
    providerIdRef.current = providerId;
    requestIdsRef.current = normalizedRequestIds;
    offerCallbackRef.current = onOfferReceived;
    statusCallbackRef.current = onStatusChanged;
    alertCallbackRef.current = onNoProviderFound;
    providerLocationCallbackRef.current = onProviderLocationUpdated;
    reconnectedCallbackRef.current = onReconnected;
  });

  useEffect(() => {
    let disposed = false;
    let retryTimer: number | null = null;
    let retryAttempt = 0;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE_URL}/hubs/dispatch`)
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.None)
      .build();

    connectionRef.current = connection;

    const joinActiveGroups = async () => {
      if (joinOperators) {
        await connection.invoke("JoinOperatorGroup").catch(() => {});
      }
      const activeProviderId = providerIdRef.current;
      if (activeProviderId) {
        await connection.invoke("JoinProviderGroup", activeProviderId).catch(() => {});
      }
      const nextJoined = new Set<string>();
      for (const reqId of requestIdsRef.current) {
        await connection.invoke("JoinRequestGroup", reqId).catch(() => {});
        nextJoined.add(reqId);
      }
      joinedRequestsRef.current = nextJoined;
    };

    const scheduleReconnect = () => {
      if (disposed || retryTimer !== null) return;
      const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
      retryAttempt += 1;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!disposed) {
          void startConnection(true);
        }
      }, delay);
    };

    connection.on("OfferReceived", (evt: OfferReceivedEvent) => {
      offerCallbackRef.current?.(evt);
    });

    connection.on("RequestStatusChanged", (evt: RequestStatusChangedEvent) => {
      statusCallbackRef.current?.(evt);
    });

    connection.on("NoProviderFoundAlert", (evt: NoProviderFoundAlertEvent) => {
      alertCallbackRef.current?.(evt);
    });

    connection.on("ProviderLocationUpdated", (evt: ProviderLocationUpdatedEvent) => {
      providerLocationCallbackRef.current?.(evt);
    });

    connection.onreconnecting(() => {
      if (!disposed) setConnectionState("reconnecting");
    });

    connection.onreconnected(async () => {
      if (disposed) return;
      retryAttempt = 0;
      setConnectionState("connected");
      setConnectionEpoch((prev) => prev + 1);
      await joinActiveGroups();
      reconnectedCallbackRef.current?.();
    });

    connection.onclose(() => {
      if (!disposed) {
        joinedRequestsRef.current = new Set();
        setConnectionState("disconnected");
        scheduleReconnect();
      }
    });

    const startConnection = async (isRecovery: boolean) => {
      if (disposed || connection.state !== signalR.HubConnectionState.Disconnected) {
        return;
      }

      try {
        await connection.start();
        if (disposed) {
          await connection.stop().catch(() => {});
          return;
        }

        retryAttempt = 0;
        setConnectionState("connected");
        setConnectionEpoch((prev) => prev + 1);
        await joinActiveGroups();
        if (isRecovery) {
          reconnectedCallbackRef.current?.();
        }
      } catch {
        if (!disposed) {
          setConnectionState("disconnected");
          scheduleReconnect();
        }
      }
    };

    const initialStart = startConnection(false);

    return () => {
      disposed = true;
      connectionRef.current = null;
      joinedRequestsRef.current = new Set();
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }

      void initialStart.finally(() => {
        if (connection.state !== signalR.HubConnectionState.Disconnected) {
          void connection.stop().catch(() => {});
        }
      });
    };
  }, [joinOperators]);

  useEffect(() => {
    const connection = connectionRef.current;
    if (!connection || connectionState !== "connected" || !providerId) {
      return;
    }

    connection.invoke("JoinProviderGroup", providerId).catch(() => {});

    return () => {
      if (connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke("LeaveProviderGroup", providerId).catch(() => {});
      }
    };
  }, [providerId, connectionState, connectionEpoch]);

  useEffect(() => {
    const connection = connectionRef.current;
    if (!connection || connectionState !== "connected") {
      return;
    }

    const desired = new Set(normalizedRequestIds);
    const current = joinedRequestsRef.current;

    for (const id of desired) {
      if (!current.has(id)) {
        connection.invoke("JoinRequestGroup", id).catch(() => {});
        current.add(id);
      }
    }

    for (const id of Array.from(current)) {
      if (!desired.has(id)) {
        connection.invoke("LeaveRequestGroup", id).catch(() => {});
        current.delete(id);
      }
    }
  }, [normalizedRequestIds, connectionState, connectionEpoch]);

  return { connectionState };
}
