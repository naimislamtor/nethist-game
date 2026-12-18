// Live voice in a game room: one direct audio connection to every other player in the
// room (WebRTC). The game server only passes the connection offers along.
import type { ClientMessage, IceServer, RtcIce, ServerMessage, VoicePeer } from "@game/shared";

export type VoiceState = {
  joined: boolean;
  mic: boolean;          // my microphone is on
  locked: boolean;       // the game doesn't let me talk right now (e.g. not my turn)
  deaf: boolean;         // I muted everyone
  peers: VoicePeer[];    // everyone in the room's voice, me included
  speaking: Set<string>; // who is making sound right now
  linked: Set<string>;   // whose phone my phone is connected to right now
  error: string | null;
};

type Peer = { pc: RTCPeerConnection; audio: HTMLAudioElement; meter?: () => number; tries: number; early: RtcIce[]; sent?: boolean; lost?: ReturnType<typeof setTimeout> };
const MAX_TRIES = 6;
const LEVEL = 0.035; // loud enough to count as speaking

export class VoiceClient {
  state: VoiceState = { joined: false, mic: false, locked: false, deaf: false, peers: [], speaking: new Set(), linked: new Set(), error: null };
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
      if (m.sdp) void this.signal(m.from, m.sdp);
      else if (m.ice) void this.addIce(m.from, m.ice);
    }
  }

  // ---------- connections ----------
  private newPeer(id: string, tries = 0): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice as RTCIceServer[] });
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = this.state.deaf;
    const peer: Peer = { pc, audio, tries, early: [] };
    // send network addresses as they are found (mobile data / relays can take a few seconds)
    pc.onicecandidate = (e) => {
      if (!e.candidate || !peer.sent || this.peers.get(id) !== peer) return; // earlier ones ride in the offer/answer
      const c = e.candidate.toJSON();
      this.send({ type: "rtcSignal", to: id, ice: { candidate: c.candidate ?? "", sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => this.waitForTap());
      peer.meter = this.meter(stream);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === "connected") { clearTimeout(peer.lost); peer.lost = undefined; peer.tries = 0; this.mark(id, true); return; }
      if (st === "disconnected") {
        // a short drop often heals itself; if not, start over
        this.mark(id, false);
        clearTimeout(peer.lost);
        peer.lost = setTimeout(() => { if (pc.connectionState !== "connected") this.redial(id, peer); }, 5000);
        return;
      }
      if (st === "failed") this.redial(id, peer);
    };
    this.peers.set(id, peer);
    return peer;
  }

  /** The connection to this player broke: close it and call again (a few times, slower each time). */
  private redial(id: string, peer: Peer) {
    if (this.peers.get(id) !== peer) return;
    this.close(id, peer);
    const tries = peer.tries + 1;
    if (tries > MAX_TRIES || !this.state.peers.some((p) => p.id === id)) return;
    // the smaller id calls; the other one calls too if nothing came after a while
    const wait = (this.me && this.me < id ? 1000 : 6000) * Math.min(tries, 3);
    setTimeout(() => {
      if (!this.peers.has(id) && this.key && this.state.peers.some((p) => p.id === id)) void this.call(id, tries);
    }, wait);
  }

  private mark(id: string, on: boolean) {
    if (this.state.linked.has(id) === on) return;
    const linked = new Set(this.state.linked);
    if (on) linked.add(id); else linked.delete(id);
    this.set({ linked });
  }

  private async addIce(from: string, c: RtcIce) {
    const peer = this.peers.get(from);
    if (!peer) return;
    if (!peer.pc.remoteDescription) { peer.early.push(c); return; }
    await peer.pc.addIceCandidate(c).catch(() => {});
  }
  private async flushIce(peer: Peer) {
    const list = peer.early.splice(0);
    for (const c of list) await peer.pc.addIceCandidate(c).catch(() => {});
  }

  /** A phone may block sound until the screen is touched: play everyone again on the next touch. */
  private tapWait = false;
  private waitForTap() {
    if (this.tapWait) return;
    this.tapWait = true;
    const go = () => {
      this.tapWait = false;
      void this.ctx?.resume().catch(() => {});
      for (const p of this.peers.values()) if (p.audio.srcObject && p.audio.paused) void p.audio.play().catch(() => {});
    };
    document.addEventListener("pointerdown", go, { once: true, capture: true });
  }

  private sender(pc: RTCPeerConnection) { return pc.getTransceivers()[0]?.sender; }

  private async call(id: string, tries = 0) {
    const peer = this.newPeer(id, tries);
    const t = peer.pc.addTransceiver("audio", { direction: "sendrecv" });
    if (this.track) await t.sender.replaceTrack(this.track);
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    await gathered(peer.pc, 1200);
    if (this.peers.get(id) !== peer) return;
    peer.sent = true;
    this.send({ type: "rtcSignal", to: id, sdp: { type: "offer", sdp: peer.pc.localDescription!.sdp } });
  }

  private async signal(from: string, sdp: { type: "offer" | "answer"; sdp: string }) {
    try {
      if (sdp.type === "offer") {
        const old = this.peers.get(from);
        // both called at the same moment: the smaller id keeps its own call
        if (old && old.pc.signalingState === "have-local-offer" && this.me && this.me < from) return;
        if (old) this.close(from, old);
        const peer = this.newPeer(from, old?.tries ?? 0);
        await peer.pc.setRemoteDescription(sdp);
        await this.flushIce(peer);
        const t = peer.pc.getTransceivers()[0];
        if (t) { t.direction = "sendrecv"; if (this.track) await t.sender.replaceTrack(this.track); }
        await peer.pc.setLocalDescription(await peer.pc.createAnswer());
        await gathered(peer.pc, 1200);
        if (this.peers.get(from) !== peer) return;
        peer.sent = true;
        this.send({ type: "rtcSignal", to: from, sdp: { type: "answer", sdp: peer.pc.localDescription!.sdp } });
      } else {
        const peer = this.peers.get(from);
        if (peer && peer.pc.signalingState === "have-local-offer") { await peer.pc.setRemoteDescription(sdp); await this.flushIce(peer); }
      }
    } catch (e) {
      console.warn("voice", e);
    }
  }

  private close(id: string, p: Peer) {
    p.pc.onconnectionstatechange = null;
    p.pc.onicecandidate = null;
    clearTimeout(p.lost);
    if (this.peers.get(id) === p) this.mark(id, false);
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
    this.set({ joined: false, mic: false, peers: [], speaking: new Set(), linked: new Set() });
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

/** Wait a little for the first network addresses so the offer usually carries them; later ones are sent on their own. */
function gathered(pc: RTCPeerConnection, ms: number) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => { pc.removeEventListener("icegatheringstatechange", check); clearTimeout(t); resolve(); };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** The app's one voice client, shared by every game screen. */
export const voice = new VoiceClient();
