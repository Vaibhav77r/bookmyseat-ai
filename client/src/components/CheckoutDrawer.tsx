import React, { useEffect, useState } from 'react';
import { X, Clock, Tag, CreditCard, Smartphone, Landmark, Wallet, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../api';
import type { Booking, PromoCode, Seat, ShowtimeDetail, User } from '../types';
import { formatCountdown, formatDateTime, formatINR, getOrCreateSessionId } from '../utils/format';

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  showtime: ShowtimeDetail;
  lockedSeats: Seat[];
  lockExpiresAt: number | null;
  user: User;
  onSuccess: (booking: Booking) => void;
}

export function CheckoutDrawer({
  open,
  onClose,
  showtime,
  lockedSeats,
  lockExpiresAt,
  user,
  onSuccess,
}: CheckoutDrawerProps) {
  const [remainingMs, setRemainingMs] = useState(0);
  const [attendeeName, setAttendeeName] = useState(user.name);
  const [attendeeEmail, setAttendeeEmail] = useState(user.email);
  const [attendeePhone, setAttendeePhone] = useState('+91 98201 44556');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string>('');
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [quote, setQuote] = useState<any>(null);
  const [method, setMethod] = useState<'card' | 'upi' | 'netbanking' | 'wallet'>('card');

  const [cardHolder, setCardHolder] = useState(user.name);
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('08/29');
  const [cvv, setCvv] = useState('424');
  const [upiId, setUpiId] = useState(`${user.name.split(' ')[0].toLowerCase()}@okaxis`);
  const [bank, setBank] = useState('HDFC Bank');
  const [wallet, setWallet] = useState('BookMySeat Wallet');
  const [simulateMode, setSimulateMode] = useState<'normal' | 'decline' | 'insufficient_funds'>('normal');

  const [idemKey, setIdemKey] = useState(() => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setIdemKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    apiFetch<{ promos: PromoCode[] }>('/api/payments/promos')
      .then((d) => setPromos(d.promos))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || !lockExpiresAt) return;
    const tick = () => setRemainingMs(Math.max(0, lockExpiresAt - Date.now()));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [open, lockExpiresAt]);

  useEffect(() => {
    if (!open || lockedSeats.length === 0) return;
    apiFetch('/api/payments/quote', {
      method: 'POST',
      body: JSON.stringify({
        showtimeId: showtime.id,
        seatIds: lockedSeats.map((s) => s.id),
        promoCode: appliedPromo || undefined,
      }),
    })
      .then((d) => setQuote(d.breakdown))
      .catch(() => {});
  }, [open, showtime.id, lockedSeats, appliedPromo]);

  if (!open) return null;

  const isExpired = lockExpiresAt !== null && remainingMs <= 0;
  const isUrgent = remainingMs > 0 && remainingMs < 60000;

  const handleApplyPromo = (code?: string) => {
    const target = (code ?? promoInput).trim().toUpperCase();
    setPromoInput(target);
    setAppliedPromo(target);
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isExpired) {
      setError('Your seat hold has expired. Please reselect seats.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const paymentDetails: Record<string, string> = {};
      if (simulateMode !== 'normal') paymentDetails.simulate = simulateMode;
      if (method === 'card') {
        paymentDetails.cardHolder = cardHolder;
        paymentDetails.cardNumber = cardNumber;
        paymentDetails.expiry = expiry;
        paymentDetails.cvv = cvv;
      } else if (method === 'upi') {
        paymentDetails.upiId = upiId;
      } else if (method === 'netbanking') {
        paymentDetails.bank = bank;
      } else {
        paymentDetails.wallet = wallet;
      }

      const res = await apiFetch<{ ok: boolean; booking: Booking }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          showtimeId: showtime.id,
          seatIds: lockedSeats.map((s) => s.id),
          sessionId: getOrCreateSessionId(),
          paymentMethod: method,
          paymentDetails,
          promoCode: appliedPromo || undefined,
          idempotencyKey: idemKey,
          attendee: {
            name: attendeeName,
            email: attendeeEmail,
            phone: attendeePhone,
          },
        }),
      });
      onSuccess(res.booking);
    } catch (err: any) {
      setError(err.message || 'Payment failed. Your seat hold is still active so you can retry.');
      // Generate fresh idempotency key after explicit failed payment so retry executes a new charge attempt
      if (err.status === 402) {
        setIdemKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-surface-900 border-l border-white/10 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Complete Booking</h2>
            <p className="text-xs text-zinc-400">
              {showtime.eventTitle} · {formatDateTime(showtime.startTime)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Lock Countdown */}
        <div
          className={`px-5 py-2.5 flex items-center justify-between text-xs font-medium border-b ${
            isExpired
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : isUrgent
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {isExpired ? 'Seat lock expired!' : 'Seats atomically held exclusively for you'}
          </span>
          <span className="font-mono font-bold text-sm">{formatCountdown(remainingMs)}</span>
        </div>

        <form onSubmit={handlePay} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Seats Summary */}
          <div className="rounded-xl bg-surface-850 border border-white/10 p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-zinc-400">{showtime.venueName}</p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {lockedSeats.length} Seat{lockedSeats.length > 1 ? 's' : ''}:{' '}
                  <span className="text-rose-300">{lockedSeats.map((s) => s.seatLabel).join(', ')}</span>
                </p>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded bg-white/10 text-zinc-200 font-medium">
                {showtime.format}
              </span>
            </div>
          </div>

          {/* Promo Code */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-amber-400" /> Promo Code
            </label>
            <div className="flex gap-2">
              <input
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                placeholder="e.g. FIRST100 or WEEKEND15"
                className="flex-1 px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={() => handleApplyPromo()}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition"
              >
                Apply
              </button>
            </div>
            {quote?.promoMessage && (
              <p className={`text-[11px] ${quote.promoValid ? 'text-emerald-300' : 'text-amber-300'}`}>
                {quote.promoMessage}
              </p>
            )}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {promos.map((p) => (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => handleApplyPromo(p.code)}
                  className="text-[10px] font-mono px-2 py-1 rounded-md bg-surface-850 border border-white/10 hover:border-amber-400/40 text-amber-200 transition"
                  title={p.description}
                >
                  {p.code}
                </button>
              ))}
            </div>
          </div>

          {/* Attendee Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Attendee Name</label>
              <input
                required
                value={attendeeName}
                onChange={(e) => setAttendeeName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Phone</label>
              <input
                value={attendeePhone}
                onChange={(e) => setAttendeePhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] text-zinc-400 block mb-1">Ticket Email (QR Delivery)</label>
              <input
                required
                type="email"
                value={attendeeEmail}
                onChange={(e) => setAttendeeEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Payment Method Tabs */}
          <div className="space-y-3">
            <label className="text-xs font-medium text-zinc-300 block">Payment Method</label>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: 'card', label: 'Card', Icon: CreditCard },
                { id: 'upi', label: 'UPI', Icon: Smartphone },
                { id: 'netbanking', label: 'Bank', Icon: Landmark },
                { id: 'wallet', label: 'Wallet', Icon: Wallet },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMethod(id as any)}
                  className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border text-[11px] font-medium transition ${
                    method === id
                      ? 'bg-rose-500/15 border-rose-500/50 text-white'
                      : 'bg-surface-850 border-white/10 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-surface-850 border border-white/10 p-3.5 space-y-3">
              {method === 'card' && (
                <>
                  <input
                    required
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Cardholder Name"
                    className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <input
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="4242 4242 4242 4242"
                    className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={expiry}
                      onChange={(e) => setExpiry(e.target.value)}
                      placeholder="MM/YY"
                      className="px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                    />
                    <input
                      required
                      value={cvv}
                      onChange={(e) => setCvv(e.target.value)}
                      placeholder="CVV"
                      className="px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </>
              )}

              {method === 'upi' && (
                <div className="space-y-2">
                  <input
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="yourname@okaxis"
                    className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <p className="text-[10px] text-zinc-500">Instant simulated UPI collect. Prefix with `fail@` to test rejection.</p>
                </div>
              )}

              {method === 'netbanking' && (
                <select
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                >
                  <option>HDFC Bank</option>
                  <option>ICICI Bank</option>
                  <option>State Bank of India</option>
                  <option>Axis Bank</option>
                  <option>Kotak Mahindra</option>
                </select>
              )}

              {method === 'wallet' && (
                <select
                  value={wallet}
                  onChange={(e) => setWallet(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-900 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                >
                  <option>BookMySeat Wallet</option>
                  <option>Amazon Pay</option>
                  <option>Paytm Balance</option>
                </select>
              )}

              {/* Sandbox Scenario Toggle */}
              <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px]">
                <span className="text-zinc-500">Gateway Simulator:</span>
                <select
                  value={simulateMode}
                  onChange={(e) => setSimulateMode(e.target.value as any)}
                  className="bg-surface-900 border border-white/10 rounded-md px-2 py-1 text-[11px] text-zinc-300"
                >
                  <option value="normal">Approve Payment</option>
                  <option value="decline">Simulate Card Decline</option>
                  <option value="insufficient_funds">Simulate Insufficient Funds</option>
                </select>
              </div>
            </div>
          </div>

          {/* Price Breakdown */}
          {quote && (
            <div className="rounded-xl bg-surface-850 border border-white/10 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Tickets Subtotal ({lockedSeats.length})</span>
                <span className="text-zinc-200">{formatINR(quote.subtotal)}</span>
              </div>
              {quote.discount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Promo Discount ({quote.promoCode})</span>
                  <span>-{formatINR(quote.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-400">
                <span>Convenience Fee</span>
                <span className="text-zinc-200">{formatINR(quote.convenienceFee)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>GST (18% on fee)</span>
                <span className="text-zinc-200">{formatINR(quote.gstAmount)}</span>
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between font-display text-base font-bold text-white">
                <span>Total Payable</span>
                <span>{formatINR(quote.totalAmount)}</span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isExpired || lockedSeats.length === 0}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 disabled:opacity-50 text-white font-display font-bold text-sm transition shadow-lg shadow-rose-500/25 flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting
              ? 'Processing Payment & Minting QR...'
              : `Pay ${quote ? formatINR(quote.totalAmount) : ''} & Confirm Seats`}
          </button>
          <p className="text-[10px] text-center text-zinc-500 font-mono">
            Idempotency Key: {idemKey}
          </p>
        </form>
      </div>
    </div>
  );
}
