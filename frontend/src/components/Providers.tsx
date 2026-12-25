'use client';
import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { AuthModal } from '@/components/AuthModal';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 5000, refetchOnWindowFocus: false } },
  }));
  const hydrate = useAuthStore((s) => s.hydrate);
  const setQueryClient = useAuthStore((s) => s.setQueryClient);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    setQueryClient(client);
    hydrate();
    const onExpired = () => {
      logout();
      useAuthStore.setState({ sessionNotice: 'Your session expired. Sign in again to continue.', authModalOpen: true });
    };
    window.addEventListener('bms-session-expired', onExpired);
    return () => window.removeEventListener('bms-session-expired', onExpired);
  }, [client, hydrate, logout, setQueryClient]);

  return (
    <QueryClientProvider client={client}>
      {children}
      <AuthModal />
    </QueryClientProvider>
  );
}
