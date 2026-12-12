import { apiClient, ProtSynthApiClient } from "@/lib/api/client";
import type { Construct } from "@/types/api";

export function fetchConstructById(
  constructId: string,
  signal?: AbortSignal,
  client: ProtSynthApiClient = apiClient
): Promise<Construct> {
  return client.getConstruct(constructId, signal);
}
