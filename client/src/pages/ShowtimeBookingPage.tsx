import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Users,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  Flame,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { useWs } from '../context/WsContext';
import { useToast } from '../context/ToastContext';
import { SeatMap } from '../components/SeatMap';
import { SeatAdvisorPanel } from '../components/SeatAdvisorPanel';
import { CheckoutDrawer } from '../components/CheckoutDrawer';
import { DemandChartPanel } from '../components/DemandChartPanel';
import { TicketPass } from '../components/TicketPass';
import type {
  Booking,
  DemandForecast,
  Seat,
  SeatRecommendation,
  SeatStats,
  ShowtimeDetail,
} from '../types';
import { formatCountdown, formatDateTime, formatINR, getOrCreateSessionId } from '../utils/format';

export function ShowtimeBookingPage() {
  const { showtimeId } = useParams();
  const navigate = useNavigate();
  const { user, setAuthModalOpen } = useAuth();
  const { subscribeShowtime, unsubscribeShowtime, onMessage, connected } = useWs();
  const toast = useToast();

  const sessionId = useMemo(() => getOrCreateSessionId(), []);
  const [showtime, setShowtime] = useState<ShowtimeDetail | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [stats, setStats] = useState<SeatStats | null>(null);
  const [demand, setDemand] = useState<DemandForecast | null>(null);
  const [liveViewers, setLiveViewers] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busySeatId, setBusySeatId] = useState<string | null>(null);

  // AI Seat Advisor
  const [groupSize, setGroupSize] = useState(2);
  const [preference, setPreference] = useState('best');
  const [seatRecs, setSeatRecs] = useState<SeatRecommendation[]>([]);
  const [advisorSummary, setAdvisorSummary] = useState('');
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);

  // Checkout & Success state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const loadShowtime = useCallback(async () => {
    if (!showtimeId) return;
    try {
      const data = await apiFetch(`/api/showtimes/${showtimeId}?sessionId=${encodeURIComponent(sessionId)}`);
      setShowtime(data.showtime);
      setSeats(data.seats);
      setStats(data.stats);
      setDemand(data.demand);
      setLiveViewers(Math.max(1, data.showtime.liveViewers || 1));
    } catch (err: any) {
      toast.push('Could not load showtime', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showtimeId, sessionId]);

  const loadAdvisor = useCallback(async () => {
    if (!showtimeId) return;
    setAdvisorLoading(true);
    try {
      const data = await apiFetch('/api/ai/seat-recommendations', {
        method: 'POST',
        body: JSON.stringify({ showtimeId, groupSize, preference }),
      });
      setSeatRecs(data.recommendations || []);
      setAdvisorSummary(data.summary || '');
      if (data.recommendations?.[0]) {
        setHighlightedIds(data.recommendations[0].seatIds);
      } else {
        setHighlightedIds([]);
      }
    } catch {
      // ignore
    } finally {
      setAdvisorLoading(false);
    }
  }, [showtimeId, groupSize, preference]);

  useEffect(() => {
    loadShowtime();
  }, [loadShowtime, user?.id]);

  useEffect(() => {
    loadAdvisor();
  }, [loadAdvisor]);

  // WebSocket live room subscription & real-time patch updates
  useEffect(() => {
    if (!showtimeId) return;
    subscribeShowtime(showtimeId);

    const off = onMessage((msg) => {
      if (msg.showtimeId && msg.showtimeId !== showtimeId) return;

      if (msg.type === 'viewer_count') {
        setLiveViewers(Math.max(1, msg.count));
        return;
      }

      if (msg.type === 'seats_locked' || msg.type === 'seats_released' || msg.type === 'seats_booked' || msg.type === 'seats_expired') {
        const updates: Map<string, any> = new Map((msg.seats || []).map((s: any) => [s.id, s]));
        setSeats((prev) =>
          prev.map((seat) => {
            const u = updates.get(seat.id);
            if (!u) return seat;
            const mine =
              u.status === 'locked' &&
              ((u.lockSessionId && u.lockSessionId === sessionId) || (user?.id && u.lockedBy === user.id && !u.lockSessionId));
            return {
              ...seat,
              status: u.status,
              isLockedByMe: mine,
              lockExpiresAt: u.status === 'locked' ? u.lockExpiresAt : null,
              version: u.version || seat.version,
            };
          })
        );
        if (msg.stats) setStats(msg.stats);

        if (msg.type === 'seats_locked' && msg.actorSessionId && msg.actorSessionId !== sessionId) {
          const labels = (msg.seats || []).map((s: any) => s.seatLabel).join(', ');
          toast.push('Live Update', `Seat ${labels} was just held by another viewer.`, 'live');
        }
        if (msg.type === 'seats_expired' && msg.seats?.length) {
          toast.push('Seat Hold Expired', `${msg.seats.map((s: any) => s.seatLabel).join(', ')} returned to available.`, 'info');
        }
        if (msg.type === 'seats_booked') {
          loadAdvisor();
        }
      }

      if (msg.type === 'demand_updated') {
        apiFetch(`/api/ai/demand/showtime/${showtimeId}`)
          .then((d) => setDemand(d.forecast))
          .catch(() => {});
      }
    });

    return () => {
      off();
      unsubscribeShowtime(showtimeId);
    };
  }, [showtimeId, sessionId, user?.id, subscribeShowtime, unsubscribeShowtime, onMessage]);

  const myLockedSeats = useMemo(
    () => seats.filter((s) => s.status === 'locked' && s.isLockedByMe && (!s.lockExpiresAt || s.lockExpiresAt > nowMs)),
    [seats, nowMs]
  );

  const lockExpiresAt = useMemo(() => {
    if (myLockedSeats.length === 0) return null;
    return Math.min(...myLockedSeats.map((s) => s.lockExpiresAt || Infinity));
  }, [myLockedSeats]);

  const myTotal = useMemo(
    () => myLockedSeats.reduce((sum, s) => sum + s.price, 0),
    [myLockedSeats]
  );

  const handleToggleSeat = async (seat: Seat) => {
    if (!showtimeId) return;
    setBusySeatId(seat.id);
    try {
      if (seat.status === 'locked' && seat.isLockedByMe) {
        await apiFetch(`/api/showtimes/${showtimeId}/release`, {
          method: 'POST',
          body: JSON.stringify({ seatIds: [seat.id], sessionId }),
        });
      } else {
        const res = await apiFetch(`/api/showtimes/${showtimeId}/lock`, {
          method: 'POST',
          body: JSON.stringify({ seatIds: [seat.id], sessionId }),
        });
        if (res.ok) {
          setSeats((prev) =>
            prev.map((s) =>
              s.id === seat.id
                ? { ...s, status: 'locked', isLockedByMe: true, lockExpiresAt: res.lockExpiresAt }
                : s
            )
          );
          if (res.stats) setStats(res.stats);
        }
      }
    } catch (err: any) {
      toast.push(
        err.status === 409 ? 'Seat Already Taken!' : 'Lock failed',
        err.message,
        'error'
      );
      loadShowtime();
    } finally {
      setBusySeatId(null);
    }
  };

  const handleApplyRecommendation = async (rec: SeatRecommendation) => {
    if (!showtimeId) return;
    try {
      const res = await apiFetch(`/api/showtimes/${showtimeId}/lock`, {
        method: 'POST',
        body: JSON.stringify({ seatIds: rec.seatIds, sessionId }),
      });
      if (res.ok) {
        const lockedSet = new Set(rec.seatIds);
        setSeats((prev) =>
          prev.map((s) =>
            lockedSet.has(s.id)
              ? { ...s, status: 'locked', isLockedByMe: true, lockExpiresAt: res.lockExpiresAt }
              : s
          )
        );
        if (res.stats) setStats(res.stats);
        toast.push(
          `AI Pick Locked: ${rec.seatLabels.join(', ')}`,
          `Held for 5 minutes (${rec.score}/100 score).`,
          'success'
        );
      }
    } catch (err: any) {
      toast.push('Could not lock recommended block', err.message, 'error');
      loadShowtime();
      loadAdvisor();
    }
  };

  const handleReleaseAll = async () => {
    if (!showtimeId || myLockedSeats.length === 0) return;
    await apiFetch(`/api/showtimes/${showtimeId}/release`, {
      method: 'POST',
      body: JSON.stringify({ seatIds: myLockedSeats.map((s) => s.id), sessionId }),
    });
    toast.push('Locks Released', 'Seats are back in the live pool.', 'info');
  };

  const handleCheckoutClick = () => {
    if (!user) {
      toast.push('Sign in to complete booking', 'Your held seats stay locked while you sign in.', 'info');
      setAuthModalOpen(true);
      return;
    }
    setCheckoutOpen(true);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="h-[520px] rounded-3xl bg-surface-900 animate-pulse border border-white/5" />
      </div>
    );
  }

  if (!showtime) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Showtime not found</h2>
        <Link to="/" className="text-rose-400 underline">Back to Home</Link>
      </div>
    );
  }

  // Confirmed Ticket Celebration View
  if (confirmedBooking) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-6 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Booking Confirmed!</h1>
          <p className="text-sm text-zinc-300">
            Reference <span className="font-mono font-bold text-emerald-300">{confirmedBooking.bookingRef}</span> · Paid{' '}
            {formatINR(confirmedBooking.totalAmount)} via {confirmedBooking.payment.maskedInstrument}
          </p>
        </div>

        <div id="printable-ticket" className="space-y-4">
          {confirmedBooking.tickets.map((tkt) => (
            <TicketPass key={tkt.id} booking={confirmedBooking} ticket={tkt} />
          ))}
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            onClick={() => navigate('/bookings')}
            className="px-6 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold transition"
          >
            View All My Tickets
          </button>
          <button
            onClick={() => navigate('/verify')}
            className="px-6 py-2.5 rounded-xl bg-surface-850 border border-white/10 hover:border-white/25 text-zinc-100 text-sm font-semibold transition"
          >
            Verify QR Code
          </button>
          <button
            onClick={() => {
              setConfirmedBooking(null);
              loadShowtime();
              loadAdvisor();
            }}
            className="px-6 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm font-medium transition"
          >
            Book More Seats
          </button>
        </div>
      </div>
    );
  }

  const remainingMs = lockExpiresAt ? Math.max(0, lockExpiresAt - nowMs) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-28">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            to={`/event/${showtime.eventSlug || showtime.eventId}`}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to {showtime.eventTitle}
          </Link>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {showtime.eventTitle}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            {showtime.venueName} · {showtime.screenName} · {showtime.format} · {formatDateTime(showtime.startTime)}
          </p>
        </div>

        {/* Live Telemetry Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            {stats?.available ?? 0} / {stats?.total ?? 0} Open
          </span>
          <span className="px-3 py-1.5 rounded-full text-xs font-medium bg-surface-900 border border-white/10 text-zinc-300 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-sky-400" /> {liveViewers} watching live
          </span>
          {demand && (
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-200 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" /> {demand.sellOutProbability}% sell-out risk
            </span>
          )}
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-6">
          <SeatMap
            showtime={showtime}
            seats={seats}
            highlightedSeatIds={new Set(highlightedIds)}
            onToggleSeat={handleToggleSeat}
            busySeatId={busySeatId}
          />

          {demand && <DemandChartPanel forecast={demand} compact />}
        </div>

        <div className="space-y-4">
          {/* Active Lock Summary Card */}
          <div className="rounded-2xl bg-surface-900 border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-rose-400" /> Your Held Seats ({myLockedSeats.length})
              </h3>
              {myLockedSeats.length > 0 && (
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {formatCountdown(remainingMs)}
                </span>
              )}
            </div>

            {myLockedSeats.length === 0 ? (
              <p className="text-xs text-zinc-400 leading-relaxed">
                Click any available seat on the map or use the <span className="text-emerald-300 font-medium">AI Seat Advisor</span> below to lock seats for 5 minutes.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {myLockedSeats.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => handleToggleSeat(s)}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 transition"
                      title="Click to release seat"
                    >
                      {s.seatLabel} · {formatINR(s.price)} ×
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
                  <div>
                    <span className="text-[11px] text-zinc-400 block">Subtotal</span>
                    <span className="font-display text-lg font-bold text-white">{formatINR(myTotal)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleReleaseAll}
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition"
                      title="Release all held seats"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={handleCheckoutClick}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white text-xs font-bold transition shadow-lg shadow-rose-500/25"
                    >
                      Proceed to Pay →
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* AI Seat Advisor */}
          <SeatAdvisorPanel
            groupSize={groupSize}
            setGroupSize={setGroupSize}
            preference={preference}
            setPreference={setPreference}
            recommendations={seatRecs}
            summary={advisorSummary}
            loading={advisorLoading}
            onHighlight={setHighlightedIds}
            onApply={handleApplyRecommendation}
            activeHighlightKey={highlightedIds.join(',')}
          />
        </div>
      </div>

      {/* Floating Bottom Bar on Mobile/Desktop when seats selected */}
      {myLockedSeats.length > 0 && !checkoutOpen && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl glass-panel border border-rose-500/35 rounded-2xl p-3 px-4 shadow-2xl flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {myLockedSeats.map((s) => s.seatLabel).join(', ')} ({myLockedSeats.length})
            </div>
            <div className="text-[11px] text-rose-300 font-mono flex items-center gap-1.5">
              <Clock className="w-3 h-3" /> Hold expires in {formatCountdown(remainingMs)} · {formatINR(myTotal)}
            </div>
          </div>
          <button
            onClick={handleCheckoutClick}
            className="px-5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-display font-bold text-xs shrink-0 transition"
          >
            Checkout →
          </button>
        </div>
      )}

      {user && (
        <CheckoutDrawer
          open={checkoutOpen}
          onClose={() => setCheckoutOpen(false)}
          showtime={showtime}
          lockedSeats={myLockedSeats}
          lockExpiresAt={lockExpiresAt}
          user={user}
          onSuccess={(booking) => {
            setCheckoutOpen(false);
            setConfirmedBooking(booking);
            toast.push('Booking Confirmed!', `QR passes generated for ${booking.bookingRef}`, 'success');
          }}
        />
      )}
    </div>
  );
}
