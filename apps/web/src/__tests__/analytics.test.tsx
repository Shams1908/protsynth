import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import AnalyticsPage from "@/app/analytics/page";
import { ApiClientError } from "@/services/api-client";
import type { AnalyticsOverview } from "@/types/api";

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

function makeOverview(overrides: Partial<AnalyticsOverview> = {}): AnalyticsOverview {
  return {
    proteins: {
      total: 3,
      by_organism: [
        { organism: "Homo sapiens", count: 2 },
        { organism: null, count: 1 },
      ],
      by_source: [{ source: "uniprot", count: 3 }],
    },
    dossiers: { total: 2, by_status: [{ status: "open", count: 2 }] },
    evidence: { total: 1, by_verification_status: [{ verification_status: "unverified", count: 1 }] },
    structures: {
      total: 1,
      by_type: [{ structure_type: "experimental", count: 1 }],
      by_source: [{ source: "rcsb", count: 1 }],
    },
    ...overrides,
  };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
});

describe("Analytics (BL-06)", () => {
  it("renders distributions from the API response", async () => {
    mocks.getAnalyticsOverview.mockResolvedValue(makeOverview());

    render(<AnalyticsPage />);

    expect(await screen.findByText("Protein Landscape")).toBeInTheDocument();

    expect(screen.getByText("Homo sapiens")).toBeInTheDocument();
    // A missing organism is clearly labelled, never inferred.
    expect(screen.getByText("Not provided")).toBeInTheDocument();
    expect(screen.getByText("uniprot")).toBeInTheDocument();
    expect(screen.getByText("open")).toBeInTheDocument();
    expect(screen.getByText("unverified")).toBeInTheDocument();
    expect(screen.getByText("experimental")).toBeInTheDocument();
    expect(screen.getByText("rcsb")).toBeInTheDocument();
    // Time-series are explicitly unavailable rather than fabricated.
    expect(screen.getByText("Not available")).toBeInTheDocument();
  });

  it("shows honest empty states when there is no data", async () => {
    mocks.getAnalyticsOverview.mockResolvedValue({
      proteins: { total: 0, by_organism: [], by_source: [] },
      dossiers: { total: 0, by_status: [] },
      evidence: { total: 0, by_verification_status: [] },
      structures: { total: 0, by_type: [], by_source: [] },
    });

    render(<AnalyticsPage />);

    expect(await screen.findByText(/No persisted data to analyze yet/i)).toBeInTheDocument();
    expect(screen.getByText(/No persisted proteins with organism data/i)).toBeInTheDocument();
    expect(screen.getByText(/No persisted dossiers/i)).toBeInTheDocument();
    expect(screen.getByText(/No persisted evidence records/i)).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    mocks.getAnalyticsOverview
      .mockRejectedValueOnce(new ApiClientError(502, "HTTP_ERROR", "Analytics unavailable"))
      .mockResolvedValueOnce(makeOverview());

    render(<AnalyticsPage />);

    expect(await screen.findByText("Analytics unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Protein Landscape")).toBeInTheDocument();
  });
});