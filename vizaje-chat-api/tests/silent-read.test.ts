import { beforeAll, describe, expect, test } from 'bun:test'
import { addMessage } from '../src/chat/service'
import { api, connectWs, makeAdmin, makeVisitor, resetDb, sleep } from './helpers'

// «тихий» оператор — email из SILENT_READ_EMAILS (tests/setup.ts): открывает
// беседы на проверку, не создавая у консультантов впечатления, что их уже взяли
let consultant: string
let silent: string

beforeAll(async () => {
	await resetDb()
	consultant = (await makeAdmin('consultant@test.io')).token
	silent = (await makeAdmin('silent@test.io')).token
})

const markRead = (token: string, conversationId: number) =>
	api(`/admin/conversations/${conversationId}/read`, { method: 'POST', token })

const unreadFor = async (token: string, conversationId: number) => {
	const rows = (await api('/admin/conversations?limit=100', { token })).body as any[]
	return rows.find(row => row.id === conversationId)?.unreadCount
}

describe('«тихий» просмотр беседы (SILENT_READ_EMAILS)', () => {
	test('тихий оператор не снимает непрочитанное — ни у консультантов, ни у себя — и не шлёт событие read', async () => {
		const v = await makeVisitor()
		await addMessage(v.conversationId, 'visitor', 'жалоба')
		const watcher = await connectWs(consultant)

		const res = await markRead(silent, v.conversationId)
		expect(res.status).toBe(200)
		await sleep(200)

		expect(watcher.messages.some(m => m.type === 'read')).toBe(false)
		expect(await unreadFor(consultant, v.conversationId)).toBe(1)
		expect(await unreadFor(silent, v.conversationId)).toBe(1)
		watcher.close()
	})

	test('посетитель не видит «Прочитано» после просмотра тихим оператором', async () => {
		const v = await makeVisitor()
		await addMessage(v.conversationId, 'visitor', 'вопрос')
		const visitor = await connectWs(v.token)

		await markRead(silent, v.conversationId)
		await sleep(200)

		expect(visitor.messages.some(m => m.type === 'read')).toBe(false)
		visitor.close()
	})

	test('обычный оператор по-прежнему отмечает прочитанным, и об этом узнают остальные', async () => {
		const v = await makeVisitor()
		await addMessage(v.conversationId, 'visitor', 'вопрос')
		const watcher = await connectWs(silent)

		await markRead(consultant, v.conversationId)
		const event = await watcher.waitFor(m => m.type === 'read')

		expect(event).toMatchObject({ by: 'admin', conversationId: v.conversationId })
		expect(await unreadFor(consultant, v.conversationId)).toBe(0)
		watcher.close()
	})

	test('после тихого просмотра консультант может открыть беседу как обычно — непрочитанное снимается', async () => {
		const v = await makeVisitor()
		await addMessage(v.conversationId, 'visitor', 'жалоба')

		await markRead(silent, v.conversationId)
		expect(await unreadFor(consultant, v.conversationId)).toBe(1)

		await markRead(consultant, v.conversationId)
		expect(await unreadFor(consultant, v.conversationId)).toBe(0)
	})
})
