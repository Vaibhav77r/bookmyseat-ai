import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';

type Listener = (msg: any) => void;

interface WsContextValue {
  connected: boolean;
  onlineCount: number;
  subscribeShowtime: (showtimeId: string) => void;
  unsubscribeShowtime: (showtimeId: string) => void;
  onMessage: (listener: Listener) => () => void;
}

const WsContext = createContext<WsContextValue>({
  connected: false,
  onlineCount: 1,
  subscribeShowtime: () => {},
  unsubscribeShowtime: () => {},
  onMessage: () => () => {},
});

export function WsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<Listener>>(new Set());
  const joinedRoomsRef = useRef<Set<string>>(new Set());
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = useRef(0);
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);

  const sendJson = useCallback((payload: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    let closedByUnmount = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        attemptsRef.current = 0;
        setConnected(true);
        if (user?.id) sendJson({ type: 'auth', userId: user.id });
        for (const sid of joinedRoomsRef.current) {
          sendJson({ type: 'subscribe_showtime', showtimeId: sid });
        }
      };

      ws.onmessage = (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'connected' && typeof msg.onlineCount === 'number') {
          setOnlineCount(msg.onlineCount);
        }
        for (const fn of listenersRef.current) {
          fn(msg);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (!closedByUnmount) {
          const delay = Math.min(10000, 1000 * Math.pow(1.6, attemptsRef.current++));
          reconnectTimerRef.current = setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [sendJson]);

  useEffect(() => {
    if (connected && user?.id) {
      sendJson({ type: 'auth', userId: user.id });
    }
  }, [connected, user?.id, sendJson]);

  const subscribeShowtime = useCallback(
    (showtimeId: string) => {
      joinedRoomsRef.current.add(showtimeId);
      sendJson({ type: 'subscribe_showtime', showtimeId });
    },
    [sendJson]
  );

  const unsubscribeShowtime = useCallback(
    (showtimeId: string) => {
      joinedRoomsRef.current.delete(showtimeId);
      sendJson({ type: 'unsubscribe_showtime', showtimeId });
    },
    [sendJson]
  );

  const onMessage = useCallback((listener: Listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  return (
    <WsContext.Provider value={{ connected, onlineCount, subscribeShowtime, unsubscribeShowtime, onMessage }}>
      {children}
    </WsContext.Provider>
  );
}

export function useWs() {
  return useContext(WsContext);
}
