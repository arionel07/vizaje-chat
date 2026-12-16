import { addMessage, type Attachment } from '../chat/service'
import { publishMessage } from '../chat/events'
import { allowVisitorMessage, allowVisitorUpload } from '../chat/rate-limit'
import { isAllowedMimeType, saveUpload } from '../uploads/service'
import {
	ASK_TEXT_PROMPT,
	BACK_LABEL,
	CATEGORY_LABELS,
	LANGUAGE_PROMPT,
	NO_ORDER_LABEL,
	ORDER_PROMPT,
	THANKS_ADDED,
	THANKS_FORWARDED,
	TOPIC_PROMPT,
	WELCOME,
	offlineReplyText,
	ticketCard,
	type CategoryId,
	type Lang
} from '../channels/menu'
import { getSchedule, isOnlineAt, summarizeSchedule } from '../settings/service'
import {
	type Button,
	answerTelegramCallback,
	clearTelegramKeyboard,
	downloadTelegramFile,
	getOrCreateConversationForChat,
	sendTelegramButtons,
	sendTelegramMessage,
	sessionIdForChat
} from './service'
import { getChatState, setChatState } from '../channels/state'
import { notifyAdminsOfVisitorMessage } from '../push-tokens/notify'

const CATEGORY_IDS: CategoryId[] = ['retail', 'app', 'site', 'other']
// темы, по которым сначала спрашиваем номер заказа
const ORDER_TOPICS: CategoryId[] = ['site']

// только сам номер (#10452, №10452, 10452) — любой другой текст на этом шаге
// считаем уже написанным вопросом, а не «неверным номером»
const ORDER_NUMBER_RE = /^[#№]?\s*(\d{3,12})$/
function parseOrderNumber(text: string) {
	return text.trim().match(ORDER_NUMBER_RE)?.[1]
}

// Telegram сжимает фото всегда в JPEG и не даёт mime в объекте photo —
// угадываем по расширению в file_path, который возвращает getFile
const EXTENSION_MIME: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	avif: 'image/avif'
}
function guessMimeFromPath(path: string) {
	const ext = path.split('.').pop()?.toLowerCase()
	return ext ? EXTENSION_MIME[ext] : undefined
}

const UPLOAD_FAILED_TEXT: Record<Lang, string> = {
	ru: 'Не удалось загрузить изображение. Попробуйте ещё раз.',
	ro: 'Nu s-a putut încărca imaginea. Încercați din nou.'
}
const UNSUPPORTED_TYPE_TEXT: Record<Lang, string> = {
	ru: 'Поддерживаются только картинки: JPEG, PNG, WEBP, AVIF.',
	ro: 'Sunt acceptate doar imagini: JPEG, PNG, WEBP, AVIF.'
}

const withBack = (lang: Lang, rows: Button[][]): Button[][] => [
	...rows,
	[{ text: BACK_LABEL[lang], data: 'back' }]
]

// Telegram сам шлёт /start при нажатии «Start» под описанием бота — отдельная
// кнопка «Start» здесь была бы просьбой нажать то, что человек уже нажал
async function showStart(chatId: string) {
	setChatState(sessionIdForChat(chatId), { step: 'lang' })
	await sendTelegramButtons(chatId, `${WELCOME.ro}\n\n${LANGUAGE_PROMPT}`, [
		[
			{ text: '🇷🇴 Română', data: 'lang:ro' },
			{ text: '🇷🇺 Русский', data: 'lang:ru' }
		]
	])
}

// withWelcome — приветствие первого экрана было на румынском; тем, кто выбрал
// русский, дублируем его по-русски прямо над выбором темы (одним сообщением)
async function showCategories(chatId: string, lang: Lang, withWelcome = false) {
	setChatState(sessionIdForChat(chatId), { step: 'category', lang })
	const rows: Button[][] = CATEGORY_IDS.map(id => [
		{ text: CATEGORY_LABELS[id][lang], data: `cat:${id}` }
	])
	const prompt = TOPIC_PROMPT[lang]
	await sendTelegramButtons(
		chatId,
		withWelcome ? `${WELCOME[lang]}\n\n${prompt}` : prompt,
		withBack(lang, rows)
	)
}

async function promptOrder(chatId: string, lang: Lang, categoryId: CategoryId) {
	setChatState(sessionIdForChat(chatId), { step: 'order', lang, categoryId })
	await sendTelegramButtons(
		chatId,
		ORDER_PROMPT[lang],
		withBack(lang, [[{ text: NO_ORDER_LABEL[lang], data: 'noorder' }]])
	)
}

async function promptFreeText(
	chatId: string,
	lang: Lang,
	categoryId: CategoryId,
	orderNumber?: string
) {
	setChatState(sessionIdForChat(chatId), { step: 'support', lang, categoryId, orderNumber })
	await sendTelegramButtons(chatId, ASK_TEXT_PROMPT[lang], withBack(lang, []))
}

// единственное место во всём меню, где заводится беседа в нашей БД —
// до этого момента ничего в админку не попадает (навигация и FAQ — чисто
// в Telegram, через sendTelegramMessage/Buttons, без addMessage)
async function forwardToAdmin(
	chatId: string,
	text: string,
	categoryId: CategoryId | undefined,
	attachment?: Attachment | null
) {
	const conversationId = await getOrCreateConversationForChat(chatId)
	if (!allowVisitorMessage(conversationId)) return

	// отдельным системным сообщением — карточка обращения (тема, номер заказа,
	// язык клиента), чтобы оператор видел контекст сразу и не переспрашивал;
	// всегда по-русски — на языке оператора, а не посетителя. Один раз за этот
	// заход в режим поддержки (не на каждое сообщение) — но заново при каждом
	// новом прохождении меню: человек мог вернуться с другой проблемой, и тема
	// в этот раз могла смениться
	const state = getChatState(sessionIdForChat(chatId))
	if (categoryId && !state.categoryAnnounced) {
		const categoryMsg = await addMessage(
			conversationId,
			'system',
			ticketCard(categoryId, state.lang ?? 'ru', state.orderNumber)
		)
		publishMessage(conversationId, categoryMsg)
		setChatState(sessionIdForChat(chatId), { ...state, categoryAnnounced: true })
	}

	const msg = await addMessage(conversationId, 'visitor', text, undefined, attachment)
	publishMessage(conversationId, msg)
	notifyAdminsOfVisitorMessage(conversationId, text || 'Фото')
}

// полное «Спасибо, передали оператору» — один раз за заход в поддержку
// (firstInPass — тот же момент, что и карточка обращения в forwardToAdmin,
// см. выше); вне графика вместо него — часы работы. Дальше в том же заходе
// только короткое «Добавили к обращению», чтобы не повторять длинное на
// каждое сообщение подряд
async function sendForwardedReply(chatId: string, lang: Lang, firstInPass: boolean) {
	if (!firstInPass) {
		await sendTelegramMessage(chatId, THANKS_ADDED[lang])
		return
	}
	const schedule = await getSchedule()
	if (!isOnlineAt(schedule, new Date())) {
		await sendTelegramMessage(chatId, offlineReplyText(lang, summarizeSchedule(schedule)))
		return
	}
	await sendTelegramMessage(chatId, THANKS_FORWARDED[lang])
}

export async function handleTelegramText(chatId: string, text: string) {
	// /start — всегда сброс меню, даже если уже в режиме «передано оператору».
	// Раньше это не проверялось отдельно от остального текста, и набранный
	// /start в режиме support просто форвардился оператору как обычное
	// сообщение — выйти из этого режима было нечем (поймано на реальном тесте:
	// бот раз за разом отвечал «Спасибо! Передал оператору…» на любой текст,
	// включая /start, без возврата к меню)
	if (text === '/start' || text.startsWith('/start ')) {
		await showStart(chatId)
		return
	}

	let state = getChatState(sessionIdForChat(chatId))
	if (state.step === 'order') {
		const orderNumber = parseOrderNumber(text)
		if (orderNumber && state.lang && state.categoryId) {
			await promptFreeText(chatId, state.lang, state.categoryId, orderNumber)
			return
		}
		// вместо номера сразу написали вопрос — принимаем его как вопрос
		state = { ...state, step: 'support' }
		setChatState(sessionIdForChat(chatId), state)
	}
	if (state.step === 'support') {
		const firstInPass = !state.categoryAnnounced
		await forwardToAdmin(chatId, text, state.categoryId)
		await sendForwardedReply(chatId, state.lang ?? 'ru', firstInPass)
		return
	}
	// любой текст вне «живого» общения с оператором —
	// начинаем/перезапускаем меню с кнопки Start
	await showStart(chatId)
}

// фото или картинка-документ — тот же путь, что и свободный текст: доходит
// до админа, только пока посетитель в режиме «напишите вопрос» (step: 'support').
// explicitMimeType — для документов (Telegram присылает mime_type), у сжатых
// фото его нет, mime угадывается по расширению в file_path (см. выше)
export async function handleTelegramPhoto(
	chatId: string,
	fileId: string,
	caption: string | undefined,
	explicitMimeType: string | undefined
) {
	let state = getChatState(sessionIdForChat(chatId))
	if (state.step === 'order') {
		// фото вместо номера заказа — тоже сразу обращение, как и с текстом
		state = { ...state, step: 'support' }
		setChatState(sessionIdForChat(chatId), state)
	}
	if (state.step !== 'support') {
		// вне режима поддержки — как и с текстом, просто перезапускаем меню
		await showStart(chatId)
		return
	}
	const lang = state.lang ?? 'ru'

	if (!allowVisitorUpload(sessionIdForChat(chatId))) return

	const downloaded = await downloadTelegramFile(fileId)
	if (!downloaded) {
		await sendTelegramMessage(chatId, UPLOAD_FAILED_TEXT[lang])
		return
	}

	const mimeType =
		explicitMimeType && isAllowedMimeType(explicitMimeType)
			? explicitMimeType
			: guessMimeFromPath(downloaded.filePath)
	if (!mimeType || !isAllowedMimeType(mimeType)) {
		await sendTelegramMessage(chatId, UNSUPPORTED_TYPE_TEXT[lang])
		return
	}

	const filename = downloaded.filePath.split('/').pop() || 'photo.jpg'
	const file = new File([downloaded.buffer], filename, { type: mimeType })
	const result = await saveUpload(file)
	if (!result.ok) {
		await sendTelegramMessage(chatId, UPLOAD_FAILED_TEXT[lang])
		return
	}

	const firstInPass = !state.categoryAnnounced
	await forwardToAdmin(chatId, (caption ?? '').trim(), state.categoryId, {
		url: result.upload.url,
		type: result.upload.type,
		name: result.upload.name,
		size: result.upload.size
	})
	await sendForwardedReply(chatId, lang, firstInPass)
}

export async function handleTelegramCallback(
	chatId: string,
	data: string,
	callbackQueryId: string,
	messageId?: number
) {
	// иначе кнопка в клиенте Telegram продолжает «крутиться» после нажатия
	await answerTelegramCallback(callbackQueryId)
	// снимаем клавиатуру с этого же сообщения — иначе она остаётся кликабельной
	// вечно, и нажатие на уже пройденный экран «отматывает» состояние назад
	if (messageId !== undefined) await clearTelegramKeyboard(chatId, messageId)
	const state = getChatState(sessionIdForChat(chatId))

	// кнопка «▶️ Start» из сообщений, отправленных до того, как её убрали
	if (data === 'start') return showStart(chatId)

	if (data.startsWith('lang:')) {
		const lang = data.slice(5) as Lang
		return showCategories(chatId, lang, lang === 'ru')
	}

	if (data.startsWith('cat:')) {
		const categoryId = data.slice(4) as CategoryId
		const lang = state.lang ?? 'ru'
		return ORDER_TOPICS.includes(categoryId)
			? promptOrder(chatId, lang, categoryId)
			: promptFreeText(chatId, lang, categoryId)
	}

	// «Нет номера» — сразу к просьбе описать вопрос, без номера заказа
	if (data === 'noorder') {
		if (state.step === 'order' && state.lang && state.categoryId) {
			return promptFreeText(chatId, state.lang, state.categoryId)
		}
		return
	}

	if (data === 'back') {
		if ((state.step === 'support' || state.step === 'order') && state.lang) {
			return showCategories(chatId, state.lang)
		}
		return showStart(chatId)
	}
}
