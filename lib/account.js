// حساب تيليجرام الشخصي (جلسة مستخدم عبر MTProto بمكتبة teleproto، فورك GramJS).
// الجلسة بتتحفظ في data/account.json (ماترفعوش على جيت هاب).
const fs = require('fs')
const path = require('path')
const SHARED = path.join(__dirname, '..', 'data', 'shared-api.json')

function jread(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return {} } }
function jwrite(f, o) {
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, JSON.stringify({ ...jread(f), ...o }, null, 2), { mode: 0o600 })
}

// dir: مجلد الأدمن (فيه account.json بالجلسة). api_id/api_hash: بتاعه هو، وإلا المشترك (env أو اللي حطه المالك)
// وصف طريقة إرسال الكود اللي تيليجرام اختارها (بدون أي كود أو رقم في اللوج)
function describe(r) {
    const name = x => x ? String(x.className || '').replace(/^auth\.(SentCodeType|CodeType)/, '') : ''
    const d = { type: name(r.type), next: name(r.nextType), timeout: r.timeout || 0, length: r.type && r.type.length || 0 }
    console.log('sendCode: type=' + d.type + ' next=' + (d.next || '-') + ' timeout=' + d.timeout)
    return d
}

function create({ dir, onMessage }) {
    const FILE = path.join(dir, 'account.json')
    const read = () => jread(FILE)
    const write = o => jwrite(FILE, o)
    const lib = () => ({ ...require('teleproto'), ...require('teleproto/sessions'), ...require('teleproto/events') })
    let client = null
    let me = null
    let pending = null // { phone, phoneCodeHash }
    const peers = new Map()

    const creds = () => {
        const f = read()
        const sh = jread(SHARED)
        return {
            apiId: Number(f.apiId || process.env.TELEGRAM_API_ID || sh.apiId) || 0,
            apiHash: f.apiHash || process.env.TELEGRAM_API_HASH || sh.apiHash || '',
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
        write({ session: c.session.save() })
        attach(c)
        client = c
        pending = null
        return me
    }

    return {
        hasCreds: () => { const k = creds(); return !!(k.apiId && k.apiHash) },
        // shared=true: المالك بيحط api_id/api_hash لكل الأدمنز
        setCreds: (apiId, apiHash, shared) => (shared ? jwrite(SHARED, { apiId: Number(apiId), apiHash: String(apiHash) }) : write({ apiId: Number(apiId), apiHash: String(apiHash) })),
        hasSession: () => !!read().session,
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
            const { Api } = lib()
            const c = await makeClient('')
            let r
            for (let i = 0; i < 2; i++) {
                try {
                    r = await c.invoke(new Api.auth.SendCode({ phoneNumber: phone, apiId: k.apiId, apiHash: k.apiHash, settings: new Api.CodeSettings({}) }))
                    break
                } catch (e) { if (e && e.errorMessage === 'AUTH_RESTART' && i === 0) continue; throw e }
            }
            if (r.className === 'auth.SentCodeSuccess') throw new Error('logged in right after sending the code')
            if (r.className !== 'auth.SentCode') throw new Error('Telegram answered: ' + r.className)
            pending = { client: c, phone, phoneCodeHash: r.phoneCodeHash }
            return describe(r)
        },
        // يطلب من تيليجرام طريقة تانية لإرسال الكود (غالبا SMS)
        async resend() {
            if (!pending) throw new Error('no pending login')
            const { Api } = lib()
            const r = await pending.client.invoke(new Api.auth.ResendCode({ phoneNumber: pending.phone, phoneCodeHash: pending.phoneCodeHash }))
            if (r.className !== 'auth.SentCode') throw new Error('Telegram answered: ' + r.className)
            pending.phoneCodeHash = r.phoneCodeHash
            return describe(r)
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
