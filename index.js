/**
 * تيليجرام أوتو تايبر
 * بيبعت جمل جملة جملة من حسابك الشخصي في تيليجرام لما تكتب الكلمة السرية.
 * كل الإعدادات من بوت تيليجرام عادي (توكن من BotFather).
 * مبني على مكتبة teleproto (فورك GramJS، MIT).
 */
require('dotenv').config()
const sentences = require('./lib/sentences')
const botcfg = require('./lib/botcfg')

// حماية من استهلاك الرام الزايد: الاستضافة أو tmux هيشغله تاني
const MAX_RSS = Number(process.env.MAX_RSS_MB) || 400
setInterval(() => {
    const used = process.memoryUsage().rss / 1024 / 1024
    if (used > MAX_RSS) {
        console.log(`⚠️ الرام عالية (>${MAX_RSS}MB)، إعادة تشغيل...`)
        process.exit(1)
    }
}, 30_000)

const token = process.env.TELEGRAM_BOT_TOKEN
if (!token) {
    console.error('❌ لازم TELEGRAM_BOT_TOKEN في .env أو متغيرات الاستضافة')
    process.exit(1)
}

const account = (global.__fakeAccount || require('./lib/account').create)({
    async onMessage(m) {
        if (!m.text) return
        const ownerId = botcfg.read().ownerId
        const allowed = m.out || (ownerId && m.senderId === String(ownerId))
        if (!allowed || m.text.trim() !== sentences.getConfig().secret) return
        await m.rememberPeer()
        await sentences.handle(account, { id: m.id, out: m.out }, m.text, m.chatId, true)
    },
})

const claimCode = process.env.TELEGRAM_CLAIM_CODE || require('crypto').randomBytes(4).toString('hex')
const adminEnv = process.env.TELEGRAM_ADMIN_ID || null
if (!adminEnv && !botcfg.read().telegramAdmin) {
    console.log(`🔑 أول مرة: ابعت للبوت في تيليجرام: /start ${claimCode}`)
}
require('./lib/telegram').create({ token, account, claimCode, adminEnv }).start()

account.init().then(ok => console.log(ok ? '✅ حساب تيليجرام متصل: ' + (account.me().username || account.me().id)
    : '📱 الحساب مش مربوط. من البوت: /api ثم /login'))

process.on('uncaughtException', e => console.error('Uncaught Exception:', e))
process.on('unhandledRejection', e => console.error('Unhandled Rejection:', e))
