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
}

export function useDispatchHub({
  joinOperators = false,
  trackedRequestId = null,
  onStatusChanged,
  onNoProviderFound,
}: UseDispatchHubOptions) {
  const [connectionState, setConnectionState] = useState<HubConnectionState>("connecting");
  const connectionRef = useRef<signalR.HubConnection | null>(null);
  const statusCallbackRef = useRef(onStatusChanged);
  const alertCallbackRef = useRef(onNoProviderFound);

  useEffect(() => {
    statusCallbackRef.current = onStatusChanged;
    alertCallbackRef.current = onNoProviderFound;
  });

  useEffect(() => {
    let disposed = false;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE_URL}/hubs/dispatch`)
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.None)
      .build();

    connectionRef.current = connection;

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
      setConnectionState("connected");
      if (joinOperators) {
        await connection.invoke("JoinOperatorGroup").catch(() => {});
      }
    });

    connection.onclose(() => {
      if (!disposed) setConnectionState("disconnected");
    });

    // Wait for start() to finish before calling stop() during React Strict Mode's dev unmount
    const startPromise = connection
      .start()
      .then(async () => {
        if (disposed) {
          await connection.stop().catch(() => {});
          return;
        }

        setConnectionState("connected");
        if (joinOperators) {
          await connection.invoke("JoinOperatorGroup").catch(() => {});
        }
      })
      .catch(() => {
        if (!disposed) setConnectionState("disconnected");
      });

    return () => {
      disposed = true;
      connectionRef.current = null;

      void startPromise.finally(() => {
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
  }, [trackedRequestId, connectionState]);

  return { connectionState };
}
