import { useCallback, useEffect, useState } from 'react'

export type UiStyle = 'classic' | 'dusk'

const STORAGE_KEY = 'admin_ui_style'

function storedStyle(): UiStyle {
	try {
		return localStorage.getItem(STORAGE_KEY) === 'dusk' ? 'dusk' : 'classic'
	} catch {
		return 'classic'
	}
}

// Прототип альтернативного стиля админки («dusk» — атмосферный градиент +
// стеклянные карточки, референс Hark/hark.com через Refero). Только у себя
// в браузере (localStorage), как и light/dark — ни на кого больше не влияет,
// переключается обратно одним кликом. Класс .dusk на <html>, рядом с .dark —
// сам градиент/карточки зависят ещё и от .dark (см. index.css)
export function useUiStyle() {
	const [style, setStyle] = useState<UiStyle>(storedStyle)

	useEffect(() => {
		document.documentElement.classList.toggle('dusk', style === 'dusk')
	}, [style])

	const toggle = useCallback(() => {
		setStyle(prev => {
			const next: UiStyle = prev === 'dusk' ? 'classic' : 'dusk'
			try {
				localStorage.setItem(STORAGE_KEY, next)
			} catch {
				// приватный режим и т.п. — просто не запомнится
			}
			return next
		})
	}, [])

	return { style, toggle }
}
