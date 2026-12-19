import type { Config } from 'tailwindcss'

/**
 * The dashboard's colours: white panels on a pale mint page, with green for
 * where you are and what you can press.
 *
 * `neutral`, `green` and `amber` are re-tinted rather than renamed, so every
 * screen shares one scale. Accent is the odd one out on purpose: it marks the
 * next tap and nothing else. If two buttons on a screen are orange, one of them
 * is wrong. `pastel` is only for the number cards on Today.
 */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
        display: ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // A phone held at arm's length between two other jobs.
        xs: ['0.8125rem', '1.2rem'],
        sm: ['0.9375rem', '1.4rem'],
      },
      borderRadius: { md: '0.625rem' },
      colors: {
        paper: '#f2faf6',
        ink: '#111814',
        /** Where you are, and the usual button. White on it is 5:1. */
        brand: { DEFAULT: '#0d8049', dark: '#0a6439', deep: '#0b4a2d' },
        accent: { 400: '#f19350', 500: '#e8792b' },
        /** The edge of a field: 3:1 against white and paper. */
        field: '#7f8c85',
        neutral: {
          50: '#f5faf7', 100: '#ebf2ee', 200: '#dfe8e3', 300: '#c3cfc8', 400: '#66736c',
          500: '#56635c', 600: '#434f49', 700: '#2c3631', 800: '#1c2420', 900: '#111814',
        },
        green: {
          50: '#eafaf0', 100: '#d5f5e0', 200: '#a9e4c0', 600: '#12965a', 700: '#0d8049',
          800: '#0a6439', 900: '#084a2b',
        },
        amber: {
          50: '#faf6e3', 100: '#f3ebc4', 200: '#e5d9a0', 300: '#d3c374', 500: '#a68a1e',
          700: '#6f5a0c', 800: '#5c4a08', 900: '#493b07',
        },
        pastel: { violet: '#f0e6fd', sky: '#e2f3fe', peach: '#feece3', mint: '#e8fcee' },
      },
    },
  },
  plugins: [],
} satisfies Config
