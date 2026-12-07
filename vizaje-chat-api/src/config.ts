function required(name: string): string {
	const value = process.env[name]
	if (!value) {
		console.error(`Missing required env variable: ${name}`)
		process.exit(1)
	}
	return value
}

export const DATABASE_URL = required('DATABASE_URL')
export const JWT_SECRET = required('JWT_SECRET')

// Origins, которым разрешён CORS (сайты с виджетом и админка), через запятую
export const ALLOWED_ORIGINS = (
	process.env.ALLOWED_ORIGINS ??
	'http://localhost:5173,http://localhost:8080'
)
	.split(',')
	.map(o => o.trim())
	.filter(Boolean)

// true, если сервис стоит за reverse proxy, который выставляет X-Forwarded-For
export const TRUST_PROXY = process.env.TRUST_PROXY === 'true'

// порт HTTP/WS сервера
export const PORT = Number(process.env.PORT ?? 3001)

// email'ы операторов, у которых открытие беседы НЕ отмечает её прочитанной
// (adminLastReadAt общий на беседу, не per-оператор — см. markConversationRead
// в chat/service.ts) — нужно, чтобы кто-то мог проверить беседу на жалобы/
// юридические вопросы, не затерев непрочитанное для оператора, который
// ещё не ответил (иначе тот решит, что беседу уже «забрали»)
export const SILENT_READ_EMAILS = (process.env.SILENT_READ_EMAILS ?? '')
	.split(',')
	.map(e => e.trim().toLowerCase())
	.filter(Boolean)

// Telegram-бот — опциональный канал; без токена /telegram/webhook просто
// не сможет ничего отправить обратно (входящие всё равно примет и сохранит)
export const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || null
// секрет, который Telegram присылает в заголовке X-Telegram-Bot-Api-Secret-Token
// (задаётся при регистрации вебхука) — без него /telegram/webhook принимает
// запросы от кого угодно, кто узнает URL
export const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || null

// куда на диске складываются загруженные вложения (картинки из чата)
export const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads'
// максимальный размер одного файла, байт — по умолчанию 10MB
export const MAX_UPLOAD_SIZE = Number(process.env.MAX_UPLOAD_SIZE ?? 10 * 1024 * 1024)
// сколько дней хранить вложение, прежде чем удалить файл с диска (само
// сообщение в истории остаётся, просто без картинки) — см. uploads/cleanup.ts
export const ATTACHMENT_RETENTION_DAYS = Number(process.env.ATTACHMENT_RETENTION_DAYS ?? 3)

// публичный адрес этого API (https://chat.vizaje-nica.com в проде) — нужен,
// чтобы собрать абсолютную ссылку на /uploads/... для Telegram sendPhoto
// (сам Bot API скачивает картинку по URL, относительный путь ему не подходит).
// Без него ответ оператора с картинкой в Telegram-беседу дублируется без
// самой картинки, только текстом (если он есть) — см. telegram/service.ts
export const PUBLIC_API_URL = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '') || null

// Web Push — push-уведомления браузеру админки (телефон/десктоп), в отличие
// от pushTokens выше (тот — для отдельного мобильного приложения через Expo).
// Опционально: без ключей POST /admin/web-push/subscribe просто не работает,
// уведомления в браузер не шлются (WS и Expo push продолжают работать как есть).
// Сгенерировать пару: bunx web-push generate-vapid-keys
export const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || null
export const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || null
// контакт в заголовке запроса к push-серверу (требование спецификации Web Push) —
// mailto: или https-адрес сайта, не связан с конкретным оператором
export const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@vizaje-nica.com'

// Instagram (через Meta Graph API) — опциональный канал, тот же принцип, что
// у Telegram: без ключей /instagram/webhook просто ничего не отправит обратно
export const INSTAGRAM_VERIFY_TOKEN = process.env.INSTAGRAM_VERIFY_TOKEN || null
// App Secret из настроек Meta-приложения — подписывает каждый POST на вебхук
// (заголовок X-Hub-Signature-256); без него /instagram/webhook принимает
// запросы от кого угодно, кто узнает URL (в отличие от Telegram, тут нет
// отдельного секрета для вебхука — подпись считается по App Secret)
export const INSTAGRAM_APP_SECRET = process.env.INSTAGRAM_APP_SECRET || null
// Page Access Token связанной Facebook-страницы — нужен для отправки
// сообщений через Send API (без него входящие всё равно примутся и сохранятся)
export const INSTAGRAM_PAGE_ACCESS_TOKEN = process.env.INSTAGRAM_PAGE_ACCESS_TOKEN || null
// версия Graph API — Meta периодически меняет текущую; переопределяем на
// случай, если эта версия устареет раньше следующего деплоя
export const INSTAGRAM_API_VERSION = process.env.INSTAGRAM_API_VERSION || 'v21.0'

// Поиск по товарам (/admin/products/search) — тот же Meilisearch-индекс, что
// у поиска на основном сайте (легаси, отдельный проект — см. CLAUDE.md про
// изоляцию). Опционально: без переменных роут отвечает 503, остальное не
// затронуто. В проде — внутренний адрес контейнера Meilisearch в сети
// vizaje-search-proxy (http://vizaje-meilisearch:7700), не публичный
// https://search.vizaje-nica.com — см. deploy/DEPLOY.md
export const MEILISEARCH_HOST = (process.env.MEILISEARCH_HOST || '').replace(/\/$/, '') || null
// search-key (не master key) из site-meilisearch-prod.env легаси-проекта
export const MEILISEARCH_SEARCH_KEY = process.env.MEILISEARCH_SEARCH_KEY || null
export const MEILISEARCH_INDEX = process.env.MEILISEARCH_INDEX || null

// ИИ-бот (см. ai-bot/) — отвечает посетителю вместо точного триггера
// bot-responses: знает о товаре через products/service (function calling),
// сам решает, когда передать беседу оператору. Опционально: без ключа
// посетитель просто не получает автоответ, ждёт оператора как раньше
export const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || null
export const DEEPSEEK_BASE_URL = (
	process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
).replace(/\/$/, '')
export const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat'
