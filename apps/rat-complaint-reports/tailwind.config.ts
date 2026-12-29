import { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';

const tailwindConfig: Config = {
  darkMode: ['class'],
  content: [
    'src/**/*.{ts,tsx,css}',
    '../../packages/ui/**/*.{ts,tsx}',
    '../../packages/components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      // Values and roles: DESIGN.md at the repo root.
      fontFamily: {
        sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
        heading: ['var(--font-heading)', ...defaultTheme.fontFamily.serif],
        serif: ['var(--font-serif)', ...defaultTheme.fontFamily.serif],
        mono: ['var(--font-mono)', ...defaultTheme.fontFamily.mono],
        display: ['var(--font-heading)', ...defaultTheme.fontFamily.serif],
        headline: ['var(--font-heading)', ...defaultTheme.fontFamily.serif],
        body: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
        label: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        'on-background': 'hsl(var(--foreground))',
        foreground: 'hsl(var(--foreground))',
        surface: 'hsl(var(--card))',
        'surface-container-low': 'hsl(var(--surface-container-low))',
        'surface-container': 'hsl(var(--surface-container))',
        'on-surface': 'hsl(var(--foreground))',
        'on-card': 'hsl(var(--card-foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        'on-primary': 'hsl(var(--primary-foreground))',
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        'on-secondary': 'hsl(var(--secondary-foreground))',
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--destructive-soft))',
        },
        'on-destructive': 'hsl(var(--destructive-foreground))',
        'on-destructive-soft': 'hsl(var(--destructive))',
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          soft: 'hsl(var(--success-soft))',
        },
        'on-success': 'hsl(var(--success-foreground))',
        'on-success-soft': 'hsl(var(--success))',
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
        },
        'on-warning': 'hsl(var(--warning-foreground))',
        'on-accent': 'hsl(var(--accent-foreground))',
        brand: {
          DEFAULT: 'hsl(var(--brand))',
          foreground: 'hsl(var(--brand-foreground))',
          soft: 'hsl(var(--brand-soft))',
        },
        'on-brand': 'hsl(var(--brand-foreground))',
        'on-brand-soft': 'hsl(var(--brand))',
        link: 'hsl(var(--link))',
        // Status pills: packages/components/lib/badge-tones.ts draws them from these.
        pill: {
          DEFAULT: 'hsl(var(--pill))',
          foreground: 'hsl(var(--pill-foreground))',
          border: 'hsl(var(--pill-border))',
          danger: 'hsl(var(--pill-danger))',
          caution: 'hsl(var(--pill-caution))',
          'caution-ring': 'hsl(var(--pill-caution-ring))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          // Alias so `bg-sidebar-background` resolves like `bg-sidebar` — see
          // ZITE_TAILWIND_THEME in packages/zite/src/apps.ts for the rationale.
          background: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
        chart: {
          1: 'hsl(var(--chart-1))',
          2: 'hsl(var(--chart-2))',
          3: 'hsl(var(--chart-3))',
          4: 'hsl(var(--chart-4))',
          5: 'hsl(var(--chart-5))',
        },
      },
      // SF.gov is square-ish: 4px for controls and cards, 8px only for big containers.
      // xl/2xl/3xl stay as aliases so existing classes follow the brand without edits.
      borderRadius: {
        '3xl': 'var(--radius-lg)',
        '2xl': 'var(--radius-lg)',
        xl: 'var(--radius-lg)',
        lg: 'var(--radius-lg)',
        DEFAULT: 'var(--radius)',
        md: 'var(--radius)',
        sm: 'var(--radius)',
      },
      // Type scale: body is 16px; 14px is the smallest text for reading, 12px only for metadata.
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['14px', '20px'],
        base: ['16px', '24px'],
        lg: ['18px', '26px'],
        xl: ['20px', '28px'],
        '2xl': ['24px', '30px'],
        '3xl': ['28px', '34px'],
        '4xl': ['32px', '38px'],
        'display-lg': ['32px', { lineHeight: '38px', fontWeight: '600' }],
        'headline-lg': ['28px', { lineHeight: '34px', fontWeight: '600' }],
        'headline-md': ['24px', { lineHeight: '30px', fontWeight: '600' }],
        'headline-sm': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'body-lg': ['18px', { lineHeight: '26px', fontWeight: '400' }],
        'body-md': ['16px', { lineHeight: '24px', fontWeight: '400' }],
        'body-sm': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'label-lg': ['16px', { lineHeight: '24px', fontWeight: '500' }],
        'label-md': ['14px', { lineHeight: '20px', fontWeight: '500' }],
        'label-sm': ['12px', { lineHeight: '16px', fontWeight: '400' }],
        'mono-sm': ['14px', { lineHeight: '20px', fontWeight: '400' }],
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '24px',
        '2xl': '32px',
        tap: 'var(--tap-min)',
      },
      // Material 3's standard motion set. See "Motion & Micro-interaction" in DESIGN.md.
      transitionDuration: {
        'state-change': '100ms',
        'surface-enter': '250ms',
        'surface-exit': '200ms',
      },
      transitionDelay: {
        'state-change': '0ms',
        'surface-enter': '0ms',
        'surface-exit': '0ms',
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.2, 0, 0, 1)',
        'state-change': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-enter': 'cubic-bezier(0, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
      minHeight: { tap: 'var(--tap-min)' },
      minWidth: { tap: 'var(--tap-min)' },
      boxShadow: {
        '2xs': 'var(--shadow-2xs)',
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
        '2xl': 'var(--shadow-2xl)',
      },
      keyframes: {
        // Clipped only while it moves, so a focus ring at the edge isn't cut off once it is open.
        'collapsible-down': {
          from: { height: '0', overflow: 'hidden' },
          to: { height: 'var(--radix-collapsible-content-height)', overflow: 'hidden' },
        },
        'collapsible-up': {
          from: { height: 'var(--radix-collapsible-content-height)', overflow: 'hidden' },
          to: { height: '0', overflow: 'hidden' },
        },
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'collapsible-down': 'collapsible-down 250ms cubic-bezier(0, 0, 0, 1)',
        'collapsible-up': 'collapsible-up 200ms cubic-bezier(0.3, 0, 1, 1)',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/typography')],
};

export default tailwindConfig;
