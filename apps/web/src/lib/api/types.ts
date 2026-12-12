export * from "@/types/api";

export interface AsyncResourceState<T> {
  data: T | null;
  isLoading: boolean;
  error: import("@/lib/api/errors").ApiClientError | null;
  lastUpdatedAt: string | null;
}
