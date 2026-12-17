# Deploy OTHUOMA WhatsApp Bot on KataBump

## 1. Create a Node.js server

Create a Node.js server in the [KataBump dashboard](https://dashboard.katabump.com/auth/login). In **Startup**, select Node.js 22.12.0 or newer and set the JavaScript entry file to `index.js`.

## 2. Upload the project

Upload this project's ZIP or connect its public GitHub repository. Unarchive the ZIP so `package.json` and `index.js` are directly in the server root. Do not upload `node_modules/`, `.env`, or `auth/` from your computer. KataBump documents automatic npm dependency installation at startup.

## 3. Add private pairing settings

Create `.env` in the server root next to `package.json`:

```env
PHONE_NUMBER=COUNTRY_CODE_AND_NUMBER_DIGITS_ONLY
BOT_NAME="OTHUOMA BOT"
BOT_PREFIX=.
AUTH_DIR=./auth
LOG_LEVEL=silent
```

Replace `PHONE_NUMBER` with your own number, including the country calling code but without `+`, spaces, or punctuation. Do not share it unnecessarily. Do not place a pairing code or WhatsApp auth files in the public repository.

## 4. Start and pair

Set **JS FILE** to `index.js`, then start the server from the console. On first startup, the pairing code appears in the private server console. In WhatsApp, open **Linked devices** and select **Link with phone number** if available, then enter the code promptly.

After pairing, keep the server's `auth/` folder. It contains the live companion-device credentials. Routine restarts should reuse it; deleting it requires pairing again. Back it up only to private storage.

## 5. Check it

When the console says the bot is connected, send `.ping` or `.menu` to a chat from a different account. The starter ignores messages sent by the linked account itself.

## Hosting note

KataBump's free-tier limits may be small for persistent WebSocket bots and can change. Check the current allocation in your dashboard and watch the console for memory or restart errors. No paid service is created by this project.
