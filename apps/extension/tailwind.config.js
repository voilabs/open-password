/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  // relative: yollar bu dosyaya göre çözülür (komut hangi klasörden çalışırsa çalışsın)
  content: { relative: true, files: ['./src/**/*.{ts,tsx,html}', './dev/**/*.{ts,tsx,html}'] },
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        surface: token('surface'),
        elevated: token('elevated'),
        fg: token('fg'),
        muted: token('muted'),
        accent: token('accent'),
        accent2: token('accent-2'),
        danger: token('danger'),
        ok: token('ok'),
        line: token('line'),
      },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / 0.06), 0 18px 44px -14px rgb(0 0 0 / 0.38)',
        glow: '0 0 0 1px rgb(var(--accent) / 0.5), 0 6px 20px -6px rgb(var(--accent) / 0.6)',
        soft: '0 1px 2px rgb(0 0 0 / 0.06)',
        pop: '0 2px 6px rgb(0 0 0 / 0.08), 0 24px 48px -16px rgb(0 0 0 / 0.45)',
      },
      transitionTimingFunction: {
        spring: 'cubic-bezier(0.22, 1, 0.36, 1)',
        bounce: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
  plugins: [],
};
