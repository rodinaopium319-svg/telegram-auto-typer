/**
 * تيليجرام أوتو تايبر
 * بيبعت جمل جملة جملة من حسابك الشخصي في تيليجرام لما تكتب الكلمة السرية.
 * كل الإعدادات من بوت تيليجرام عادي (توكن من BotFather).
 * مبني على مكتبة teleproto (فورك GramJS، MIT).
 */
require('dotenv').config()

// حماية من استهلاك الرام الزايد: الاستضافة أو tmux هيشغله تاني
const MAX_RSS = Number(process.env.MAX_RSS_MB) || 230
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

const botcfg = require('./lib/botcfg')
const { createEngine } = require('./lib/sentences')
const createAccount = global.__fakeAccount || require('./lib/account').create
// الحد الأقصى للحسابات المربوطة (كل حساب بياخد حوالي 25-35 ميجا رام)
const maxAccounts = Number(process.env.MAX_ACCOUNTS) || 3
const mgr = require('./lib/manager').create({ botcfg, createAccount, createEngine, maxAccounts, adminEnv: process.env.TELEGRAM_ADMIN_ID || null })

const claimCode = process.env.TELEGRAM_CLAIM_CODE || require('crypto').randomBytes(4).toString('hex')
if (!mgr.owner()) {
    console.log(`🔑 أول مرة: ابعت للبوت في تيليجرام: /start ${claimCode}`)
}
require('./lib/telegram').create({ token, mgr, claimCode }).start()

mgr.init().then(n => console.log(n ? `✅ ${n} حساب تيليجرام متصل` : '📱 مفيش حساب مربوط. من البوت: /api ثم /login'))

process.on('uncaughtException', e => console.error('Uncaught Exception:', e))
process.on('unhandledRejection', e => console.error('Unhandled Rejection:', e))
