// тот же приём, что и appendLinkedText в виджете (vizaje-chat-widget/widget.js) —
// находим http(s)://... и www..., остальной текст рисуем как есть
const URL_RE = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi
const URL_TRAILING_PUNCT_RE = /[).,!?;:'"»]+$/

// разбивает текст на обычные куски и ссылки (а не только возвращает первую
// ссылку) — одного сообщения со ссылкой в середине достаточно, чтобы угадать
export function LinkedText({ text }: { text: string }) {
	const parts: React.ReactNode[] = []
	let lastIndex = 0
	let key = 0

	for (const match of text.matchAll(URL_RE)) {
		const start = match.index
		if (start > lastIndex) parts.push(text.slice(lastIndex, start))

		let url = match[0]
		let trail = ''
		const trailMatch = url.match(URL_TRAILING_PUNCT_RE)
		if (trailMatch) {
			trail = trailMatch[0]
			url = url.slice(0, -trail.length)
		}
		if (url) {
			parts.push(
				<a
					key={key++}
					href={url.startsWith('www.') ? `https://${url}` : url}
					target="_blank"
					rel="noopener noreferrer"
					onClick={e => e.stopPropagation()}
					onPointerDown={e => e.stopPropagation()}
					className="underline underline-offset-2 hover:opacity-80"
				>
					{url}
				</a>
			)
		}
		if (trail) parts.push(trail)
		lastIndex = start + match[0].length
	}
	if (lastIndex < text.length) parts.push(text.slice(lastIndex))

	return <>{parts}</>
}
