'use client';
import React, { useState } from 'react';
import { QrCode, ShieldCheck, ShieldAlert, LogIn } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/useAuthStore';

export default function VerifyPage() {
  const { user, setAuthModalOpen } = useAuthStore();
  const [token, setToken] = useState('');
  const [gate, setGate] = useState('Gate A');
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');

  const isStaff = user && ['ORGANIZER', 'ADMIN'].includes((user.role || '').toUpperCase());

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-4">
        <QrCode className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#faf9fc]">Staff Gate Scanner</h1>
        <p className="text-sm text-[#aaaaba]">Sign in with an ORGANIZER or ADMIN account to verify and redeem signed QR passes.</p>
        <Button onClick={() => setAuthModalOpen(true)}><LogIn className="h-4 w-4" /> Sign in</Button>
      </Card>
    );
  }

  if (!isStaff) {
    return (
      <Card className="mx-auto max-w-lg p-10 text-center space-y-3">
        <ShieldAlert className="h-10 w-10 text-[#ff5665] mx-auto" />
        <h1 className="font-display text-xl font-bold text-[#faf9fc]">Staff permission required</h1>
        <p className="text-xs text-[#aaaaba]">Your account role ({user.role}) cannot access gate admission controls.</p>
      </Card>
    );
  }

  const run = async (val: string, checkIn: boolean) => {
    setToken(val);
    setErr('');
    try {
      const data = await api('/api/v1/tickets/verify', {
        method: 'POST',
        body: JSON.stringify({ tokenOrCode: val, checkIn, gate }),
      });
      setRes(data);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="space-y-1">
        <Badge variant="emerald"><QrCode className="h-3 w-3" /> Organizer Gate Console</Badge>
        <h1 className="font-display text-3xl font-bold text-[#faf9fc]">QR Ticket Scanner</h1>
        <p className="text-sm text-[#aaaaba]">Requires a cryptographically signed <code className="text-[#faf9fc]">BMS2.*</code> pass for admission check-in and atomically prevents repeat entry.</p>
      </div>

      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap gap-3 items-center">
            <label htmlFor="gate-select" className="text-xs text-[#aaaaba]">Gate</label>
            <select id="gate-select" value={gate} onChange={(e) => setGate(e.target.value)} className="min-h-[40px] rounded-xl border border-[#2b2b37] bg-[#0b0b10] px-3 text-xs text-[#faf9fc]">
              <option value="Gate A">Gate A</option>
              <option value="Gate B">Gate B</option>
              <option value="VIP Gate">VIP Gate</option>
            </select>
          </div>
          <textarea
            rows={3}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste full signed BMS2.* payload (required for check-in) or ticket code (read-only verify)"
            className="w-full rounded-xl border border-[#2b2b37] bg-[#0b0b10] p-3 text-xs font-mono text-[#faf9fc]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => run('BMS-DEMO2026-E6', false)}>Lookup Demo Code</Button>
              <Button size="sm" variant="destructive" onClick={() => run('BMS2.fake.000000000000000000000000', true)}>Test Forged Pass</Button>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => run(token, false)}>Verify Only</Button>
              <Button onClick={() => run(token, true)}>Verify &amp; Admit</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {err && <div className="rounded-xl border border-[#ff5665]/40 bg-[#ff5665]/10 p-3 text-xs text-[#ffd5d9]">{err}</div>}

      {res && (
        <Card className={`p-5 border ${res.valid ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-[#ff5665]/45 bg-[#ff5665]/10'}`}>
          <div className="flex items-start gap-3">
            {res.valid ? <ShieldCheck className="h-7 w-7 text-emerald-400 shrink-0" /> : <ShieldAlert className="h-7 w-7 text-[#ff5665] shrink-0" />}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-lg text-[#faf9fc]">{res.status}</span>
                <Badge variant={res.signatureVerified ? 'emerald' : 'rose'}>HMAC: {res.signatureVerified ? 'VALID' : 'INVALID'}</Badge>
              </div>
              <p className="text-sm text-[#faf9fc]">{res.message}</p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
