import { api } from '@/lib/api';

export function freshToken(prefix = 'lk'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function calculateQuote(subtotal: number, promoCode: string, rewardPoints = 0) {
  const code = promoCode.trim().toUpperCase();
  let discount = 0;
  let promoError = '';
  let appliedPromo = '';

  if (code) {
    if (code === 'FIRST100') {
      if (subtotal >= 399) {
        discount = 100;
        appliedPromo = 'FIRST100';
      } else {
        promoError = 'FIRST100 requires a subtotal of at least ₹399.';
      }
    } else if (code === 'WEEKEND15') {
      if (subtotal >= 500) {
        discount = Math.min(250, Math.round(subtotal * 0.15));
        appliedPromo = 'WEEKEND15';
      } else {
        promoError = 'WEEKEND15 requires a subtotal of at least ₹500.';
      }
    } else if (code === 'MEMBER') {
      if (rewardPoints >= 100) {
        discount = Math.min(200, Math.round(subtotal * 0.05));
        appliedPromo = 'MEMBER';
      } else {
        promoError = `MEMBER requires at least 100 reward points (you have ${rewardPoints}).`;
      }
    } else {
      promoError = `Unknown promo code: ${code}`;
    }
  }

  const afterDiscount = Math.max(0, subtotal - discount);
  const fee = subtotal > 0 ? Math.min(180, Math.max(25, Math.round(afterDiscount * 0.06))) : 0;
  const gst = subtotal > 0 ? Math.round(fee * 0.18) : 0;
  const total = afterDiscount + fee + gst;

  return { subtotal, discount, fee, gst, total, appliedPromo, promoError };
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export interface CheckoutOrder {
  ok: boolean;
  replayed?: boolean;
  bookingId: string;
  bookingRef: string;
  bookingStatus: string;
  orderId: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  mode: 'DEMO' | 'DISABLED' | 'TEST' | 'LIVE';
  razorpayKeyId: string;
  holdUntil: string;
  subtotal: number;
  discount: number;
  convenienceFee: number;
  gstAmount: number;
}

export async function holdSeats(showtimeId: string, seatIds: string[], lockToken: string) {
  return api<{ ok: boolean; lockExpiresAt: number; seatIds: string[]; seatLabels: string[] }>('/api/v1/seats/lock', {
    method: 'POST',
    body: JSON.stringify({ showtimeId, seatIds, lockToken }),
  });
}

export async function releaseSeats(showtimeId: string, seatIds: string[], lockToken: string) {
  return api('/api/v1/seats/lock', {
    method: 'DELETE',
    body: JSON.stringify({ showtimeId, seatIds, lockToken }),
  });
}

export async function initiateCheckout(
  showtimeId: string,
  seatIds: string[],
  lockToken: string,
  idempotencyKey: string,
  promoCode?: string
): Promise<CheckoutOrder> {
  return api<CheckoutOrder>('/api/v1/bookings', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      showtimeId,
      seatIds,
      lockToken,
      promoCode: promoCode?.trim() || null,
    }),
  });
}

export async function settleDemoCheckout(bookingId: string, outcome: 'approve' | 'decline', paymentMethod = 'DEMO_UPI') {
  return api('/api/v1/payments/demo', {
    method: 'POST',
    body: JSON.stringify({ bookingId, outcome, paymentMethod }),
  });
}

export async function verifyProviderCheckout(bookingId: string, paymentId: string, signature: string) {
  return api('/api/v1/payments/verify', {
    method: 'POST',
    body: JSON.stringify({ bookingId, paymentId, signature }),
  });
}

export async function cancelBooking(bookingId: string) {
  return api(`/api/v1/bookings/${bookingId}/cancel`, { method: 'POST' });
}

export function createInventorySocket(onEvent: (msg: any) => void, onStatus: (online: boolean) => void) {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL
    || (typeof window !== 'undefined'
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.hostname}:8080/ws/live`
      : 'ws://127.0.0.1:8080/ws/live');

  const connect = () => {
    if (closedByCaller || typeof window === 'undefined') return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => onStatus(true);
      ws.onmessage = (ev) => {
        try {
          onEvent(JSON.parse(ev.data));
        } catch {
          // ignore malformed payload
        }
      };
      ws.onclose = () => {
        onStatus(false);
        if (!closedByCaller) retryTimer = setTimeout(connect, 3500);
      };
      ws.onerror = () => {
        onStatus(false);
      };
    } catch {
      onStatus(false);
      if (!closedByCaller) retryTimer = setTimeout(connect, 5000);
    }
  };

  connect();
  return () => {
    closedByCaller = true;
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
  };
}
