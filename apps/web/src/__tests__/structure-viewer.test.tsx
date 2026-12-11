import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import {
  ProteinViewer,
  type ViewerProteinMetadata,
} from "@/features/structure-viewer/ProteinViewer";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

const VALID_PDB =
  "ATOM      1  CA  ALA A   1      11.104  13.207   2.100  1.00 20.00           C\nEND\n";

const metadata: ViewerProteinMetadata = {
  id: "struct-1",
  pdbId: "4HHB",
  name: "Hemoglobin subunit alpha",
  shortName: "4HHB",
  organism: "Homo sapiens",
  experimentalMethod: "X-RAY DIFFRACTION",
  resolutionAngstrom: 1.74,
  structureType: "experimental",
  functionSummary: "Persisted experimental structure for hemoglobin.",
  chains: [],
};

beforeEach(() => {
  vi.unstubAllGlobals();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProteinViewer coordinate data source", () => {
  it("uses the supplied loader and never fetches RCSB directly", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const loader = vi.fn().mockResolvedValue({
      pdbText: VALID_PDB,
      sourceLabel: "API coordinates",
    });

    render(<ProteinViewer protein={metadata} loadCoordinates={loader} />);

    expect(await screen.findByText("API coordinates")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledWith(metadata);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("labels the default demo coordinate source explicitly", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(<ProteinViewer protein={metadata} />);

    expect(
      await screen.findByText(/Demo coordinates — synthetic, not a persisted structure/i)
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows an error and retries without a synthetic fallback", async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error("API unavailable"))
      .mockResolvedValueOnce({ pdbText: VALID_PDB, sourceLabel: "API coordinates" });

    render(<ProteinViewer protein={metadata} loadCoordinates={loader} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Structure coordinates unavailable/i
    );
    expect(screen.queryByText(/Demo coordinates/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("API coordinates")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(2);
  });
});