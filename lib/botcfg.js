// إعدادات صغيرة بتتحفظ في data/bot-config.json (رقم المالك، أدمن تيليجرام)
const fs = require('fs')
const path = require('path')
const FILE = path.join(__dirname, '..', 'data', 'bot-config.json')

function read() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} } }
function write(o) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify({ ...read(), ...o }, null, 2))
}
module.exports = { read, write }
