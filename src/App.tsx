import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ArenaId,
  ClientMessage,
  PlayerInput,
  RoomSnapshot,
  ServerMessage,
} from '../shared/gameTypes';
import { LobbyScreen } from './components/LobbyScreen';
import { MatchView } from './components/MatchView';

function getOrCreatePlayerId(): string {
  const key = 'tag_arena_player_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

function getInitialJoinCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('join') || '').trim().toUpperCase().slice(0, 5);
}

function getWebSocketUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const queryServer = params.get('server')?.trim();
  const envServer = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  const custom = queryServer || envServer;
  if (custom) {
    if (custom.startsWith('ws://') || custom.startsWith('wss://')) return custom;
    if (custom.startsWith('https://')) return `${custom.replace('https://', 'wss://').replace(/\/$/, '')}/ws`;
    if (custom.startsWith('http://')) return `${custom.replace('http://', 'ws://').replace(/\/$/, '')}/ws`;
    return `wss://${custom.replace(/\/$/, '')}/ws`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export default function App() {
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [initialJoinCode] = useState<string>(() => getInitialJoinCode());
  const [connected, setConnected] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [mySlot, setMySlot] = useState<0 | 1>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeCodeRef = useRef<string | null>(sessionStorage.getItem('tag_arena_room_code'));
  const reconnectTimerRef = useRef<number | null>(null);
  const failedAttemptsRef = useRef<number>(0);

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const wsUrl = getWebSocketUrl();
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setServerUnreachable(true);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        failedAttemptsRef.current = 0;
        setServerUnreachable(false);
        setConnected(true);
        const savedCode = activeCodeRef.current;
        if (savedCode) {
          ws.send(
            JSON.stringify({
              type: 'rejoin_lobby',
              playerId,
              code: savedCode,
            } satisfies ClientMessage),
          );
        }
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerMessage;
        } catch {
          return;
        }

        if (msg.type === 'joined') {
          activeCodeRef.current = msg.code;
          sessionStorage.setItem('tag_arena_room_code', msg.code);
          setMySlot(msg.slot);
          setRoom(msg.state);
          setErrorMessage(null);
        } else if (msg.type === 'state') {
          setRoom(msg.state);
        } else if (msg.type === 'left') {
          activeCodeRef.current = null;
          sessionStorage.removeItem('tag_arena_room_code');
          setRoom(null);
        } else if (msg.type === 'error') {
          if (activeCodeRef.current && msg.message.includes('not found')) {
            activeCodeRef.current = null;
            sessionStorage.removeItem('tag_arena_room_code');
            setRoom(null);
          }
          setErrorMessage(msg.message);
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnected(false);
        wsRef.current = null;
        failedAttemptsRef.current += 1;
        if (failedAttemptsRef.current >= 2) {
          setServerUnreachable(true);
        }
        reconnectTimerRef.current = window.setTimeout(connect, 1500);
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [playerId]);

  const handleCreateLobby = useCallback(
    (name: string) => {
      sendMessage({ type: 'create_lobby', playerId, name });
    },
    [playerId, sendMessage],
  );

  const handleJoinLobby = useCallback(
    (name: string, code: string) => {
      sendMessage({ type: 'join_lobby', playerId, name, code });
    },
    [playerId, sendMessage],
  );

  const handleUpdateSettings = useCallback(
    (settings: { arenaId?: ArenaId }) => {
      sendMessage({ type: 'update_settings', ...settings });
    },
    [sendMessage],
  );

  const handleStartMatch = useCallback(() => {
    sendMessage({ type: 'start_match' });
  }, [sendMessage]);

  const handlePlayAgain = useCallback(() => {
    sendMessage({ type: 'play_again' });
  }, [sendMessage]);

  const handleLeaveLobby = useCallback(() => {
    activeCodeRef.current = null;
    sessionStorage.removeItem('tag_arena_room_code');
    sendMessage({ type: 'leave_lobby' });
    setRoom(null);
  }, [sendMessage]);

  const handleSendInput = useCallback(
    (input: PlayerInput) => {
      sendMessage({ type: 'input', input });
    },
    [sendMessage],
  );

  if (room && room.phase !== 'LOBBY') {
    return (
      <MatchView
        room={room}
        mySlot={mySlot}
        onSendInput={handleSendInput}
        onPlayAgain={handlePlayAgain}
        onLeaveLobby={handleLeaveLobby}
      />
    );
  }

  return (
    <LobbyScreen
      connected={connected}
      serverUnreachable={serverUnreachable}
      room={room}
      playerId={playerId}
      initialJoinCode={initialJoinCode}
      errorMessage={errorMessage}
      onClearError={() => setErrorMessage(null)}
      onCreateLobby={handleCreateLobby}
      onJoinLobby={handleJoinLobby}
      onUpdateSettings={handleUpdateSettings}
      onStartMatch={handleStartMatch}
      onLeaveLobby={handleLeaveLobby}
    />
  );
}
