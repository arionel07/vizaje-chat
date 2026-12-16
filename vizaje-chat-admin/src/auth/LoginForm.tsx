import { CircleAlert, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { login, LoginError } from '../lib/api'

function errorMessage(e: unknown) {
	if (e instanceof LoginError) {
		if (e.status === 401) return 'Неверный email или пароль'
		if (e.status === 429) return 'Слишком много попыток. Попробуйте позже'
	}
	return 'Не удалось подключиться к серверу. Попробуйте ещё раз'
}

// поля — полупрозрачные «таблетки» поверх градиента (см. Figma «Login · Light/Dark»):
// тот же тёмный синевато-серый тон в обеих темах, не инвертируется
const inputClass =
	'box-border block w-full h-16 rounded-[32px] border border-solid border-[rgba(255,255,255,0.14)] bg-[rgba(95,103,124,0.66)] px-6 text-base text-[#f7f7f8] outline-none transition-colors placeholder:text-[#f7f7f8]/60 focus:border-[rgba(255,255,255,0.3)] focus:ring-2 focus:ring-white/15 dark:border-[rgba(255,255,255,0.08)] dark:bg-[rgba(32,38,61,0.68)]'

export function LoginForm({
	onSuccess
}: {
	onSuccess: (token: string) => void
}) {
	const [email, setEmail] = useState('')
	const [password, setPassword] = useState('')
	const [showPassword, setShowPassword] = useState(false)
	const [error, setError] = useState('')
	const [submitting, setSubmitting] = useState(false)

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault()
		if (submitting) return
		setError('')
		setSubmitting(true)
		try {
			const { token } = await login(email, password)
			localStorage.setItem('admin_token', token)
			onSuccess(token)
		} catch (e) {
			setError(errorMessage(e))
			setSubmitting(false)
		}
	}

	return (
		<main className="flex min-h-dvh items-center justify-center px-4 py-8 text-left">
			<div className="w-full max-w-[400px]">
				<h1 className="m-0 text-center text-[30px] font-normal text-[#111] dark:text-white">
					Добро пожаловать
				</h1>

				<form onSubmit={handleSubmit} className="mt-8 space-y-4">
					<input
						id="email"
						type="email"
						inputMode="email"
						autoComplete="email"
						required
						value={email}
						onChange={e => setEmail(e.target.value)}
						placeholder="name@vizaje-nica.com"
						aria-label="Email"
						className={inputClass}
					/>

					<div className="relative">
						<input
							id="password"
							type={showPassword ? 'text' : 'password'}
							autoComplete="current-password"
							required
							value={password}
							onChange={e => setPassword(e.target.value)}
							placeholder="Введите пароль"
							aria-label="Пароль"
							className={`${inputClass} pr-14`}
						/>
						<button
							type="button"
							onClick={() => setShowPassword(v => !v)}
							aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
							aria-pressed={showPassword}
							className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[#f7f7f8]/70 hover:text-[#f7f7f8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
						>
							{showPassword ? (
								<EyeOff aria-hidden="true" className="h-5 w-5" />
							) : (
								<Eye aria-hidden="true" className="h-5 w-5" />
							)}
						</button>
					</div>

					{error && (
						<div
							role="alert"
							className="flex items-start gap-2 rounded-lg border border-solid border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
						>
							<CircleAlert
								aria-hidden="true"
								className="mt-0.5 h-4 w-4 shrink-0"
							/>
							<span>{error}</span>
						</div>
					)}

					<button
						type="submit"
						disabled={submitting}
						className="flex h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-[32px] border-0 bg-white text-lg font-medium text-[#111] transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
					>
						{submitting && (
							<Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
						)}
						{submitting ? 'Входим…' : 'Войти'}
					</button>
				</form>
			</div>
		</main>
	)
}
