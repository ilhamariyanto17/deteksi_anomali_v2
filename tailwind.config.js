/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './resources/views/**/*.blade.php',
    './resources/js/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#0B1730',
          900: '#0F1F3D',
          800: '#152A4D',
          700: '#1D3760',
        },
        brand: {
          blue: '#2563EB',
          green: '#16A34A',
          red: '#DC2626',
          orange: '#F59E0B',
          purple: '#7C3AED',
          teal: '#0891B2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(16, 24, 40, 0.06), 0 1px 3px 0 rgba(16, 24, 40, 0.08)',
      },
    },
  },
  plugins: [],
}
