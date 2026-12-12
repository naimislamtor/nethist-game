// Recording and playing short voice messages with the browser's own recorder
// (no extra library). Opus in webm on Android/Chrome, mp4/aac on iPhone.
import { VOICE_MAX_MS } from "@game/shared";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4", "audio/aac"];
export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

export type Recording = { stop: () => Promise<{ blob: Blob; ms: number } | null>; cancel: () => void; startedAt: number };

export async function startRecording(onAutoStop: () => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 24000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const startedAt = Date.now();
  rec.start(250);
  const timer = setTimeout(onAutoStop, VOICE_MAX_MS);
  const end = () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); };
  return {
    startedAt,
    cancel: () => { rec.onstop = null; if (rec.state !== "inactive") rec.stop(); end(); },
    stop: () => new Promise((resolve) => {
      if (rec.state === "inactive") return resolve(null);
      rec.onstop = () => {
        end();
        const ms = Math.min(Date.now() - startedAt, VOICE_MAX_MS);
        const blob = new Blob(chunks, { type: (rec.mimeType || "audio/webm").split(";")[0] });
        resolve(ms < 500 || !blob.size ? null : { blob, ms });
      };
      rec.stop();
    }),
  };
}

export async function toBase64(blob: Blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
