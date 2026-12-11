import type { Metadata } from "next";

import { ChatInterface } from "@/components/chat/ChatInterface";

export const metadata: Metadata = {
  title: "AI Protein Chat — ProtSynth",
  description:
    "Explore protein structures, quaternary assemblies, and functional regions with the ProtSynth AI research console.",
};

export default function ChatPage() {
  return <ChatInterface />;
}
