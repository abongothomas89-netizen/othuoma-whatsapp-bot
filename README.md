# OTHUOMA WhatsApp Bot

A small Node.js bot that links one personal WhatsApp account as a companion device and replies to a few prefixed commands. This is a fresh starter project, separate from the earlier OTHUOMA bot repository.

## Included commands

- `.ping` replies with a status message.
- `.menu` and `.help` show the command list.

The bot ignores ordinary messages. It does not broadcast, scrape chats, or send unsolicited messages.

## Important account note

This project uses Baileys, an unofficial WhatsApp Web client. It is not made or endorsed by WhatsApp, and WhatsApp may restrict accounts that use unofficial automation. Use a number you control, follow WhatsApp's terms, and do not use this bot for spam or bulk messaging. For supported business automation, use Meta's official WhatsApp Business Platform instead.

## Run locally

Use Node.js 22.12.0 or newer and npm 10 or newer.

1. Copy `.env.example` to `.env`.
2. Set `PHONE_NUMBER` to the account number in international format using digits only, with no plus sign.
3. Install dependencies with `npm ci`.
4. Start the bot with `npm start`.
5. Read the one-time pairing code in the private terminal. In WhatsApp, open **Linked devices** and choose **Link with phone number** if that option appears. Enter the code promptly. Never share the code.

The linked-device keys are saved under `auth/`. Keep this folder private and persistent. Do not delete it during ordinary restarts or updates. If WhatsApp logs the device out, delete `auth/`, keep `.env` private, restart, and pair again.

This starter uses Baileys' multi-file auth helper for simplicity. Baileys' maintainers warn against using that helper for high-volume production systems; those deployments should use a database-backed auth store.

## Deploy on KataBump

See [KATABUMP.md](KATABUMP.md) for the server setup steps. The panel must use Node.js 22.12.0 or newer. Keep `.env` and `auth/` on the server only. The public source does not contain either.

## Security

Never commit `.env`, `auth/`, pairing codes, or backups of the linked-device keys. The repository ignores these paths, but check before publishing any changes. If you accidentally expose a pairing code or auth file, unlink the device in WhatsApp and pair it again.

## References

- [Baileys connecting and pairing guide](https://baileys.wiki/docs/socket/connecting)
- [Baileys repository and security advisories](https://github.com/WhiskeySockets/Baileys)
- [KataBump Node.js guide](https://docs.katabump.com/guides/nodejs)
