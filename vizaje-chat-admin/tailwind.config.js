/** @type {import('tailwindcss').Config} */
export default {
	// тёмная тема включается классом .dark на <html> (см. src/theme и скрипт в index.html)
	darkMode: 'class',
	content: ['./index.html', './src/**/*.{ts,tsx}'],
	theme: {
		extend: {
			keyframes: {
				'typing-dot': {
					'0%, 60%, 100%': { opacity: '0.3', transform: 'none' },
					'30%': { opacity: '1', transform: 'translateY(-2px)' }
				},
				// «liquid glass»-морф: кнопка-триггер как бы растягивается в панель
				// (border-radius 9999px → 12px) с лёгким упругим перелётом по scale
				// и кратким всплеском blur — вместо обычного fade/slide
				'menu-liquid-in': {
					'0%': {
						opacity: '0',
						transform: 'scale(0.35) translateY(-10px)',
						borderRadius: '9999px',
						filter: 'blur(10px)'
					},
					'45%': { opacity: '1', filter: 'blur(2px)' },
					'70%': {
						transform: 'scale(1.03) translateY(0)',
						borderRadius: '14px',
						filter: 'blur(0px)'
					},
					'100%': {
						opacity: '1',
						transform: 'scale(1) translateY(0)',
						borderRadius: '12px',
						filter: 'blur(0px)'
					}
				},
				'menu-liquid-out': {
					'0%': {
						opacity: '1',
						transform: 'scale(1) translateY(0)',
						borderRadius: '12px',
						filter: 'blur(0px)'
					},
					'100%': {
						opacity: '0',
						transform: 'scale(0.35) translateY(-10px)',
						borderRadius: '9999px',
						filter: 'blur(10px)'
					}
				}
			},
			animation: {
				'typing-dot': 'typing-dot 1.2s infinite ease-in-out',
				'menu-liquid-in': 'menu-liquid-in 0.38s cubic-bezier(0.34, 1.56, 0.64, 1) both',
				'menu-liquid-out': 'menu-liquid-out 0.18s cubic-bezier(0.4, 0, 1, 1) both'
			}
		}
	},
	plugins: []
}
