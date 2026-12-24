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
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--destructive-soft))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          soft: 'hsl(var(--success-soft))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
        },
        brand: {
          DEFAULT: 'hsl(var(--brand))',
          foreground: 'hsl(var(--brand-foreground))',
          soft: 'hsl(var(--brand-soft))',
        },
        link: 'hsl(var(--link))',
        // Badge tones: packages/components/lib/badge-tones.ts turns these into the twelve badge styles.
        tone: {
          neutral: {
            DEFAULT: 'hsl(var(--tone-neutral))',
            border: 'hsl(var(--tone-neutral-border))',
            'border-strong': 'hsl(var(--tone-neutral-border-strong))',
            foreground: 'hsl(var(--tone-neutral-foreground))',
            'foreground-soft': 'hsl(var(--tone-neutral-foreground-soft))',
          },
          info: {
            DEFAULT: 'hsl(var(--tone-info))',
            border: 'hsl(var(--tone-info-border))',
            'border-soft': 'hsl(var(--tone-info-border-soft))',
            foreground: 'hsl(var(--tone-info-foreground))',
          },
          caution: {
            DEFAULT: 'hsl(var(--tone-caution))',
            border: 'hsl(var(--tone-caution-border))',
            'border-strong': 'hsl(var(--tone-caution-border-strong))',
            foreground: 'hsl(var(--tone-caution-foreground))',
            'foreground-strong': 'hsl(var(--tone-caution-foreground-strong))',
          },
          elevated: {
            DEFAULT: 'hsl(var(--tone-elevated))',
            border: 'hsl(var(--tone-elevated-border))',
            foreground: 'hsl(var(--tone-elevated-foreground))',
          },
          danger: {
            DEFAULT: 'hsl(var(--tone-danger))',
            strong: 'hsl(var(--tone-danger-strong))',
            border: 'hsl(var(--tone-danger-border))',
            foreground: 'hsl(var(--tone-danger-foreground))',
            'foreground-strong': 'hsl(var(--tone-danger-foreground-strong))',
          },
          review: {
            DEFAULT: 'hsl(var(--tone-review))',
            border: 'hsl(var(--tone-review-border))',
            foreground: 'hsl(var(--tone-review-foreground))',
          },
          done: {
            DEFAULT: 'hsl(var(--tone-done))',
            border: 'hsl(var(--tone-done-border))',
            foreground: 'hsl(var(--tone-done-foreground))',
          },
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
        xl: 'var(--radius)',
        lg: 'var(--radius)',
        DEFAULT: 'var(--radius)',
        md: 'var(--radius)',
        sm: '2px',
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
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/typography')],
};

export default tailwindConfig;
