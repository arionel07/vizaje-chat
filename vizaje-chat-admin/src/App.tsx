import { ChevronRight, MessageSquareText } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { LoginForm } from './auth/LoginForm'
import { ChatWindow } from './chat/ChatWindow'
import { ConversationList } from './conversations/ConversationList'
import {
	fetchCannedResponses,
	fetchMe,
	fetchOperators,
	type CannedResponse,
	type Conversation,
	type Operator
} from './lib/api'
import { SettingsPanel } from './settings/SettingsPanel'

// recharts тяжёлый — не тянем его в общий бандл тем, кто аналитику не открывает
const AnalyticsPage = lazy(() =>
	import('./analytics/AnalyticsPage').then(m => ({ default: m.AnalyticsPage }))
)

type Screen = 'chat' | 'settings' | 'analytics'

// sidebar — полупрозрачная карточка (градиент фона продолжается под ней, см.
// index.css), поверх списка бесед; на телефоне занимает весь экран без скругления
const sidebarPanelClass =
	'min-w-0 flex-col overflow-hidden bg-[rgba(250,250,250,0.92)] dark:bg-[rgba(14,14,14,0.92)] md:rounded-[24px]'
// чат — без собственного фона/рамки: градиент страницы виден прямо под сообщениями,
// как в макете (ui-panel — класс-маркер для совместимости, сейчас ничего не переопределяет)
const chatPanelClass = 'ui-panel min-w-0 flex-col overflow-hidden'

function App() {
	const [token, setToken] = useState(localStorage.getItem('admin_token'))
	const [selected, setSelected] = useState<Conversation | null>(null)
	const [refreshKey, setRefreshKey] = useState(0)
	const [operators, setOperators] = useState<Operator[]>([])
	const [cannedResponses, setCannedResponses] = useState<CannedResponse[]>([])
	const [screen, setScreen] = useState<Screen>('chat')
	// свой id — чтобы в чате понимать, какая из реакций на сообщении своя
	const [meId, setMeId] = useState<number | null>(null)
	// список бесед можно свернуть на ПК (больше места под чат); на телефоне
	// не используется — там список и так отдельный экран, своя логика showMain
	const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
		try {
			return localStorage.getItem('admin_sidebar_collapsed') === '1'
		} catch {
			return false
		}
	})
	// sidebarTransitioning — тот же приём «liquid glass», что и у меню «Ещё»:
	// на время анимации (см. animate-menu-liquid-in/out) рендерим одновременно
	// и панель, и круглую кнопку, чтобы одна доигрывала переход «в», другая — «из»
	const [sidebarTransitioning, setSidebarTransitioning] = useState(false)
	const sidebarTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	useEffect(() => () => clearTimeout(sidebarTransitionTimerRef.current), [])
	function toggleSidebar() {
		setSidebarTransitioning(true)
		clearTimeout(sidebarTransitionTimerRef.current)
		sidebarTransitionTimerRef.current = setTimeout(() => setSidebarTransitioning(false), 180)
		setSidebarCollapsed(prev => {
			const next = !prev
			try {
				localStorage.setItem('admin_sidebar_collapsed', next ? '1' : '0')
			} catch {}
			return next
		})
	}

	// список для дропдауна «Назначить» в чате; меняется редко — грузим один раз на сессию
	useEffect(() => {
		if (!token) return
		fetchOperators(token).then(setOperators).catch(() => {})
	}, [token])

	useEffect(() => {
		if (!token) return
		fetchMe(token)
			.then(me => setMeId(me.id))
			.catch(() => {})
	}, [token])

	// список для панели шаблонов в чате; перезагружаем и после правок в настройках
	const loadCannedResponses = useCallback(() => {
		if (!token) return
		fetchCannedResponses(token).then(setCannedResponses).catch(() => {})
	}, [token])
	useEffect(loadCannedResponses, [loadCannedResponses])

	function logout() {
		localStorage.removeItem('admin_token')
		setSelected(null)
		setToken(null)
	}

	const refreshList = useCallback(() => setRefreshKey(k => k + 1), [])

	// свежие данные выбранной беседы из списка (статус, превью)
	const syncSelected = useCallback(
		(fresh: Conversation) =>
			setSelected(prev => (prev && prev.id === fresh.id ? fresh : prev)),
		[]
	)

	if (!token) {
		return <LoginForm onSuccess={setToken} />
	}

	const showMain = screen !== 'chat' || !!selected

	// Телефон: один экран — список или чат/настройки/аналитика. От md: две колонки.
	// На ПК свёрнутый sidebar не просто прячется — рядом остаётся компактный
	// круглый элемент (кнопка «развернуть»), как в макете
	return (
		<div className="flex h-dvh md:gap-4 md:p-6">
			{/* relative-обёртка держит панель и кнопку в одной точке привязки (top left):
			    во время перехода круглая кнопка позиционируется absolute поверх места
			    панели, а не следующим flex-соседом — иначе в момент размонтирования
			    панели кнопка «прыгала» бы с её правого края на левый */}
			<div
				className={`relative shrink-0 md:flex md:w-auto md:self-start ${showMain ? 'hidden' : 'flex w-full'}`}
			>
				{(!sidebarCollapsed || sidebarTransitioning) && (
					<aside
						style={{ transformOrigin: 'top left' }}
						className={`${sidebarPanelClass} ${showMain ? 'hidden' : 'flex'} w-full md:flex md:w-[360px] ${
							sidebarTransitioning
								? sidebarCollapsed
									? 'md:animate-menu-liquid-out'
									: 'md:animate-menu-liquid-in'
								: ''
						}`}
					>
						<ConversationList
							token={token}
							onSelect={c => {
								setScreen('chat')
								setSelected(c)
							}}
							onSync={syncSelected}
							selectedId={selected?.id ?? null}
							refreshKey={refreshKey}
							onLogout={logout}
							onOpenSettings={() => {
								setSelected(null)
								setScreen('settings')
							}}
							onOpenAnalytics={() => {
								setSelected(null)
								setScreen('analytics')
							}}
							operators={operators}
							onCollapseSidebar={toggleSidebar}
						/>
					</aside>
				)}
				{(sidebarCollapsed || sidebarTransitioning) && (
					<button
						type="button"
						onClick={toggleSidebar}
						aria-label="Показать список бесед"
						title="Показать список бесед"
						className={`hidden h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 md:flex dark:bg-[#262626] dark:text-zinc-200 dark:hover:bg-[#2e2e2e] dark:focus-visible:ring-zinc-300/30 ${
							sidebarTransitioning
								? `md:absolute md:left-0 md:top-0 ${sidebarCollapsed ? 'md:animate-menu-liquid-in' : 'md:animate-menu-liquid-out'}`
								: ''
						}`}
					>
						<ChevronRight aria-hidden="true" className="h-5 w-5" />
					</button>
				)}
			</div>
			<main className={`${chatPanelClass} ${showMain ? 'flex' : 'hidden md:flex'} flex-1`}>
				{screen === 'settings' ? (
					<SettingsPanel
						token={token}
						onBack={() => setScreen('chat')}
						onCannedResponsesChange={loadCannedResponses}
					/>
				) : screen === 'analytics' ? (
					<Suspense
						fallback={
							<p className="p-4 text-sm text-zinc-500 dark:text-zinc-400">Загрузка…</p>
						}
					>
						<AnalyticsPage token={token} onBack={() => setScreen('chat')} />
					</Suspense>
				) : selected ? (
					<ChatWindow
						key={selected.id}
						token={token}
						conversation={selected}
						meId={meId}
						operators={operators}
						cannedResponses={cannedResponses}
						onBack={() => setSelected(null)}
						onActivity={refreshList}
						onStatusChange={status =>
							setSelected(prev => (prev ? { ...prev, status } : prev))
						}
						onAssigneeChange={(assigneeId, assigneeEmail) =>
							setSelected(prev => (prev ? { ...prev, assigneeId, assigneeEmail } : prev))
						}
						onDelete={() => {
							setSelected(null)
							refreshList()
						}}
					/>
				) : (
					<div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-zinc-500 dark:text-zinc-400">
						<span className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800">
							<MessageSquareText aria-hidden="true" className="h-8 w-8" />
						</span>
						<p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
							Выберите беседу
						</p>
						<p className="max-w-xs text-sm">
							Сообщения посетителей сайта появятся здесь
						</p>
					</div>
				)}
			</main>
		</div>
	)
}

export default App
