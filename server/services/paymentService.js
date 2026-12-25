import crypto from 'node:crypto';
import { getDb } from '../db.js';

const CONVENIENCE_FEE_RATE = 0.06;
const MIN_FEE = 25;
const MAX_FEE = 180;
const GST_RATE = 0.18;

export function luhnCheck(digits) {
  const clean = String(digits || '').replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let d = Number(clean[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function validatePromoCode(code, subtotal, eventCategory) {
  if (!code || typeof code !== 'string') {
    return { valid: false, discount: 0, code: null, message: null };
  }
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { valid: false, discount: 0, code: null, message: null };

  const db = getDb();
  const promo = db.prepare('SELECT * FROM promo_codes WHERE code = ? AND active = 1').get(normalized);
  if (!promo) {
    return { valid: false, discount: 0, code: normalized, message: 'Promo code not found or expired.' };
  }
  if (subtotal < promo.min_amount) {
    return {
      valid: false,
      discount: 0,
      code: normalized,
      message: `Minimum order of ₹${promo.min_amount} required for ${promo.code}.`,
    };
  }
  if (promo.category_filter && promo.category_filter !== eventCategory) {
    return {
      valid: false,
      discount: 0,
      code: normalized,
      message: `${promo.code} applies only to ${promo.category_filter} events.`,
    };
  }

  let discount = 0;
  if (promo.discount_type === 'percent') {
    discount = Math.round((subtotal * promo.discount_value) / 100);
    if (promo.max_discount > 0) discount = Math.min(discount, promo.max_discount);
  } else {
    discount = Math.min(promo.discount_value, subtotal);
  }

  return {
    valid: true,
    discount,
    code: promo.code,
    description: promo.description,
    message: `Applied ${promo.code}: saved ₹${discount}!`,
  };
}

export function calculatePriceBreakdown(seats, promoCode, eventCategory) {
  const subtotal = seats.reduce((sum, s) => sum + Number(s.price || 0), 0);
  const promo = validatePromoCode(promoCode, subtotal, eventCategory);
  const discount = promo.valid ? promo.discount : 0;
  const taxableSubtotal = Math.max(0, subtotal - discount);
  const rawFee = Math.round(taxableSubtotal * CONVENIENCE_FEE_RATE);
  const convenienceFee = subtotal > 0 ? Math.min(MAX_FEE, Math.max(MIN_FEE, rawFee)) : 0;
  const gstAmount = Math.round(convenienceFee * GST_RATE);
  const totalAmount = taxableSubtotal + convenienceFee + gstAmount;

  return {
    subtotal,
    discount,
    promoCode: promo.valid ? promo.code : null,
    promoMessage: promo.message,
    promoValid: promo.valid,
    convenienceFee,
    gstAmount,
    totalAmount,
  };
}

export function processPaymentCharge({ method, details = {}, amount }) {
  const supported = ['card', 'upi', 'netbanking', 'wallet'];
  const normalizedMethod = String(method || 'card').toLowerCase();
  if (!supported.includes(normalizedMethod)) {
    return { ok: false, error: `Unsupported payment method: ${method}` };
  }

  const gatewayRef = `PAY_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

  if (details.simulate === 'decline') {
    return {
      ok: false,
      gatewayRef,
      maskedInstrument: 'Simulated Decline',
      error: 'Card issuer declined the transaction. Please try another payment method.',
    };
  }
  if (details.simulate === 'insufficient_funds') {
    return {
      ok: false,
      gatewayRef,
      maskedInstrument: 'Insufficient Balance',
      error: 'Insufficient funds in selected account. Please switch payment method.',
    };
  }

  if (normalizedMethod === 'card') {
    const num = String(details.cardNumber || '').replace(/\D/g, '');
    const expiry = String(details.expiry || '').trim();
    const cvv = String(details.cvv || '').trim();
    const holder = String(details.cardHolder || '').trim();

    if (!holder) {
      return { ok: false, gatewayRef, error: 'Cardholder name is required.' };
    }
    if (!luhnCheck(num)) {
      return { ok: false, gatewayRef, error: 'Invalid card number (failed checksum verification).' };
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
      return { ok: false, gatewayRef, error: 'Expiry must be in MM/YY format.' };
    }
    const [mm, yy] = expiry.split('/').map(Number);
    const expDate = new Date(2000 + yy, mm, 0, 23, 59, 59);
    if (expDate.getTime() < Date.now()) {
      return { ok: false, gatewayRef, error: 'This card has expired.' };
    }
    if (!/^\d{3,4}$/.test(cvv)) {
      return { ok: false, gatewayRef, error: 'CVV must be 3 or 4 digits.' };
    }
    if (num.endsWith('0002')) {
      return {
        ok: false,
        gatewayRef,
        maskedInstrument: `Card •••• ${num.slice(-4)}`,
        error: 'Transaction declined by issuing bank (test card •••• 0002).',
      };
    }

    const brand = num.startsWith('4')
      ? 'Visa'
      : num.startsWith('5')
        ? 'Mastercard'
        : num.startsWith('3')
          ? 'Amex'
          : 'RuPay';

    return {
      ok: true,
      gatewayRef,
      method: 'card',
      maskedInstrument: `${brand} •••• ${num.slice(-4)}`,
      chargedAmount: amount,
    };
  }

  if (normalizedMethod === 'upi') {
    const upiId = String(details.upiId || '').trim();
    if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) {
      return { ok: false, gatewayRef, error: 'Enter a valid UPI ID (e.g., name@okaxis).' };
    }
    if (upiId.toLowerCase().startsWith('fail@')) {
      return {
        ok: false,
        gatewayRef,
        maskedInstrument: upiId,
        error: 'UPI collect request timed out / rejected.',
      };
    }
    return {
      ok: true,
      gatewayRef,
      method: 'upi',
      maskedInstrument: `UPI (${upiId})`,
      chargedAmount: amount,
    };
  }

  if (normalizedMethod === 'netbanking') {
    const bank = String(details.bank || 'HDFC Bank').trim();
    if (!bank) {
      return { ok: false, gatewayRef, error: 'Select a bank for Net Banking.' };
    }
    return {
      ok: true,
      gatewayRef,
      method: 'netbanking',
      maskedInstrument: `NetBanking · ${bank}`,
      chargedAmount: amount,
    };
  }

  const walletName = String(details.wallet || 'BookMySeat Wallet').trim();
  return {
    ok: true,
    gatewayRef,
    method: 'wallet',
    maskedInstrument: `Wallet · ${walletName}`,
    chargedAmount: amount,
  };
}

export function computeRefundPolicy(showtimeStartMs) {
  const hoursUntil = (showtimeStartMs - Date.now()) / (1000 * 60 * 60);
  if (hoursUntil >= 48) {
    return {
      tier: 'Full Flexible (48h+ before show)',
      percent: 95,
      hoursUntil: Math.max(0, Number(hoursUntil.toFixed(1))),
      note: '95% refund of ticket value (5% standard cancellation processing fee).',
    };
  }
  if (hoursUntil >= 12) {
    return {
      tier: 'Standard (12–48h before show)',
      percent: 75,
      hoursUntil: Math.max(0, Number(hoursUntil.toFixed(1))),
      note: '75% refund of ticket value to original payment method.',
    };
  }
  if (hoursUntil >= 2) {
    return {
      tier: 'Last-Minute (2–12h before show)',
      percent: 50,
      hoursUntil: Math.max(0, Number(hoursUntil.toFixed(1))),
      note: '50% refund of ticket value. Processing takes 3–5 business days.',
    };
  }
  return {
    tier: 'Non-Refundable (<2h before show or started)',
    percent: 0,
    hoursUntil: Math.max(0, Number(hoursUntil.toFixed(1))),
    note: 'Cancellations within 2 hours of curtain are not eligible for a refund.',
  };
}

export function getActivePromoCodes() {
  const db = getDb();
  return db
    .prepare('SELECT * FROM promo_codes WHERE active = 1 ORDER BY discount_value DESC')
    .all()
    .map((p) => ({
      code: p.code,
      description: p.description,
      discountType: p.discount_type,
      discountValue: p.discount_value,
      maxDiscount: p.max_discount,
      minAmount: p.min_amount,
      categoryFilter: p.category_filter,
    }));
}
