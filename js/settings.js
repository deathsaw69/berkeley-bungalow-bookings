// Reads the public settings (prices, WhatsApp number) without loading the whole Firebase library.
import config from '../config.js';

export async function fetchSettings() {
  if (!config.databaseURL) return null;
  try {
    const reply = await fetch(config.databaseURL.replace(/\/$/, '') + '/settings.json');
    return reply.ok ? await reply.json() : null;
  } catch {
    return null;
  }
}
