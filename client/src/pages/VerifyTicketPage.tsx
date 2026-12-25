import React, { useState } from 'react';
import { QrCode, ShieldCheck, ShieldAlert, CheckCircle2, Ban, UserCheck } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateTime } from '../utils/format';

export function VerifyTicketPage() {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const verify = async (tokenOrCode: string, checkIn = false) => {
    const val = tokenOrCode.trim();
    if (!val) return;
    setInput(val);
    setBusy(true);
    try {
      const res = await apiFetch('/api/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: val, checkIn }),
      });
      setResult(res);
    } catch (err: any) {
      setResult({ valid: false, status: 'error', error: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6 pb-20">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 uppercase tracking-wider">
          <QrCode className="w-4 h-4" /> Venue Check-In Console
        </div>
        <h1 className="font-display text-3xl font-bold text-white">QR Ticket Verification</h1>
        <p className="text-sm text-zinc-400">
          Validate HMAC-SHA256 cryptographic signatures, detect forged/cancelled passes, and mark attendees checked in.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          verify(input, false);
        }}
        className="rounded-2xl bg-surface-900 border border-white/10 p-5 space-y-4"
      >
        <div>
          <label className="text-xs text-zinc-400 block mb-1.5">
            Paste Signed QR Token (`BMS1...`), Ticket Code, or Booking Reference
          </label>
          <textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. BMS-DEMO01 or BMS1.eyJ2IjoxLC..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-surface-850 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-emerald-500 resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => verify('BMS-DEMO01', false)}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20"
            >
              Try valid: BMS-DEMO01
            </button>
            <button
              type="button"
              onClick={() => verify('BMS1.eyJ2IjoxLCJyZWYiOiJGQUtFIn0.tamperedsig123456789', false)}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 hover:bg-rose-500/20"
            >
              Test forged QR
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition disabled:opacity-50"
            >
              Verify Only
            </button>
            <button
              type="button"
              disabled={busy || !input.trim()}
              onClick={() => verify(input, true)}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition disabled:opacity-50 flex items-center gap-1.5"
            >
              <UserCheck className="w-4 h-4" /> Verify & Admit
            </button>
          </div>
        </div>
      </form>

      {result && (
        <div
          className={`rounded-2xl border p-6 space-y-4 ${
            result.valid
              ? 'bg-emerald-500/10 border-emerald-500/35'
              : result.status === 'already_checked_in'
                ? 'bg-amber-500/10 border-amber-500/35'
                : 'bg-rose-500/10 border-rose-500/35'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.valid ? (
              result.status === 'checked_in' ? (
                <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-8 h-8 text-emerald-400 shrink-0" />
              )
            ) : result.status === 'cancelled' ? (
              <Ban className="w-8 h-8 text-rose-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-8 h-8 text-rose-400 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-white uppercase tracking-wide">
                  {result.status?.replace(/_/g, ' ')}
                </h2>
                <span className="text-[11px] px-2 py-0.5 rounded bg-black/30 text-zinc-200 font-mono">
                  HMAC: {result.signatureVerified ? 'VALID' : 'FAILED'}
                </span>
              </div>
              <p className="text-sm text-zinc-200 mt-1">{result.message || result.error}</p>
            </div>
          </div>

          {result.ticket && (
            <div className="rounded-xl bg-black/30 border border-white/10 p-4 flex flex-col sm:flex-row gap-4 items-center">
              {result.ticket.qrDataUrl && (
                <img
                  src={result.ticket.qrDataUrl}
                  alt="Ticket QR"
                  className="w-28 h-28 rounded-xl bg-white p-1.5 shrink-0"
                />
              )}
              <div className="flex-1 space-y-1 text-xs text-zinc-300">
                <p className="font-display text-base font-bold text-white">{result.ticket.event_title}</p>
                <p>{result.ticket.venue_name} · {result.ticket.screen_name} ({result.ticket.city})</p>
                <p>{formatDateTime(result.ticket.start_time)} · {result.ticket.format}</p>
                <p className="pt-1 text-zinc-200">
                  <strong>Attendee:</strong> {result.ticket.attendee_name} ·{' '}
                  <strong>Seat:</strong> <span className="text-rose-300 font-bold">{result.ticket.seatLabel}</span> ({result.ticket.zone})
                </p>
                <p className="font-mono text-[11px] text-zinc-400">Code: {result.ticket.ticketCode}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
