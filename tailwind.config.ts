import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
  	container: {
  		center: true,
  		padding: '2rem',
  		screens: {
  			'2xl': '1400px'
  		}
  	},
  		screens: {
  			'xs': '480px',
  			'sm': '640px',
  			'md': '768px',
  			'lg': '1024px',
  			'xl': '1280px',
  			'2xl': '1536px',
  			'coarse': { 'raw': '(pointer: coarse)' },
  		},
  	extend: {
  		fontSize: {
  			// The app had 211 one-off text-[10px]/[11px]/[9px] sizes below text-xs.
  			// 11px is the smallest that still reads on a line tablet at arm's length.
  			'2xs': ['0.6875rem', { lineHeight: '1rem' }],
  		},
  		colors: {
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))',
  				// Use for TEXT: the fill is only 3.71:1 on a dark card.
  				strong: 'hsl(var(--destructive-strong))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			/* Fixo nos dois temas — o ecrã de parede é sempre escuro. Ver index.css. */
  			wall: {
  				DEFAULT: 'hsl(var(--wall))',
  				panel: 'hsl(var(--wall-panel))',
  				line: 'hsl(var(--wall-line))',
  				ink: 'hsl(var(--wall-ink))',
  				'ink-muted': 'hsl(var(--wall-ink-muted))'
  			},
  			/* Applied Nutrition, fixed in both themes: the FOB kiosk (BreakKioskPage) and
  			   anything else that must look like AN rather than follow the app theme.
  			   navy = header and lockup ground; blue = AN blue; the three action colours
  			   are the kiosk's arriving / break / back-to-work signals. */
  			an: {
  				navy: '#162636',
  				'navy-hover': '#22384D',
  				blue: '#0B5C9F',
  				'blue-hover': '#094E88',
  				'blue-ink': '#0A3F6B',
  				green: '#1F7A4D',
  				'green-hover': '#19663F',
  				'green-ink': '#14512F',
  				amber: '#F2B233',
  				'amber-hover': '#E5A41F',
  				'amber-ink': '#6B4A00',
  				paper: '#F4F6F8',
  				line: '#D9E0E7',
  				/* Refused / no connection, and the "online" mark on navy. */
  				red: '#A3161F',
  				online: '#6EE7B7'
  			},
  			/* Fixo nos dois temas — o cartão de autenticação é sempre claro. Ver index.css. */
  			auth: {
  				field: 'hsl(var(--auth-field))',
  				'field-top': 'hsl(var(--auth-field-top))',
  				brand: 'hsl(var(--auth-brand))',
  				ink: 'hsl(var(--auth-ink))',
  				'ink-muted': 'hsl(var(--auth-ink-muted))',
  				'panel-deep': 'hsl(var(--auth-panel-deep))',
  				paper: 'hsl(var(--auth-paper))',
  				line: 'hsl(var(--auth-line))',
  				danger: 'hsl(var(--auth-danger))',
  				warning: 'hsl(var(--auth-warning))',
  				success: 'hsl(var(--auth-success))'
  			},
  			success: {
  				DEFAULT: 'hsl(var(--success))',
  				foreground: 'hsl(var(--success-foreground))',
  				// Use for TEXT. The DEFAULT is a fill and fails AA as text on a card.
  				strong: 'hsl(var(--success-strong))'
  			},
  			warning: {
  				DEFAULT: 'hsl(var(--warning))',
  				foreground: 'hsl(var(--warning-foreground))',
  				strong: 'hsl(var(--warning-strong))'
  			},
  			'shift-day': {
  				DEFAULT: 'hsl(var(--shift-day))',
  				strong: 'hsl(var(--shift-day-strong))'
  			},
  			'shift-night': {
  				DEFAULT: 'hsl(var(--shift-night))',
  				strong: 'hsl(var(--shift-night-strong))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		},
		fontFamily: {
			/* Figures only — never body text. See index.html. Os algarismos tabulares vêm
			   com a face: sem eles as colunas de números continuam a dançar, que é o
			   problema que esta face existe para resolver. */
			figure: [
				['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'].join(', '),
				{ fontVariantNumeric: 'tabular-nums' },
			],
			/* Títulos e placas de secção. Usar com parcimónia: é a voz, não o veículo. */
			display: ['Archivo', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
			sans: [
				'Inter',
				'ui-sans-serif',
				'system-ui',
  				'sans-serif',
  				'Apple Color Emoji',
  				'Segoe UI Emoji',
  				'Segoe UI Symbol',
  				'Noto Color Emoji'
  			],
  			serif: [
  				'ui-serif',
  				'Georgia',
  				'Cambria',
  				'Times New Roman',
  				'Times',
  				'serif'
  			],
  			mono: [
  				'ui-monospace',
  				'SFMono-Regular',
  				'Menlo',
  				'Monaco',
  				'Consolas',
  				'Liberation Mono',
  				'Courier New',
  				'monospace'
  			]
  		}
  	}
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
