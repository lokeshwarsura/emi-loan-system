/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Instrument Serif"', "Georgia", "serif"],
        sans: ['"DM Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        canvas: "rgb(var(--color-canvas) / <alpha-value>)",
        surface: "rgb(var(--color-surface) / <alpha-value>)",
        "surface-alt": "rgb(var(--color-surface-alt) / <alpha-value>)",
        "surface-elevated": "rgb(var(--color-surface-elevated) / <alpha-value>)",
        ink: "rgb(var(--color-ink) / <alpha-value>)",
        "ink-secondary": "rgb(var(--color-ink-secondary) / <alpha-value>)",
        "ink-muted": "rgb(var(--color-ink-muted) / <alpha-value>)",
        line: "rgb(var(--color-line) / <alpha-value>)",
        "line-strong": "rgb(var(--color-line-strong) / <alpha-value>)",
        accent: "rgb(var(--color-accent) / <alpha-value>)",
        "accent-hover": "rgb(var(--color-accent-hover) / <alpha-value>)",
        "accent-soft": "rgb(var(--color-accent-soft) / <alpha-value>)",
        brass: "rgb(var(--color-brass) / <alpha-value>)",
        "brass-soft": "rgb(var(--color-brass-soft) / <alpha-value>)",
        crimson: "rgb(var(--color-crimson) / <alpha-value>)",
        "crimson-soft": "rgb(var(--color-crimson-soft) / <alpha-value>)",
      },
      boxShadow: {
        ledger: "0 1px 2px rgba(15, 23, 34, 0.04), 0 8px 24px -12px rgba(15, 23, 34, 0.08)",
        "ledger-lg": "0 2px 6px rgba(15, 23, 34, 0.05), 0 18px 40px -18px rgba(15, 23, 34, 0.14)",
      },
    },
  },
  plugins: [],
};
