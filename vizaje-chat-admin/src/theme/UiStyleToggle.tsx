import { Sparkles } from 'lucide-react'
import { useUiStyle } from './useUiStyle'

// Переключатель прототипа «dusk»-стиля (см. useUiStyle.ts) — временная кнопка
// для тестирования, рядом с ThemeToggle/SoundToggle в шапке списка бесед
export function UiStyleToggle({ className = '' }: { className?: string }) {
	const { style, toggle } = useUiStyle()
	const isDusk = style === 'dusk'

	return (
		<button
			type="button"
			onClick={toggle}
			aria-pressed={isDusk}
			aria-label={isDusk ? 'Вернуть классический вид админки' : 'Включить новый вид админки (прототип)'}
			title={isDusk ? 'Классический вид' : 'Новый вид (прототип)'}
			className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/30 dark:focus-visible:ring-zinc-300/30 ${
				isDusk
					? 'text-violet-600 hover:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-400/10'
					: 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
			} ${className}`}
		>
			<Sparkles aria-hidden="true" className="h-5 w-5" />
		</button>
	)
}
