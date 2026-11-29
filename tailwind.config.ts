import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
  	extend: {
  		colors: {
  			border: 'var(--border)',
  			input: 'var(--input)',
  			ring: 'var(--ring)',
  			background: 'var(--background)',
  			foreground: 'var(--foreground)',
  			primary: {
  				DEFAULT: 'var(--primary)',
  				foreground: 'var(--primary-foreground)'
  			},
  			secondary: {
  				DEFAULT: 'var(--secondary)',
  				foreground: 'var(--secondary-foreground)'
  			},
  			destructive: {
  				DEFAULT: 'var(--destructive)',
  				foreground: 'var(--destructive-foreground)'
  			},
  			muted: {
  				DEFAULT: 'var(--muted)',
  				foreground: 'var(--muted-foreground)'
  			},
  			accent: {
  				DEFAULT: 'var(--accent)',
  				foreground: 'var(--accent-foreground)'
  			},
  			popover: {
  				DEFAULT: 'var(--popover)',
  				foreground: 'var(--popover-foreground)'
  			},
        success: {
          DEFAULT: 'var(--success-foreground)',
          surface: 'var(--success-surface)',
          highlight: 'var(--success-highlight)',
          border: 'var(--success-border)'
        },
        warning: {
          DEFAULT: 'var(--warning-foreground)',
          surface: 'var(--warning-surface)',
          border: 'var(--warning-border)'
        },
        'destructive-border': 'var(--danger-border)',
        'destructive-hover': 'var(--danger-hover)',
        'primary-hover': 'var(--primary-hover)',
        'field-surface': 'var(--field-surface)',
        'placeholder-surface': 'var(--placeholder-surface)',
        'surface-inset': 'var(--surface-inset)',
        'surface-header': 'var(--surface-header)',
        'surface-overlay': 'var(--surface-overlay)',
        feature: {
          DEFAULT: 'var(--feature-surface)',
          foreground: 'var(--feature-foreground)',
          muted: 'var(--feature-muted)',
          track: 'var(--feature-track)'
        },
        'brand-gold': 'var(--brand-gold)',
        'brand-gold-ink': 'var(--brand-gold-ink)',
  			card: {
  				DEFAULT: 'var(--card)',
  				foreground: 'var(--card-foreground)'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				accent: 'hsl(var(--sidebar-accent))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))'
  			}
  		},
      boxShadow: {
        lifted: 'var(--surface-shadow)'
      },
  		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		}
  	}
  },
  plugins: [],
};

export default config;
