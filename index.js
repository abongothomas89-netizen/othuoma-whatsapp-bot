import 'dotenv/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const phoneNumber = (process.env.PHONE_NUMBER || '').replace(/\D/g, '');
const ownerNumber = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const authDirectory = path.resolve(process.env.AUTH_DIR || './auth');
const prefix = process.env.BOT_PREFIX || '.';
const botName = process.env.BOT_NAME || 'OTHUOMA BOT';
const timeZone = process.env.TIME_ZONE || 'UTC';
const packageInfo = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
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
    `${prefix}alive — show status and uptime`,
    `${prefix}time — show current time`,
    `${prefix}about — show bot details`,
    `${prefix}groupinfo — show group details`,
    `${prefix}owner — show the linked account (owner only)`,
    `${prefix}menu — show this menu`,
    `${prefix}help — show the menu`,
  ].join('\n');
}

function formatUptime(totalSeconds) {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours || days) parts.push(`${hours}h`);
  if (minutes || hours || days) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

function isOwnerMessage(message, remoteJid) {
  if (!ownerNumber) return false;
  const possibleSenders = [
    message.key?.participant,
    message.key?.participantAlt,
    remoteJid,
    message.key?.remoteJidAlt,
  ].filter(Boolean);

  return possibleSenders.some((jid) => {
    const digits = jid.split('@')[0].split(':')[0].replace(/\D/g, '');
    return digits === ownerNumber;
  });
}

function linkedAccountText(socket) {
  const accountJid = socket.user?.id || '';
  const [accountPart, server] = accountJid.split('@');
  if (server !== 's.whatsapp.net' || !accountPart) {
    return 'WhatsApp does not expose a phone number for this linked account.';
  }
  const digits = accountPart.split(':')[0].replace(/\D/g, '');
  return digits ? `Linked WhatsApp account: +${digits}` : 'WhatsApp does not expose a phone number for this linked account.';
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
    case 'alive':
      reply = `${botName} is online.\nUptime: ${formatUptime(Math.floor(process.uptime()))}`;
      break;
    case 'time': {
      try {
        const formatted = new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'full',
          timeStyle: 'medium',
          timeZone,
        }).format(new Date());
        reply = `Current time: ${formatted}\nTime zone: ${timeZone}`;
      } catch {
        reply = 'The configured TIME_ZONE is invalid. Set a valid IANA time-zone name in .env.';
      }
      break;
    }
    case 'about':
      reply = [
        `Name: ${botName}`,
        `Version: ${packageInfo.version}`,
        `Runtime: Node.js ${process.version}`,
        'Connection: personal WhatsApp companion device',
      ].join('\n');
      break;
    case 'groupinfo': {
      if (!jid.endsWith('@g.us')) {
        reply = 'Use .groupinfo in a group chat.';
        break;
      }
      try {
        const metadata = await socket.groupMetadata(jid);
        const admins = metadata.participants.filter((participant) => participant.admin).length;
        const created = metadata.creation
          ? new Date(metadata.creation * 1000).toISOString().slice(0, 10)
          : 'not available';
        reply = [
          `Group: ${metadata.subject || 'Unnamed group'}`,
          `Members: ${metadata.participants.length}`,
          `Admins: ${admins}`,
          `Created: ${created}`,
        ].join('\n');
      } catch {
        reply = 'I could not read this group’s details.';
      }
      break;
    }
    case 'owner':
      if (!ownerNumber) {
        reply = 'Owner lookup is disabled. Set OWNER_NUMBER in the private .env file.';
      } else if (!isOwnerMessage(message, jid)) {
        reply = 'Only the configured owner can use .owner.';
      } else {
        reply = linkedAccountText(socket);
      }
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
      console.log(`${botName} connected. Commands: ${prefix}ping, ${prefix}alive, ${prefix}time, ${prefix}about, ${prefix}groupinfo, ${prefix}owner, ${prefix}menu`);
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
