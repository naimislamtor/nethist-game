// Live voice in a game room: one direct audio connection to every other player in the
// room (WebRTC). The game server only passes the connection offers along.
import type { ClientMessage, IceServer, ServerMessage, VoicePeer } from "@game/shared";

export type VoiceState = {
  joined: boolean;
  mic: boolean;          // my microphone is on
  locked: boolean;       // the game doesn't let me talk right now (e.g. not my turn)
  deaf: boolean;         // I muted everyone
  peers: VoicePeer[];    // everyone in the room's voice, me included
  speaking: Set<string>; // who is making sound right now
  error: string | null;
};

type Peer = { pc: RTCPeerConnection; audio: HTMLAudioElement; meter?: () => number; tries: number };
const LEVEL = 0.035; // loud enough to count as speaking

export class VoiceClient {
  state: VoiceState = { joined: false, mic: false, locked: false, deaf: false, peers: [], speaking: new Set(), error: null };
  private me: string | null = null;
  private key: string | null = null;
  private ice: IceServer[] = [];
  private peers = new Map<string, Peer>();
  private track: MediaStreamTrack | null = null;
  private localMeter?: () => number;
  private ctx: AudioContext | null = null;
  private listeners = new Set<() => void>();
  private meterTimer?: ReturnType<typeof setInterval>;
  private want: string | null = null; // the room I should be in

  private send: (m: ClientMessage) => void = () => {};
  setSend(f: (m: ClientMessage) => void) { this.send = f; }

  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private set(p: Partial<VoiceState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((f) => f()); }

  setMe(id: string | null) { this.me = id; }

  /** The game room the player is in now (null = none). Joins or leaves that room's voice. */
  setRoom(key: string | null) {
    if (key === this.want) return;
    this.want = key;
    if (key) this.send({ type: "voiceJoin" });
    else if (this.key || this.state.joined) { this.send({ type: "voiceLeave" }); this.reset(); }
  }

  /** After a reconnect the server has forgotten us: join again. */
  rejoin() { this.reset(); if (this.want) this.send({ type: "voiceJoin" }); }

  setLocked(locked: boolean) {
    if (locked === this.state.locked) return;
    if (this.track) this.track.enabled = !locked;
    this.set({ locked });
  }

  setDeaf(deaf: boolean) {
    for (const p of this.peers.values()) p.audio.muted = deaf;
    this.set({ deaf });
  }

  async setMic(on: boolean) {
    if (on === this.state.mic) return;
    if (on) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        this.track = stream.getAudioTracks()[0];
        this.track.enabled = !this.state.locked;
        this.localMeter = this.meter(stream);
      } catch {
        this.set({ error: "mic" });
        return;
      }
    } else {
      this.track?.stop();
      this.track = null;
      this.localMeter = undefined;
    }
    for (const p of this.peers.values()) this.sender(p.pc)?.replaceTrack(this.track).catch(() => {});
    this.set({ mic: on, error: null });
    this.send({ type: "voiceMic", on });
  }

  handle(m: ServerMessage) {
    if (m.type === "voicePeers") {
      if (!m.key) { this.reset(); return; }
      if (m.key !== this.want) return; // an old answer
      if (this.key !== m.key) { this.closeAll(); this.key = m.key; }
      this.ice = m.ice;
      const ids = new Set(m.peers.map((p) => p.id));
      for (const [id, p] of this.peers) if (!ids.has(id)) { this.close(id, p); }
      // the player with the smaller id starts each connection, so two never start at once
      for (const p of m.peers) if (this.me && p.id !== this.me && !this.peers.has(p.id) && this.me < p.id) void this.call(p.id);
      this.set({ joined: true, peers: m.peers });
      this.startMeters();
    } else if (m.type === "rtcSignal") {
      void this.signal(m.from, m.sdp);
    }
  }

  // ---------- connections ----------
  private newPeer(id: string, tries = 0): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice as RTCIceServer[] });
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = this.state.deaf;
    const peer: Peer = { pc, audio, tries };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => {});
      peer.meter = this.meter(stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== "failed") return;
      this.close(id, peer);
      // try again once or twice; the smaller id calls
      if (this.me && this.me < id && peer.tries < 2 && this.state.peers.some((p) => p.id === id)) {
        setTimeout(() => { if (!this.peers.has(id)) void this.call(id, peer.tries + 1); }, 1500);
      }
    };
    this.peers.set(id, peer);
    return peer;
  }

  private sender(pc: RTCPeerConnection) { return pc.getTransceivers()[0]?.sender; }

  private async call(id: string, tries = 0) {
    const peer = this.newPeer(id, tries);
    const t = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
    if (this.track) await t.sender.replaceTrack(this.track);
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    await gathered(peer.pc);
    if (this.peers.get(id) !== peer) return;
    this.send({ type: "rtcSignal", to: id, sdp: { type: "offer", sdp: peer.pc.localDescription!.sdp } });
  }

  private async signal(from: string, sdp: { type: "offer" | "answer"; sdp: string }) {
    try {
      if (sdp.type === "offer") {
        const old = this.peers.get(from);
        if (old) this.close(from, old);
        const peer = this.newPeer(from);
        await peer.pc.setRemoteDescription(sdp);
        const t = peer.pc.getTransceivers()[0];
        if (t) { t.direction = "sendrecv"; if (this.track) await t.sender.replaceTrack(this.track); }
        await peer.pc.setLocalDescription(await peer.pc.createAnswer());
        await gathered(peer.pc);
        if (this.peers.get(from) !== peer) return;
        this.send({ type: "rtcSignal", to: from, sdp: { type: "answer", sdp: peer.pc.localDescription!.sdp } });
      } else {
        const peer = this.peers.get(from);
        if (peer && peer.pc.signalingState === "have-local-offer") await peer.pc.setRemoteDescription(sdp);
      }
    } catch (e) {
      console.warn("voice", e);
    }
  }

  private close(id: string, p: Peer) {
    p.pc.onconnectionstatechange = null;
    p.pc.close();
    p.audio.srcObject = null;
    if (this.peers.get(id) === p) this.peers.delete(id);
  }
  private closeAll() { for (const [id, p] of this.peers) this.close(id, p); }

  private reset() {
    this.closeAll();
    this.key = null;
    this.track?.stop();
    this.track = null;
    this.localMeter = undefined;
    clearInterval(this.meterTimer);
    this.meterTimer = undefined;
    this.set({ joined: false, mic: false, peers: [], speaking: new Set() });
  }

  // ---------- who is speaking ----------
  private meter(stream: MediaStream) {
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume().catch(() => {});
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      this.ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      return () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        return Math.sqrt(sum / buf.length);
      };
    } catch { return undefined; }
  }

  private startMeters() {
    if (this.meterTimer) return;
    this.meterTimer = setInterval(() => {
      const now = new Set<string>();
      if (this.me && this.track?.enabled && (this.localMeter?.() ?? 0) > LEVEL) now.add(this.me);
      for (const [id, p] of this.peers) if ((p.meter?.() ?? 0) > LEVEL) now.add(id);
      const old = this.state.speaking;
      if (now.size !== old.size || [...now].some((x) => !old.has(x))) this.set({ speaking: now });
    }, 200);
  }
}

/** Wait until the browser has found its network addresses (at most 2.5 s), so one message carries everything. */
function gathered(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => { pc.removeEventListener("icegatheringstatechange", check); clearTimeout(t); resolve(); };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const t = setTimeout(done, 2500);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** The app's one voice client, shared by every game screen. */
export const voice = new VoiceClient();
