import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import DossiersPage from "@/app/dossiers/page";
import { DossierDetailView } from "@/features/dossiers/components/DossierDetailView";
import { ApiClientError } from "@/services/api-client";
import type { Dossier, DossierDetail } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listDossiers: vi.fn(),
  getDossier: vi.fn(),
  listProteins: vi.fn(),
  searchProteins: vi.fn(),
  getProtein: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dossiers",
}));

function makeDossier(overrides: Partial<Dossier> = {}): Dossier {
  return {
    id: "dossier-1",
    protein_id: "protein-1",
    research_question: "Is the construct stable at 37C?",
    status: "open",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

function makeDetail(overrides: Partial<DossierDetail> = {}): DossierDetail {
  return { ...makeDossier(), evidence: [], ...overrides };
}

function page(overrides: Partial<Dossier> = {}) {
  return { items: [makeDossier(overrides)], total: 1, limit: 20, offset: 0 };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dossiers");
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
  mocks.searchProteins.mockResolvedValue({
    items: [],
    total: 0,
    limit: 20,
    offset: 0,
    external_candidates: [],
  });
  mocks.getProtein.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Protein not found"));
});

describe("Dossier listing (BL-07)", () => {
  it("lists persisted dossiers with UUID-based navigation", async () => {
    mocks.listDossiers.mockResolvedValue(page());

    render(<DossiersPage />);

    expect(await screen.findByText("Is the construct stable at 37C?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Is the construct stable at 37C\?/i })).toHaveAttribute(
      "href",
      "/dossiers/dossier-1"
    );
    expect(screen.getByRole("link", { name: /protein-1/i })).toHaveAttribute(
      "href",
      "/protein/protein-1"
    );
    expect(mocks.listDossiers).toHaveBeenCalledWith(20, 0, null, expect.anything());
  });

  it("scopes the listing when a protein filter is supplied", async () => {
    window.history.replaceState({}, "", "/dossiers?protein_id=protein-9");
    mocks.listDossiers.mockResolvedValue(page({ protein_id: "protein-9" }));

    render(<DossiersPage />);

    await waitFor(() =>
      expect(mocks.listDossiers).toHaveBeenCalledWith(
        20,
        0,
        "protein-9",
        expect.anything()
      )
    );
    expect(screen.getByRole("link", { name: /Show all dossiers/i })).toHaveAttribute(
      "href",
      "/dossiers"
    );
  });

  it("shows an honest empty state", async () => {
    mocks.listDossiers.mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 });

    render(<DossiersPage />);

    expect(await screen.findByText(/No research dossiers/i)).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    mocks.listDossiers
      .mockRejectedValueOnce(new ApiClientError(500, "HTTP_ERROR", "Dossiers unavailable"))
      .mockResolvedValueOnce(page());

    render(<DossiersPage />);

    expect(await screen.findByText("Dossiers unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Is the construct stable at 37C?")).toBeInTheDocument();
  });

  it("paginates with limit/offset", async () => {
    mocks.listDossiers
      .mockResolvedValueOnce({
        items: Array.from({ length: 20 }, (_, index) =>
          makeDossier({ id: `dossier-${index}`, research_question: `Question ${index}` })
        ),
        total: 25,
        limit: 20,
        offset: 0,
      })
      .mockResolvedValueOnce({
        items: [makeDossier({ id: "dossier-20", research_question: "Question 20" })],
        total: 25,
        limit: 20,
        offset: 20,
      });

    render(<DossiersPage />);
    await screen.findByText("Question 0");
    expect(screen.getByText(/Showing 1.20 of 25/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /next page/i }));

    expect(await screen.findByText("Question 20")).toBeInTheDocument();
    expect(mocks.listDossiers).toHaveBeenLastCalledWith(
      20,
      20,
      null,
      expect.anything()
    );
  });
});

describe("Dossier detail (BL-07)", () => {
  it("renders metadata and evidence reference navigation", async () => {
    mocks.getDossier.mockResolvedValue(
      makeDetail({
        evidence: [
          {
            id: "link-1",
            dossier_id: "dossier-1",
            evidence_id: "evidence-9",
            created_at: "2026-01-03T00:00:00Z",
          },
        ],
      })
    );

    render(<DossierDetailView dossierId="dossier-1" />);

    expect(await screen.findByRole("heading", { name: /Is the construct stable/i })).toBeInTheDocument();
    expect(mocks.getDossier).toHaveBeenCalledWith("dossier-1", expect.anything());
    expect(screen.getByRole("link", { name: /Evidence evidence-9/i })).toHaveAttribute(
      "href",
      "/evidence/evidence-9"
    );
    expect(screen.getByText(/1 reference/i)).toBeInTheDocument();
  });

  it("communicates an empty evidence set", async () => {
    mocks.getDossier.mockResolvedValue(makeDetail({ evidence: [] }));

    render(<DossierDetailView dossierId="dossier-1" />);

    expect(await screen.findByText(/This dossier has no evidence references yet/i)).toBeInTheDocument();
  });

  it("renders not-found for a 404", async () => {
    mocks.getDossier.mockRejectedValue(new ApiClientError(404, "NOT_FOUND", "Dossier not found"));

    render(<DossierDetailView dossierId="dossier-1" />);

    expect(await screen.findByText("Dossier not found")).toBeInTheDocument();
  });
});
