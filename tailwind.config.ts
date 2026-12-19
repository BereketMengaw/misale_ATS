import type { Config } from 'tailwindcss'

/**
 * The dashboard's colours, taken from the public website.
 *
 * `neutral`, `green` and `amber` are re-tinted rather than renamed, so every
 * screen shares one warm scale. Accent is the odd one out on purpose: it marks
 * the next tap and nothing else. If two things on a screen are orange, one of
 * them is wrong.
 */
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      fontSize: {
        // A phone held at arm's length between two other jobs.
        xs: ['0.8125rem', '1.2rem'],
        sm: ['0.9375rem', '1.4rem'],
      },
      borderRadius: { md: '0.625rem' },
      colors: {
        paper: '#f5f4ef',
        ink: '#0f2629',
        accent: { 400: '#f19350', 500: '#e8792b' },
        /** The edge of a field: 3:1 against white and paper. */
        field: '#84897f',
        neutral: {
          50: '#f5f4ef', 100: '#eceae2', 200: '#e2e0d8', 300: '#c9c6ba', 400: '#617071',
          500: '#536263', 600: '#3f5052', 700: '#2b3f42', 800: '#1b3236', 900: '#0f2629',
        },
        green: {
          50: '#e9f6f3', 100: '#d3ece6', 200: '#a9d9cf', 600: '#1f9483', 700: '#177567',
          800: '#125c51', 900: '#0d443c',
        },
        amber: {
          50: '#faf6e3', 100: '#f3ebc4', 200: '#e5d9a0', 300: '#d3c374', 500: '#a68a1e',
          700: '#6f5a0c', 800: '#5c4a08', 900: '#493b07',
        },
      },
    },
  },
  plugins: [],
} satisfies Config
