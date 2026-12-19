// WebSocket connection to the game server with automatic reconnect.
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from "@game/shared";

export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "http://localhost:8080";
const WS_URL = SERVER_URL.replace(/^http/, "ws") + "/ws";

// A per-tab secret so a guest keeps the same seat after a reload or reconnect.
function guestKey() {
  let k = sessionStorage.getItem("guestKey");
  if (!k) { k = crypto.randomUUID().replace(/-/g, ""); sessionStorage.setItem("guestKey", k); }
  return k;
}

export type Status = "connecting" | "online" | "offline";

export function connect(name: string, getToken: () => Promise<string | undefined>, onMessage: (m: ServerMessage) => void, onStatus: (s: Status) => void) {
  let ws: WebSocket | null = null;
  let retry = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // the server only listens after it has said "welcome": hold messages until then
  let ready = false;
  let queue: ClientMessage[] = [];

  // The free server sleeps when nobody plays for a while; a plain web request wakes it up
  // (about a minute), while the game connection keeps trying.
  const wake = () => { void fetch(SERVER_URL + "/health", { cache: "no-store" }).catch(() => {}); };
  const open = () => {
    if (retry % 4 === 0) wake();
    onStatus("connecting");
    ws = new WebSocket(WS_URL);
    ready = false;
    ws.onopen = async () => {
      retry = 0;
      const token = await getToken();
      raw({ type: "hello", protocol: PROTOCOL_VERSION, name, ...(token ? { token } : { guestKey: guestKey() }) });
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data) as ServerMessage;
      if (m.type === "welcome") {
        ready = true;
        onStatus("online");
        onMessage(m);
        const q = queue; queue = [];
        q.forEach(raw);
        return;
      }
      onMessage(m);
    };
    ws.onclose = () => {
      ready = false;
      onStatus("offline");
      if (stopped) return;
      const delay = Math.min(1000 * 2 ** retry++, 5000); // 1s, 2s, 4s, then every 5s
      timer = setTimeout(open, delay);
    };
  };
  const raw = (m: ClientMessage) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
  const send = (m: ClientMessage) => {
    if (ready && ws?.readyState === WebSocket.OPEN) raw(m);
    else if (m.type !== "ping") queue = [...queue.slice(-19), m]; // sent once we're back online
  };

  open();
  return {
    send,
    close: () => { stopped = true; clearTimeout(timer); ws?.close(); },
  };
}
