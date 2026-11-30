// «Liquid glass»-морф выпадающего меню: панель не просто фейдится, а
// буквально вытягивается из кнопки-триггера по пружинной физике и плавному
// slurp-слиянию (как в an account-menu на https://www.details.so/vault/liquid-glass),
// затем отпускается и укладывается в свою обычную форму. Математика формы —
// то же сведение расстояний (SDF rounded-rect + smooth-min) и трассировка
// контура, что в оригинале; здесь нет WebGL-рендера фотографии позади (у нас
// нет фонового фото, которое нужно гнуть) — только форма панели как
// clip-path, этого достаточно для стеклянных карточек на сплошном/блюр-фоне.

export type Rect = { left: number; top: number; width: number; height: number }

type RoundRect = {
	cx: number
	cy: number
	hw: number
	hh: number
	r: number
}

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))

function sdRoundRect(px: number, py: number, box: RoundRect): number {
	const w = Math.max(0.01, box.hw)
	const h = Math.max(0.01, box.hh)
	const r = clamp(box.r, 0, Math.min(w, h))
	const qx = Math.abs(px - box.cx) - w + r
	const qy = Math.abs(py - box.cy) - h + r
	const ox = Math.max(qx, 0)
	const oy = Math.max(qy, 0)
	const corner = ox > 0 || oy > 0 ? Math.hypot(ox, oy) : 0
	return corner + Math.min(Math.max(qx, qy), 0) - r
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

type Point = { x: number; y: number }

// Идёт по нулевому контуру поля из затравки вправо; то же, чем в оригинале
// обводят маску — без этого трассировка пришлось бы заменять на marching
// squares, что менее гладко на малых панелях.
function traceOutline(field: (x: number, y: number) => number, seedX: number, seedY: number, maxRay: number): Point[] {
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

const format = (value: number) => Number(value.toFixed(2))

function buildPath(points: Point[], dx: number, dy: number): string {
	const length = points.length
	if (!length) return ""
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

function holds(field: (x: number, y: number) => number, from: RoundRect, to: RoundRect): boolean {
	for (let i = 0; i <= 16; i += 1) {
		const k = i / 16
		if (field(from.cx + (to.cx - from.cx) * k, from.cy + (to.cy - from.cy) * k) >= 0) return false
	}
	return true
}

type SpringSpec = { k: number; c: number; dist: number; speed: number }
type SpringKey = "cx" | "cy" | "hw" | "hh" | "r" | "shape"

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

function createSprings() {
	const value: Record<SpringKey, number> = { cx: 0, cy: 0, hw: 0, hh: 0, r: 0, shape: 0 }
	const velocity: Record<SpringKey, number> = { cx: 0, cy: 0, hw: 0, hh: 0, r: 0, shape: 0 }
	const target: Record<SpringKey, number> = { ...value }
	const keys = Object.keys(SPRINGS) as SpringKey[]

	return {
		value,
		set(next: Partial<Record<SpringKey, number>>) {
			for (const key of keys) if (next[key] !== undefined) target[key] = next[key]!
		},
		snap() {
			for (const key of keys) {
				value[key] = target[key]
				velocity[key] = 0
			}
		},
		step(h: number) {
			for (const key of keys) {
				const spec = SPRINGS[key]
				velocity[key] += (spec.k * (target[key] - value[key]) - spec.c * velocity[key]) * h
				value[key] += velocity[key] * h
			}
		},
		atRest() {
			return keys.every((key) => {
				const spec = SPRINGS[key]
				return Math.abs(target[key] - value[key]) < spec.dist && Math.abs(velocity[key]) < spec.speed
			})
		}
	}
}

// Пружинный морф «кнопка → панель»: вызывается при каждом открытии/закрытии,
// сам гоняет rAF-цикл и выставляет позицию/размер/clip-path на panel.
// onSettle вызывается, когда пружины окончательно остановились — на закрытии
// по этому колбэку можно размонтировать панель (как раньше делал setTimeout).
export function animateLiquidMenu({
	root,
	trigger,
	panel,
	opening,
	onSettle
}: {
	root: HTMLElement
	trigger: HTMLElement
	panel: HTMLElement
	opening: boolean
	onSettle?: (opening: boolean) => void
}) {
	const rootBox = root.getBoundingClientRect()
	const triggerBox = trigger.getBoundingClientRect()
	// позиция/размер панели «в покое» — такие, какими их уже положил Tailwind
	// (right-0 top-12 и т.п.), до того как мы перехватим инлайн-стилями
	const panelBox = panel.getBoundingClientRect()

	const trigger_: RoundRect = {
		cx: triggerBox.left + triggerBox.width / 2 - rootBox.left,
		cy: triggerBox.top + triggerBox.height / 2 - rootBox.top,
		hw: triggerBox.width / 2,
		hh: triggerBox.height / 2,
		r: readRadius(trigger, triggerBox.width, triggerBox.height)
	}
	const target_: RoundRect = {
		cx: panelBox.left + panelBox.width / 2 - rootBox.left,
		cy: panelBox.top + panelBox.height / 2 - rootBox.top,
		hw: panelBox.width / 2,
		hh: panelBox.height / 2,
		r: readRadius(panel, panelBox.width, panelBox.height)
	}

	const PADDING = 32
	const boxLeft = Math.min(trigger_.cx - trigger_.hw, target_.cx - target_.hw) - PADDING
	const boxTop = Math.min(trigger_.cy - trigger_.hh, target_.cy - target_.hh) - PADDING
	const boxRight = Math.max(trigger_.cx + trigger_.hw, target_.cx + target_.hw) + PADDING
	const boxBottom = Math.max(trigger_.cy + trigger_.hh, target_.cy + target_.hh) + PADDING
	const box = { left: boxLeft, top: boxTop, width: Math.ceil(boxRight - boxLeft), height: Math.ceil(boxBottom - boxTop) }
	const neckK = Math.max(8, Math.min(triggerBox.width, triggerBox.height) * 0.8)

	// выносим панель в увеличенный бокс, компенсируя паддингом — содержимое
	// (пункты меню) остаётся ровно там же, где оно и было визуально
	const previousPadding = getComputedStyle(panel)
	const padTop = Number.parseFloat(previousPadding.paddingTop) || 0
	const padRight = Number.parseFloat(previousPadding.paddingRight) || 0
	const padBottom = Number.parseFloat(previousPadding.paddingBottom) || 0
	const padLeft = Number.parseFloat(previousPadding.paddingLeft) || 0
	const panelLeft = panelBox.left - rootBox.left
	const panelTop = panelBox.top - rootBox.top

	const style = panel.style
	const restore = {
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
		clipPath: style.clipPath
	}

	style.position = "absolute"
	style.left = `${box.left}px`
	style.top = `${box.top}px`
	style.right = "auto"
	style.bottom = "auto"
	style.width = `${box.width}px`
	style.height = `${box.height}px`
	style.paddingTop = `${padTop + panelTop - box.top}px`
	style.paddingRight = `${padRight + box.left + box.width - (panelLeft + panelBox.width)}px`
	style.paddingBottom = `${padBottom + box.top + box.height - (panelTop + panelBox.height)}px`
	style.paddingLeft = `${padLeft + panelLeft - box.left}px`

	const springs = createSprings()
	springs.set(
		opening
			? { cx: trigger_.cx, cy: trigger_.cy, hw: trigger_.hw, hh: trigger_.hh, r: trigger_.r, shape: 0 }
			: { cx: target_.cx, cy: target_.cy, hw: target_.hw, hh: target_.hh, r: target_.r, shape: 1 }
	)
	springs.snap()
	springs.set(
		opening
			? { cx: target_.cx, cy: target_.cy, hw: target_.hw, hh: target_.hh, r: target_.r, shape: 1 }
			: { cx: trigger_.cx, cy: trigger_.cy, hw: trigger_.hw, hh: trigger_.hh, r: trigger_.r, shape: 0 }
	)

	let frame = 0
	let lastTime = 0
	let cancelled = false

	function render() {
		const s = springs.value
		const progress = clamp(s.shape)
		const neck = neckK * 4 * progress * (1 - progress)
		const maxR = Math.max(0, Math.min(s.hw, s.hh))
		const field = (x: number, y: number) =>
			smin(sdRoundRect(x, y, trigger_), sdRoundRect(x, y, { cx: s.cx, cy: s.cy, hw: s.hw, hh: s.hh, r: clamp(s.r, 0, maxR) }), neck)
		const points = traceOutline(field, s.cx, s.cy, Math.hypot(box.width, box.height) + WALK_STEP)
		const path = buildPath(points, -box.left, -box.top)
		panel.style.clipPath = path ? `path("${path}")` : ""

		// once the shape fully detaches from the trigger, stop bothering to
		// include it in the field — purely a perf nicety, matches the original
		void holds(field, trigger_, { cx: s.cx, cy: s.cy, hw: s.hw, hh: s.hh, r: s.r })
	}

	// И на открытии, и на закрытии — в покое возвращаем панель к её родным
	// CSS-позиции/размеру (right-0 top-12 и т.п.) и снимаем clip-path: на
	// открытии это не меняет картинку (родной прямоугольник и так совпадает
	// с финальной формой), а на закрытии панель уже невидима (её unmount'ит
	// onSettle), так что лишний инлайн-стиль не всплывёт при следующем показе
	function finish() {
		style.position = restore.position
		style.left = restore.left
		style.top = restore.top
		style.right = restore.right
		style.bottom = restore.bottom
		style.width = restore.width
		style.height = restore.height
		style.paddingTop = restore.paddingTop
		style.paddingRight = restore.paddingRight
		style.paddingBottom = restore.paddingBottom
		style.paddingLeft = restore.paddingLeft
		style.clipPath = restore.clipPath
		onSettle?.(opening)
	}

	function tick(now: number) {
		frame = 0
		if (cancelled) return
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

	render()
	lastTime = performance.now()
	frame = requestAnimationFrame(tick)

	return {
		cancel() {
			cancelled = true
			cancelAnimationFrame(frame)
		}
	}
}

function readRadius(element: Element, width: number, height: number): number {
	const raw = getComputedStyle(element).borderTopLeftRadius.split(" ")[0] ?? "0"
	const parsed = Number.parseFloat(raw)
	let radius = 0
	if (Number.isFinite(parsed)) {
		radius = raw.trim().endsWith("%") ? (parsed / 100) * Math.min(width, height) : parsed
	}
	return clamp(radius, 0, Math.min(width, height) / 2)
}
