// Содержимое меню бота — просто редактируемые объекты, без логики.
// Добавить/поменять вопрос — поменять строку здесь, код трогать не нужно.

export type Lang = 'ru' | 'ro'
export type CategoryId = 'retail' | 'app' | 'site' | 'other'

export const GREETING =
	'Здравствуйте! 👋 Я бот поддержки Vizaje-Nica.\nВыберите язык:'

export const SITE_URL = 'https://vizaje-nica.com'

// Первое сообщение Telegram-бота после /start. Язык ещё не выбран — поэтому
// на румынском (основной язык аудитории) + выбор языка на обоих. Если выбрали
// русский, тот же текст приходит по-русски (см. showCategories в telegram/flow.ts)
export const WELCOME: Record<Lang, string> = {
	ro: `Bună! 👋 Bine ați venit la Vizaje-Nica.\n\nÎntrebați-ne despre comenzi, livrare sau produse — un operator vă răspunde chiar aici, în acest chat.\n\n🌐 Site-ul nostru: ${SITE_URL}`,
	ru: `Здравствуйте! 👋 Добро пожаловать в Vizaje-Nica.\n\nСпросите нас о заказах, доставке или товарах — оператор ответит прямо здесь, в этом чате.\n\n🌐 Наш сайт: ${SITE_URL}`
}
export const LANGUAGE_PROMPT = 'Alegeți limba · Выберите язык'

// подписи кнопок — с иконками; для оператора (системное сообщение «Тема: …»,
// карточка обращения) — отдельные названия без иконок, см. CATEGORY_NAME_RU
export const CATEGORY_LABELS: Record<CategoryId, Record<Lang, string>> = {
	retail: { ru: '🏬 Розница', ro: '🏬 Cu amănuntul' },
	app: { ru: '📱 Приложение', ro: '📱 Aplicație' },
	site: { ru: '🌐 Сайт', ro: '🌐 Site' },
	other: { ru: '💬 Другое', ro: '💬 Altele' }
}
// тема для оператора — всегда по-русски (на языке оператора, а не посетителя)
export const CATEGORY_NAME_RU: Record<CategoryId, string> = {
	retail: 'Розница',
	app: 'Приложение',
	site: 'Сайт',
	other: 'Другое'
}

export const TOPIC_PROMPT: Record<Lang, string> = {
	ru: 'С чем вам помочь? Выберите тему 👇',
	ro: 'Cu ce vă putem ajuta? Alegeți subiectul 👇'
}

export const BACK_LABEL: Record<Lang, string> = { ru: '⬅️ Назад', ro: '⬅️ Înapoi' }

// только для темы «Сайт» (заказы) — кнопка вместо «напишите „нет“», если номера нет
export const ORDER_PROMPT: Record<Lang, string> = {
	ru: '🛒 Если вопрос по заказу, подскажите, пожалуйста, его номер — так мы найдём всё быстрее 🙏',
	ro: '🛒 Dacă întrebarea este despre o comandă, spuneți-ne, vă rog, numărul ei — așa găsim totul mai repede 🙏'
}
export const NO_ORDER_LABEL: Record<Lang, string> = {
	ru: '🙅 Нет номера',
	ro: '🙅 Nu am numărul'
}

// после выбора любой категории — сразу просим описать вопрос своими словами,
// без промежуточного FAQ-меню с готовыми вопросами
export const ASK_TEXT_PROMPT: Record<Lang, string> = {
	ru: 'Расскажите, пожалуйста, с чем вам помочь 💬\nМожно несколькими словами или с фото 📸 — мы всё посмотрим и ответим прямо здесь.',
	ro: 'Spuneți-ne, vă rog, cu ce vă putem ajuta 💬\nPuteți scrie câteva cuvinte sau trimite o poză 📸 — ne uităm cu atenție și vă răspundem chiar aici.'
}
// полное подтверждение — один раз за обращение (первое сообщение), дальше
// короткое THANKS_ADDED, чтобы бот не повторял длинное «спасибо» на каждое сообщение
export const THANKS_FORWARDED: Record<Lang, string> = {
	ru: '✅ Спасибо, мы всё получили! Передали ваше обращение оператору — он ответит прямо здесь, в этом чате 💛',
	ro: '✅ Mulțumim, am primit tot! Am transmis solicitarea operatorului — vă răspunde chiar aici, în acest chat 💛'
}
export const THANKS_ADDED: Record<Lang, string> = {
	ru: '👌 Добавили к вашему обращению',
	ro: '👌 Am adăugat la solicitarea dvs.'
}

// отправляется вместо THANKS_FORWARDED, если сообщение пришло вне рабочего
// графика (см. settings/service.ts) — тот же смысл, что в offline-баннере
// виджета (widget.js), только как разовое сообщение в чат
export function offlineReplyText(lang: Lang, scheduleSummary: string): string {
	// пустая строка — график выключен целиком (ни одного рабочего дня),
	// тогда не упоминаем часы вообще, как и offline-баннер виджета в этом случае
	if (!scheduleSummary) {
		return lang === 'ro'
			? '🌙 Mulțumim că ne-ați scris! Acum suntem offline, dar solicitarea a ajuns la noi — vă răspundem imediat ce revenim 💛'
			: '🌙 Спасибо, что написали! Сейчас мы не в сети, но обращение уже у нас — ответим, как только вернёмся 💛'
	}
	return lang === 'ro'
		? `🌙 Mulțumim că ne-ați scris! Acum suntem offline, dar solicitarea a ajuns la noi — vă răspundem în program: ${scheduleSummary} 💛`
		: `🌙 Спасибо, что написали! Сейчас мы не в сети, но обращение уже у нас — ответим в рабочее время: ${scheduleSummary} 💛`
}

const LANG_NAME: Record<Lang, string> = { ru: 'Русский', ro: 'Română' }

// карточка обращения для оператора — системное сообщение прямо перед первым
// сообщением клиента (всегда по-русски). Само сообщение клиента остаётся
// отдельным: от него зависят «непрочитано» и «ждёт ответа»
export function ticketCard(categoryId: CategoryId, lang: Lang, orderNumber?: string): string {
	return [
		'🎫 Новое обращение',
		`📂 Тема: ${CATEGORY_NAME_RU[categoryId]}`,
		...(orderNumber ? [`🛒 Заказ: ${orderNumber}`] : []),
		`🌍 Язык клиента: ${LANG_NAME[lang]}`
	].join('\n')
}
