import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#4FA2FF',
          hover: '#2E6FD8',
          soft: '#EAF4FF',
        },
        brand: {
          bg: '#F8FAFC',
          border: '#E5E7EB',
          muted: '#64748B',
          text: '#0F172A',
        },
      },
      boxShadow: {
        card: '0 8px 40px rgba(0,0,0,0.07)',
        btn: '0 4px 14px rgba(79,162,255,0.35)',
        focus: '0 0 0 4px rgba(79,162,255,0.15)',
      },
      borderRadius: {
        card: '20px',
      },
    },
  },
  plugins: [],
};

export default config;
