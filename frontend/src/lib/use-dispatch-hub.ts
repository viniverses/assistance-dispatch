"use client";

import { useEffect, useRef, useState } from "react";
import * as signalR from "@microsoft/signalr";
import { API_BASE_URL, type AssistanceRequestStatus } from "./api";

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

export type HubConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";

interface UseDispatchHubOptions {
  joinOperators?: boolean;
  trackedRequestId?: string | null;
  onStatusChanged?: (evt: RequestStatusChangedEvent) => void;
  onNoProviderFound?: (evt: NoProviderFoundAlertEvent) => void;
  onReconnected?: () => void;
}

const RETRY_DELAYS_MS = [2000, 5000, 10000, 15000];

export function useDispatchHub({
  joinOperators = false,
  trackedRequestId = null,
  onStatusChanged,
  onNoProviderFound,
  onReconnected,
}: UseDispatchHubOptions) {
  const [connectionState, setConnectionState] = useState<HubConnectionState>("connecting");
  const [connectionEpoch, setConnectionEpoch] = useState(0);
  const connectionRef = useRef<signalR.HubConnection | null>(null);
  const trackedRequestIdRef = useRef<string | null>(trackedRequestId);
  const statusCallbackRef = useRef(onStatusChanged);
  const alertCallbackRef = useRef(onNoProviderFound);
  const reconnectedCallbackRef = useRef(onReconnected);

  useEffect(() => {
    trackedRequestIdRef.current = trackedRequestId;
    statusCallbackRef.current = onStatusChanged;
    alertCallbackRef.current = onNoProviderFound;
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
      const activeId = trackedRequestIdRef.current;
      if (activeId) {
        await connection.invoke("JoinRequestGroup", activeId).catch(() => {});
      }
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

    connection.on("RequestStatusChanged", (evt: RequestStatusChangedEvent) => {
      statusCallbackRef.current?.(evt);
    });

    connection.on("NoProviderFoundAlert", (evt: NoProviderFoundAlertEvent) => {
      alertCallbackRef.current?.(evt);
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
    if (!connection || connectionState !== "connected" || !trackedRequestId) {
      return;
    }

    connection.invoke("JoinRequestGroup", trackedRequestId).catch(() => {});

    return () => {
      if (connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke("LeaveRequestGroup", trackedRequestId).catch(() => {});
      }
    };
  }, [trackedRequestId, connectionState, connectionEpoch]);

  return { connectionState };
}
