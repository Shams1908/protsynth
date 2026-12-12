import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ExplorePage from "@/app/explore/page";
import { ApiClientError } from "@/services/api-client";
import type { ProteinIngestionResponse, ProteinSearchResponse } from "@/types/api";

const pushMock = vi.hoisted(() => vi.fn());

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
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/explore",
}));

function ingestionResponse(
  overrides: Partial<ProteinIngestionResponse> = {}
): ProteinIngestionResponse {
  return {
    protein_id: "uuid-new-protein",
    accession: "P69905",
    status: "created",
    snapshot_created: true,
    retrieved_at: "2026-01-03T00:00:00Z",
    ...overrides,
  };
}

function fillAccession(value: string) {
  fireEvent.change(screen.getByLabelText("Protein accession to ingest"), {
    target: { value },
  });
}

beforeEach(() => {
  pushMock.mockReset();
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 50, offset: 0 });
});

describe("Protein Ingestion (BL-04)", () => {
  it.each([
    ["created", "Created"],
    ["updated", "Updated"],
    ["unchanged", "Unchanged"],
  ] as const)("renders the %s ingestion outcome", async (status, label) => {
    mocks.ingestProtein.mockResolvedValue(ingestionResponse({ status }));

    render(<ExplorePage />);
    fillAccession("P69905");
    fireEvent.click(screen.getByRole("button", { name: /Ingest Accession/i }));

    await waitFor(() =>
      expect(mocks.ingestProtein).toHaveBeenCalledWith(
        { accession: "P69905" },
        undefined
      )
    );
    expect(await screen.findByText(label)).toBeInTheDocument();
  });

  it("links the successful result to the persisted protein by its returned UUID", async () => {
    mocks.ingestProtein.mockResolvedValue(
      ingestionResponse({ protein_id: "uuid-returned-42" })
    );

    render(<ExplorePage />);
    fillAccession("P69905");
    fireEvent.click(screen.getByRole("button", { name: /Ingest Accession/i }));

    const link = await screen.findByRole("link", {
      name: /Open Persisted Protein/i,
    });
    expect(link).toHaveAttribute("href", "/protein/uuid-returned-42");
  });

  it("rejects a blank accession without calling the backend", async () => {
    render(<ExplorePage />);

    fireEvent.click(screen.getByRole("button", { name: /Ingest Accession/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /accession is required/i
    );
    expect(mocks.ingestProtein).not.toHaveBeenCalled();
  });

  it("surfaces backend ingestion errors and keeps the accession", async () => {
    mocks.ingestProtein.mockRejectedValue(
      new ApiClientError(
        404,
        "PROTEIN_NOT_FOUND",
        "No source record was found for protein accession 'BADACC'."
      )
    );

    render(<ExplorePage />);
    fillAccession("BADACC");
    fireEvent.click(screen.getByRole("button", { name: /Ingest Accession/i }));

    expect(await screen.findByText(/No source record was found/i)).toBeInTheDocument();
    expect(screen.getByText(/Ingestion Error/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Protein accession to ingest")).toHaveValue("BADACC");
  });

  it("prevents duplicate submissions while a request is in flight", async () => {
    let resolveIngest: ((value: ProteinIngestionResponse) => void) | undefined;
    mocks.ingestProtein.mockReturnValue(
      new Promise<ProteinIngestionResponse>((resolve) => {
        resolveIngest = resolve;
      })
    );

    render(<ExplorePage />);
    fillAccession("P69905");

    fireEvent.click(screen.getByRole("button", { name: /Ingest Accession/i }));

    await waitFor(() => expect(mocks.ingestProtein).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /Ingesting Target/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Ingesting Target/i }));
    expect(mocks.ingestProtein).toHaveBeenCalledTimes(1);

    resolveIngest?.(ingestionResponse());
    expect(await screen.findByText("Created")).toBeInTheDocument();
  });

  it("never auto-ingests search candidates; ingestion is per-candidate and explicit", async () => {
    const searchResponse: ProteinSearchResponse = {
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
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
    };
    mocks.searchProteins.mockResolvedValue(searchResponse);
    mocks.ingestProtein.mockResolvedValue(
      ingestionResponse({ accession: "P68871", protein_id: "uuid-beta" })
    );

    render(<ExplorePage />);
    fireEvent.change(screen.getByLabelText("Protein search query"), {
      target: { value: "hemoglobin beta" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));

    await screen.findByText("Hemoglobin subunit beta");
    // Searching must not ingest anything automatically.
    expect(mocks.ingestProtein).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Ingest Record/i }));

    await waitFor(() =>
      expect(mocks.ingestProtein).toHaveBeenCalledWith(
        { accession: "P68871" },
        undefined
      )
    );
    expect(await screen.findByText("Created")).toBeInTheDocument();
  });
});
