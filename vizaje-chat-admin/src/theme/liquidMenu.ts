// «Liquid glass»-морф панели: панель не просто фейдится, а вытягивается из
// триггера по пружинной физике и плавному слиянию (SDF rounded-rect +
// smooth-min, трассировка контура), затем укладывается в свою форму; на
// закрытии — тем же путём обратно в триггер. Это порт «Liquid UI 2.0»:
//  - один долгоживущий контроллер на панель — пружины и их скорость
//    сохраняются, поэтому разворот на лету (закрыли, пока ещё открывалось)
//    продолжает движение, а не прыгает в начало;
//  - триггер всегда рисуется ВЫШЕ панели, так что содержимое панели не
//    просвечивает поверх кнопки в начале открытия и в конце закрытия;
//  - пункты панели появляются и уходят по очереди (stagger), а не обрезаются
//    контуром; контур панели обводится SVG-линией, чтобы рамка не «пропадала»
//    на время морфа;
//  - prefers-reduced-motion — сразу в конечную форму.
// Фона с фотографией, который гнули бы в оригинале, у нас нет — форма панели
// применяется как clip-path к самой стеклянной карточке.

type RoundRect = {
	cx: number
	cy: number
	hw: number
	hh: number
	r: number
}

type Point = { x: number; y: number }

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
const format = (value: number) => Number(value.toFixed(2))

function sdRoundRect(px: number, py: number, box: RoundRect): number {
	const w = Math.max(0.01, box.hw)
	const h = Math.max(0.01, box.hh)
	const r = clamp(box.r, 0, Math.min(w, h))
	const qx = Math.abs(px - box.cx) - w + r
	const qy = Math.abs(py - box.cy) - h + r
	return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

function smin(a: number, b: number, k: number): number {
	if (k <= 0) return Math.min(a, b)
	const h = Math.max(k - Math.abs(a - b), 0) / k
	return Math.min(a, b) - (h * h * h * k) / 6
}

const SUB_DT = 1 / 120
const MAX_FRAME_DT = 1 / 30
const WALK_STEP = 4
const MAX_WALK_STEPS = 900
const PATH_POINTS = 96
const BLOB_PADDING = 32

// Идёт по нулевому контуру поля из затравки вправо, затем сглаживает и
// прореживает точки.
function traceOutline(
	field: (x: number, y: number) => number,
	seedX: number,
	seedY: number,
	maxRay: number
): Point[] {
	function project(x: number, y: number) {
		for (let i = 0; i < 3; i += 1) {
			const distance = field(x, y)
			if (Math.abs(distance) < 0.005) break
			const gx = field(x + 0.5, y) - field(x - 0.5, y)
			const gy = field(x, y + 0.5) - field(x, y - 0.5)
			const squared = gx * gx + gy * gy
			if (squared < 1e-9) break
			x -= (distance * gx) / squared
			y -= (distance * gy) / squared
		}
		return { x, y }
	}

	let inside = 0
	let outside = -1
	for (let i = 1; i <= 48; i += 1) {
		const distance = (i / 48) * maxRay
		if (field(seedX + distance, seedY) >= 0) {
			outside = distance
			break
		}
		inside = distance
	}
	if (outside < 0) outside = maxRay
	for (let i = 0; i < 12; i += 1) {
		const mid = (inside + outside) / 2
		if (field(seedX + mid, seedY) < 0) inside = mid
		else outside = mid
	}

	const startX = seedX + (inside + outside) / 2
	const startY = seedY
	const closeDistance = WALK_STEP * WALK_STEP * 1.44
	const points: Point[] = []
	let x = startX
	let y = startY

	for (let i = 0; i < MAX_WALK_STEPS; i += 1) {
		const gx = field(x + 0.5, y) - field(x - 0.5, y)
		const gy = field(x, y + 0.5) - field(x, y - 0.5)
		const length = Math.hypot(gx, gy) || 1
		x += (-gy / length) * WALK_STEP
		y += (gx / length) * WALK_STEP

		const point = project(x, y)
		x = point.x
		y = point.y
		points.push(point)

		if (i > 4) {
			const dx = x - startX
			const dy = y - startY
			if (dx * dx + dy * dy < closeDistance) break
		}
	}

	const count = points.length
	if (count < 5) return points

	const smoothed = points.map((point, index) => {
		const previous = points[(index - 1 + count) % count]!
		const next = points[(index + 1) % count]!
		return project(point.x * 0.5 + (previous.x + next.x) * 0.25, point.y * 0.5 + (previous.y + next.y) * 0.25)
	})
	const stride = Math.max(1, Math.round(count / PATH_POINTS))
	if (stride === 1) return smoothed

	const decimated: Point[] = []
	for (let i = 0; i < count; i += stride) decimated.push(smoothed[i]!)
	return decimated
}

function buildPath(points: Point[], dx: number, dy: number): string {
	const length = points.length
	if (!length) return ''
	let path = `M ${format(points[0]!.x + dx)} ${format(points[0]!.y + dy)}`

	for (let index = 0; index < length; index += 1) {
		const previous = points[(index - 1 + length) % length]!
		const current = points[index]!
		const next = points[(index + 1) % length]!
		const afterNext = points[(index + 2) % length]!
		const cp1x = current.x + (next.x - previous.x) / 6
		const cp1y = current.y + (next.y - previous.y) / 6
		const cp2x = next.x - (afterNext.x - current.x) / 6
		const cp2y = next.y - (afterNext.y - current.y) / 6
		path += ` C ${format(cp1x + dx)} ${format(cp1y + dy)} ${format(cp2x + dx)} ${format(cp2y + dy)} ${format(next.x + dx)} ${format(next.y + dy)}`
	}

	return `${path} Z`
}

type SpringSpec = { k: number; c: number; dist: number; speed: number }
type SpringKey = 'cx' | 'cy' | 'hw' | 'hh' | 'r' | 'shape'

const rectSpring = (k: number, c: number): SpringSpec => ({ k, c, dist: 0.1, speed: 1 })
const unitSpring = (k: number, c: number): SpringSpec => ({ k, c, dist: 0.002, speed: 0.02 })

const SPRINGS: Record<SpringKey, SpringSpec> = {
	cx: rectSpring(400, 28),
	cy: rectSpring(400, 28),
	hw: rectSpring(240, 22),
	hh: rectSpring(400, 28),
	r: rectSpring(400, 28),
	shape: unitSpring(160, 25)
}
const SPRING_KEYS = Object.keys(SPRINGS) as SpringKey[]

function createSprings() {
	const value: Record<SpringKey, number> = { cx: 0, cy: 0, hw: 0, hh: 0, r: 0, shape: 0 }
	const velocity: Record<SpringKey, number> = { ...value }
	const target: Record<SpringKey, number> = { ...value }

	return {
		value,
		set(next: Partial<Record<SpringKey, number>>) {
			for (const key of SPRING_KEYS) if (next[key] !== undefined) target[key] = next[key]!
		},
		// мгновенно в форму rect (значения, цели и скорости) — старт анимации с покоя
		snapTo(rect: RoundRect, shape: number) {
			const next: Record<SpringKey, number> = {
				cx: rect.cx,
				cy: rect.cy,
				hw: rect.hw,
				hh: rect.hh,
				r: rect.r,
				shape
			}
			for (const key of SPRING_KEYS) {
				value[key] = next[key]
				target[key] = next[key]
				velocity[key] = 0
			}
		},
		snap() {
			for (const key of SPRING_KEYS) {
				value[key] = target[key]
				velocity[key] = 0
			}
		},
		step(h: number) {
			for (const key of SPRING_KEYS) {
				const spec = SPRINGS[key]
				velocity[key] += (spec.k * (target[key] - value[key]) - spec.c * velocity[key]) * h
				value[key] += velocity[key] * h
			}
		},
		atRest() {
			return SPRING_KEYS.every(key => {
				const spec = SPRINGS[key]
				return Math.abs(target[key] - value[key]) < spec.dist && Math.abs(velocity[key]) < spec.speed
			})
		}
	}
}

// Скругление бегущего прямоугольника: в середине морфа раздувается к «таблетке»,
// во второй половине сводится к радиусу панели
function morphRadius(progress: number, radius: number, hw: number, hh: number) {
	const maxR = Math.max(0, Math.min(hw, hh))
	const baseR = clamp(radius, 0, maxR)
	const resolve = clamp((progress - 0.3) / 0.55)
	const ease = resolve * resolve * (3 - 2 * resolve)
	const extra = Math.sin(Math.PI * clamp(progress)) * (1 - ease)
	return baseR + (maxR - baseR) * extra
}

function readRadius(element: Element, width: number, height: number): number {
	const raw = getComputedStyle(element).borderTopLeftRadius.split(' ')[0] ?? '0'
	const parsed = Number.parseFloat(raw)
	let radius = 0
	if (Number.isFinite(parsed)) {
		radius = raw.trim().endsWith('%') ? (parsed / 100) * Math.min(width, height) : parsed
	}
	return clamp(radius, 0, Math.min(width, height) / 2)
}

// stagger — пункты появляются/уходят по очереди (меню); fade — вся панель
// одним слоем без размытия (большие панели вроде сайдбара); none — как есть
export type LiquidContentMode = 'stagger' | 'fade' | 'none'

export type LiquidMenuController = {
	open: () => void
	close: () => void
	// панель уже открыта с самого начала (например, сайдбар при загрузке) — без анимации
	settleOpen: () => void
	destroy: () => void
}

type Geometry = {
	trigger: RoundRect
	target: RoundRect
	// общий бокс триггера и панели + запас под перелёт пружин и «шейку», в координатах root
	box: { left: number; top: number; width: number; height: number }
	// где левый верхний угол панели в координатах root, пока на ней clip-path
	origin: { x: number; y: number }
	native: { left: number; top: number; width: number; height: number }
	padding: { top: number; right: number; bottom: number; left: number }
	neckK: number
	opensBelow: boolean
}

const SVG_NS = 'http://www.w3.org/2000/svg'

export function createLiquidMenu({
	root,
	trigger,
	panel,
	expand = true,
	content = 'stagger',
	onClosed
}: {
	root: HTMLElement
	trigger: HTMLElement
	panel: HTMLElement
	// expand — растягивать панель до общего бокса с триггером (нужно, когда триггер
	// снаружи панели и «шейка» между ними должна быть закрашена). Для панели, внутри
	// которой лежит триггер (сайдбар), не нужно — она остаётся в потоке как есть
	expand?: boolean
	content?: LiquidContentMode
	onClosed?: () => void
}): LiquidMenuController {
	const springs = createSprings()
	const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

	// триггер выше панели (и выше обводки) — панель вытягивается из-под него
	const panelZ = Number.parseInt(getComputedStyle(panel).zIndex, 10) || 0
	const triggerSaved = { position: trigger.style.position, zIndex: trigger.style.zIndex }
	if (getComputedStyle(trigger).position === 'static') trigger.style.position = 'relative'
	trigger.style.zIndex = String(panelZ + 1)

	// обводка по контуру морфа: клип обрезает родную рамку панели, а без неё
	// граница пропадает на всё время анимации и «выскакивает» в конце
	const outline = document.createElementNS(SVG_NS, 'svg')
	const outlinePath = document.createElementNS(SVG_NS, 'path')
	outline.setAttribute('aria-hidden', 'true')
	outline.style.cssText = `position:absolute;pointer-events:none;overflow:visible;display:none;z-index:${panelZ}`
	outlinePath.setAttribute('fill', 'none')
	outlinePath.setAttribute('vector-effect', 'non-scaling-stroke')
	outline.appendChild(outlinePath)
	root.appendChild(outline)

	let geometry: Geometry | null = null
	let saved: Record<string, string> | null = null
	let overridden = false
	let restOpen = false
	let closedRest = false
	let wantOpen = false
	let destroyed = false
	let frame = 0
	let lastTime = 0

	function release() {
		if (saved) {
			const style = panel.style
			style.position = saved.position!
			style.left = saved.left!
			style.top = saved.top!
			style.right = saved.right!
			style.bottom = saved.bottom!
			style.width = saved.width!
			style.height = saved.height!
			style.paddingTop = saved.paddingTop!
			style.paddingRight = saved.paddingRight!
			style.paddingBottom = saved.paddingBottom!
			style.paddingLeft = saved.paddingLeft!
			style.clipPath = saved.clipPath!
			style.opacity = saved.opacity!
			saved = null
		}
		outline.style.display = 'none'
		overridden = false
	}

	// родные размеры/позиции — до того, как мы что-то перехватим инлайн-стилями
	function measure(): Geometry {
		if (overridden) release()
		const rootBox = root.getBoundingClientRect()
		const triggerBox = trigger.getBoundingClientRect()
		const panelBox = panel.getBoundingClientRect()
		const cs = getComputedStyle(panel)

		const triggerRect: RoundRect = {
			cx: triggerBox.left + triggerBox.width / 2 - rootBox.left,
			cy: triggerBox.top + triggerBox.height / 2 - rootBox.top,
			hw: triggerBox.width / 2,
			hh: triggerBox.height / 2,
			r: readRadius(trigger, triggerBox.width, triggerBox.height)
		}
		const targetRect: RoundRect = {
			cx: panelBox.left + panelBox.width / 2 - rootBox.left,
			cy: panelBox.top + panelBox.height / 2 - rootBox.top,
			hw: panelBox.width / 2,
			hh: panelBox.height / 2,
			r: readRadius(panel, panelBox.width, panelBox.height)
		}

		const left = Math.min(triggerRect.cx - triggerRect.hw, targetRect.cx - targetRect.hw) - BLOB_PADDING
		const top = Math.min(triggerRect.cy - triggerRect.hh, targetRect.cy - targetRect.hh) - BLOB_PADDING
		const right = Math.max(triggerRect.cx + triggerRect.hw, targetRect.cx + targetRect.hw) + BLOB_PADDING
		const bottom = Math.max(triggerRect.cy + triggerRect.hh, targetRect.cy + targetRect.hh) + BLOB_PADDING
		const nativeLeft = panelBox.left - rootBox.left
		const nativeTop = panelBox.top - rootBox.top

		return {
			trigger: triggerRect,
			target: targetRect,
			box: { left, top, width: Math.ceil(right - left), height: Math.ceil(bottom - top) },
			origin: expand ? { x: left, y: top } : { x: nativeLeft, y: nativeTop },
			native: { left: nativeLeft, top: nativeTop, width: panelBox.width, height: panelBox.height },
			padding: {
				top: Number.parseFloat(cs.paddingTop) || 0,
				right: Number.parseFloat(cs.paddingRight) || 0,
				bottom: Number.parseFloat(cs.paddingBottom) || 0,
				left: Number.parseFloat(cs.paddingLeft) || 0
			},
			neckK: Math.max(8, Math.min(triggerBox.width, triggerBox.height) * 0.8),
			opensBelow: targetRect.cy > triggerRect.cy
		}
	}

	function apply(g: Geometry) {
		const style = panel.style
		saved = {
			position: style.position,
			left: style.left,
			top: style.top,
			right: style.right,
			bottom: style.bottom,
			width: style.width,
			height: style.height,
			paddingTop: style.paddingTop,
			paddingRight: style.paddingRight,
			paddingBottom: style.paddingBottom,
			paddingLeft: style.paddingLeft,
			clipPath: style.clipPath,
			opacity: style.opacity
		}

		if (expand) {
			// выносим панель в увеличенный бокс, компенсируя паддингом — содержимое
			// (пункты меню) остаётся ровно там же, где оно и было визуально
			const { box, native, padding } = g
			style.position = 'absolute'
			style.left = `${box.left}px`
			style.top = `${box.top}px`
			style.right = 'auto'
			style.bottom = 'auto'
			style.width = `${box.width}px`
			style.height = `${box.height}px`
			style.paddingTop = `${padding.top + native.top - box.top}px`
			style.paddingRight = `${padding.right + box.left + box.width - (native.left + native.width)}px`
			style.paddingBottom = `${padding.bottom + box.top + box.height - (native.top + native.height)}px`
			style.paddingLeft = `${padding.left + native.left - box.left}px`
		}

		const cs = getComputedStyle(panel)
		const borderWidth = Number.parseFloat(cs.borderTopWidth) || 0
		outline.setAttribute('viewBox', `0 0 ${g.box.width} ${g.box.height}`)
		outline.style.left = `${g.box.left}px`
		outline.style.top = `${g.box.top}px`
		outline.style.width = `${g.box.width}px`
		outline.style.height = `${g.box.height}px`
		outlinePath.setAttribute('stroke', cs.borderTopColor)
		outlinePath.setAttribute('stroke-width', String(borderWidth))
		outline.style.display = borderWidth > 0 ? 'block' : 'none'
		overridden = true
	}

	function setTarget(open: boolean) {
		const g = geometry!
		const rect = open ? g.target : g.trigger
		springs.set({ cx: rect.cx, cy: rect.cy, hw: rect.hw, hh: rect.hh, r: rect.r, shape: open ? 1 : 0 })
	}

	function render() {
		const g = geometry!
		const s = springs.value
		const t = g.trigger
		const progress = clamp(s.shape)
		const neck = g.neckK * 4 * progress * (1 - progress)
		const moving: RoundRect = {
			cx: s.cx,
			cy: s.cy,
			hw: s.hw,
			hh: s.hh,
			r: morphRadius(progress, s.r, s.hw, s.hh)
		}
		const field = (x: number, y: number) => smin(sdRoundRect(x, y, t), sdRoundRect(x, y, moving), neck)
		const points = traceOutline(field, s.cx, s.cy, Math.hypot(g.box.width, g.box.height) + WALK_STEP)
		const clip = buildPath(points, -g.origin.x, -g.origin.y)
		panel.style.clipPath = clip ? `path("${clip}")` : 'inset(100%)'
		outlinePath.setAttribute('d', buildPath(points, -g.box.left, -g.box.top))
		// у самой кнопки (первые/последние ~40% морфа) панель и обводка гаснут:
		// иначе стеклянная панель другого цвета выглядывает из-под триггера
		// ободком, пока форма уже почти совпала с ним (на тёмном пузыре
		// сообщения он белый и хорошо заметен)
		const edge = clamp(progress / 0.4)
		const opacity = edge < 1 ? String(edge * edge * (3 - 2 * edge)) : ''
		panel.style.opacity = opacity
		outline.style.opacity = opacity
	}

	function setContent(state: 'in' | 'out' | null) {
		if (content === 'none') return
		if (!state) {
			delete panel.dataset.liquidContent
			return
		}
		if (content === 'fade') {
			panel.dataset.liquidContent = `fade-${state}`
			return
		}
		const g = geometry!
		const children = [...panel.children] as HTMLElement[]
		const count = children.length
		children.forEach((child, index) => {
			const farRank = g.opensBelow ? count - index : index + 1
			const nearRank = g.opensBelow ? index + 1 : count - index
			child.style.setProperty('--in-delay', `${8 + Math.min(farRank, 8) * 12}ms`)
			child.style.setProperty('--out-delay', `${Math.min(nearRank, 8) * 16}ms`)
		})
		panel.style.setProperty('--pop-y', g.opensBelow ? '-14px' : '14px')
		panel.dataset.liquidContent = state
	}

	function finish() {
		if (wantOpen) {
			// открыто в покое — возвращаем родные стили: форма и так совпадает с
			// родным прямоугольником панели, на картинке ничего не меняется
			release()
			restOpen = true
			setContent(null)
			return
		}
		// закрыто: панель остаётся под clip-path, но невидима — её размонтирует
		// onClosed. Родные стили здесь возвращать нельзя: до размонтирования
		// пройдёт ещё кадр, и вся панель мелькнёт целиком
		panel.style.visibility = 'hidden'
		outline.style.display = 'none'
		closedRest = true
		onClosed?.()
	}

	function tick(now: number) {
		frame = 0
		if (destroyed) return
		const dt = Math.min((now - lastTime) / 1000, MAX_FRAME_DT) || SUB_DT
		lastTime = now
		const steps = Math.max(1, Math.ceil(dt / SUB_DT))
		const h = dt / steps
		for (let i = 0; i < steps; i += 1) springs.step(h)

		if (springs.atRest()) {
			springs.snap()
			render()
			finish()
			return
		}
		render()
		frame = requestAnimationFrame(tick)
	}

	function kick() {
		render()
		if (reduceMotion.matches) {
			cancelAnimationFrame(frame)
			frame = 0
			springs.snap()
			render()
			finish()
			return
		}
		if (frame) return
		lastTime = performance.now()
		frame = requestAnimationFrame(tick)
	}

	// панель в покое (открыта или закрыта) — замеряем и стартуем с формы-источника
	function prepare(direction: 'in' | 'out') {
		geometry = measure()
		springs.snapTo(direction === 'in' ? geometry.trigger : geometry.target, direction === 'in' ? 0 : 1)
		apply(geometry)
	}

	return {
		open() {
			if (destroyed) return
			wantOpen = true
			panel.style.visibility = ''
			panel.inert = false
			if (restOpen && !overridden) return
			if (!overridden || closedRest) {
				closedRest = false
				restOpen = false
				prepare('in')
			}
			setContent('in')
			setTarget(true)
			kick()
		},
		close() {
			if (destroyed) return
			wantOpen = false
			panel.inert = true
			if (closedRest) return
			if (!overridden) {
				restOpen = false
				prepare('out')
			}
			setContent('out')
			setTarget(false)
			kick()
		},
		settleOpen() {
			wantOpen = true
			restOpen = true
		},
		destroy() {
			if (destroyed) return
			destroyed = true
			cancelAnimationFrame(frame)
			if (overridden) release()
			panel.style.visibility = ''
			panel.inert = false
			panel.style.removeProperty('--pop-y')
			delete panel.dataset.liquidContent
			outline.remove()
			trigger.style.position = triggerSaved.position
			trigger.style.zIndex = triggerSaved.zIndex
		}
	}
}
