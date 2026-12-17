import 'dotenv/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'node:path';

const phoneNumber = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');
const authDirectory = path.resolve(process.env.AUTH_DIR || './auth');
const prefix = process.env.BOT_PREFIX || '.';
const botName = process.env.BOT_NAME || 'OTHUOMA BOT';
const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });

let reconnectTimer;
let pairingRequested = false;
let stopping = false;

function getText(message) {
  const content = message.message;
  if (!content) return '';
  return content.conversation
    || content.extendedTextMessage?.text
    || content.imageMessage?.caption
    || content.videoMessage?.caption
    || content.documentMessage?.caption
    || '';
}

function menuText() {
  return [
    `*${botName}*`,
    '',
    `${prefix}ping — check that the bot is online`,
    `${prefix}menu — show this menu`,
    `${prefix}help — show the menu`,
  ].join('\n');
}

async function handleMessage(socket, message) {
  const jid = message.key?.remoteJid;
  if (!jid || jid === 'status@broadcast' || !message.message || message.key?.fromMe) return;

  const text = getText(message).trim();
  if (!text.startsWith(prefix)) return;

  const [command = ''] = text.slice(prefix.length).trim().split(/\s+/);
  let reply;
  switch (command.toLowerCase()) {
    case 'ping':
      reply = 'Pong! The bot is online.';
      break;
    case 'menu':
    case 'help':
      reply = menuText();
      break;
    default:
      return;
  }

  await socket.sendMessage(jid, { text: reply }, { quoted: message });
}

async function connect() {
  if (stopping) return;

  const { state, saveCreds } = await useMultiFileAuthState(authDirectory);
  if (!state.creds.registered && !phoneNumber) {
    console.error('First setup: set PHONE_NUMBER in .env using country code and digits only, with no plus sign.');
    process.exitCode = 1;
    return;
  }

  const socket = makeWASocket({
    auth: state,
    browser: Browsers.ubuntu('Chrome'),
    logger,
    markOnlineOnConnect: false,
  });

  socket.ev.on('creds.update', saveCreds);
  socket.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const message of messages) {
      try {
        await handleMessage(socket, message);
      } catch (error) {
        console.error('Message handling failed:', error?.message || 'unknown error');
      }
    }
  });

  socket.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (!state.creds.registered && phoneNumber && !pairingRequested && (connection === 'connecting' || qr)) {
      pairingRequested = true;
      try {
        const code = await socket.requestPairingCode(phoneNumber);
        console.log(`WhatsApp pairing code: ${code}`);
        console.log('Enter this code in WhatsApp > Linked devices > Link with phone number. Do not share the code.');
      } catch {
        console.error('Could not request a pairing code. Confirm PHONE_NUMBER and restart the bot.');
      }
    }

    if (connection === 'open') {
      console.log(`${botName} connected. Commands: ${prefix}ping, ${prefix}menu`);
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.error('WhatsApp logged this device out. Remove the private auth folder and pair again with a fresh code.');
        process.exitCode = 1;
        return;
      }

      if (!state.creds.registered) {
        console.error('Pairing did not finish. Restart the server to request a fresh code.');
        process.exitCode = 1;
        return;
      }

      console.warn('WhatsApp connection closed; reconnecting shortly.');
      if (!stopping && !reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          connect().catch((error) => {
            console.error('Reconnect failed:', error?.message || 'unknown error');
          });
        }, 3000);
      }
    }
  });
}

process.on('SIGINT', () => {
  stopping = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopping = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  process.exit(0);
});

connect().catch((error) => {
  console.error('Startup failed:', error?.message || 'unknown error');
  process.exitCode = 1;
});
