import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        chrome: {
          black: "#050505",
          charcoal: "#101010",
          surface: "#151515",
          elevated: "#1A1A1A",
          border: "#262626",
          metallic: "#33363B",
        },
        accent: {
          lime: "#DFFF00",
          limeMuted: "#B8D400",
          cyan: "#00E5FF",
          violet: "#A855F7",
          orange: "#FF8A00",
          magenta: "#FF2E93",
          emerald: "#10B981",
        },
        slate: {
          950: "#0b1120",
        },
      },
      boxShadow: {
        "lime-glow": "0 0 18px rgba(223, 255, 0, 0.14)",
        "lime-glow-sm": "0 0 10px rgba(223, 255, 0, 0.12)",
        "cyan-glow-sm": "0 0 10px rgba(0, 229, 255, 0.14)",
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
