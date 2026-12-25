'use client';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles, Lock, ShieldCheck, AlertTriangle, CheckCircle2, ArrowLeft,
  Clock, Users, Star, Radio, XCircle,
} from 'lucide-react';
import { api } from '@/lib/api';
import {
  calculateQuote, createInventorySocket, freshToken, holdSeats, initiateCheckout,
  loadRazorpayScript, releaseSeats, settleDemoCheckout, verifyProviderCheckout, CheckoutOrder,
} from '@/lib/checkout';
import { formatDt, formatINR } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

function EventDetailInner() {
  const { slug } = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const preferredCity = searchParams.get('city') || '';
  const router = useRouter();
  const { user, setAuthModalOpen } = useAuthStore();

  const [detail, setDetail] = useState<any>(null);
  const [selectedSt, setSelectedSt] = useState<string>('');
  const [seatData, setSeatData] = useState<any>(null);
  const [smartSeats, setSmartSeats] = useState<any[]>([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [lockToken, setLockToken] = useState<string>(() => freshToken('lk'));
  const [lockExpiresAt, setLockExpiresAt] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);

  const [promoCode, setPromoCode] = useState('');
  const [rewardPoints, setRewardPoints] = useState(0);
  const [payConfig, setPayConfig] = useState<{ mode: string; enabled: boolean; razorpayKeyId: string }>({
    mode: 'DISABLED', enabled: false, razorpayKeyId: '',
  });
  const [pendingOrder, setPendingOrder] = useState<CheckoutOrder | null>(null);
  const [demand, setDemand] = useState<any>(null);
  const [reviews, setReviews] = useState<any>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [wsOnline, setWsOnline] = useState(false);

  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const idemKeyRef = useRef<string>(freshToken('idem'));

  useEffect(() => {
    api('/api/v1/payments/config').then((c) => setPayConfig(c)).catch(() => {});
    api(`/api/v1/events/${slug}`).then((d) => {
      setDetail(d);
      const cityMatch = preferredCity
        ? (d.showtimes || []).find((s: any) => s.city?.toLowerCase() === preferredCity.toLowerCase())
        : null;
      const first = cityMatch || d.showtimes?.[0];
      if (first) setSelectedSt(first.id);
    }).catch((e) => setStatusMsg({ type: 'err', text: e.message }));
    api(`/api/v1/events/${slug}/reviews`).then((r) => setReviews(r)).catch(() => {});
  }, [slug, preferredCity]);

  useEffect(() => {
    if (!user) {
      setRewardPoints(0);
      return;
    }
    api('/api/v1/me/dashboard')
      .then((d) => setRewardPoints(d?.rewards?.points || 0))
      .catch(() => {});
  }, [user?.id]);

  const loadSeats = useCallback(async (stId: string, evId: string) => {
    try {
      const [sd, sm] = await Promise.all([
        api(`/api/v1/events/${evId}/seats?showtimeId=${stId}`),
        api(`/api/v1/showtimes/${stId}/smart-seats?count=2`),
      ]);
      setSeatData(sd);
      setSmartSeats(sm.recommendations || []);
    } catch {
      // keep existing view on transient refresh error
    }
  }, []);

  useEffect(() => {
    if (!selectedSt || !detail?.event?.id) return;
    loadSeats(selectedSt, detail.event.id);
    api(`/api/v1/ai/demand-prediction?showtimeId=${selectedSt}`).then((d) => setDemand(d.prediction)).catch(() => {});
  }, [selectedSt, detail?.event?.id, loadSeats]);

  // WebSocket invalidations + adaptive polling (20s online / 7s disconnected)
  useEffect(() => {
    if (!selectedSt || !detail?.event?.id) return;
    const stopWs = createInventorySocket((msg) => {
      if (!msg.showtimeId || msg.showtimeId === selectedSt) {
        loadSeats(selectedSt, detail.event.id);
      }
    }, setWsOnline);
    return stopWs;
  }, [selectedSt, detail?.event?.id, loadSeats]);

  useEffect(() => {
    if (!selectedSt || !detail?.event?.id) return;
    const interval = setInterval(() => loadSeats(selectedSt, detail.event.id), wsOnline ? 20000 : 7000);
    return () => clearInterval(interval);
  }, [wsOnline, selectedSt, detail?.event?.id, loadSeats]);

  // Countdown driven by server lockExpiresAt
  useEffect(() => {
    if (!lockExpiresAt) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.floor((lockExpiresAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left === 0 && !pendingOrder) {
        setSelectedSeatIds([]);
        setLockExpiresAt(null);
        setStatusMsg({ type: 'err', text: 'Your temporary seat hold expired. Please re-select available seats.' });
        if (selectedSt && detail?.event?.id) loadSeats(selectedSt, detail.event.id);
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [lockExpiresAt, pendingOrder, selectedSt, detail?.event?.id, loadSeats]);

  const rows = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of seatData?.seats || []) {
      if (!map.has(s.rowLabel)) map.set(s.rowLabel, []);
      map.get(s.rowLabel)!.push(s);
    }
    return Array.from(map.entries());
  }, [seatData]);

  const zones = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of seatData?.seats || []) {
      if (!map.has(s.zone)) map.set(s.zone, s.price);
    }
    return Array.from(map.entries());
  }, [seatData]);

  const ensureSignedIn = () => {
    if (!user) {
      setAuthModalOpen(true);
      return false;
    }
    return true;
  };

  const toggleSeat = async (seat: any) => {
    if (!ensureSignedIn() || busy || pendingOrder) return;
    if (seat.status === 'BOOKED') return;
    const isMine = selectedSeatIds.includes(seat.id);
    setBusy(true);
    try {
      if (isMine) {
        await releaseSeats(selectedSt, [seat.id], lockToken);
        const next = selectedSeatIds.filter((id) => id !== seat.id);
        setSelectedSeatIds(next);
        if (next.length === 0) setLockExpiresAt(null);
        setStatusMsg({ type: 'ok', text: `Released seat ${seat.seatLabel}.` });
      } else {
        const res = await holdSeats(selectedSt, [seat.id], lockToken);
        setSelectedSeatIds((prev) => [...prev, seat.id]);
        setLockExpiresAt(res.lockExpiresAt);
        idemKeyRef.current = freshToken('idem');
        setStatusMsg({ type: 'ok', text: `Held seat ${seat.seatLabel} until countdown ends.` });
      }
      await loadSeats(selectedSt, detail.event.id);
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const releaseAllHeld = async () => {
    if (!selectedSeatIds.length || pendingOrder) return;
    setBusy(true);
    try {
      await releaseSeats(selectedSt, selectedSeatIds, lockToken);
      setSelectedSeatIds([]);
      setLockExpiresAt(null);
      setLockToken(freshToken('lk'));
      setStatusMsg({ type: 'ok', text: 'Released your held seats.' });
      await loadSeats(selectedSt, detail.event.id);
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const applySmartPick = async (rec: any) => {
    if (!ensureSignedIn() || busy || pendingOrder) return;
    setBusy(true);
    try {
      const res = await holdSeats(selectedSt, rec.seatIds, lockToken);
      setSelectedSeatIds(rec.seatIds);
      setLockExpiresAt(res.lockExpiresAt);
      idemKeyRef.current = freshToken('idem');
      setStatusMsg({ type: 'ok', text: `Smart pick held ${rec.seatLabels.join(', ')} (score ${rec.score}/100).` });
      await loadSeats(selectedSt, detail.event.id);
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const launchRazorpay = async (ord: CheckoutOrder) => {
    const ok = await loadRazorpayScript();
    if (!ok) throw new Error('Unable to load Razorpay Checkout SDK.');
    const rzp = new (window as any).Razorpay({
      key: ord.razorpayKeyId,
      amount: ord.amountPaise,
      currency: ord.currency,
      name: 'BookMySeat AI',
      description: `${detail.event.title} (${selectedSeatIds.length} seat(s))`,
      order_id: ord.orderId,
      theme: { color: '#ff5665' },
      handler: async (resp: any) => {
        try {
          setBusy(true);
          const verified: any = await verifyProviderCheckout(
            ord.bookingId, resp.razorpay_payment_id, resp.razorpay_signature
          );
          setStatusMsg({ type: 'ok', text: `Payment verified! Ref ${verified.booking.bookingRef}` });
          setPendingOrder(null);
          setSelectedSeatIds([]);
          setLockExpiresAt(null);
          router.push('/tickets');
        } catch (err: any) {
          setStatusMsg({ type: 'err', text: err.message });
        } finally {
          setBusy(false);
        }
      },
      modal: {
        ondismiss: () => {
          setBusy(false);
          setStatusMsg({ type: 'err', text: 'Checkout dismissed. Your seats remain held until timer expires — click Resume Payment to finish.' });
        },
      },
    });
    rzp.open();
  };

  const startCheckout = async () => {
    if (!ensureSignedIn() || busy || selectedSeatIds.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const ord = pendingOrder || await initiateCheckout(
        selectedSt, selectedSeatIds, lockToken, idemKeyRef.current, promoCode
      );
      setPendingOrder(ord);
      if (ord.holdUntil) setLockExpiresAt(new Date(ord.holdUntil).getTime());

      if (ord.mode === 'DEMO') {
        setBusy(false);
        return; // Render explicit DEMO approval/decline panel
      }
      if (ord.mode === 'DISABLED') {
        setBusy(false);
        setStatusMsg({ type: 'err', text: 'Online payments are currently disabled on this server.' });
        return;
      }
      await launchRazorpay(ord);
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
      setBusy(false);
      await loadSeats(selectedSt, detail.event.id);
    }
  };

  const handleDemoSettlement = async (outcome: 'approve' | 'decline') => {
    if (!pendingOrder) return;
    setBusy(true);
    try {
      const res: any = await settleDemoCheckout(pendingOrder.bookingId, outcome, 'DEMO_UPI');
      if (outcome === 'approve') {
        setStatusMsg({ type: 'ok', text: `DEMO booking confirmed! Ref ${res.booking.bookingRef}` });
        setPendingOrder(null);
        setSelectedSeatIds([]);
        setLockExpiresAt(null);
        router.push('/tickets');
      } else {
        setPendingOrder(null);
        setSelectedSeatIds([]);
        setLockExpiresAt(null);
        setStatusMsg({ type: 'err', text: res.error || 'Simulated payment declined — seats released.' });
        await loadSeats(selectedSt, detail.event.id);
      }
    } catch (e: any) {
      setPendingOrder(null);
      setSelectedSeatIds([]);
      setLockExpiresAt(null);
      setStatusMsg({ type: 'err', text: e.message });
      await loadSeats(selectedSt, detail.event.id);
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureSignedIn()) return;
    try {
      const updated = await api(`/api/v1/events/${detail.event.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
      });
      setReviews(updated);
      setReviewComment('');
      setStatusMsg({ type: 'ok', text: 'Review saved.' });
    } catch (ex: any) {
      setStatusMsg({ type: 'err', text: ex.message });
    }
  };

  const startGroupForShow = async () => {
    if (!ensureSignedIn()) return;
    try {
      const res = await api('/api/v1/group-bookings', {
        method: 'POST',
        body: JSON.stringify({
          showtimeId: selectedSt,
          eventId: detail.event.id,
          title: `${detail.event.title} Group`,
          maxMembers: 6,
        }),
      });
      router.push(`/group?code=${encodeURIComponent(res.group.inviteCode)}`);
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
    }
  };

  const joinShowWaitlist = async () => {
    if (!ensureSignedIn()) return;
    try {
      const res = await api('/api/v1/waitlist/join', {
        method: 'POST',
        body: JSON.stringify({ eventId: detail.event.id, showtimeId: selectedSt, requestedSeats: 2 }),
      });
      setStatusMsg({ type: 'ok', text: `Joined waitlist at position #${res.position}.` });
    } catch (e: any) {
      setStatusMsg({ type: 'err', text: e.message });
    }
  };

  if (!detail) return <div className="py-20 text-center text-[#aaaaba]">Loading event details...</div>;

  const ev = detail.event;
  const activeShow = detail.showtimes.find((s: any) => s.id === selectedSt);
  const selectedSeats = (seatData?.seats || []).filter((s: any) => selectedSeatIds.includes(s.id));
  const subtotal = selectedSeats.reduce((sum: number, s: any) => sum + s.price, 0);
  const quote = calculateQuote(subtotal, promoCode, rewardPoints);
  const countdownText = `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-xs text-[#aaaaba] hover:text-[#faf9fc]">
        <ArrowLeft className="h-4 w-4" /> Back to Discover
      </Link>

      {/* Event Summary Header */}
      <div className="flex flex-col md:flex-row gap-6 items-start">
        <img src={ev.posterUrl} alt={ev.title} className="w-40 sm:w-48 aspect-[2/3] rounded-2xl object-cover border border-[#2b2b37]" />
        <div className="space-y-3 flex-1 min-w-0">
          <div className="flex flex-wrap gap-2">
            <Badge className="capitalize">{ev.category}</Badge>
            <Badge variant="slate">{ev.language}</Badge>
            {detail.reviewCount > 0 ? (
              <Badge variant="emerald"><Star className="h-3 w-3 fill-emerald-300" /> {detail.ratingAverage} ({detail.reviewCount} reviews)</Badge>
            ) : (
              <Badge variant="blue">New</Badge>
            )}
            {ev.flashSale && <Badge variant="amber">Flash Sale Event</Badge>}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#faf9fc]">{ev.title}</h1>
          <p className="text-[#aaaaba] text-sm max-w-2xl leading-relaxed">{ev.description}</p>
          <div className="flex flex-wrap gap-2 pt-2">
            {detail.showtimes.length === 0 ? (
              <p className="text-xs text-amber-300">No future showtimes currently scheduled.</p>
            ) : (
              detail.showtimes.map((st: any) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    if (pendingOrder) return;
                    setSelectedSt(st.id);
                    setSelectedSeatIds([]);
                    setLockExpiresAt(null);
                    setLockToken(freshToken('lk'));
                  }}
                  className={`rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                    selectedSt === st.id
                      ? 'border-[#ff5665] bg-[#ff5665]/15 text-[#faf9fc]'
                      : 'border-[#2b2b37] bg-[#15151e] text-[#aaaaba] hover:border-[#ff5665]/50'
                  }`}
                >
                  <div className="font-semibold text-[#faf9fc]">{st.venueName} · {st.city}</div>
                  <div className="text-[11px] text-[#aaaaba]">
                    {formatDt(st.startTime)} · {st.availableSeats === 0 ? 'Sold out' : `${st.availableSeats} open · from ${formatINR(st.startingPrice)}`}
                  </div>
                </button>
              ))
            )}
          </div>
          {activeShow && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={startGroupForShow}><Users className="h-3.5 w-3.5" /> Start Group Booking</Button>
              {activeShow.availableSeats === 0 && (
                <Button size="sm" onClick={joinShowWaitlist}><Clock className="h-3.5 w-3.5" /> Join Waitlist</Button>
              )}
            </div>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 text-xs flex items-center gap-2 ${
            statusMsg.type === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-[#ff5665]/45 bg-[#ff5665]/10 text-[#ffd5d9]'
          }`}
        >
          {statusMsg.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Seat Map & Checkout Column */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-[#faf9fc]">Seat map</h2>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 text-[#aaaaba]">
                  <Radio className={`h-3.5 w-3.5 ${wsOnline ? 'text-emerald-400' : 'text-amber-400'}`} />
                  {wsOnline ? 'Live updates' : 'Polling (7s)'}
                </span>
                {seatData?.stats && (
                  <>
                    <Badge variant="emerald">{seatData.stats.available} Open</Badge>
                    <Badge variant="amber">{seatData.stats.locked} Held</Badge>
                    <Badge variant="slate">{seatData.stats.booked} Sold</Badge>
                  </>
                )}
              </div>
            </div>
            {zones.length > 0 && (
              <div className="flex flex-wrap gap-3 text-[11px] text-[#aaaaba]">
                {zones.map(([z, p]) => (
                  <span key={z} className="rounded-md border border-[#2b2b37] bg-[#0b0b10] px-2.5 py-1">
                    {z}: <strong className="text-[#faf9fc]">{formatINR(p)}</strong>
                  </span>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="overflow-x-auto pb-2">
              <div className="mx-auto mb-5 max-w-md rounded-full border-t-4 border-[#ff5665] pt-1.5 text-center text-[10px] tracking-[0.25em] text-[#aaaaba]">
                {seatData?.venue?.stageLabel || 'SCREEN / STAGE'}
              </div>
              <div className="space-y-2 min-w-[440px]">
                {rows.map(([rowLbl, list]) => (
                  <div key={rowLbl} className="flex items-center justify-center gap-2">
                    <span className="w-5 text-right font-mono text-xs text-[#aaaaba]">{rowLbl}</span>
                    <div className="flex gap-1.5">
                      {list.map((seat) => {
                        const isMine = selectedSeatIds.includes(seat.id);
                        const isBooked = seat.status === 'BOOKED';
                        const isOtherLock = seat.status === 'LOCKED' && !isMine;
                        const label = `Seat ${seat.seatLabel}, ${seat.zone}, ${formatINR(seat.price)}, ${
                          isMine ? 'selected by you' : isBooked ? 'sold' : isOtherLock ? 'temporarily held' : 'available'
                        }`;
                        return (
                          <button
                            key={seat.id}
                            type="button"
                            aria-label={label}
                            aria-pressed={isMine}
                            disabled={isBooked || isOtherLock || busy || Boolean(pendingOrder)}
                            onClick={() => toggleSeat(seat)}
                            title={label}
                            className={`h-9 w-9 rounded-lg border text-[11px] font-bold transition ${
                              isMine
                                ? 'bg-[#ff5665] border-white text-white'
                                : isBooked
                                  ? 'bg-[#0b0b10] border-[#2b2b37]/60 text-[#2b2b37] cursor-not-allowed'
                                  : isOtherLock
                                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 cursor-not-allowed'
                                    : 'bg-[#0b0b10] border-[#2b2b37] text-[#faf9fc] hover:border-[#ff5665]'
                            }`}
                          >
                            {isOtherLock ? <Lock className="h-3 w-3 mx-auto" /> : seat.colIndex}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-4 border-t border-[#2b2b37] pt-3 text-[11px] text-[#aaaaba]">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-[#2b2b37] bg-[#0b0b10]" /> Available</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#ff5665]" /> Selected by you</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-amber-500/50 bg-amber-500/20" /> Held</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-[#0b0b10] border border-[#2b2b37]/60" /> Sold</span>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {/* Smart Seat Suggestions */}
          <Card>
            <CardHeader>
              <h3 className="font-display text-sm font-bold text-[#faf9fc] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#ff5665]" /> Smart seat suggestions
              </h3>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {smartSeats.length === 0 ? (
                <p className="text-xs text-[#aaaaba]">No contiguous pair left — join the waitlist above if sold out.</p>
              ) : (
                smartSeats.map((rec, i) => (
                  <div key={i} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#faf9fc]">{rec.seatLabels.join(', ')} · {rec.zone}</span>
                      <Badge variant="emerald">{rec.score}/100</Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#aaaaba]">
                      <span>{formatINR(rec.totalPrice)}</span>
                      <Button size="sm" disabled={busy || Boolean(pendingOrder)} onClick={() => applySmartPick(rec)}>Hold Pair</Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Checkout & Quote */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#faf9fc] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#ff5665]" /> Checkout summary
                </h3>
                {lockExpiresAt && remainingSec > 0 && (
                  <Badge variant="amber"><Clock className="h-3 w-3" /> {countdownText}</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between text-[#aaaaba]">
                <span>Seats</span>
                <strong className="text-[#faf9fc]">{selectedSeats.map((s: any) => s.seatLabel).join(', ') || 'None'}</strong>
              </div>
              <div className="flex justify-between text-[#aaaaba]">
                <span>Subtotal</span>
                <span className="text-[#faf9fc]">{formatINR(quote.subtotal)}</span>
              </div>
              {quote.discount > 0 && (
                <div className="flex justify-between text-emerald-300">
                  <span>Promo ({quote.appliedPromo})</span>
                  <span>−{formatINR(quote.discount)}</span>
                </div>
              )}
              {quote.subtotal > 0 && (
                <>
                  <div className="flex justify-between text-[#aaaaba]">
                    <span>Convenience fee</span>
                    <span className="text-[#faf9fc]">{formatINR(quote.fee)}</span>
                  </div>
                  <div className="flex justify-between text-[#aaaaba]">
                    <span>GST (18% of fee)</span>
                    <span className="text-[#faf9fc]">{formatINR(quote.gst)}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#2b2b37] pt-2 text-sm font-bold text-[#faf9fc]">
                    <span>Total</span>
                    <span>{formatINR(quote.total)}</span>
                  </div>
                </>
              )}

              <input
                aria-label="Promo code"
                value={promoCode}
                disabled={Boolean(pendingOrder)}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="FIRST100 / WEEKEND15 / MEMBER"
                className="w-full min-h-[42px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 text-xs font-mono text-[#faf9fc]"
              />
              {quote.promoError && <p className="text-[11px] text-[#ff9da6]">{quote.promoError}</p>}

              {selectedSeatIds.length > 0 && !pendingOrder && (
                <button
                  type="button"
                  onClick={releaseAllHeld}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1 text-[11px] text-[#aaaaba] hover:text-[#ff5665]"
                >
                  <XCircle className="h-3.5 w-3.5" /> Release held seats
                </button>
              )}

              {pendingOrder?.mode === 'DEMO' ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2.5">
                  <div className="text-[11px] font-semibold text-amber-200">
                    DEMO Simulation — No Real Charge · Ref {pendingOrder.bookingRef}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" disabled={busy} onClick={() => handleDemoSettlement('approve')}>Approve</Button>
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => handleDemoSettlement('decline')}>Decline</Button>
                  </div>
                </div>
              ) : (
                <Button
                  disabled={busy || selectedSeatIds.length === 0 || Boolean(quote.promoError) || payConfig.mode === 'DISABLED'}
                  onClick={startCheckout}
                  className="w-full"
                >
                  {busy
                    ? 'Processing...'
                    : payConfig.mode === 'DISABLED'
                    ? 'Payments currently disabled'
                    : pendingOrder
                    ? 'Resume Payment'
                    : payConfig.mode === 'DEMO'
                    ? 'Continue (DEMO Simulation)'
                    : `Pay ${formatINR(quote.total)} (${payConfig.mode})`}
                </Button>
              )}
              <p className="text-[10px] text-[#aaaaba] text-center">Payment mode: <strong className="text-[#faf9fc]">{payConfig.mode}</strong></p>
            </CardContent>
          </Card>

          {/* Demand Forecast */}
          {demand && (
            <Card className="p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#faf9fc]">Occupancy forecast</span>
                <Badge variant={demand.demandClassification === 'SURGE' ? 'rose' : 'blue'}>{demand.demandClassification}</Badge>
              </div>
              <p className="text-[#aaaaba]">Score: {demand.predictedDemandScore}/100 · Model: {demand.modelVersion}</p>
            </Card>
          )}
        </div>
      </div>

      {/* Member Reviews & Extractive Highlights */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-[#faf9fc]">
              Member reviews ({reviews?.reviewCount || 0})
            </h3>
            {reviews?.reviewCount > 0 && (
              <Badge variant="emerald">Average {reviews.averageRating} / 5</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {reviews?.highlights?.length > 0 && (
            <div className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ff5665]">
                Extractive highlights (word-frequency sentences from latest reviews)
              </div>
              <ul className="list-disc pl-5 text-xs text-[#faf9fc] space-y-1">
                {reviews.highlights.map((h: string, i: number) => <li key={i}>{h}</li>)}
              </ul>
            </div>
          )}

          <form onSubmit={submitReview} className="space-y-3 border-b border-[#2b2b37] pb-5">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="rev-rating" className="text-xs text-[#aaaaba]">Your rating</label>
              <select
                id="rev-rating"
                value={reviewRating}
                onChange={(e) => setReviewRating(Number(e.target.value))}
                className="min-h-[38px] rounded-lg border border-[#2b2b37] bg-[#0b0b10] px-3 text-xs text-[#faf9fc]"
              >
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
              </select>
            </div>
            <textarea
              rows={2}
              required
              maxLength={1200}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder={user ? 'Share your thoughts (one review per account, editable anytime)...' : 'Sign in to post a review...'}
              className="w-full rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 text-xs text-[#faf9fc]"
            />
            <Button type="submit" size="sm" variant="secondary">Save review</Button>
          </form>

          {(!reviews?.reviews || reviews.reviews.length === 0) ? (
            <p className="text-xs text-[#aaaaba]">No member reviews yet. Be the first to share one.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reviews.reviews.map((r: any, idx: number) => (
                <div key={idx} className="rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-[#faf9fc]">{r.authorName}</span>
                    <Badge variant="emerald">{r.rating} ★</Badge>
                  </div>
                  <p className="text-[#aaaaba] leading-relaxed">{r.comment}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function EventDetailPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-[#aaaaba]">Loading event...</div>}>
      <EventDetailInner />
    </Suspense>
  );
}
