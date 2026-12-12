import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import DashboardPage from "@/app/dashboard/page";
import { ApiClientError } from "@/services/api-client";
import type { DashboardSummary, HealthResponse, ReadinessResponse } from "@/types/api";

const mocks = vi.hoisted(() => ({
  getDashboardSummary: vi.fn(),
  listProteins: vi.fn(),
  getHealth: vi.fn(),
  probeReadiness: vi.fn(),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, apiClient: mocks };
});

const HEALTH: HealthResponse = {
  status: "ok",
  service: "ProtSynth API",
  version: "0.1.0",
  environment: "test",
};

const READY: ReadinessResponse = {
  status: "ready",
  database: "ok",
  ai_provider: "configured",
};

function makeSummary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    counts: { proteins: 2, dossiers: 1, evidence: 3, structures: 1 },
    recent_window_days: 30,
    recent_proteins: [],
    recent_dossiers: [],
    ...overrides,
  };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.getHealth.mockResolvedValue(HEALTH);
  mocks.probeReadiness.mockResolvedValue({
    httpStatus: 200,
    isReady: true,
    payload: READY,
  });
  mocks.listProteins.mockResolvedValue({ items: [], total: 2, limit: 1, offset: 0 });
});

describe("Dashboard (BL-05)", () => {
  it("renders persisted counts from the dashboard summary endpoint", async () => {
    mocks.getDashboardSummary.mockResolvedValue(makeSummary());

    render(<DashboardPage />);

    expect(
      await screen.findByText("Backend & Platform Module Status")
    ).toBeInTheDocument();

    expect(await screen.findByText("2")).toBeInTheDocument();
    expect(screen.getByText("Proteins")).toBeInTheDocument();
    expect(screen.getByText("Dossiers")).toBeInTheDocument();
    expect(screen.getByText("Evidence")).toBeInTheDocument();
    expect(screen.getByText("Structures")).toBeInTheDocument();

    // Structure counts are all rendered from dashboard/summary, not fabricated.
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getAllByText("1").length).toBe(2);

    // Backend liveness + readiness probes remain independent.
    expect(await screen.findByText("ProtSynth API v0.1.0")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();

    // Static module status rows remain part of the design.
    expect(
      screen.getByText("Explore, Search & Accession Ingestion")
    ).toBeInTheDocument();
  });

  it("shows honest empty counts for a fresh database", async () => {
    mocks.getDashboardSummary.mockResolvedValue(
      makeSummary({
        counts: { proteins: 0, dossiers: 0, evidence: 0, structures: 0 },
      })
    );
    mocks.listProteins.mockResolvedValue({ items: [], total: 0, limit: 1, offset: 0 });

    render(<DashboardPage />);

    // All four persisted counts must report 0 rather than a placeholder.
    await waitFor(() => {
      expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(4);
    });
    expect(await screen.findByText(/0 proteins indexed/i)).toBeInTheDocument();
  });

  it("shows an error and retries the summary request", async () => {
    mocks.getDashboardSummary
      .mockRejectedValueOnce(new ApiClientError(500, "HTTP_ERROR", "Summary unavailable"))
      .mockResolvedValueOnce(makeSummary());

    render(<DashboardPage />);

    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText("HTTP_ERROR")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Proteins")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});
