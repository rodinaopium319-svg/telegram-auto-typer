// التحكم من بوت تيليجرام: رفع ملفات txt، كلمة سرية، سرعة، ربط حساب تيليجرام
const sentences = require('./sentences')
const botcfg = require('./botcfg')

const API = process.env.TELEGRAM_API || 'https://api.telegram.org'
const MAX_FILE = 1_000_000

const HELP = `تيليجرام أوتو تايبر
بيبعت جمل جملة جملة من حسابك في تيليجرام لما تكتب الكلمة السرية في أي شات.
ابعت ملف txt (جملة في كل سطر) وهيتضاف كملف جمل.

ربط الحساب:
/api 1234567 abcdef...  (api_id و api_hash من my.telegram.org، أو حطهم في .env)
/login +201012345678  هيجيلك كود في تيليجرام
/code 1x2x3x4x5  اكتب الكود وبين كل رقم حرف (لو كتبته عادي تيليجرام بيلغيه)
/password كلمة_السر  لو عندك تحقق بخطوتين
/unlink  إلغاء الربط

/status الحالة
/files قايمة الملفات
/delete 2 امسح ملف رقم 2
/secret كلمة غيّر الكلمة السرية
/speed 1500 السرعة بالمللي ثانية (الحد الأدنى 500)
/suffix نص إضافة في آخر كل جملة (/suffix - لمسحها)
/repeat on أو off إعادة الملف من الأول
/owner @username أو رقم الحساب: حد تاني يقدر يشغّل الكلمة (/owner - لمسحه)
/stop وقف كل الشاتات`

function digits(s) { return String(s || '').replace(/[^0-9]/g, '') }

function create({ token, account, claimCode, adminEnv }) {
    let offset = 0
    let stopped = false
    const call = async (method, params = {}) => {
        const r = await fetch(`${API}/bot${token}/${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
        })
        const j = await r.json().catch(() => ({}))
        if (!j.ok) throw new Error(`telegram ${method}: ${j.description || r.status}`)
        return j.result
    }
    const send = (chat, text) => call('sendMessage', { chat_id: chat, text, disable_web_page_preview: true }).catch(e => console.error(e.message))

    const admin = () => adminEnv || botcfg.read().telegramAdmin || null

    function status() {
        const st = sentences.getConfig()
        const me = account.me()
        const lines = [
            account.isLinked() ? `✅ مربوط بحساب ${me.username ? '@' + me.username : (me.firstName || me.id)}`
                : (account.hasPending() ? '⏳ مستني الكود (/code) أو كلمة سر التحقق (/password)'
                    : (account.hasCreds() ? '📱 الحساب مش مربوط. استخدم /login +رقمك' : '📱 الحساب مش مربوط. ابدأ بـ /api')),
            `الكلمة السرية: ${st.secret}`,
            `السرعة: ${st.speedMs} مللي ثانية`,
            `الإضافة: ${st.suffix || 'مفيش'}`,
            `الإعادة: ${st.repeat ? 'شغالة' : 'مقفولة'}`,
            `المالك الإضافي: ${botcfg.read().ownerId || 'مفيش (حسابك انت بس)'}`,
            `ملفات الجمل: ${st.files.length}`,
            `شغال في ${st.running.length} شات`,
        ]
        return lines.join('\n')
    }

    function filesText() {
        const st = sentences.getConfig()
        if (!st.files.length) return 'مفيش ملفات. ابعت ملف txt.'
        return st.files.map((f, i) => `${i + 1}. ${f.name} (${f.sentences.length} جملة${f.busy ? '، مستخدم في ' + f.busy + ' شات' : ''})`).join('\n')
    }

    async function onDocument(chat, doc) {
        const name = String(doc.file_name || 'ملف')
        if (!/\.txt$/i.test(name) && doc.mime_type !== 'text/plain') return send(chat, 'ابعت ملف بصيغة txt بس.')
        if (doc.file_size && doc.file_size > MAX_FILE) return send(chat, 'الملف كبير (الحد 1 ميجا).')
        const f = await call('getFile', { file_id: doc.file_id })
        const r = await fetch(`${API}/file/bot${token}/${f.file_path}`)
        if (!r.ok) return send(chat, 'معرفتش أنزل الملف، جرب تاني.')
        const text = (await r.text()).replace(/^\uFEFF/, '')
        const list = sentences.parseSentences(text)
        if (!list.length) return send(chat, 'الملف فاضي.')
        const title = name.replace(/\.txt$/i, '').slice(0, 60)
        const st = sentences.getConfig()
        const files = st.files.map(x => ({ name: x.name, sentences: x.sentences }))
        const at = files.findIndex(x => x.name === title)
        if (at >= 0) files[at] = { name: title, sentences: list }
        else files.push({ name: title, sentences: list })
        if (files.length > 50) return send(chat, 'الحد الأقصى 50 ملف.')
        sentences.update({ files })
        return send(chat, `${at >= 0 ? 'اتحدّث' : 'اتضاف'} الملف "${title}" (${list.length} جملة).\n${filesText()}`)
    }

    async function onCommand(chat, text, msg) {
        const m = text.match(/^\/([^\s@]+)(?:@\S+)?\s*([\s\S]*)$/)
        const cmd = m[1].toLowerCase()
        const arg = m[2].trim()
        switch (cmd) {
            case 'start': case 'help': case 'اوامر': return send(chat, HELP)
            case 'status': return send(chat, status())
            case 'files': return send(chat, filesText())
            case 'api': {
                const m2 = arg.match(/^(\d{3,10})\s+([0-9a-fA-F]{32})$/)
                if (msg && msg.message_id) call('deleteMessage', { chat_id: chat, message_id: msg.message_id }).catch(() => { })
                if (!m2) return send(chat, 'اكتب: /api api_id api_hash (الـ hash 32 حرف). الرسالة بتتمسح بعد ما أقراها.')
                account.setCreds(m2[1], m2[2])
                return send(chat, 'اتحفظ ✅ (مسحت رسالتك). كمل بـ /login +201012345678')
            }
            case 'login': {
                const phone = '+' + digits(arg)
                if (phone.length < 9) return send(chat, 'اكتب الرقم بكود الدولة، مثال: /login +201012345678')
                if (!account.hasCreds()) return send(chat, 'لازم /api الأول (api_id و api_hash من my.telegram.org).')
                if (account.isLinked()) return send(chat, 'الحساب مربوط بالفعل. استخدم /unlink لو عايز تغيره.')
                try {
                    await account.sendCode(phone)
                } catch (e) { return send(chat, 'فشل طلب الكود: ' + (e.errorMessage || e.message)) }
                return send(chat, 'بعتلك كود تسجيل الدخول في تيليجرام (من "Telegram" الرسمي).\nاكتبه هنا كده: /code 1x2x3x4x5 (حرف بين كل رقمين، لو كتبته عادي تيليجرام هيلغيه).')
            }
            case 'code': {
                if (msg && msg.message_id) call('deleteMessage', { chat_id: chat, message_id: msg.message_id }).catch(() => { })
                const code = digits(arg)
                if (code.length < 5) return send(chat, 'اكتب الكود وبين كل رقم حرف، مثال: /code 1x2x3x4x5')
                if (!account.hasPending()) return send(chat, 'ابدأ بـ /login +رقمك الأول.')
                try {
                    const r = await account.submitCode(code)
                    if (r === 'password') return send(chat, 'حسابك عليه تحقق بخطوتين. ابعت: /password كلمة_السر (هتتمسح الرسالة).')
                    return send(chat, `اتربط ✅ ${account.me().username ? '@' + account.me().username : ''}\nاكتب الكلمة السرية في أي شات من حسابك.`)
                } catch (e) {
                    const em = e.errorMessage || e.message
                    if (/PHONE_CODE_(EXPIRED|INVALID)/.test(em)) return send(chat, 'الكود غلط أو اتلغى (تيليجرام بيلغي الكود لو اتكتب عادي). اطلب كود جديد بـ /login واكتبه بحرف بين كل رقم.')
                    return send(chat, 'فشل: ' + em)
                }
            }
            case 'password': {
                if (msg && msg.message_id) call('deleteMessage', { chat_id: chat, message_id: msg.message_id }).catch(() => { })
                if (!arg) return send(chat, 'اكتب: /password كلمة_السر')
                if (!account.hasPending()) return send(chat, 'ابدأ بـ /login +رقمك الأول.')
                try {
                    await account.submitPassword(arg)
                    return send(chat, 'اتربط ✅ ومسحت رسالة كلمة السر.')
                } catch (e) { return send(chat, 'فشل: ' + (e.errorMessage || e.message)) }
            }
            case 'unlink': {
                sentences.stopAll()
                await account.unlink()
                return send(chat, 'اتلغى الربط وخرجت الجلسة. تقدر تربط حساب جديد بـ /login.')
            }
            case 'delete': {
                const n = parseInt(arg, 10)
                const st = sentences.getConfig()
                if (!(n >= 1 && n <= st.files.length)) return send(chat, 'اكتب رقم الملف من /files، مثال: /delete 2')
                const files = st.files.filter((_, i) => i !== n - 1).map(x => ({ name: x.name, sentences: x.sentences }))
                sentences.update({ files })
                return send(chat, 'اتمسح.\n' + filesText())
            }
            case 'secret': {
                if (!arg) return send(chat, 'اكتب الكلمة، مثال: /secret شر')
                sentences.update({ secret: arg })
                return send(chat, `الكلمة السرية بقت: ${arg}`)
            }
            case 'speed': {
                const n = Number(arg)
                if (!Number.isFinite(n)) return send(chat, 'اكتب رقم بالمللي ثانية، مثال: /speed 1500')
                const st = sentences.update({ speedMs: n })
                return send(chat, `السرعة: ${st.speedMs} مللي ثانية` + (st.speedMs !== Math.round(n) ? ` (الحد الأدنى ${sentences.MIN_SPEED})` : ''))
            }
            case 'suffix': {
                if (!arg) return send(chat, 'اكتب النص، مثال: /suffix @201012345678 أو /suffix - لمسحه')
                const val = arg === '-' ? '' : arg
                sentences.update({ suffix: val })
                return send(chat, val ? `الإضافة: ${val}` : 'اتمسحت الإضافة.')
            }
            case 'repeat': {
                const on = /^(on|1|شغال|اه|نعم)$/i.test(arg)
                const off = /^(off|0|لا|مقفول)$/i.test(arg)
                if (!on && !off) return send(chat, 'اكتب /repeat on أو /repeat off')
                sentences.update({ repeat: on })
                return send(chat, on ? 'الإعادة شغالة.' : 'الإعادة مقفولة.')
            }
            case 'owner': {
                if (arg === '-' || !arg) { botcfg.write({ ownerId: '' }); return send(chat, 'اتمسح المالك الإضافي (حسابك انت بس).') }
                if (!account.isLinked()) return send(chat, 'اربط الحساب الأول.')
                try {
                    const id = await account.resolveUser(arg.replace(/^@/, ''))
                    botcfg.write({ ownerId: id })
                    return send(chat, `المالك الإضافي: ${id}`)
                } catch (e) { return send(chat, 'معرفتش الحساب ده: ' + (e.errorMessage || e.message)) }
            }
            case 'stop': sentences.stopAll(); return send(chat, 'اتوقفت كل الشاتات.')
            default: return send(chat, 'أمر مش معروف. اكتب /help')
        }
    }

    async function onUpdate(u) {
        const msg = u.message
        if (!msg || !msg.from || msg.chat.type !== 'private') return
        const chat = msg.chat.id
        const text = (msg.text || '').trim()
        let a = admin()
        if (!a) {
            // أول مرة: لازم كود الاستلام
            const m = text.match(/^\/start\s+(\S+)/)
            if (m && claimCode && m[1] === claimCode) {
                botcfg.write({ telegramAdmin: msg.from.id })
                return send(chat, 'تمام، انت الأدمن دلوقتي ✅\n\n' + HELP)
            }
            return send(chat, claimCode ? 'ابعت /start وبعده كود الاستلام.' : 'البوت لسه مش متفعل.')
        }
        if (String(msg.from.id) !== String(a)) return // تجاهل أي حد تاني
        if (msg.document) return onDocument(chat, msg.document)
        if (text.startsWith('/')) return onCommand(chat, text, msg)
    }

    async function loop() {
        try { await call('deleteWebhook', { drop_pending_updates: false }) } catch (e) { console.error(e.message) }
        while (!stopped) {
            try {
                const ups = await call('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] })
                for (const u of ups) {
                    offset = u.update_id + 1
                    try { await onUpdate(u) } catch (e) { console.error('telegram update error:', e.message); }
                }
            } catch (e) {
                console.error(e.message)
                await new Promise(r => setTimeout(r, 5000))
            }
        }
    }
    return { start: () => { loop() }, stop: () => { stopped = true }, onUpdate }
}

module.exports = { create }
