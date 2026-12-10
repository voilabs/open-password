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
        surface2: token('surface-2'),
        elevated: token('elevated'),
        fg: token('fg'),
        muted: token('muted'),
        accent: token('accent'),
        accent2: token('accent-2'),
        accentHi: token('accent-hi'),
        accentInk: token('accent-ink'),
        accentMuted: token('accent-muted'),
        dot: token('dot'),
        warn: token('warn'),
        danger: token('danger'),
        ok: token('ok'),
        line: token('line'),
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        display: ['"Bricolage Grotesque"', '"Instrument Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      // Site düz yüzeyler kullanır: gölgeler yalnızca yüzen katmanları (menü, modal) ayırır
      boxShadow: {
        card: '0 12px 32px -12px rgb(0 0 0 / 0.28)',
        glow: '0 0 0 1px rgb(var(--accent) / 0.5)',
        soft: 'none',
        pop: '0 20px 48px -18px rgb(0 0 0 / 0.38)',
      },
      // Sitenin tek eğrisi: cubic-bezier(0.23, 1, 0.32, 1); zıplama yok
      transitionTimingFunction: {
        spring: 'cubic-bezier(0.23, 1, 0.32, 1)',
        bounce: 'cubic-bezier(0.23, 1, 0.32, 1)',
      },
    },
  },
  plugins: [],
};
