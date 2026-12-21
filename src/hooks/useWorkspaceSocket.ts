import { useCallback, useEffect, useRef, useState } from 'react';
import type { SecurityEvent } from '../utils/securitySensor';

export interface WsPeer {
  id: string;
  name: string;
  section: string;
  lastSeen: string;
}

export interface WsActivityBroadcast {
  action_type: string;
  file_name: string;
  details: string;
  timestamp: string;
  actor: string;
}

interface UseWorkspaceSocketOptions {
  userName: string;
  section: string;
  onRemoteActivity?: (entry: WsActivityBroadcast) => void;
  onSecurityAlert?: (event: SecurityEvent) => void;
}

export function useWorkspaceSocket({
  userName,
  section,
  onRemoteActivity,
  onSecurityAlert,
}: UseWorkspaceSocketOptions) {
  const [connected, setConnected] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [peers, setPeers] = useState<WsPeer[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const onRemoteActivityRef = useRef(onRemoteActivity);
  onRemoteActivityRef.current = onRemoteActivity;
  const onSecurityAlertRef = useRef(onSecurityAlert);
  onSecurityAlertRef.current = onSecurityAlert;
  const userNameRef = useRef(userName);
  userNameRef.current = userName;
  const sectionRef = useRef(section);
  sectionRef.current = section;

  const sendPresence = useCallback((name: string, sec: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'presence:hello',
          name,
          section: sec,
        })
      );
    }
  }, []);

  const publishActivity = useCallback(
    (activity: { action_type: string; file_name: string; details: string }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'activity:publish',
            activity,
          })
        );
      }
    },
    []
  );

  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    let everConnected = false;

    const connect = () => {
      if (disposed || typeof window === 'undefined') return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) {
            ws.close();
            return;
          }
          attempt = 0;
          everConnected = true;
          setConnected(true);
          setUnavailable(false);
          ws.send(
            JSON.stringify({
              type: 'presence:hello',
              name: userNameRef.current || 'Student',
              section: sectionRef.current || 'Dashboard',
            })
          );

          if (heartbeatTimerRef.current) {
            window.clearInterval(heartbeatTimerRef.current);
          }
          heartbeatTimerRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              onlineCount?: number;
              peers?: WsPeer[];
              activity?: WsActivityBroadcast;
              securityEvent?: SecurityEvent;
            };
            if (msg.type === 'presence:state') {
              if (typeof msg.onlineCount === 'number') {
                setOnlineCount(Math.max(1, msg.onlineCount));
              }
              if (Array.isArray(msg.peers)) {
                setPeers(msg.peers);
              }
            } else if (msg.type === 'activity:broadcast' && msg.activity) {
              onRemoteActivityRef.current?.(msg.activity);
            } else if (msg.type === 'security:alert' && msg.securityEvent) {
              onSecurityAlertRef.current?.(msg.securityEvent);
            }
          } catch {
            // Ignore unparseable messages
          }
        };

        ws.onclose = () => {
          if (heartbeatTimerRef.current) {
            window.clearInterval(heartbeatTimerRef.current);
            heartbeatTimerRef.current = null;
          }
          setConnected(false);
          if (disposed) return;
          if (!everConnected && attempt >= 2) {
            setUnavailable(true);
            return;
          }
          const delay = Math.min(15000, 1000 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimerRef.current = window.setTimeout(connect, delay);
        };

        ws.onerror = () => {
          if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) {
            ws.close();
          }
        };
      } catch {
        setConnected(false);
      }
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (heartbeatTimerRef.current) window.clearInterval(heartbeatTimerRef.current);
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
        ws.close();
      }
    };
  }, []);

  useEffect(() => {
    sendPresence(userName || 'Student', section || 'Dashboard');
  }, [userName, section, sendPresence]);

  return {
    wsConnected: connected,
    wsUnavailable: unavailable,
    onlineCount,
    peers,
    publishActivity,
  };
}
