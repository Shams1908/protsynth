import type { Metadata } from "next";

import { SynthesisWorkbench } from "@/components/synthesis/SynthesisWorkbench";

export const metadata: Metadata = {
  title: "Agnes Research Copilot — ProtSynth",
  description:
    "Evidence-grounded AI research synthesis with validated citations and researcher review.",
};

export default function CopilotPage() {
  return <SynthesisWorkbench />;
}