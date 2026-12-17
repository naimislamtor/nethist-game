import { useSyncExternalStore } from "react";
import { voice } from "./rtc";

/** The live voice state (who is in, who is speaking, my mic) for any screen. */
export const useVoice = () => useSyncExternalStore((f) => voice.subscribe(f), () => voice.state);
