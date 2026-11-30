/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Blue scale (NTT DATA blue at 600), used for links and secondary accents.
        brand: {
          50: '#eef7fd',
          100: '#d6ebfa',
          200: '#a9d5f2',
          500: '#1f8fd9',
          600: '#0072bc',
          700: '#005a96',
          800: '#00436f',
          900: '#002b4d',
        },
        // Deep navy backgrounds.
        navy: {
          700: '#12388a',
          800: '#0b2a6b',
          900: '#071c4a',
          950: '#041437',
        },
        // Warm gold accent for highlights, primary actions and winners.
        gold: {
          300: '#fbd36b',
          400: '#f9bd3b',
          500: '#f7b32b',
          600: '#e09a12',
          700: '#b87a0a',
        },
        // Soft cream card surfaces.
        cream: {
          50: '#fffcf3',
          100: '#fff7e3',
          200: '#ffecc2',
        },
        // Glowing sky-blue outlines.
        glow: '#58b0ff',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
