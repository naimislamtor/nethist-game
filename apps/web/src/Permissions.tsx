// Sound needs no permission, only a first touch: every touch makes sure it is awake (phones put
// it to sleep in the background). The microphone is asked for only when the player taps the
// mic button in a game, because that question always comes from the browser itself.
import { useEffect } from "react";
import { unlockSound } from "./game/sfx";

export function SoundUnlock() {
  useEffect(() => {
    document.addEventListener("pointerup", unlockSound, true);
    return () => document.removeEventListener("pointerup", unlockSound, true);
  }, []);
  return null;
}
