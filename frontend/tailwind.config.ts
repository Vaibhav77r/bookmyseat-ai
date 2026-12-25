import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: '#0b0b10',
          panel: '#15151e',
          elevated: '#1c1c28',
          divider: '#2b2b37',
          muted: '#aaaaba',
          accent: '#ff5665',
          fg: '#faf9fc',
        },
        navy: {
          950: '#0b0b10',
          900: '#0e0e15',
          850: '#15151e',
          800: '#1c1c28',
        },
        brand: {
          accent: '#ff5665',
          violet: '#ff5665',
          electric: '#ff7a85',
          cyan: '#38bdf8',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk Variable"', '"Space Grotesk"', '"Inter Variable"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
