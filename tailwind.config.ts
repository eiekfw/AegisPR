import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', "Segoe UI", "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "Cascadia Code", "Consolas", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        carbon: {
          950: "#0B0C10",
          900: "#111318",
          850: "#161920",
          800: "#1C2029",
          700: "#272C38",
          600: "#373E4F",
        },
        signal: {
          emerald: "#10B981",
          crimson: "#F43F5E",
          amber: "#F59E0B",
          steel: "#94A3B8",
        },
      },
      animation: {
        "pulse-slow": "pulse 2.4s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "flow-dash": "flowDash 1.2s linear infinite",
      },
      keyframes: {
        flowDash: {
          "0%": { strokeDashoffset: "20" },
          "100%": { strokeDashoffset: "0" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
