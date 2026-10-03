import { useEffect, useRef, useState } from "react";
import { TempleMusicController } from "./audio";
import type { TempleMusicState } from "./audio";
import { musicForLevel } from "./music-tracks";

const SETTINGS_KEY = "noctis.temple.audio.v1";
interface Preferences { volume: number; muted: boolean }
function loadPreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (value && typeof value.muted === "boolean" && Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 100) return { volume: value.volume, muted: value.muted };
  } catch { /* Sound preferences must not prevent playing. */ }
  return { volume: 55, muted: false };
}

export function useTempleMusic(level: number, started: boolean, paused: boolean) {
  const [preferences] = useState(loadPreferences);
  const preferencesRef = useRef(preferences);
  const controller = useRef<TempleMusicController | null>(null);
  const [warning, setWarning] = useState("");
  const [state, setState] = useState<TempleMusicState>({ status: "idle", trackId: null, playingTrackId: null, title: "", volume: preferences.volume, muted: preferences.muted, started: false, background: false, error: null });
  const initialLevel = useRef(level);
  useEffect(() => {
    const music = new TempleMusicController({ initialVolume: preferencesRef.current.volume, initialMuted: preferencesRef.current.muted });
    controller.current = music;
    const unsubscribe = music.subscribe(setState);
    music.setTrack(musicForLevel(initialLevel.current));
    const visibility = () => music.setBackground(document.hidden);
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      unsubscribe();
      music.dispose();
      if (controller.current === music) controller.current = null;
    };
  }, []);
  useEffect(() => { controller.current?.setTrack(musicForLevel(level)); }, [level]);
  useEffect(() => {
    const music = controller.current;
    if (!music) return;
    if (!started || paused) music.pause();
  }, [started, paused]);

  function persist(next: Preferences) {
    preferencesRef.current = next;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); setWarning(""); }
    catch { setWarning("声音偏好暂时无法保存，当前设置仍然有效。"); }
  }
  function startMusic() { return controller.current?.start(musicForLevel(level)); }
  function setMuted(muted: boolean) {
    controller.current?.setMuted(muted);
    persist({ ...preferencesRef.current, muted });
  }
  function toggleMusic() {
    const music = controller.current;
    if (!music) return;
    const current = music.getState();
    if (!current.muted && current.volume > 0 && current.status === "playing") setMuted(true);
    else {
      if (current.volume === 0) setVolume(55);
      setMuted(false);
      void music.start(musicForLevel(level));
    }
  }
  function setVolume(volume: number) {
    controller.current?.setVolume(volume);
    persist({ ...preferencesRef.current, volume });
  }
  return { state, warning, startMusic, toggleMusic, setMuted, setVolume };
}
