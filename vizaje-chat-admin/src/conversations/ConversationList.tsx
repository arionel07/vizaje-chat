import {
	BarChart3,
	Bot,
	ChevronLeft,
	ChevronRight,
	CircleAlert,
	Lock,
	LogOut,
	MessageSquare,
	Moon,
	MoreVertical,
	PanelLeftClose,
	Search,
	Send,
	Settings,
	Sun,
	Trash2,
	Volume2,
	VolumeX,
	X
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
	CONVERSATIONS_PAGE_SIZE,
	deleteConversation,
	fetchConversationDeleteEnabled,
	fetchConversations,
	fetchCounts,
	fetchSchedule,
	type Conversation,
	type ConversationCounts,
	type ConversationFilter,
	type Operator,
	type Schedule
} from '../lib/api'
import { channelInitials, formatListTime, initials } from '../lib/format'
import { connectAdminWs } from '../lib/ws'
import { InstagramIcon } from '../icons/InstagramIcon'
import {
	ensureNotificationPermission,
	playChime,
	showBrowserNotification,
	updateFaviconBadge,
	updateTitle
} from '../notifications/alerts'
import { isSoundMuted, setSoundMuted } from '../notifications/alerts'
import { isWithinSchedule } from '../notifications/schedule'
import { ensureWebPushSubscription } from '../notifications/webpush'
import { ProductSearch } from '../products/ProductSearch'
import { useTheme } from '../theme/useTheme'

const NOTIFICATION_TEXT_LIMIT = 200

// беседа ещё не подгружена в список (например, отфильтрована) — минимальная заглушка;
// корректные данные подтянутся ближайшей перезагрузкой списка (onSync)
function conversationStub(id: number): Conversation {
	return {
		id,
		sessionId: '',
		channel: 'widget',
		status: 'open',
		createdAt: new Date().toISOString(),
		visitorLastReadAt: null,
		assigneeId: null,
		assigneeEmail: null,
		aiHandedOff: false,
		lastMessageText: null,
		lastMessageSender: null,
		lastMessageHasAttachment: false,
		lastMessageAt: null,
		unreadCount: 0
	}
}

const MAX_RELOAD = 100 // максимум, который отдаёт API за один запрос
const TYPING_SHOW_MS = 5000
const SEARCH_DEBOUNCE_MS = 350

const FILTERS: { id: ConversationFilter; label: string }[] = [
	{ id: 'all', label: 'Все' },
	{ id: 'unanswered', label: 'Ждут ответа' },
	{ id: 'mine', label: 'Мои' },
	{ id: 'unread', label: 'Непрочитанные' },
	{ id: 'open', label: 'Открытые' },
	{ id: 'closed', label: 'Закрытые' }
]

// то же множество (без лишнего рендера), если состояние не изменилось
function withTyping(prev: Set<number>, id: number, typing: boolean) {
	if (prev.has(id) === typing) return prev
	const next = new Set(prev)
	if (typing) next.add(id)
	else next.delete(id)
	return next
}

function countFor(id: ConversationFilter, counts: ConversationCounts | null) {
	if (!counts) return null
	switch (id) {
		case 'all':
			return counts.open + counts.closed
		case 'mine':
		case 'open':
		case 'closed':
		case 'unread':
		case 'unanswered':
			return counts[id]
		default:
			// op:<id> (конкретный оператор) — без бейджа-счётчика, только быстрый переход
			return null
	}
}

// ряд с горизонтальной прокруткой (фильтры/операторы) — на тачпаде/телефоне
// скроллится и так, но на обычной мыши без шифта/горизонтального колеса это
// неочевидно; стрелки — только на ПК (md:flex) и только когда есть куда
// скроллить в эту сторону (не загромождают короткие ряды)
function ScrollableRow({
	ariaLabel,
	children
}: {
	ariaLabel: string
	children: React.ReactNode
}) {
	const scrollRef = useRef<HTMLDivElement | null>(null)
	const [canLeft, setCanLeft] = useState(false)
	const [canRight, setCanRight] = useState(false)

	const updateArrows = useCallback(() => {
		const el = scrollRef.current
		if (!el) return
		setCanLeft(el.scrollLeft > 4)
		setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
	}, [])

	useEffect(() => {
		updateArrows()
		const el = scrollRef.current
		if (!el) return
		el.addEventListener('scroll', updateArrows, { passive: true })
		const ro = new ResizeObserver(updateArrows)
		ro.observe(el)
		return () => {
			el.removeEventListener('scroll', updateArrows)
			ro.disconnect()
		}
		// children меняют ширину содержимого (например, список операторов) —
		// нужно пересчитать, влезает ли оно теперь целиком
	}, [updateArrows, children])

	function scroll(dir: 1 | -1) {
		scrollRef.current?.scrollBy({ left: dir * 180, behavior: 'smooth' })
	}

	return (
		<div className="relative">
			{canLeft && (
				<button
					type="button"
					onClick={() => scroll(-1)}
					aria-label="Прокрутить влево"
					tabIndex={-1}
					className="absolute inset-y-0 left-0 z-10 hidden w-8 cursor-pointer items-center justify-center bg-gradient-to-r from-white via-white to-transparent text-zinc-400 hover:text-zinc-900 md:flex dark:from-zinc-900 dark:via-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-100"
				>
					<ChevronLeft aria-hidden="true" className="h-4 w-4" />
				</button>
			)}
			<div
				ref={scrollRef}
				role="group"
				aria-label={ariaLabel}
				className="flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:px-9 [&::-webkit-scrollbar]:hidden"
			>
				{children}
			</div>
			{canRight && (
				<button
					type="button"
					onClick={() => scroll(1)}
					aria-label="Прокрутить вправо"
					tabIndex={-1}
					className="absolute inset-y-0 right-0 z-10 hidden w-8 cursor-pointer items-center justify-center bg-gradient-to-l from-white via-white to-transparent text-zinc-400 hover:text-zinc-900 md:flex dark:from-zinc-900 dark:via-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-100"
				>
					<ChevronRight aria-hidden="true" className="h-4 w-4" />
				</button>
			)}
		</div>
	)
}

export function ConversationList({
	token,
	onSelect,
	onSync,
	selectedId,
	refreshKey,
	onLogout,
	onOpenSettings,
	onOpenAnalytics,
	operators,
	onCollapseSidebar
}: {
	token: string
	onSelect: (conversation: Conversation) => void
	// свежие данные выбранной беседы (например, статус) после перезагрузки списка
	onSync: (conversation: Conversation) => void
	selectedId: number | null
	refreshKey: number
	onLogout: () => void
	onOpenSettings: () => void
	onOpenAnalytics: () => void
	// для ряда быстрого перехода к беседам конкретного оператора (op:<id>)
	operators: Operator[]
	// свернуть sidebar в компактный круглый элемент — только ПК (см. App.tsx)
	onCollapseSidebar: () => void
}) {
	// звук/тема/прототип нового вида — под одной кнопкой «Ещё» в шапке (не 6
	// отдельных иконок подряд), по образцу «⋮»-меню в ChatWindow на телефоне.
	// moreMenuClosing — отдельно от moreMenuOpen: чтобы доиграть анимацию
	// закрытия (liquid-glass морф обратно в кнопку), меню остаётся в DOM ещё
	// ANIMATION_MS после закрытия, с классом .animate-menu-liquid-out
	const [moreMenuOpen, setMoreMenuOpen] = useState(false)
	const [moreMenuClosing, setMoreMenuClosing] = useState(false)
	const closeMoreMenuTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	const closeMoreMenu = useCallback(() => {
		setMoreMenuClosing(true)
		closeMoreMenuTimerRef.current = setTimeout(() => {
			setMoreMenuOpen(false)
			setMoreMenuClosing(false)
		}, 180)
	}, [])
	useEffect(() => () => clearTimeout(closeMoreMenuTimerRef.current), [])
	const [soundMuted, setSoundMutedState] = useState(isSoundMuted)
	const { theme, toggle: toggleTheme } = useTheme()
	const [conversations, setConversations] = useState<Conversation[]>([])
	const [counts, setCounts] = useState<ConversationCounts | null>(null)
	const [filter, setFilter] = useState<ConversationFilter>('all')
	// переключатель над полем поиска — «Беседы» (обычный поиск по перепискам,
	// ниже) или «Товары» (ProductSearch — отдельный компонент, свой поиск
	// по Meilisearch легаси-сайта, см. products/ProductSearch.tsx)
	const [searchMode, setSearchMode] = useState<'conversations' | 'products'>('conversations')
	// searchInput — то, что видно в поле; search — применённое (после debounce) значение
	const [searchInput, setSearchInput] = useState('')
	const [search, setSearch] = useState('')
	const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	const [hasMore, setHasMore] = useState(false)
	const [loading, setLoading] = useState(true)
	const [loadingMore, setLoadingMore] = useState(false)
	const [loadFailed, setLoadFailed] = useState(false)
	// «Опасная зона» в настройках — выключено по умолчанию, кнопка удаления
	// нигде не показывается, пока явно не включили
	const [deleteEnabled, setDeleteEnabled] = useState(false)
	const [deletingId, setDeletingId] = useState<number | null>(null)
	// беседы, где посетитель сейчас печатает (гаснет через TYPING_SHOW_MS)
	const [typingIds, setTypingIds] = useState<Set<number>>(new Set())
	const typingTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>())
	const countRef = useRef(0)
	const requestRef = useRef(0)
	const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	// свежие значения для колбэков, чтобы не пересоздавать WS и эффекты
	const selectedIdRef = useRef(selectedId)
	const onSyncRef = useRef(onSync)
	const onSelectRef = useRef(onSelect)
	const conversationsRef = useRef(conversations)
	// рабочий график — только для звука уведомлений (см. ниже); null, пока не
	// загрузился, тогда звук играет как раньше, без ограничения по времени
	const scheduleRef = useRef<Schedule | null>(null)
	useEffect(() => {
		selectedIdRef.current = selectedId
		onSyncRef.current = onSync
		onSelectRef.current = onSelect
		conversationsRef.current = conversations
	}, [selectedId, onSync, onSelect, conversations])

	// запрашиваем разрешение на уведомления один раз при заходе в админку;
	// если пользователь уже ответил (разрешил или отказал), повторно не спрашиваем.
	// Следом — (пере)регистрируем Web Push подписку, если разрешение уже есть:
	// это то, что приносит уведомления на телефон, даже когда вкладка закрыта
	useEffect(() => {
		ensureNotificationPermission().then(() => ensureWebPushSubscription(token))
	}, [token])

	// перечитываем при каждом refreshKey — в т.ч. когда вернулись из настроек,
	// где могли переключить «Опасная зона»
	useEffect(() => {
		fetchConversationDeleteEnabled(token)
			.then(setDeleteEnabled)
			.catch(() => setDeleteEnabled(false))
	}, [token, refreshKey])

	// график — в ref, не в state: меняется редко, перерисовывать список из-за
	// него незачем, нужен только в момент звукового сигнала (handleWsEvent)
	useEffect(() => {
		fetchSchedule(token)
			.then(s => {
				scheduleRef.current = s
			})
			.catch(() => {})
	}, [token, refreshKey])

	async function handleDelete(id: number) {
		if (!confirm(`Удалить беседу #${id}? Это необратимо.`)) return
		setDeletingId(id)
		try {
			await deleteConversation(token, id)
			setConversations(prev => prev.filter(c => c.id !== id))
			countRef.current -= 1
			fetchCounts(token).then(setCounts).catch(() => {})
		} catch (e) {
			alert(e instanceof Error ? e.message : 'Не удалось удалить беседу')
		} finally {
			setDeletingId(null)
		}
	}

	// счётчик непрочитанных бесед — на favicon и в заголовке вкладки
	useEffect(() => {
		const unread = counts?.unread ?? 0
		updateFaviconBadge(unread)
		updateTitle(unread)
	}, [counts])
	useEffect(
		() => () => {
			updateFaviconBadge(0)
			updateTitle(0)
		},
		[]
	)

	// клик по системному уведомлению — фокусирует вкладку (в showBrowserNotification)
	// и открывает нужную беседу
	const openConversation = useCallback((conversationId: number) => {
		const found = conversationsRef.current.find(c => c.id === conversationId)
		onSelectRef.current(found ?? conversationStub(conversationId))
	}, [])

	// перезагружает уже показанные беседы; устаревшие ответы игнорируются
	const reload = useCallback(async () => {
		const requestId = ++requestRef.current
		const limit = Math.min(
			Math.max(countRef.current, CONVERSATIONS_PAGE_SIZE),
			MAX_RELOAD
		)
		try {
			const [page, newCounts] = await Promise.all([
				fetchConversations(token, { limit, filter, q: search }),
				fetchCounts(token)
			])
			if (requestId !== requestRef.current) return
			countRef.current = page.length
			setConversations(page)
			setCounts(newCounts)
			setHasMore(page.length === limit)
			setLoadFailed(false)
			const selected = page.find(c => c.id === selectedIdRef.current)
			if (selected) onSyncRef.current(selected)
		} catch (e) {
			if (requestId === requestRef.current) setLoadFailed(true)
			throw e
		} finally {
			if (requestId === requestRef.current) setLoading(false)
		}
	}, [token, filter, search])

	// несколько событий подряд (или отправка своего сообщения) — одна перезагрузка
	const scheduleReload = useCallback(() => {
		clearTimeout(timerRef.current)
		timerRef.current = setTimeout(() => reload().catch(() => {}), 250)
	}, [reload])

	function changeFilter(next: ConversationFilter) {
		if (next === filter) return
		countRef.current = 0 // новый фильтр — начинаем с первой страницы
		setLoading(true)
		setFilter(next)
	}

	// debounce: не долбим бэкенд на каждую нажатую букву
	function handleSearchInput(value: string) {
		setSearchInput(value)
		clearTimeout(searchTimerRef.current)
		searchTimerRef.current = setTimeout(() => {
			countRef.current = 0 // новый поиск — начинаем с первой страницы
			setLoading(true)
			setSearch(value.trim())
		}, SEARCH_DEBOUNCE_MS)
	}

	// крестик в поле — очищает сразу, не дожидаясь debounce
	function clearSearch() {
		clearTimeout(searchTimerRef.current)
		setSearchInput('')
		if (search) {
			countRef.current = 0
			setLoading(true)
			setSearch('')
		}
	}

	useEffect(() => () => clearTimeout(searchTimerRef.current), [])

	useEffect(() => {
		reload().catch(() => {})
	}, [reload, refreshKey])

	const setTyping = useCallback((conversationId: number, typing: boolean) => {
		const timers = typingTimersRef.current
		clearTimeout(timers.get(conversationId))
		timers.delete(conversationId)
		if (typing) {
			timers.set(
				conversationId,
				setTimeout(() => {
					timers.delete(conversationId)
					setTypingIds(prev => withTyping(prev, conversationId, false))
				}, TYPING_SHOW_MS)
			)
		}
		setTypingIds(prev => withTyping(prev, conversationId, typing))
	}, [])

	// сообщения и события «прочитано» (admin:global) обновляют превью и счётчики;
	// «печатает» — только пометка в списке; sent/error касаются лишь окна чата
	const handleWsEvent = useCallback(
		(msg: {
			type?: string
			from?: string
			sender?: string
			conversationId?: number
			text?: string
		}) => {
			if (msg.type === 'typing') {
				if (msg.from === 'visitor' && msg.conversationId)
					setTyping(msg.conversationId, true)
				return
			}
			if (msg.type === 'sent' || msg.type === 'error') return
			if (msg.sender === 'visitor' && msg.conversationId) {
				setTyping(msg.conversationId, false)
				// звук — в рабочее время по графику (вне графика — тихо, как и push,
				// см. notifyAdminsOfVisitorMessage на бэкенде); можно выключить и
				// вручную кнопкой независимо от графика. Системное уведомление — только
				// когда вкладка неактивна, иначе оператор и так видит сообщение на экране
				if (!scheduleRef.current || isWithinSchedule(scheduleRef.current)) playChime()
				if (document.hidden) {
					const conversationId = msg.conversationId
					showBrowserNotification(
						`Беседа #${conversationId}`,
						(msg.text ?? '').slice(0, NOTIFICATION_TEXT_LIMIT) || 'Новое сообщение',
						`chat-${conversationId}`,
						() => openConversation(conversationId)
					)
				}
			}
			scheduleReload()
		},
		[scheduleReload, setTyping, openConversation]
	)

	useEffect(() => {
		const ws = connectAdminWs(token, handleWsEvent, scheduleReload)
		const timers = typingTimersRef.current
		return () => {
			clearTimeout(timerRef.current)
			timers.forEach(clearTimeout)
			timers.clear()
			ws.close()
		}
	}, [token, handleWsEvent, scheduleReload])

	async function loadMore() {
		setLoadingMore(true)
		try {
			const page = await fetchConversations(token, {
				offset: countRef.current,
				filter,
				q: search
			})
			countRef.current += page.length
			setConversations(prev => [...prev, ...page])
			setHasMore(page.length === CONVERSATIONS_PAGE_SIZE)
		} catch {
			setLoadFailed(true)
		} finally {
			setLoadingMore(false)
		}
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex items-center justify-between gap-[7px] px-4 pb-2 pt-[22px] md:px-6">
				{/* переключатель темы — всегда светлая «таблетка», как в макете
				    (не инвертируется вместе с остальным UI, см. иконку внутри) */}
				<button
					type="button"
					onClick={toggleTheme}
					aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
					title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
					className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#17181c] transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 md:h-[36px] md:w-[36px]"
				>
					{theme === 'dark' ? (
						<Sun aria-hidden="true" className="h-[18px] w-[18px]" />
					) : (
						<Moon aria-hidden="true" className="h-[18px] w-[18px]" />
					)}
				</button>
				<div className="flex shrink-0 items-center gap-[7px]">
					{/* звук/аналитика/настройки/выход — одна кнопка «Ещё», как «⋮»-меню
					    в ChatWindow на телефоне (тот же приём: fixed-оверлей закрывает по клику вне) */}
					<div className="relative shrink-0">
						<button
							type="button"
							onClick={() => (moreMenuOpen ? closeMoreMenu() : setMoreMenuOpen(true))}
							aria-label="Ещё"
							aria-expanded={moreMenuOpen && !moreMenuClosing}
							title="Ещё"
							className={`relative z-50 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-700 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 md:h-[34px] md:w-[34px] dark:text-zinc-200 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-300/30 ${
								moreMenuOpen && !moreMenuClosing
									? 'bg-black/10 dark:bg-white/15'
									: 'bg-black/5 dark:bg-[#262626]'
							}`}
						>
							<MoreVertical aria-hidden="true" className="h-[18px] w-[18px]" />
						</button>
						{moreMenuOpen && (
							<>
								<div className="fixed inset-0 z-40" onClick={closeMoreMenu} />
								<div
									style={{ transformOrigin: 'top right' }}
									className={`absolute right-0 top-12 z-50 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 ${
										moreMenuClosing ? 'animate-menu-liquid-out' : 'animate-menu-liquid-in'
									}`}>
									<button
										type="button"
										onClick={() => {
											setSoundMuted(!soundMuted)
											setSoundMutedState(!soundMuted)
										}}
										className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
									>
										{soundMuted ? (
											<VolumeX aria-hidden="true" className="h-4 w-4" />
										) : (
											<Volume2 aria-hidden="true" className="h-4 w-4" />
										)}
										Звук уведомлений: {soundMuted ? 'выключен' : 'включён'}
									</button>
									<div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
									<button
										type="button"
										onClick={() => {
											closeMoreMenu()
											onOpenAnalytics()
										}}
										className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
									>
										<BarChart3 aria-hidden="true" className="h-4 w-4" />
										Аналитика
									</button>
									<button
										type="button"
										onClick={() => {
											closeMoreMenu()
											onOpenSettings()
										}}
										className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
									>
										<Settings aria-hidden="true" className="h-4 w-4" />
										Настройки
									</button>
									<div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />
									<button
										type="button"
										onClick={onLogout}
										className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
									>
										<LogOut aria-hidden="true" className="h-4 w-4" />
										Выйти
									</button>
								</div>
							</>
						)}
					</div>
					{/* свернуть sidebar в компактный круглый элемент — только ПК */}
					<button
						type="button"
						onClick={onCollapseSidebar}
						aria-label="Скрыть список бесед"
						title="Скрыть список бесед"
						className="hidden h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/5 text-zinc-700 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 md:flex dark:bg-[#262626] dark:text-zinc-200 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-300/30"
					>
						<PanelLeftClose aria-hidden="true" className="h-[18px] w-[18px]" />
					</button>
				</div>
			</header>

			<div className="px-4 pb-3 md:px-6">
				<div role="tablist" aria-label="Режим поиска" className="mb-2 inline-flex gap-0.5">
					{(['conversations', 'products'] as const).map(mode => (
						<button
							key={mode}
							type="button"
							role="tab"
							aria-selected={searchMode === mode}
							onClick={() => setSearchMode(mode)}
							className={`h-7 cursor-pointer rounded-lg border-0 px-3 text-xs font-medium ${
								searchMode === mode
									? 'bg-black/80 text-white dark:bg-white dark:text-black'
									: 'bg-transparent text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10'
							}`}
						>
							{mode === 'conversations' ? 'Беседы' : 'Товары'}
						</button>
					))}
				</div>
				{searchMode === 'products' ? (
					<ProductSearch token={token} />
				) : (
					// лёгкий «пружинный» отклик на фокус — в том же пластичном духе, что
					// и liquid-glass морф меню «Ещё»/сворачивания sidebar, но мягче:
					// тут не форма, а просто масштаб, иначе поле ввода будет дёргаться
					<div className="relative origin-center transition-transform duration-200 ease-out focus-within:scale-[1.015]">
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
						/>
						<input
							type="text"
							value={searchInput}
							onChange={e => handleSearchInput(e.target.value)}
							placeholder="Поиск по перепискам…"
							aria-label="Поиск по беседам"
							className="h-10 w-full rounded-full border-0 bg-black/5 pl-9 pr-9 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:ring-2 focus:ring-zinc-900/15 dark:bg-white/10 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:ring-zinc-300/20"
						/>
						{searchInput && (
							<button
								type="button"
								onClick={clearSearch}
								aria-label="Очистить поиск"
								className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-zinc-400 hover:bg-black/10 hover:text-zinc-700 dark:hover:bg-white/10 dark:hover:text-zinc-200"
							>
								<X aria-hidden="true" className="h-4 w-4" />
							</button>
						)}
					</div>
				)}
			</div>

			<ScrollableRow ariaLabel="Фильтр бесед">
				{FILTERS.map(f => {
					const n = countFor(f.id, counts)
					const active = filter === f.id
					return (
						<button
							key={f.id}
							type="button"
							onClick={() => changeFilter(f.id)}
							aria-pressed={active}
							className={`flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-[10px] text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 dark:focus-visible:ring-zinc-300/30 ${
								active
									? 'bg-black text-white dark:bg-white dark:text-black'
									: 'bg-black/5 text-zinc-800 hover:bg-black/10 dark:bg-white/[0.13] dark:text-white dark:hover:bg-white/20'
							}`}
						>
							{f.label}
							{n !== null && (
								<span
									className={
										active
											? 'text-white/70 dark:text-black/60'
											: f.id === 'unread' && n > 0
												? 'text-red-600 dark:text-red-400'
												: 'text-zinc-500 dark:text-white/70'
									}
								>
									{n}
								</span>
							)}
						</button>
					)
				})}
			</ScrollableRow>

			{operators.length > 0 && (
				<ScrollableRow ariaLabel="Беседы оператора">
					{operators.map(o => {
						const id: ConversationFilter = `op:${o.id}`
						const active = filter === id
						// до "@" — короче, чем весь email, но узнаваемо
						const label = o.email.split('@')[0]
						return (
							<button
								key={o.id}
								type="button"
								onClick={() => changeFilter(id)}
								aria-pressed={active}
								title={o.email}
								className={`flex h-[30px] shrink-0 cursor-pointer items-center gap-[5px] rounded-full pl-[7px] pr-[9px] text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 dark:focus-visible:ring-zinc-300/30 ${
									active
										? 'bg-black/[0.08] text-zinc-900 dark:bg-white/[0.14] dark:text-white'
										: 'bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/[0.13] dark:text-white dark:hover:bg-white/20'
								}`}
							>
								<span
									className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[9px] ${
										active
											? 'bg-black/10 dark:bg-white/[0.17]'
											: 'bg-black/10 dark:bg-white/[0.17]'
									}`}
								>
									{label.slice(0, 1).toUpperCase()}
								</span>
								{label}
							</button>
						)
					})}
				</ScrollableRow>
			)}

			<div className="min-h-0 flex-1 overflow-y-auto border-t border-black/[0.08] dark:border-white/[0.16]">
				{loadFailed && (
					<div
						role="alert"
						className="m-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
					>
						<CircleAlert
							aria-hidden="true"
							className="mt-0.5 h-4 w-4 shrink-0"
						/>
						<span>
							Не удалось загрузить беседы. Проверьте, что API запущен и схема БД
							применена (bunx drizzle-kit push).
						</span>
					</div>
				)}

				{!loading && !loadFailed && conversations.length === 0 && (
					<div className="flex flex-col items-center gap-3 px-6 py-16 text-center text-zinc-500 dark:text-zinc-400">
						<MessageSquare aria-hidden="true" className="h-10 w-10" />
						<p className="text-base">{search ? 'Ничего не найдено' : 'Нет бесед'}</p>
					</div>
				)}

				<ul className="m-0 list-none p-2">
					{conversations.map(c => {
						const selected = c.id === selectedId
						const unread = selected ? 0 : c.unreadCount
						return (
							<li key={c.id} className="group relative">
				<button
									type="button"
									onClick={() => onSelect(c)}
									aria-current={selected ? 'true' : undefined}
									className={`flex w-full cursor-pointer items-center gap-[10px] rounded-[16px] px-[10px] py-[8px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 dark:focus-visible:ring-zinc-300/30 ${
										deleteEnabled ? 'pr-11' : ''
									} ${
										selected
											? 'bg-black/[0.06] dark:bg-[#1f1f1f]'
											: 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
									}`}
								>
									<span
										title={c.assigneeEmail ? `Назначена: ${c.assigneeEmail}` : undefined}
										className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-black/[0.08] text-[11px] font-normal text-zinc-900 dark:bg-white/[0.14] dark:text-white"
									>
										{c.assigneeEmail ? initials(c.assigneeEmail) : channelInitials(c.channel)}
									</span>
									<span className="min-w-0 flex-1">
										<span className="flex items-baseline justify-between gap-2">
											<span
												className={`flex min-w-0 items-center gap-1.5 text-sm ${
													unread ? 'font-medium' : 'font-normal'
												} text-zinc-900 dark:text-white`}
											>
												<span className="truncate">Беседа #{c.id}</span>
												{c.channel === 'telegram' && (
													<Send
														aria-label="Telegram"
														className="h-3.5 w-3.5 shrink-0 text-sky-500"
													/>
												)}
												{c.channel === 'instagram' && (
													<InstagramIcon
														aria-label="Instagram"
														className="h-3.5 w-3.5 shrink-0 text-pink-500"
													/>
												)}
												{c.status === 'closed' && (
													<Lock
														aria-label="Закрыта"
														className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-white/50"
													/>
												)}
												{c.aiHandedOff && c.status === 'open' && !c.assigneeId && (
													<span
														title="ИИ передал эту беседу оператору — нужно вмешаться"
														className="flex shrink-0 items-center gap-0.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-400"
													>
														<Bot aria-hidden="true" className="h-3 w-3" />
														ИИ
													</span>
												)}
											</span>
											{c.lastMessageAt && (
												<span className="shrink-0 text-[11px] text-zinc-500 dark:text-white/70">
													{formatListTime(c.lastMessageAt)}
												</span>
											)}
										</span>
										<span className="mt-0.5 flex items-center justify-between gap-2">
											<span
												className={`truncate text-xs ${
													typingIds.has(c.id)
														? 'text-emerald-600 dark:text-emerald-400'
														: unread
															? 'text-zinc-900 dark:text-white'
															: 'text-zinc-500 dark:text-white/70'
												}`}
											>
												{typingIds.has(c.id)
													? 'печатает…'
													: c.lastMessageText || c.lastMessageHasAttachment
														? `${
																c.lastMessageSender === 'admin'
																	? 'Вы: '
																	: c.lastMessageSender === 'bot'
																		? 'Бот: '
																		: ''
															}${c.lastMessageText || '📷 Изображение'}`
														: 'Нет сообщений'}
											</span>
											{unread > 0 && (
												<span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">
													{unread}
												</span>
											)}
										</span>
									</span>
								</button>
								{deleteEnabled && (
									<button
										type="button"
										onClick={e => {
											e.stopPropagation()
											handleDelete(c.id)
										}}
										disabled={deletingId === c.id}
										aria-label={`Удалить беседу #${c.id}`}
										title="Удалить беседу"
										className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-zinc-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 disabled:cursor-not-allowed disabled:opacity-60 group-hover:opacity-100 dark:hover:bg-red-500/10 dark:hover:text-red-400"
									>
										<Trash2 aria-hidden="true" className="h-4 w-4" />
									</button>
								)}
							</li>
						)
					})}
				</ul>

				{hasMore && (
					<div className="px-4 pb-4 text-center">
						<button
							type="button"
							onClick={loadMore}
							disabled={loadingMore}
							className="h-10 cursor-pointer rounded-lg border border-zinc-300 bg-transparent px-4 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
						>
							{loadingMore ? 'Загрузка…' : 'Загрузить ещё'}
						</button>
					</div>
				)}
			</div>
		</div>
	)
}
