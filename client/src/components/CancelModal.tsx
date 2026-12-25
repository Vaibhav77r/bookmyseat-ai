import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, RotateCcw } from 'lucide-react';
import { apiFetch } from '../api';
import type { Booking } from '../types';
import { formatINR } from '../utils/format';

interface CancelModalProps {
  booking: Booking | null;
  onClose: () => void;
  onCancelled: (updatedBooking: Booking, refundSummary: any) => void;
}

export function CancelModal({ booking, onClose, onCancelled }: CancelModalProps) {
  const activeTickets = booking?.tickets.filter((t) => t.status === 'active' && !t.checkedInAt) || [];
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reason, setReason] = useState('Change of plans');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!booking) return;
    setSelectedIds(booking.tickets.filter((t) => t.status === 'active' && !t.checkedInAt).map((t) => t.id));
    setError('');
  }, [booking]);

  useEffect(() => {
    if (!booking || selectedIds.length === 0) {
      setPreview(null);
      return;
    }
    apiFetch(`/api/bookings/${booking.id}/cancel-preview`, {
      method: 'POST',
      body: JSON.stringify({ ticketIds: selectedIds }),
    })
      .then((d) => setPreview(d))
      .catch((err) => setError(err.message));
  }, [booking, selectedIds]);

  if (!booking) return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ booking: Booking; refund: any }>(`/api/bookings/${booking.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ ticketIds: selectedIds, reason }),
      });
      onCancelled(res.booking, res.refund);
    } catch (err: any) {
      setError(err.message || 'Cancellation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-surface-900 border border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-white">Cancel & Refund Tickets</h3>
            <p className="text-xs text-zinc-400">{booking.bookingRef} · {booking.eventTitle}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-300">
              Select seats to cancel (partial or full cancellation supported):
            </p>
            <div className="grid grid-cols-2 gap-2">
              {activeTickets.map((t) => {
                const checked = selectedIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggle(t.id)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      checked
                        ? 'bg-rose-500/15 border-rose-500/50 text-white'
                        : 'bg-surface-850 border-white/10 text-zinc-400'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">Seat {t.seatLabel}</div>
                    <div className="text-[11px] opacity-80">{t.zone} · {formatINR(t.seatPrice)}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Reason for cancellation</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-850 border border-white/10 text-xs text-white"
            >
              <option>Change of plans</option>
              <option>Booked wrong showtime</option>
              <option>Schedule conflict</option>
              <option>Attending with fewer guests</option>
            </select>
          </div>

          {preview && (
            <div className="rounded-xl bg-surface-850 border border-white/10 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-amber-300 font-semibold">
                <span>Policy Tier</span>
                <span>{preview.policy.percent}% Refund</span>
              </div>
              <p className="text-[11px] text-zinc-400">{preview.policy.note}</p>
              <div className="pt-2 border-t border-white/10 space-y-1">
                <div className="flex justify-between text-zinc-400">
                  <span>Net Paid for {preview.seatLabels.join(', ')}</span>
                  <span>{formatINR(preview.netPaidForSelected)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Cancellation Fee</span>
                  <span>-{formatINR(preview.cancellationFee)}</span>
                </div>
                <div className="flex justify-between font-display font-bold text-base text-emerald-400 pt-1">
                  <span>Estimated Refund</span>
                  <span>{formatINR(preview.refundAmount)}</span>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-200 transition"
            >
              Keep Tickets
            </button>
            <button
              disabled={busy || selectedIds.length === 0}
              onClick={handleConfirm}
              className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-xs font-bold text-white transition flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {busy ? 'Refunding...' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
