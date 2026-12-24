/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Editorial boutique tokens (Home redesign) — reuse these on every page.
        paper: '#FAF8F4',
        stonewarm: '#F1ECE2',
        cobalt: { DEFAULT: '#0E2F6B', deep: '#091E46' },
        skybrand: '#A7D8F7',
        sunbrand: '#F4D03F',
        inkmuted: '#526075',
        hairline: '#D8D1C4',
        // Brand blues (ported verbatim from the former CDN config in index.html)
        sky: {
          50: '#F5FBFF', 100: '#E5F5FF', 200: '#C9E9FB', 300: '#A0D5F5',
          400: '#69B8E6', 500: '#3D91D4', 600: '#2375BE', 700: '#135DAE',
          800: '#0D4D99', 900: '#0A4084', 950: '#06376F',
        },
        // NOTE: `cyan` is remapped to the brand YELLOW accent (#FFD43B).
        // This is intentional and matches the original config — `bg-cyan-400`
        // renders yellow, not cyan.
        cyan: {
          50: '#FFFCEB', 100: '#FFF6C7', 200: '#FFE98B', 300: '#FFDC55',
          400: '#FFD43B', 500: '#F5C514', 600: '#D8A900', 700: '#AF8600',
          800: '#866600', 900: '#654D00', 950: '#3A2D00',
        },
      },
      fontFamily: {
        serif: ['"Instrument Serif"', '"IBM Plex Sans Thai"', '"Noto Sans Lao"', 'Georgia', 'serif'],
        display: ['"Instrument Serif"', '"IBM Plex Sans Thai"', '"Noto Sans Lao"', 'Georgia', 'serif'],
        sans: ['Inter', '"IBM Plex Sans Thai"', '"Noto Sans Lao"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"IBM Plex Sans Thai"', '"Noto Sans Lao"', 'monospace'],
      },
    },
  },
  plugins: [],
};
