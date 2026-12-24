/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ground: '#1c141f',
        side: '#221826',
        raised: '#291e2d',
        chosen: '#3a2a37',
        line: '#43324a',
        ink: '#f7eff5',
        muted: '#bdadbc',
        accent: '#ff8f75',
        onaccent: '#2b100a',
        streaming: '#8fb7e8',
        warning: '#ffc861',
      },
      fontFamily: {
        sans: ['Figtree', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Gabarito', 'Figtree', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
