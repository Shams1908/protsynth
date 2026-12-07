/**
 * Typed frontend environment configuration.
 * Only NEXT_PUBLIC_* variables are exposed to browser bundles.
 */
export const env = {
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8001",
  appEnv: process.env.NEXT_PUBLIC_APP_ENV ?? "development",
} as const;
