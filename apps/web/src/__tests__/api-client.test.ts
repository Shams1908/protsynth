import { describe, expect, it, vi } from "vitest";

import { ApiClientError, ProtSynthApiClient } from "@/services/api-client";

describe("ProtSynthApiClient", () => {
  it("fetches /health successfully", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "ok",
        service: "ProtSynth API",
        version: "0.1.0",
        environment: "test",
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProtSynthApiClient("http://localhost:8000");
    const health = await client.getHealth();

    expect(health.status).toBe("ok");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/health",
      expect.objectContaining({
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
  });

  it("throws structured ApiClientError on non-2xx responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          error: { code: "NOT_FOUND", message: "Protein not found", details: {} },
        }),
      })
    );

    const client = new ProtSynthApiClient("http://localhost:8000");
    await expect(client.getProtein("missing-id")).rejects.toBeInstanceOf(ApiClientError);
  });
});
