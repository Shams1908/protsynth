import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import EvidenceExplorerPage from "@/app/evidence/page";
import EvidenceDetailPage from "@/app/evidence/[evidenceId]/page";
import { ApiClientError } from "@/services/api-client";
import type { Evidence, Protein } from "@/types/api";

const nav = vi.hoisted(() => ({ evidenceId: "evidence-1" }));

const mocks = vi.hoisted(() => ({
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  getProtein: vi.fn(),
  ingestProtein: vi.fn(),
  listDossiers: vi.fn(),
  getDossier: vi.fn(),
  listEvidence: vi.fn(),
  getEvidence: vi.fn(),
  listStructures: vi.fn(),
  getStructureCoordinates: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ evidenceId: nav.evidenceId }),
}));

function makeProtein(overrides: Partial<Protein> = {}): Protein {
  return {
    id: "protein-1",
    accession: "P69905",
    name: "Hemoglobin subunit alpha",
    organism: "Homo sapiens",
    sequence: "MVLSPADKTN",
    sequence_length: 10,
    gene_names: ["HBA1"],
    annotations: {},
    source: "uniprot",
    sequence_checksum: "checksum",
    retrieved_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeEvidence(overrides: Partial<Evidence> = {}): Evidence {
  return {
    id: "evidence-1",
    entity_type: "protein",
    entity_id: "protein-1",
    publication_id: "publication-1",
    evidence_type: "expression_host",
    extracted_claim: "Construct was expressed in E. coli BL21(DE3).",
    source_excerpt: "Expressed in E. coli BL21(DE3).",
    confidence: 0.82,
    verification_status: "unverified",
    provenance: {
      source_name: "europe_pmc",
      source_identifier: "PMID:12345678",
      source_url: "https://example.org/PMID:12345678",
    },
    ...overrides,
  };
}

function proteinPage() {
  return { items: [makeProtein()], total: 1, limit: 100, offset: 0 };
}

function evidencePage(items: Evidence[] = [makeEvidence()], total = items.length) {
  return { items, total, limit: 20, offset: 0 };
}

beforeEach(() => {
  nav.evidenceId = "evidence-1";
  window.history.replaceState({}, "", "/");
  Object.values(mocks).forEach((mock) => mock.mockReset());
});

describe("Entity-based evidence listing (BL-08)", () => {
  it("lists evidence for the selected persisted protein", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listEvidence.mockResolvedValue(evidencePage());

    render(<EvidenceExplorerPage />);

    expect(
      await screen.findByText("Construct was expressed in E. coli BL21(DE3).")
    ).toBeInTheDocument();
    expect(mocks.listEvidence).toHaveBeenCalledWith(
      {
        entity_type: "protein",
        entity_id: "protein-1",
        limit: 20,
        offset: 0,
      },
      expect.anything()
    );
    expect(screen.getByRole("link", { name: /Open evidence/i })).toHaveAttribute(
      "href",
      "/evidence/evidence-1"
    );
    expect(screen.getByRole("link", { name: /Open protein record/i })).toHaveAttribute(
      "href",
      "/protein/protein-1"
    );
  });

  it("shows an honest empty evidence state", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listEvidence.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    render(<EvidenceExplorerPage />);

    expect(
      await screen.findByText(/No evidence recorded for this protein/i)
    ).toBeInTheDocument();
  });

  it("paginates evidence with limit/offset", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listEvidence
      .mockResolvedValueOnce(
        evidencePage(
          Array.from({ length: 20 }, (_, index) =>
            makeEvidence({ id: `evidence-${index}`, extracted_claim: `Claim ${index}` })
          ),
          25
        )
      )
      .mockResolvedValueOnce(
        evidencePage([makeEvidence({ id: "evidence-20", extracted_claim: "Claim 20" })], 25)
      );

    render(<EvidenceExplorerPage />);
    await screen.findByText("Claim 0");

    fireEvent.click(screen.getByRole("button", { name: /next page/i }));

    expect(await screen.findByText("Claim 20")).toBeInTheDocument();
    const lastCall =
      mocks.listEvidence.mock.calls[mocks.listEvidence.mock.calls.length - 1];
    expect(lastCall?.[0]).toEqual({
      entity_type: "protein",
      entity_id: "protein-1",
      limit: 20,
      offset: 20,
    });
  });

  it("shows an error and retries the evidence request", async () => {
    mocks.listProteins.mockResolvedValue(proteinPage());
    mocks.listEvidence
      .mockRejectedValueOnce(new ApiClientError(502, "HTTP_ERROR", "Evidence unavailable"))
      .mockResolvedValueOnce(evidencePage());

    render(<EvidenceExplorerPage />);

    expect(await screen.findByText("Evidence unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByText("Construct was expressed in E. coli BL21(DE3).")
    ).toBeInTheDocument();
  });

  it("prompts ingestion when no proteins are persisted", async () => {
    mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });

    render(<EvidenceExplorerPage />);

    expect(
      await screen.findByText(/Ingest a protein before exploring evidence/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go to Explore/i })).toHaveAttribute(
      "href",
      "/explore"
    );
  });
});

describe("Evidence detail (BL-08)", () => {
  it("renders a persisted evidence record and links back to its protein", async () => {
    mocks.getEvidence.mockResolvedValue(makeEvidence());

    render(<EvidenceDetailPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Construct was expressed in E. coli BL21(DE3).",
      })
    ).toBeInTheDocument();
    expect(mocks.getEvidence).toHaveBeenCalledWith("evidence-1");
    expect(screen.getByRole("link", { name: /Open associated protein/i })).toHaveAttribute(
      "href",
      "/protein/protein-1"
    );
    expect(screen.getByRole("link", { name: /All evidence for this protein/i })).toHaveAttribute(
      "href",
      "/evidence?entity_type=protein&entity_id=protein-1"
    );
    expect(screen.getByText("PMID:12345678")).toBeInTheDocument();
  });

  it("renders not-found for a 404", async () => {
    mocks.getEvidence.mockRejectedValue(
      new ApiClientError(404, "NOT_FOUND", "Evidence not found")
    );

    render(<EvidenceDetailPage />);

    expect(await screen.findByText("Evidence record not found")).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    mocks.getEvidence
      .mockRejectedValueOnce(new ApiClientError(503, "HTTP_ERROR", "Evidence service down"))
      .mockResolvedValueOnce(makeEvidence());

    render(<EvidenceDetailPage />);

    expect(await screen.findByText("Evidence service down")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(mocks.getEvidence).toHaveBeenCalledTimes(2));
  });
});
