/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '"Inter"',
          '"Noto Sans Ethiopic"',
          'system-ui',
          'sans-serif',
        ],
      },
      colors: {
        navy: {
          950: '#070B19',
          900: '#0B1124',
          850: '#101832',
          800: '#162040',
          700: '#1F2C56',
        },
        brand: {
          purple: '#7C3AED',
          violet: '#8B5CF6',
          blue: '#3B82F6',
        },
      },
      boxShadow: {
        glow: '0 10px 30px -10px rgba(124, 58, 237, 0.35)',
        'glow-blue': '0 10px 30px -10px rgba(59, 130, 246, 0.30)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
      },
    },
  },
  plugins: [],
};
