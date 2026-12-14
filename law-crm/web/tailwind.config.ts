import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: { 50: "#f2f5f9", 100: "#e1e8f1", 600: "#2b4a73", 700: "#1e3a5f", 800: "#172d4a", 900: "#0f1f33" },
        gold: { 500: "#b08d57", 600: "#977645" },
      },
      fontFamily: { serif: ["Georgia", "Cambria", "Times New Roman", "serif"] },
    },
  },
  plugins: [],
} satisfies Config;
