import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import ProteinDetailRoute from "@/app/protein/[id]/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein } from "@/types/api";

const nav = vi.hoisted(() => ({ id: "uuid-detail-1" }));

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  getProtein: vi.fn(),
  ingestProtein: vi.fn(),
}));

vi.mock("@/services/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api-client")>();
  return { ...actual, apiClient: mocks };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: nav.id }),
}));

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "uuid-detail-1",
    accession: "P37840",
    name: "Alpha-synuclein",
    organism: "Homo sapiens",
    sequence: "MDVFMKGLSKAKEGVVAAAEKTKQGVAEAAGKTKEGVLYVGSKTKEGVVHGVATVAEKTKEQVTNVGGAVVTGVTAVAQKTVEGAGSIAAATGFVKKDQLGKNEEGAPQEGILEDMPVDPDNEAYEMPSEEGYQDYEPEA",
    sequence_length: 140,
    gene_names: ["SNCA"],
    annotations: { reviewed: true },
    source: "uniprot",
    sequence_checksum: "checksum-synuclein",
    retrieved_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  nav.id = "uuid-detail-1";
  mocks.listProteins.mockReset();
  mocks.searchProteins.mockReset();
  mocks.getProtein.mockReset();
  mocks.ingestProtein.mockReset();
});

describe("Protein Detail (BL-03)", () => {
  it("fetches and renders a persisted protein by its internal UUID", async () => {
    mocks.getProtein.mockResolvedValue(makeProtein());

    render(<ProteinDetailRoute />);

    expect(await screen.findByRole("heading", { name: "Alpha-synuclein" })).toBeInTheDocument();
    expect(mocks.getProtein).toHaveBeenCalledWith("uuid-detail-1");
    expect(screen.getAllByText("P37840").length).toBeGreaterThan(0);
    expect(screen.getAllByText("uuid-detail-1").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/140 aa/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("tab", { name: "Sequence" }));
    expect(screen.getByText(/MDVFMKGLSKAKEGVVAAAEKTK/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Provenance" }));
    expect(screen.getByText("checksum-synuclein")).toBeInTheDocument();
  });

  it("renders an explicit not-found state for a 404 and never falls back to mock data", async () => {
    nav.id = "00000000-0000-0000-0000-000000000000";
    mocks.getProtein.mockRejectedValue(
      new ApiClientError(404, "NOT_FOUND", "Protein not found")
    );

    render(<ProteinDetailRoute />);

    expect(await screen.findByText("Protein not found")).toBeInTheDocument();
    expect(screen.getByText(/00000000-0000-0000-0000-000000000000/)).toBeInTheDocument();
    // No demo/mock protein may be substituted for an unknown identifier.
    expect(screen.queryByText(/Human Deoxyhemoglobin Heterotetramer/i)).not.toBeInTheDocument();
  });

  it("shows a network/API error and retries successfully", async () => {
    mocks.getProtein
      .mockRejectedValueOnce(new ApiClientError(503, "HTTP_ERROR", "Service unavailable"))
      .mockResolvedValueOnce(makeProtein());

    render(<ProteinDetailRoute />);

    expect(await screen.findByText("Service unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByRole("heading", { name: "Alpha-synuclein" })).toBeInTheDocument();
  });
});