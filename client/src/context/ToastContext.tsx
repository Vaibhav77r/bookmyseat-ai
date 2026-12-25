import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, Zap } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info' | 'live';

interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastContextValue {
  push: (title: string, message?: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({ push: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (title: string, message?: string, kind: ToastKind = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setItems((prev) => [...prev.slice(-3), { id, kind, title, message }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const icon = (kind: ToastKind) => {
    if (kind === 'success') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (kind === 'error') return <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />;
    if (kind === 'live') return <Zap className="w-4 h-4 text-amber-400 shrink-0" />;
    return <Info className="w-4 h-4 text-sky-400 shrink-0" />;
  };

  const border = (kind: ToastKind) => {
    if (kind === 'success') return 'border-emerald-500/35';
    if (kind === 'error') return 'border-rose-500/40';
    if (kind === 'live') return 'border-amber-500/40';
    return 'border-white/10';
  };

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none">
        {items.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto glass-panel rounded-xl border ${border(item.kind)} p-3.5 shadow-2xl flex items-start gap-3 transition-all`}
          >
            <div className="mt-0.5">{icon(item.kind)}</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-zinc-100">{item.title}</p>
              {item.message && <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{item.message}</p>}
            </div>
            <button
              onClick={() => dismiss(item.id)}
              className="text-zinc-500 hover:text-zinc-200 transition"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
