import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createLiquidMenu, type LiquidContentMode, type LiquidMenuController } from './liquidMenu'

// Привязывает пружинный liquid-glass морф (см. liquidMenu.ts) к открытию/
// закрытию панели. mounted — панель вообще есть в DOM (рендерить её, пока
// mounted, и передавать сюда свой open как есть); open — чего хотим добиться.
// Контроллер один на всё время, пока панель смонтирована: так пружины и их
// скорость сохраняются, и закрытие посреди открытия (и наоборот) продолжает
// движение, а не начинает с нуля.
export function useLiquidMenu(
	open: boolean,
	options: { expand?: boolean; content?: LiquidContentMode } = {}
) {
	const { expand = true, content = 'stagger' } = options
	const rootRef = useRef<HTMLDivElement | null>(null)
	// триггер и панель — не всегда <button>/<div> (клон сообщения, <aside> сайдбара).
	// Коллбэк-реф вместо RefObject — иначе TS не даёт присвоить один и тот же
	// ref элементам разных типов (инвариантность RefObject<T>)
	const triggerElRef = useRef<HTMLElement | null>(null)
	const triggerRef = useCallback((node: HTMLElement | null) => {
		triggerElRef.current = node
	}, [])
	const panelElRef = useRef<HTMLElement | null>(null)
	const panelRef = useCallback((node: HTMLElement | null) => {
		panelElRef.current = node
	}, [])
	const [mounted, setMounted] = useState(open)
	const controllerRef = useRef<LiquidMenuController | null>(null)
	const elementsRef = useRef<{ root: HTMLElement; trigger: HTMLElement; panel: HTMLElement } | null>(null)
	// open менялся после первого рендера — отличает «открыто с самого начала»
	// (сайдбар при загрузке — без анимации) от настоящего открытия
	const previousOpenRef = useRef(open)
	const changedRef = useRef(false)

	useEffect(() => {
		if (previousOpenRef.current !== open) {
			previousOpenRef.current = open
			changedRef.current = true
		}
		if (open) setMounted(true)
	}, [open])

	useLayoutEffect(() => {
		if (!mounted) return
		const root = rootRef.current
		const trigger = triggerElRef.current
		const panel = panelElRef.current
		if (!root || !trigger || !panel) return

		let controller = controllerRef.current
		// элементы подменились (например, разлогинились и вошли снова — разметка
		// пересоздана): старый контроллер держит уже мёртвые узлы
		const elements = elementsRef.current
		if (controller && (elements?.root !== root || elements.trigger !== trigger || elements.panel !== panel)) {
			controller.destroy()
			controller = null
			controllerRef.current = null
		}
		if (!controller) {
			elementsRef.current = { root, trigger, panel }
			controller = createLiquidMenu({
				root,
				trigger,
				panel,
				expand,
				content,
				onClosed: () => setMounted(false)
			})
			controllerRef.current = controller
			if (open && !changedRef.current) {
				controller.settleOpen()
				return
			}
		}
		if (open) controller.open()
		else controller.close()
	}, [open, mounted, expand, content])

	// панель размонтирована — контроллер больше не нужен
	useLayoutEffect(() => {
		if (mounted) return
		controllerRef.current?.destroy()
		controllerRef.current = null
	}, [mounted])

	useLayoutEffect(
		() => () => {
			controllerRef.current?.destroy()
			controllerRef.current = null
		},
		[]
	)

	return { rootRef, triggerRef, panelRef, mounted }
}
