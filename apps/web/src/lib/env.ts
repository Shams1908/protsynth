/**
 * Typed frontend environment configuration.
 *
 * Supports local development (`NEXT_PUBLIC_API_BASE_URL`) as well as a separately
 * configurable production backend URL (`NEXT_PUBLIC_PRODUCTION_API_BASE_URL`) without
 * hardcoding endpoint origins inside UI components.
 */

const rawEnv = process.env.NEXT_PUBLIC_APP_ENV ?? process.env.NODE_ENV ?? "development";
const localApiUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8001";
const productionApiUrl =
  process.env.NEXT_PUBLIC_PRODUCTION_API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? localApiUrl;

const resolvedApiBaseUrl =
  rawEnv === "production" && process.env.NEXT_PUBLIC_PRODUCTION_API_BASE_URL
    ? productionApiUrl
    : localApiUrl;

export const env = {
  apiBaseUrl: resolvedApiBaseUrl.replace(/\/+$/, ""),
  localApiBaseUrl: localApiUrl.replace(/\/+$/, ""),
  productionApiBaseUrl: productionApiUrl.replace(/\/+$/, ""),
  appEnv: rawEnv,
} as const;
