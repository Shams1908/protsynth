"use client";

import { useEffect, useState } from "react";

/**
 * Read a query-string parameter on the client after mount.
 *
 * Returns `undefined` until the value has been read (so data effects can wait),
 * `null` when the parameter is absent, and the string value otherwise. This
 * avoids `useSearchParams()`'s static-render/Suspense requirements for these
 * client-fetched, read-only views.
 */
export function useClientQueryParam(name: string): string | null | undefined {
  const [value, setValue] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setValue(params.get(name));
  }, [name]);

  return value;
}