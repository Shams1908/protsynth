import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import SettingsPage from "@/app/settings/page";
import { ApiClientError } from "@/services/api-client";
import type { HealthResponse, ReadinessResponse } from "@/types/api";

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

const HEALTH: HealthResponse = {
  status: "ok",
  service: "ProtSynth API",
  version: "0.1.0",
  environment: "test",
};

const READINESS: ReadinessResponse = {
  status: "ready",
  database: "connected",
  ai_provider: "mock",
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
});

describe("Settings & System Health (BL-14)", () => {
  it("shows connected and ready states from the live probes", async () => {
    mocks.getHealth.mockResolvedValue(HEALTH);
    mocks.getReadiness.mockResolvedValue(READINESS);

    render(<SettingsPage />);

    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(await screen.findByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("ProtSynth API")).toBeInTheDocument();
    expect(screen.getByText("connected")).toBeInTheDocument();
    expect(screen.getByText("mock")).toBeInTheDocument();
  });

  it("shows a degraded readiness when the probe returns HTTP 503", async () => {
    mocks.getHealth.mockResolvedValue(HEALTH);
    mocks.getReadiness.mockRejectedValue(
      new ApiClientError(503, "HTTP_ERROR", "Request failed with status 503")
    );

    render(<SettingsPage />);

    expect((await screen.findAllByText("Degraded")).length).toBeGreaterThan(0);
    expect(screen.getByText(/returned HTTP 503/i)).toBeInTheDocument();
  });

  it("shows an unreachable state when the API cannot be reached", async () => {
    mocks.getHealth.mockRejectedValue(new Error("network"));
    mocks.getReadiness.mockRejectedValue(new Error("network"));

    render(<SettingsPage />);

    expect((await screen.findAllByText("Unreachable")).length).toBeGreaterThan(0);
    expect(screen.getByText(/API unreachable/i)).toBeInTheDocument();
  });

  it("re-checks on demand", async () => {
    mocks.getHealth.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(HEALTH);
    mocks.getReadiness.mockResolvedValue(READINESS);

    render(<SettingsPage />);
    await screen.findAllByText("Unreachable");

    fireEvent.click(screen.getByRole("button", { name: /re-check/i }));

    expect(await screen.findByText("Connected")).toBeInTheDocument();
  });
});