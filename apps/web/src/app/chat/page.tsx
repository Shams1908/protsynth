import type { Metadata } from "next";

import { SynthesisWorkbench } from "@/components/synthesis/SynthesisWorkbench";

export const metadata: Metadata = {
  title: "AI Protein Chat — ProtSynth",
  description:
    "Evidence-grounded research console: ask questions about persisted proteins and review every generated finding.",
};

export default function ChatPage() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <SynthesisWorkbench title="ProtSynth AI Research Console" />
      </div>
    </div>
  );
}