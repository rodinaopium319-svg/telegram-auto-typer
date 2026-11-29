// حساب تيليجرام الشخصي (جلسة مستخدم عبر MTProto بمكتبة teleproto، فورك GramJS).
// الجلسة بتتحفظ في data/account.json (ماترفعوش على جيت هاب).
const fs = require('fs')
const path = require('path')
const FILE = path.join(__dirname, '..', 'data', 'account.json')

function read() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} } }
function write(o) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify({ ...read(), ...o }, null, 2), { mode: 0o600 })
}

function create({ onMessage }) {
    const lib = () => ({ ...require('teleproto'), ...require('teleproto/sessions'), ...require('teleproto/events') })
    let client = null
    let me = null
    let pending = null // { phone, phoneCodeHash }
    const peers = new Map()

    const creds = () => {
        const f = read()
        return {
            apiId: Number(process.env.TELEGRAM_API_ID || f.apiId) || 0,
            apiHash: process.env.TELEGRAM_API_HASH || f.apiHash || '',
        }
    }

    async function makeClient(session) {
        const { TelegramClient, StringSession } = lib()
        const { apiId, apiHash } = creds()
        const c = new TelegramClient(new StringSession(session || ''), apiId, apiHash, { connectionRetries: 5, autoReconnect: true })
        try { c.setLogLevel('error') } catch { }
        await c.connect()
        return c
    }

    function attach(c) {
        const { NewMessage } = lib()
        c.addEventHandler(async ev => {
            try {
                const m = ev.message
                if (!m || !m.message) return
                await onMessage({
                    chatId: String(ev.chatId), id: m.id, out: !!m.out, text: m.message,
                    senderId: m.senderId != null ? String(m.senderId) : '',
                    rememberPeer: async () => { try { peers.set(String(ev.chatId), await m.getInputChat()) } catch { } },
                })
            } catch (e) { console.error('account message error:', e && e.message) }
        }, new NewMessage({}))
    }

    async function finish(c) {
        me = await c.getMe()
        write({ session: c.session.save(), apiId: creds().apiId, apiHash: creds().apiHash })
        attach(c)
        client = c
        pending = null
        return me
    }

    return {
        hasCreds: () => { const k = creds(); return !!(k.apiId && k.apiHash) },
        setCreds: (apiId, apiHash) => write({ apiId: Number(apiId), apiHash: String(apiHash) }),
        isLinked: () => !!(client && me),
        me: () => me,
        hasPending: () => !!pending,
        // عند التشغيل: لو في جلسة محفوظة نرجع نتصل بيها
        async init() {
            const f = read()
            if (!f.session || !this.hasCreds()) return false
            try {
                const c = await makeClient(f.session)
                if (!(await c.checkAuthorization())) { try { await c.disconnect() } catch { } write({ session: '' }); return false }
                await finish(c)
                return true
            } catch (e) { console.error('account init failed:', e && (e.errorMessage || e.message)); return false }
        },
        async sendCode(phone) {
            const k = creds()
            if (client) throw new Error('already linked')
            if (pending && pending.client) { try { await pending.client.disconnect() } catch { } }
            const c = await makeClient('')
            const r = await c.sendCode({ apiId: k.apiId, apiHash: k.apiHash }, phone)
            pending = { client: c, phone, phoneCodeHash: r.phoneCodeHash, viaApp: !!r.isCodeViaApp }
            return { viaApp: pending.viaApp }
        },
        // returns 'ok' | 'password'
        async submitCode(code) {
            if (!pending) throw new Error('no pending login')
            const { Api } = lib()
            try {
                await pending.client.invoke(new Api.auth.SignIn({ phoneNumber: pending.phone, phoneCodeHash: pending.phoneCodeHash, phoneCode: code }))
            } catch (e) {
                if (e && e.errorMessage === 'SESSION_PASSWORD_NEEDED') return 'password'
                throw e
            }
            await finish(pending.client)
            return 'ok'
        },
        async submitPassword(pw) {
            if (!pending) throw new Error('no pending login')
            const k = creds()
            await pending.client.signInWithPassword({ apiId: k.apiId, apiHash: k.apiHash }, { password: async () => pw, onError: async e => { throw e } })
            await finish(pending.client)
            return 'ok'
        },
        async resolveUser(ref) {
            if (!client) throw new Error('not linked')
            const e = await client.getEntity(/^-?\d+$/.test(ref) ? Number(ref) : ref)
            return String(e.id)
        },
        async send(chatId, text) { return client.sendMessage(peers.get(String(chatId)) || chatId, { message: text }) },
        async del(chatId, msgId) { return client.deleteMessages(peers.get(String(chatId)) || chatId, [msgId], { revoke: true }) },
        async unlink() {
            try { if (client) { const { Api } = lib(); await client.invoke(new Api.auth.LogOut()) } } catch { }
            try { if (client) await client.disconnect() } catch { }
            if (pending && pending.client) { try { await pending.client.disconnect() } catch { } }
            client = null; me = null; pending = null; peers.clear()
            write({ session: '' })
        },
    }
}

module.exports = { create }
