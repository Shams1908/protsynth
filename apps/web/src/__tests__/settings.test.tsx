import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import SettingsPage from "@/app/settings/page";
import type { HealthResponse, ReadinessResponse } from "@/types/api";

const mocks = vi.hoisted(() => ({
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

const READINESS: ReadinessResponse = {
  status: "ready",
  database: "connected",
  ai_provider: "mock",
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.probeReadiness.mockResolvedValue({
    httpStatus: 200,
    isReady: true,
    payload: READINESS,
  });
});

describe("Settings & System Health (BL-14)", () => {
  it("shows connected and ready states from the live probes", async () => {
    mocks.getHealth.mockResolvedValue(HEALTH);

    render(<SettingsPage />);

    expect(await screen.findByText("Backend Online & Ready")).toBeInTheDocument();
    expect(screen.getByText("ProtSynth API")).toBeInTheDocument();
    expect(screen.getByText("connected")).toBeInTheDocument();
    expect(screen.getByText("mock")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
  });

  it("shows a degraded readiness when the probe returns HTTP 503", async () => {
    mocks.getHealth.mockResolvedValue(HEALTH);
    mocks.probeReadiness.mockResolvedValue({
      httpStatus: 503,
      isReady: false,
      payload: {
        status: "degraded",
        database: "unavailable",
        ai_provider: "mock",
      },
    });

    render(<SettingsPage />);

    expect(
      await screen.findByText("Backend Online — Not Ready (Degraded)")
    ).toBeInTheDocument();
    expect(screen.getByText(/readiness is 'degraded'/i)).toBeInTheDocument();
    expect(screen.getByText("503")).toBeInTheDocument();
  });

  it("shows an unreachable state when the API cannot be reached", async () => {
    mocks.getHealth.mockRejectedValue(new Error("network"));

    render(<SettingsPage />);

    expect(await screen.findByText("Backend Unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Unable to reach ProtSynth API/i)).toBeInTheDocument();
  });

  it("re-checks on demand", async () => {
    mocks.getHealth.mockRejectedValueOnce(new Error("network")).mockResolvedValue(HEALTH);

    render(<SettingsPage />);
    await screen.findByText("Backend Unavailable");

    fireEvent.click(screen.getByRole("button", { name: /check now/i }));

    expect(await screen.findByText("Backend Online & Ready")).toBeInTheDocument();
  });
});
