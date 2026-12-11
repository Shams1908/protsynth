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

  it("posts to the search endpoint and preserves external_candidates", async () => {
    const responseBody = {
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
      external_candidates: [
        {
          source: "uniprot",
          accession: "P69905",
          name: "Hemoglobin subunit alpha",
          organism: "Homo sapiens",
          sequence_length: 142,
          sequence_checksum: "checksum",
        },
      ],
    };
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => responseBody,
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProtSynthApiClient("http://localhost:8000");
    const result = await client.searchProteins({ query: "hemoglobin" });

    expect(result.external_candidates).toHaveLength(1);
    expect(result.external_candidates[0]?.accession).toBe("P69905");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/proteins/search",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ query: "hemoglobin" }),
      })
    );
  });

  it("posts the accession to the ingestion endpoint", async () => {
    const responseBody = {
      protein_id: "uuid-new",
      accession: "P69905",
      status: "created",
      snapshot_created: true,
      retrieved_at: "2026-01-01T00:00:00Z",
    };
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => responseBody,
    });
    vi.stubGlobal("fetch", mockFetch);

    const client = new ProtSynthApiClient("http://localhost:8000");
    const result = await client.ingestProtein("P69905");

    expect(result.status).toBe("created");
    expect(result.protein_id).toBe("uuid-new");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/proteins/ingest",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ accession: "P69905" }),
      })
    );
  });
});
