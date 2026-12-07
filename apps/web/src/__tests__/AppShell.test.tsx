import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/AppShell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

describe("AppShell", () => {
  it("renders navigation links for primary ProtSynth modules", () => {
    render(
      <AppShell>
        <div>Dashboard Content</div>
      </AppShell>
    );

    expect(screen.getByText("ProtSynth")).toBeInTheDocument();
    expect(screen.getByText("Research Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Protein Explorer")).toBeInTheDocument();
    expect(screen.getByText("3D Structure Lab")).toBeInTheDocument();
    expect(screen.getByText("Agnes Copilot")).toBeInTheDocument();
    expect(screen.getByText("Dashboard Content")).toBeInTheDocument();
  });
});
