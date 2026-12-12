"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  checkBackendSystemStatus,
  type BackendConnectivityState,
  type SystemHealthSnapshot,
} from "@/features/system/api/health-api";

export interface UseBackendHealthOptions {
  pollIntervalMs?: number;
  enabled?: boolean;
}

export interface UseBackendHealthResult {
  state: BackendConnectivityState;
  snapshot: SystemHealthSnapshot | null;
  isChecking: boolean;
  checkNow: () => Promise<void>;
}

export function useBackendHealth(
  options: UseBackendHealthOptions = {}
): UseBackendHealthResult {
  const { pollIntervalMs = 30_000, enabled = true } = options;

  const [snapshot, setSnapshot] = useState<SystemHealthSnapshot | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(enabled);
  const lastHealthyRef = useRef<string | null>(null);

  const runProbe = useCallback(async (signal?: AbortSignal) => {
    setIsChecking(true);
    try {
      const next = await checkBackendSystemStatus(lastHealthyRef.current, signal);
      if (!signal?.aborted) {
        if (next.lastHealthyAt) {
          lastHealthyRef.current = next.lastHealthyAt;
        }
        setSnapshot(next);
      }
    } finally {
      if (!signal?.aborted) {
        setIsChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    void runProbe(controller.signal);

    const timerId =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            void runProbe(controller.signal);
          }, pollIntervalMs)
        : null;

    return () => {
      controller.abort();
      if (timerId !== null) {
        window.clearInterval(timerId);
      }
    };
  }, [enabled, pollIntervalMs, runProbe]);

  const checkNow = useCallback(async () => {
    await runProbe();
  }, [runProbe]);

  return {
    state: snapshot?.state ?? "checking",
    snapshot,
    isChecking,
    checkNow,
  };
}
