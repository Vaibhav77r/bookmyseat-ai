export function formatINR(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatShowDate(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatShowTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatDateTime(ms: number): string {
  return `${formatShowDate(ms)}, ${formatShowTime(ms)}`;
}

export function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getOrCreateSessionId(): string {
  const key = 'bms_session_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `sess_${Math.random().toString(36).slice(2, 11)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

export function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    movie: 'Movie',
    concert: 'Concert',
    comedy: 'Comedy',
    theatre: 'Theatre',
    sports: 'Esports & Live',
  };
  return map[cat] || cat;
}

export function demandToneClasses(level: string): string {
  switch (level) {
    case 'Near Sell-Out':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
    case 'Surge':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'High':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
    case 'Steady':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    default:
      return 'bg-zinc-500/15 text-zinc-300 border-zinc-500/35';
  }
}
