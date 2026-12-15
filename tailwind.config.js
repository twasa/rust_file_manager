/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        slate: {
          50: "rgb(var(--rfm-slate-50) / <alpha-value>)",
          100: "rgb(var(--rfm-slate-100) / <alpha-value>)",
          200: "rgb(var(--rfm-slate-200) / <alpha-value>)",
          300: "rgb(var(--rfm-slate-300) / <alpha-value>)",
          400: "rgb(var(--rfm-slate-400) / <alpha-value>)",
          500: "rgb(var(--rfm-slate-500) / <alpha-value>)",
          600: "rgb(var(--rfm-slate-600) / <alpha-value>)",
          700: "rgb(var(--rfm-slate-700) / <alpha-value>)",
          800: "rgb(var(--rfm-slate-800) / <alpha-value>)",
          900: "rgb(var(--rfm-slate-900) / <alpha-value>)",
          950: "rgb(var(--rfm-slate-950) / <alpha-value>)",
        },
        accent: {
          50: "rgb(var(--rfm-accent-50) / <alpha-value>)",
          100: "rgb(var(--rfm-accent-100) / <alpha-value>)",
          200: "rgb(var(--rfm-accent-200) / <alpha-value>)",
          300: "rgb(var(--rfm-accent-300) / <alpha-value>)",
          400: "rgb(var(--rfm-accent-400) / <alpha-value>)",
          500: "rgb(var(--rfm-accent-500) / <alpha-value>)",
          600: "rgb(var(--rfm-accent-600) / <alpha-value>)",
          700: "rgb(var(--rfm-accent-700) / <alpha-value>)",
          800: "rgb(var(--rfm-accent-800) / <alpha-value>)",
          900: "rgb(var(--rfm-accent-900) / <alpha-value>)",
          950: "rgb(var(--rfm-accent-950) / <alpha-value>)",
        },
        brand: {
          50: "#eff6ff",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
        },
      },
    },
  },
  plugins: [],
};
