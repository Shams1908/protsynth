import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ExplorePage from "@/app/explore/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein, ProteinSearchResponse } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  getProtein: vi.fn(),
  ingestProtein: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/explore",
}));

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "uuid-persisted-1",
    accession: "P69905",
    name: "Hemoglobin subunit alpha",
    organism: "Homo sapiens",
    sequence: "MVLSPADKTNVKAAW",
    sequence_length: 15,
    gene_names: ["HBA1"],
    annotations: {},
    source: "uniprot",
    sequence_checksum: "checksum-abc",
    retrieved_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeResponse(overrides: Partial<ProteinSearchResponse> = {}): ProteinSearchResponse {
  return {
    items: [],
    total: 0,
    limit: 20,
    offset: 0,
    external_candidates: [],
    ...overrides,
  };
}

async function submitSearch(query: string, organism?: string) {
  fireEvent.change(screen.getByLabelText("Protein search query"), {
    target: { value: query },
  });
  if (organism !== undefined) {
    fireEvent.change(screen.getByLabelText("Organism filter"), {
      target: { value: organism },
    });
  }
  fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
});

describe("Live Protein Search (BL-02)", () => {
  it("submits the backend search contract and renders persisted matches", async () => {
    mocks.searchProteins.mockResolvedValue(
      makeResponse({ items: [makeProtein()], total: 1 })
    );

    render(<ExplorePage />);
    await submitSearch("hemoglobin");

    expect(await screen.findByText("Hemoglobin subunit alpha")).toBeInTheDocument();
    expect(mocks.searchProteins).toHaveBeenCalledWith(
      {
        query: "hemoglobin",
        organism: null,
        limit: 20,
        offset: 0,
      },
      expect.anything()
    );

    const link = screen.getByRole("link", { name: /Open Details/i });
    expect(link).toHaveAttribute("href", "/protein/uuid-persisted-1");
  });

  it("preserves and displays external candidates separately, without fake UUIDs", async () => {
    mocks.searchProteins.mockResolvedValue(
      makeResponse({
        items: [],
        total: 0,
        external_candidates: [
          {
            source: "uniprot",
            accession: "P68871",
            name: "Hemoglobin subunit beta",
            organism: "Homo sapiens",
            sequence_length: 147,
            sequence_checksum: "checksum-beta",
          },
        ],
      })
    );

    render(<ExplorePage />);
    await submitSearch("hemoglobin beta");

    expect(await screen.findByText("Hemoglobin subunit beta")).toBeInTheDocument();
    expect(screen.getByText("External Candidates (1)")).toBeInTheDocument();
    expect(screen.getByText("P68871")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ingest Record/i })).toBeInTheDocument();

    // External candidates are never rendered as persisted protein links.
    expect(screen.queryByRole("link", { name: /P68871/i })).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/protein/P68871"]')).toBeNull();
  });

  it("shows an empty state when nothing matches", async () => {
    mocks.searchProteins.mockResolvedValue(makeResponse());

    render(<ExplorePage />);
    await submitSearch("nonexistent-target");

    expect(
      await screen.findByText(/No matching proteins returned/i)
    ).toBeInTheDocument();
  });

  it("shows an error and retries the search", async () => {
    mocks.searchProteins
      .mockRejectedValueOnce(
        new ApiClientError(502, "EXTERNAL_INTEGRATION_ERROR", "Upstream failure")
      )
      .mockResolvedValueOnce(makeResponse({ items: [makeProtein()], total: 1 }));

    render(<ExplorePage />);
    await submitSearch("hemoglobin");

    expect(await screen.findByText("Upstream failure")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry search/i }));

    expect(await screen.findByText("Hemoglobin subunit alpha")).toBeInTheDocument();
    await waitFor(() => expect(mocks.searchProteins).toHaveBeenCalledTimes(2));
  });
});
