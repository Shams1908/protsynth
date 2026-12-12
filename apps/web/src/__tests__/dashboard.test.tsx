import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import DashboardPage from "@/app/dashboard/page";
import { ApiClientError } from "@/services/api-client";
import type { DashboardSummary } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getReadiness: vi.fn(),
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  ingestProtein: vi.fn(),
  getProtein: vi.fn(),
  getConstruct: vi.fn(),
  getStructure: vi.fn(),
  listStructures: vi.fn(),
  getStructureCoordinates: vi.fn(),
  getEvidence: vi.fn(),
  listEvidence: vi.fn(),
  listDossiers: vi.fn(),
  getDossier: vi.fn(),
  getDashboardSummary: vi.fn(),
  getAnalyticsOverview: vi.fn(),
}));

vi.mock("@/services/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api-client")>();
  return { ...actual, apiClient: mocks };
});

function makeSummary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    counts: { proteins: 2, dossiers: 1, evidence: 3, structures: 1 },
    recent_window_days: 30,
    recent_proteins: [
      {
        id: "p1",
        accession: "P69905",
        name: "Hemoglobin subunit alpha",
        organism: "Homo sapiens",
        sequence: null,
        sequence_length: 142,
        gene_names: ["HBA1"],
        annotations: {},
        source: "uniprot",
        sequence_checksum: null,
        retrieved_at: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-02T00:00:00Z",
      },
    ],
    recent_dossiers: [
      {
        id: "d1",
        protein_id: "p1",
        research_question: "Is the construct stable?",
        status: "open",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-02T00:00:00Z",
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
});

describe("Dashboard (BL-05)", () => {
  it("renders persisted counts and recent records from the API", async () => {
    mocks.getDashboardSummary.mockResolvedValue(makeSummary());

    render(<DashboardPage />);

    expect(await screen.findByText("Platform Overview")).toBeInTheDocument();

    const proteinsTile = screen.getByText("Persisted Proteins").closest("a");
    expect(proteinsTile).not.toBeNull();
    expect(within(proteinsTile as HTMLElement).getByText("2")).toBeInTheDocument();

    const evidenceTile = screen.getByText("Evidence Records").closest("a");
    expect(within(evidenceTile as HTMLElement).getByText("3")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Hemoglobin subunit alpha/i })).toHaveAttribute(
      "href",
      "/protein/p1"
    );
    expect(screen.getByRole("link", { name: /Is the construct stable\?/i })).toHaveAttribute(
      "href",
      "/dossiers/d1"
    );
    expect(screen.getByRole("link", { name: /Explore & Ingest/i })).toHaveAttribute(
      "href",
      "/explore"
    );
  });

  it("shows honest empty states for a fresh database", async () => {
    mocks.getDashboardSummary.mockResolvedValue(
      makeSummary({
        counts: { proteins: 0, dossiers: 0, evidence: 0, structures: 0 },
        recent_proteins: [],
        recent_dossiers: [],
      })
    );

    render(<DashboardPage />);

    expect(await screen.findByText(/No persisted records yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No proteins were added in the last 30 days/i)).toBeInTheDocument();
    expect(screen.getByText(/No dossiers were updated in the last 30 days/i)).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    mocks.getDashboardSummary
      .mockRejectedValueOnce(new ApiClientError(500, "HTTP_ERROR", "Summary unavailable"))
      .mockResolvedValueOnce(makeSummary());

    render(<DashboardPage />);

    expect(await screen.findByText("Summary unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Platform Overview")).toBeInTheDocument();
    expect(screen.getByText("Persisted Proteins")).toBeInTheDocument();
  });
});