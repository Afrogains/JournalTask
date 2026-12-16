/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './app.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif']
      },
      colors: {
        paper: 'var(--paper)',
        stone: 'var(--stone)',
        clay: 'var(--clay)',
        ink: 'var(--ink)',
        mute: 'var(--mute)',
        raise: 'var(--raise)'
      }
    }
  },
  plugins: []
};
