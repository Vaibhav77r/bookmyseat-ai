import { Link } from 'react-router-dom';
import { Ticket, ShieldCheck, Zap, Sparkles } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#070709] mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center">
              <Ticket className="w-4 h-4 text-white" />
            </div>
            <span className="font-display font-bold text-white">BookMySeat AI</span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-xs">
            Real-time SQLite-backed ticketing with atomic seat locking, live WebSocket synchronization, HMAC-signed QR passes, and 5 built-in AI engines.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="text-zinc-200 font-semibold">Platform</div>
            <div className="flex flex-col gap-1.5 text-zinc-400">
              <Link to="/" className="hover:text-white transition">Discover Events</Link>
              <Link to="/bookings" className="hover:text-white transition">My Tickets & Refunds</Link>
              <Link to="/verify" className="hover:text-white transition">QR Ticket Verifier</Link>
              <Link to="/organizer" className="hover:text-white transition">Analytics & Lab</Link>
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-zinc-200 font-semibold">Promo Codes</div>
            <div className="flex flex-col gap-1.5 text-zinc-400 font-mono text-[11px]">
              <span>FIRST100 · ₹100 off</span>
              <span>WEEKEND15 · 15% off</span>
              <span>CONCERT20 · 20% off</span>
              <span>IMAX50 · ₹120 off</span>
            </div>
          </div>
        </div>

        <div className="space-y-2 text-xs text-zinc-400">
          <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> ACID Transactional Locking (Zero Double-Booking)</div>
          <div className="flex items-center gap-2"><Zap className="w-4 h-4 text-amber-400" /> Live WebSocket Seat Map & Lock Sweeper</div>
          <div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-rose-400" /> Hybrid AI Recommendations & Demand Forecasting</div>
        </div>
      </div>
    </footer>
  );
}
