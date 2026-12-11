import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ProteinRegistryPage from "@/app/proteins/page";
import { ApiClientError } from "@/services/api-client";
import type { Protein } from "@/types/api";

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

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "11111111-1111-1111-1111-111111111111",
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

beforeEach(() => {
  mocks.listProteins.mockReset();
  mocks.searchProteins.mockReset();
  mocks.getProtein.mockReset();
  mocks.ingestProtein.mockReset();
});

describe("Protein Registry (BL-01)", () => {
  it("lists persisted proteins returned by the backend", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein()],
      total: 1,
      limit: 20,
      offset: 0,
    });

    render(<ProteinRegistryPage />);

    expect(await screen.findByText("Hemoglobin subunit alpha")).toBeInTheDocument();
    expect(screen.getByText("P69905")).toBeInTheDocument();
    expect(screen.getByText("Homo sapiens")).toBeInTheDocument();
    expect(mocks.listProteins).toHaveBeenCalledWith(20, 0);
  });

  it("navigates to the detail route using the internal UUID", async () => {
    mocks.listProteins.mockResolvedValue({
      items: [makeProtein({ id: "uuid-alpha-123" })],
      total: 1,
      limit: 20,
      offset: 0,
    });

    render(<ProteinRegistryPage />);

    const link = await screen.findByRole("link", { name: /Hemoglobin subunit alpha/i });
    expect(link).toHaveAttribute("href", "/protein/uuid-alpha-123");
  });

  it("shows a useful empty state and links to Explore when nothing is persisted", async () => {
    mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    render(<ProteinRegistryPage />);

    expect(await screen.findByText(/No proteins have been ingested yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to Explore/i })).toHaveAttribute("href", "/explore");
  });

  it("shows an error state and retries the request", async () => {
    mocks.listProteins
      .mockRejectedValueOnce(new ApiClientError(500, "HTTP_ERROR", "Backend unavailable"))
      .mockResolvedValueOnce({
        items: [makeProtein()],
        total: 1,
        limit: 20,
        offset: 0,
      });

    render(<ProteinRegistryPage />);

    expect(await screen.findByText("Backend unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Hemoglobin subunit alpha")).toBeInTheDocument();
    expect(mocks.listProteins).toHaveBeenCalledTimes(2);
  });

  it("paginates with the backend limit/offset parameters", async () => {
    mocks.listProteins
      .mockResolvedValueOnce({
        items: Array.from({ length: 20 }, (_, index) =>
          makeProtein({ id: `uuid-${index}`, accession: `P${index}`, name: `Protein ${index}` })
        ),
        total: 25,
        limit: 20,
        offset: 0,
      })
      .mockResolvedValueOnce({
        items: Array.from({ length: 5 }, (_, index) =>
          makeProtein({
            id: `uuid-page2-${index}`,
            accession: `Q${index}`,
            name: `Second Page ${index}`,
          })
        ),
        total: 25,
        limit: 20,
        offset: 20,
      });

    render(<ProteinRegistryPage />);

    await screen.findByText("Protein 0");
    expect(screen.getByText(/Showing 1–20 of 25/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /next page/i }));

    expect(await screen.findByText("Second Page 0")).toBeInTheDocument();
    await waitFor(() => expect(mocks.listProteins).toHaveBeenLastCalledWith(20, 20));
    expect(screen.getByText(/Showing 21–25 of 25/i)).toBeInTheDocument();
  });
});