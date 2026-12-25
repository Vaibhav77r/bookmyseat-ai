import { WebSocketServer, WebSocket } from 'ws';

let wss = null;
const showtimeRooms = new Map();
const userRooms = new Map();
const globalClients = new Set();

function addToRoom(map, key, ws) {
  if (!key) return;
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(ws);
}

function removeFromRoom(map, key, ws) {
  if (!key) return;
  const set = map.get(key);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) map.delete(key);
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // client disconnected mid-send
    }
  }
}

export function initWebSocket(httpServer) {
  wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.joinedShowtimes = new Set();
    ws.userId = null;
    globalClients.add(ws);

    safeSend(ws, {
      type: 'connected',
      timestamp: Date.now(),
      onlineCount: globalClients.size,
    });

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        safeSend(ws, { type: 'pong', timestamp: Date.now() });
        return;
      }

      if (msg.type === 'auth' && typeof msg.userId === 'string') {
        if (ws.userId && ws.userId !== msg.userId) {
          removeFromRoom(userRooms, ws.userId, ws);
        }
        ws.userId = msg.userId;
        addToRoom(userRooms, ws.userId, ws);
        return;
      }

      if (msg.type === 'subscribe_showtime' && typeof msg.showtimeId === 'string') {
        const sid = msg.showtimeId;
        addToRoom(showtimeRooms, sid, ws);
        ws.joinedShowtimes.add(sid);
        broadcastShowtimeViewerCount(sid);
        return;
      }

      if (msg.type === 'unsubscribe_showtime' && typeof msg.showtimeId === 'string') {
        const sid = msg.showtimeId;
        removeFromRoom(showtimeRooms, sid, ws);
        ws.joinedShowtimes.delete(sid);
        broadcastShowtimeViewerCount(sid);
        return;
      }
    });

    ws.on('close', () => {
      globalClients.delete(ws);
      if (ws.userId) {
        removeFromRoom(userRooms, ws.userId, ws);
      }
      for (const sid of ws.joinedShowtimes) {
        removeFromRoom(showtimeRooms, sid, ws);
        broadcastShowtimeViewerCount(sid);
      }
      ws.joinedShowtimes.clear();
    });
  });

  const interval = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);
  interval.unref();

  return wss;
}

export function getShowtimeViewerCount(showtimeId) {
  const set = showtimeRooms.get(showtimeId);
  return set ? set.size : 0;
}

export function broadcastShowtimeViewerCount(showtimeId) {
  const count = getShowtimeViewerCount(showtimeId);
  broadcastToShowtime(showtimeId, {
    type: 'viewer_count',
    showtimeId,
    count,
    timestamp: Date.now(),
  });
}

export function broadcastToShowtime(showtimeId, payload) {
  const set = showtimeRooms.get(showtimeId);
  if (!set) return;
  const enriched = { ...payload, showtimeId, timestamp: payload.timestamp || Date.now() };
  for (const ws of set) {
    safeSend(ws, enriched);
  }
}

export function broadcastGlobal(payload) {
  const enriched = { ...payload, timestamp: payload.timestamp || Date.now() };
  for (const ws of globalClients) {
    safeSend(ws, enriched);
  }
}

export function sendToUser(userId, payload) {
  const set = userRooms.get(userId);
  if (!set) return;
  const enriched = { ...payload, timestamp: payload.timestamp || Date.now() };
  for (const ws of set) {
    safeSend(ws, enriched);
  }
}

export function getWsStats() {
  return {
    connectedClients: globalClients.size,
    activeRooms: showtimeRooms.size,
    viewersByShowtime: Object.fromEntries(
      Array.from(showtimeRooms.entries()).map(([id, set]) => [id, set.size])
    ),
  };
}
