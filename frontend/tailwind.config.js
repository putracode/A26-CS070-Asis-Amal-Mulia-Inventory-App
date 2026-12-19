/** @type {import('tailwindcss').Config} */
// Token names mirror the "asis amal" design file (mockup.pen).
// Colors resolve to CSS variables defined in src/index.css.
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // `hover:` only applies on devices that can hover, so taps don't leave a stuck hover state.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        page: "var(--bg-page)",
        surface: "var(--bg-surface)",
        subtle: "var(--bg-subtle)",
        muted: "var(--bg-muted)",
        "brand-soft": "var(--bg-brand-soft)",
        line: "var(--border)",
        fg: {
          DEFAULT: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          placeholder: "var(--text-placeholder)",
          disabled: "var(--text-disabled)",
          "on-brand": "var(--text-on-brand)",
        },
        brand: {
          DEFAULT: "var(--brand)",
          strong: "var(--brand-strong)",
          mid: "var(--brand-mid)",
          accent: "var(--brand-accent)",
          tint: "var(--brand-tint)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          bg: "var(--danger-bg)",
          "bg-subtle": "var(--danger-bg-subtle)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          bg: "var(--warning-bg)",
        },
        tag: "var(--tag-paper)",
        // Store logo colors (blue "ASIS", red "AMAL MULIA", yellow bar), used by the public landing page.
        asis: {
          blue: { DEFAULT: "#004aad", dark: "#003a8a", deep: "#002b66", soft: "#eaf1fb", line: "#c9daf3" },
          red: { DEFAULT: "#ec0c0a", dark: "#c00806" },
          yellow: "#ffdf5a",
        },
        mk: {
          bg: "var(--mk-bg)",
          "bg-alt": "var(--mk-bg-alt)",
          border: "var(--mk-border)",
          ink: "var(--mk-ink)",
          "ink-secondary": "var(--mk-ink-secondary)",
          "ink-muted": "var(--mk-ink-muted)",
          "ink-soft": "var(--mk-ink-soft)",
          dark: "var(--mk-dark-bg)",
          "dark-raised": "var(--mk-dark-raised)",
          "dark-text": "var(--mk-dark-text)",
          "dark-muted": "var(--mk-dark-muted)",
          "dark-border": "var(--mk-dark-border)",
        },
      },
      fontFamily: {
        sans: ['"Geist"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Geist Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      fontSize: {
        caption: ["0.6875rem", { lineHeight: "1.4" }],
        small: ["0.75rem", { lineHeight: "1.4" }],
        "body-sm": ["0.8125rem", { lineHeight: "1.45" }],
        body: ["0.875rem", { lineHeight: "1.45" }],
        "title-sm": ["1rem", { lineHeight: "1.35" }],
        title: ["1.125rem", { lineHeight: "1.3" }],
        heading: ["1.375rem", { lineHeight: "1.25" }],
        "display-sm": ["1.625rem", { lineHeight: "1.2" }],
        display: ["2.25rem", { lineHeight: "1.1" }],
        "mk-label": ["0.8125rem", { lineHeight: "1.4" }],
        "mk-small": ["0.9375rem", { lineHeight: "1.5" }],
        "mk-body": ["1.0625rem", { lineHeight: "1.55" }],
        "mk-lead": ["1.3125rem", { lineHeight: "1.5" }],
        "mk-h4": ["1.625rem", { lineHeight: "1.25" }],
        "mk-h3": ["2rem", { lineHeight: "1.2" }],
        "mk-h2": ["2.5rem", { lineHeight: "1.2" }],
        "mk-h1": ["4rem", { lineHeight: "1.05" }],
        "mk-hero": ["7rem", { lineHeight: "1" }],
      },
      borderRadius: {
        xs: "2px",
        sm: "4px",
        md: "6px",
        lg: "10px",
        xl: "16px",
      },
      spacing: {
        18: "4.5rem",
        35: "8.75rem",
      },
      // Override the built-in curves so every ease-out / ease-in-out utility uses the project tokens.
      transitionTimingFunction: {
        out: "var(--ease-out)",
        "in-out": "var(--ease-in-out)",
      },
      boxShadow: {
        fab: "0 8px 24px rgb(0 43 102 / 0.25)",
        panel: "0 16px 40px rgb(0 43 102 / 0.16)",
        tag: "0 24px 48px rgb(0 43 102 / 0.16)",
      },
    },
  },
  plugins: [],
};
