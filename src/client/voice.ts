"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "./toast";

interface Recognition extends EventTarget {
  lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Ctor = new () => Recognition;
const ctor = (): Ctor | undefined => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const never = () => () => {};

/** Browser speech recognition. `supported` is false where the browser lacks it, and the button is hidden. */
export function useVoice(onText: (text: string) => void) {
  const supported = useSyncExternalStore(never, () => !!ctor(), () => false);
  const [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);
  useEffect(() => () => active.current?.stop(), []);

  const toggle = useCallback(() => {
    if (active.current) return active.current.stop();
    const Speech = ctor();
    if (!Speech) return;
    const r = new Speech();
    r.lang = navigator.language;
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => onText(Array.from(e.results, (x) => x[0]!.transcript).join(" ").trim());
    r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") toast.error(e.error === "not-allowed" ? "Microphone access is blocked for this site." : "Voice input stopped working. You can keep typing."); };
    r.onend = () => { active.current = null; setListening(false); };
    active.current = r;
    setListening(true);
    r.start();
  }, [onText]);
  return { supported, listening, toggle };
}
