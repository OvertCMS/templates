import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

/**
 * OvertCMS Admin — design system v2.
 *
 * Every colour is an HSL triplet CSS variable defined in `src/index.css` for both
 * light and dark themes, so opacity modifiers (`bg-success/10`) work everywhere.
 * See DESIGN_SYSTEM.md for usage rules.
 */
const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: {
        "2xl": "1280px",
      },
    },
    extend: {
      fontFamily: {
        sans: [
          "Geist",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        mono: [
          "Geist Mono",
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      /*
       * Product type scale. `text-sm` (13px) is the default UI size (nav, tables,
       * menus, labels, descriptions); `text-base` (14px) is form/body copy.
       */
      fontSize: {
        "2xs": ["0.75rem", { lineHeight: "1rem" }], // 12px
        xs: ["0.8125rem", { lineHeight: "1.125rem" }], // 13px
        sm: ["0.875rem", { lineHeight: "1.375rem" }], // 14px — default UI
        base: ["0.9375rem", { lineHeight: "1.5rem" }], // 15px — body, card titles
        md: ["1rem", { lineHeight: "1.5rem" }], // 16px
        lg: ["1.125rem", { lineHeight: "1.75rem" }], // 18px
        xl: ["1.25rem", { lineHeight: "1.75rem" }], // 20px
        "2xl": ["1.625rem", { lineHeight: "2.125rem", letterSpacing: "-0.018em" }], // 26px — page titles
        "3xl": ["2rem", { lineHeight: "2.5rem", letterSpacing: "-0.022em" }], // 32px
        "4xl": ["2.5rem", { lineHeight: "3rem", letterSpacing: "-0.026em" }], // 40px
      },
      colors: {
        border: {
          DEFAULT: "hsl(var(--border))",
          strong: "hsl(var(--border-strong))",
        },
        input: "hsl(var(--input))",
        field: "hsl(var(--field))",
        ring: "hsl(var(--ring))",
        canvas: "hsl(var(--canvas))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        faint: "hsl(var(--faint))",
        overlay: "hsl(var(--overlay))",
        brand: {
          DEFAULT: "hsl(var(--brand))",
          foreground: "hsl(var(--brand-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          solid: "hsl(var(--destructive-solid))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        "segment-active": "hsl(var(--segment-active))",
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)", // 12px — dialogs, sheets, large surfaces
        lg: "var(--radius)", // 8px — cards, popovers, menus
        md: "calc(var(--radius) - 2px)", // 6px — controls
        sm: "calc(var(--radius) - 4px)", // 4px — badges, checkboxes, kbd
      },
      boxShadow: {
        xs: "var(--shadow-xs)",
        sm: "var(--shadow-sm)",
        card: "var(--shadow-card)",
        popover: "var(--shadow-popover)",
        dialog: "var(--shadow-dialog)",
        panel: "var(--shadow-panel)",
        segment: "var(--shadow-segment)",
      },
      transitionTimingFunction: {
        snappy: "cubic-bezier(0.2, 0, 0, 1)",
        drawer: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "collapsible-down": {
          from: { height: "0", opacity: "0" },
          to: { height: "var(--radix-collapsible-content-height)", opacity: "1" },
        },
        "collapsible-up": {
          from: { height: "var(--radix-collapsible-content-height)", opacity: "1" },
          to: { height: "0", opacity: "0" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-400px 0" },
          "100%": { backgroundPosition: "400px 0" },
        },
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 currentColor" },
          "70%": { boxShadow: "0 0 0 4px transparent" },
          "100%": { boxShadow: "0 0 0 0 transparent" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "collapsible-down": "collapsible-down 0.18s cubic-bezier(0.2, 0, 0, 1)",
        "collapsible-up": "collapsible-up 0.15s cubic-bezier(0.2, 0, 0, 1)",
        shimmer: "shimmer 1.4s linear infinite",
        "pulse-ring": "pulse-ring 2s cubic-bezier(0.2, 0, 0, 1) infinite",
      },
    },
  },
  plugins: [animate],
};

export default config;
