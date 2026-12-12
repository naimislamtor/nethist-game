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

  const open = () => {
    onStatus("connecting");
    ws = new WebSocket(WS_URL);
    ws.onopen = async () => {
      retry = 0;
      onStatus("online");
      const token = await getToken();
      send({ type: "hello", protocol: PROTOCOL_VERSION, name, ...(token ? { token } : { guestKey: guestKey() }) });
    };
    ws.onmessage = (e) => onMessage(JSON.parse(e.data) as ServerMessage);
    ws.onclose = () => {
      onStatus("offline");
      if (stopped) return;
      const delay = Math.min(1000 * 2 ** retry++, 15000); // 1s, 2s, 4s ... max 15s
      timer = setTimeout(open, delay);
    };
  };
  const send = (m: ClientMessage) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  open();
  return {
    send,
    close: () => { stopped = true; clearTimeout(timer); ws?.close(); },
  };
}
