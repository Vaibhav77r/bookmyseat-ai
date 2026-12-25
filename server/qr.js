import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { LEGACY_QR_SECRET } from './secrets.js';

const QR_SECRET = LEGACY_QR_SECRET;

export function signQrToken({ bookingRef, ticketCode, showtimeId, seatLabel, issuedAt }) {
  const compactPayload = {
    v: 1,
    ref: bookingRef,
    tkt: ticketCode,
    st: showtimeId,
    seat: seatLabel,
    iat: issuedAt,
  };
  const encoded = Buffer.from(JSON.stringify(compactPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', QR_SECRET)
    .update(encoded)
    .digest('base64url')
    .slice(0, 22);
  return `BMS1.${encoded}.${sig}`;
}

export function verifyQrTokenSignature(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Missing QR token.' };
  }
  const cleaned = token.trim();
  const parts = cleaned.split('.');
  if (parts.length !== 3 || parts[0] !== 'BMS1') {
    return { valid: false, error: 'Unrecognized ticket QR format.' };
  }
  const [, encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', QR_SECRET)
    .update(encoded)
    .digest('base64url')
    .slice(0, 22);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, error: 'QR cryptographic signature mismatch (possible forgery).' };
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Corrupted QR payload.' };
  }
}

export async function generateQrDataUrl(token) {
  return QRCode.toDataURL(token, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: {
      dark: '#0f1014',
      light: '#ffffff',
    },
  });
}

export async function generateQrSvg(token) {
  return QRCode.toString(token, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 280,
    color: {
      dark: '#0f1014',
      light: '#ffffff',
    },
  });
}
