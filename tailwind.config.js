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
        stone: {
          50: '#FAF9F6',
          100: '#F4F2ED',
          150: '#EBE8E0',
          200: '#E2DFD7',
          300: '#CFCBC0',
          400: '#A6A195',
          500: '#7D786D',
          600: '#5C584F',
          700: '#3E3B35',
          800: '#262420',
          850: '#1E1D1A',
          900: '#171614',
          950: '#0F0E0D'
        }
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        '2xs': '0 1px 1px 0 rgb(0 0 0 / 0.04)'
      },
      backdropBlur: {
        xs: '2px'
      },
      spacing: {
        '0.2': '0.05rem'
      }
    }
  },
  plugins: []
};
