# Telegram Auto Typer

Sends sentences one by one from **your own Telegram account** when you type a secret word in any chat. Everything is controlled from a normal Telegram bot (token from @BotFather): upload `.txt` files, set the secret word, speed, suffix, owner, repeat, link and unlink your account.

Built on [teleproto](https://www.npmjs.com/package/teleproto) (a maintained fork of GramJS, MIT). Sibling of whatsapp-auto-typer.

## Setup
1. Create a bot in @BotFather, copy its token.
2. Get `api_id` and `api_hash` from https://my.telegram.org (API development tools).
3. Put `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CLAIM_CODE` (any code you choose) and optionally `TELEGRAM_API_ID`/`TELEGRAM_API_HASH` in `.env` or the host env.
4. `npm install && npm start`.
5. In the bot chat: `/start YOURCODE`, then `/api ID HASH` (skip if in env), `/login +20...`, `/code 1x2x3x4x5`, `/password ...` if you use 2FA.

## Login code note
Telegram cancels a login code if you send it in plain digits inside a Telegram chat. Write a letter between the digits (`/code 1x2x3x4x5`). The bot reads only the digits and deletes your message. The same goes for `/api` and `/password` (the message is deleted after reading).

## Commands
`/status /files /delete N /secret word /speed ms /suffix text /repeat on|off /owner @user|id /stop /unlink`
Minimum speed is 500 ms to stay clear of Telegram flood limits.

## Notes
- Only the admin who claimed the bot gets replies.
- The session is stored in `data/account.json` (never commit it). `/unlink` logs the session out.
- Automation on a user account is against Telegram's terms if abused. Keep the speed reasonable.

MIT license.
