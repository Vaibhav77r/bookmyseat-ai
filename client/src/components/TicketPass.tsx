import React, { useState } from 'react';
import { Download, Printer, Copy, Check, MapPin, Calendar, Ban, ShieldCheck } from 'lucide-react';
import type { Booking, BookingTicket } from '../types';
import { formatDateTime, formatINR } from '../utils/format';

interface TicketPassProps {
  booking: Booking;
  ticket: BookingTicket;
}

export function TicketPass({ booking, ticket }: TicketPassProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(ticket.qrToken).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = ticket.qrDataUrl;
    a.download = `${ticket.ticketCode}.png`;
    a.click();
  };

  const isCancelled = ticket.status === 'cancelled';
  const isCheckedIn = Boolean(ticket.checkedInAt);

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border transition ${
        isCancelled
          ? 'bg-surface-900/60 border-zinc-800 opacity-75'
          : 'bg-gradient-to-br from-surface-850 to-surface-900 border-white/15 shadow-xl'
      }`}
    >
      <div className="ticket-notch-l hidden sm:block" />
      <div className="ticket-notch-r hidden sm:block" />

      <div className="flex flex-col sm:flex-row">
        {/* Left Ticket Details */}
        <div className="flex-1 p-5 flex gap-4">
          <img
            src={booking.posterUrl}
            alt={booking.eventTitle}
            className="w-20 h-28 rounded-xl object-cover shrink-0 border border-white/10"
          />
          <div className="min-w-0 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono text-zinc-400">{ticket.ticketCode}</span>
                {isCancelled ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                    <Ban className="w-3 h-3" /> CANCELLED
                  </span>
                ) : isCheckedIn ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                    ADMITTED
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> VERIFIED QR
                  </span>
                )}
              </div>
              <h4 className="font-display font-bold text-base text-white mt-1 truncate">
                {booking.eventTitle}
              </h4>
              <p className="text-xs text-zinc-400 flex items-center gap-1 mt-1 truncate">
                <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
                {booking.venueName} · {booking.screenName}
              </p>
              <p className="text-xs text-zinc-400 flex items-center gap-1 mt-0.5">
                <Calendar className="w-3 h-3 text-zinc-500 shrink-0" />
                {formatDateTime(booking.startTime)} · {booking.format}
              </p>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2 pt-3 mt-3 border-t border-dashed border-white/10">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Seat</span>
                <span className="font-display font-bold text-lg text-rose-300">{ticket.seatLabel}</span>
                <span className="text-[11px] text-zinc-400 ml-1.5">{ticket.zone}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                  {isCancelled ? 'Refunded' : 'Price'}
                </span>
                <span className="text-sm font-semibold text-zinc-100">
                  {formatINR(isCancelled ? ticket.refundAmount : ticket.seatPrice)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Perforated QR Section */}
        <div className="sm:w-48 p-4 border-t sm:border-t-0 sm:border-l border-dashed border-white/15 flex flex-col items-center justify-center bg-white/[0.02] gap-2">
          <div className={`p-2 rounded-xl bg-white ${isCancelled ? 'opacity-25 grayscale' : ''}`}>
            <img src={ticket.qrDataUrl} alt={`QR for ${ticket.ticketCode}`} className="w-28 h-28" />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleCopy}
              className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[10px] font-medium text-zinc-300 flex items-center gap-1 transition"
              title="Copy signed QR payload to test on Verify QR page"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Token'}
            </button>
            <button
              onClick={handleDownload}
              className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 transition"
              title="Download QR PNG"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => window.print()}
              className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300 transition"
              title="Print Ticket"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
