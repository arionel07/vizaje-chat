import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { animateLiquidMenu } from './liquidMenu'

// Привязывает пружинный liquid-glass морф (см. liquidMenu.ts) к открытию/
// закрытию выпадающего меню. Заменяет связку «open + closing + setTimeout»:
// здесь mounted — когда панель вообще есть в DOM, open — чего хотим добиться
// (т.е. рендерить панель, пока mounted, и передавать сюда свой open как есть).
export function useLiquidMenu(open: boolean) {
	const rootRef = useRef<HTMLDivElement | null>(null)
	// триггер обычно кнопка, но для меню «Ответить»/«Реакция» это чёткий
	// клон сообщения (div) — отсюда и вытягивается панель, см. ChatWindow.
	// Коллбэк-реф вместо RefObject — иначе TS не даёт присвоить один и тот же
	// ref и <button>, и <div> (инвариантность RefObject<T>)
	const triggerElRef = useRef<HTMLElement | null>(null)
	const triggerRef = useCallback((node: HTMLElement | null) => {
		triggerElRef.current = node
	}, [])
	const panelRef = useRef<HTMLDivElement | null>(null)
	const [mounted, setMounted] = useState(open)
	const cancelRef = useRef<{ cancel: () => void } | null>(null)

	useEffect(() => {
		if (open) setMounted(true)
	}, [open])

	useLayoutEffect(() => {
		if (!mounted) return
		const root = rootRef.current
		const trigger = triggerElRef.current
		const panel = panelRef.current
		if (!root || !trigger || !panel) return
		cancelRef.current?.cancel()
		cancelRef.current = animateLiquidMenu({
			root,
			trigger,
			panel,
			opening: open,
			onSettle: (opening) => {
				if (!opening) setMounted(false)
			}
		})
		return () => cancelRef.current?.cancel()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, mounted])

	return { rootRef, triggerRef, panelRef, mounted }
}
