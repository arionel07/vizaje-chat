import { ChevronRight, MessageSquareText } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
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
import { useLiquidMenu } from './theme/useLiquidMenu'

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
	// сайдбар — тот же liquid-морф, что и у меню: триггером служит круглая кнопка
	// «развернуть» в левом верхнем углу, панель вытягивается из неё и втягивается
	// обратно. expand: false — триггер лежит внутри панели, а сама панель остаётся
	// в потоке как есть (без растягивания и абсолютного позиционирования)
	const sidebarOpen = !sidebarCollapsed
	const sidebar = useLiquidMenu(sidebarOpen, { expand: false, content: 'fade' })
	function toggleSidebar() {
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
			    круглая кнопка всегда absolute поверх угла панели, а не flex-соседом.
			    md:min-w-11 — место под неё, когда панель свёрнута. Панель на телефоне
			    показывается всегда (md:hidden только на ПК, когда она свёрнута) */}
			<div
				ref={sidebar.rootRef}
				className={`relative h-full shrink-0 md:flex md:w-auto md:min-w-11 ${showMain ? 'hidden' : 'flex w-full'}`}
			>
				<aside
					ref={sidebar.panelRef}
					className={`${sidebarPanelClass} ${showMain ? 'hidden' : 'flex'} h-full w-full md:w-[360px] ${
						sidebar.mounted ? 'md:flex' : 'md:hidden'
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
				{/* пока панель развёрнута — кнопка прозрачна и не ловит клики (панель
				    лежит поверх её места); на закрытии плавно проявляется, пока панель
				    втягивается в неё. absolute на всех ширинах: контроллер не должен
				    видеть position: static и переопределять его инлайн */}
				<button
					ref={sidebar.triggerRef}
					type="button"
					onClick={toggleSidebar}
					tabIndex={sidebarOpen ? -1 : 0}
					aria-hidden={sidebarOpen}
					aria-label="Показать список бесед"
					title="Показать список бесед"
					className={`absolute left-0 top-0 hidden h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-zinc-700 shadow-sm transition-[background-color,opacity] hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 md:flex dark:bg-[#262626] dark:text-zinc-200 dark:hover:bg-[#2e2e2e] dark:focus-visible:ring-zinc-300/30 ${
						sidebarOpen ? 'pointer-events-none opacity-0 duration-150' : 'opacity-100 duration-300'
					}`}
				>
					<ChevronRight aria-hidden="true" className="h-5 w-5" />
				</button>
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
