import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadOrCreateLegacySecrets() {
  const file = path.join(os.homedir(), '.bookmyseat-ai-legacy-secrets.json');
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed.authSecret && parsed.qrSecret) return parsed;
    }
  } catch {
    // regenerate if unreadable
  }
  const generated = {
    authSecret: crypto.randomBytes(32).toString('hex'),
    qrSecret: crypto.randomBytes(32).toString('hex'),
  };
  try {
    fs.writeFileSync(file, JSON.stringify(generated, null, 2), { mode: 0o600 });
  } catch {
    // keep ephemeral in memory if home dir read-only
  }
  return generated;
}

const cached = loadOrCreateLegacySecrets();
export const LEGACY_AUTH_SECRET = process.env.BOOKMYSEAT_AUTH_SECRET || cached.authSecret;
export const LEGACY_QR_SECRET = process.env.BOOKMYSEAT_QR_SECRET || cached.qrSecret;
