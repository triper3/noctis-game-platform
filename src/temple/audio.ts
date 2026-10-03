/** Stream music through two reusable media elements; no full-file fetch/decode. */
export interface TempleMusicTrack {
  id: string;
  src: string;
  title: string;
}

export type TempleMusicStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "blocked"
  | "error"
  | "disposed";

export interface TempleMusicState {
  status: TempleMusicStatus;
  trackId: string | null;
  playingTrackId: string | null;
  title: string;
  volume: number;
  muted: boolean;
  started: boolean;
  background: boolean;
  error: string | null;
}

// Small structural interfaces permit deterministic tests without a browser.
export interface TempleAudioElement {
  src: string;
  loop: boolean;
  preload: string;
  crossOrigin: string | null;
  readonly paused: boolean;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface TempleAudioParam {
  value: number;
  cancelScheduledValues(time: number): void;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
}

export interface TempleAudioNode {
  connect(destination: unknown): unknown;
  disconnect(): void;
}

export interface TempleAudioGain extends TempleAudioNode {
  gain: TempleAudioParam;
}

export interface TempleAudioContext {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  createGain(): TempleAudioGain;
  createMediaElementSource(audio: TempleAudioElement): TempleAudioNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface TempleMusicOptions {
  createAudio?: () => TempleAudioElement;
  createContext?: () => TempleAudioContext;
  setTimeout?: (callback: () => void, delay: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  fadeMs?: number;
  initialVolume?: number;
  initialMuted?: boolean;
}

interface Ramp {
  from: number;
  to: number;
  start: number;
  end: number;
}

interface Voice {
  audio: TempleAudioElement;
  source: TempleAudioNode;
  gain: TempleAudioGain;
  track: TempleMusicTrack | null;
  ramp: Ramp;
  lease: number;
  onError: () => void;
}

function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : 55;
}

/** Zero is silence; 1–100 spans about −30 to −4 dB, leaving mix headroom. */
export function templeVolumeToGain(volume: number): number {
  const percent = clampVolume(volume);
  return percent === 0 ? 0 : 10 ** ((-30 + (26 * percent) / 100) / 20);
}

function defaultContext(): TempleAudioContext {
  const Constructor =
    globalThis.AudioContext ??
    (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Constructor) throw new Error("AudioContext unavailable");
  // Native DOM overloads accept concrete DOM nodes. The adapter boundary is the
  // only assertion; controller logic uses the narrower testable interfaces.
  return new Constructor() as unknown as TempleAudioContext;
}

function rampValue(ramp: Ramp, time: number): number {
  if (time >= ramp.end || ramp.end <= ramp.start) return ramp.to;
  if (time <= ramp.start) return ramp.from;
  return ramp.from + ((time - ramp.start) / (ramp.end - ramp.start)) * (ramp.to - ramp.from);
}

function errorIsBlocked(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "NotAllowedError"
  );
}

/**
 * Constructing this controller or selecting a track never starts audio. Call
 * start/resume directly in a click handler: both resume() and play() are issued
 * before the first await, retaining the browser's user activation.
 */
export class TempleMusicController {
  private snapshot: TempleMusicState;
  private listeners = new Set<(state: TempleMusicState) => void>();
  private readonly options: TempleMusicOptions;
  private readonly schedule: (callback: () => void, delay: number) => unknown;
  private readonly unschedule: (handle: unknown) => void;
  private readonly fadeMs: number;
  private context: TempleAudioContext | null = null;
  private master: TempleAudioGain | null = null;
  private masterRamp: Ramp = { from: 0, to: 0, start: 0, end: 0 };
  private voices: Voice[] = [];
  private desired: TempleMusicTrack | null = null;
  private active: Voice | null = null;
  private paused = false;
  private operation = 0;
  private fadeTimer: unknown = null;
  private loadTimer: unknown = null;

  constructor(options: TempleMusicOptions = {}) {
    this.options = options;
    this.schedule = options.setTimeout ?? ((callback, delay) => globalThis.setTimeout(callback, delay));
    this.unschedule =
      options.clearTimeout ?? ((handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>));
    const fadeMs = options.fadeMs ?? 1400;
    this.fadeMs = Number.isFinite(fadeMs) ? Math.max(0, Math.min(5000, fadeMs)) : 1400;
    this.snapshot = {
      status: "idle",
      trackId: null,
      playingTrackId: null,
      title: "",
      volume: clampVolume(options.initialVolume ?? 55),
      muted: options.initialMuted ?? false,
      started: false,
      background: false,
      error: null,
    };
  }

  /** The same immutable object is returned until a state change. */
  getState = (): TempleMusicState => this.snapshot;

  subscribe = (listener: (state: TempleMusicState) => void): (() => void) => {
    if (this.snapshot.status !== "disposed") this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(patch: Partial<TempleMusicState>): void {
    if (this.snapshot.status === "disposed") return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener(this.snapshot);
  }

  private shouldPlay(): boolean {
    return (
      this.snapshot.status !== "disposed" &&
      this.snapshot.started &&
      !this.paused &&
      !this.snapshot.background
    );
  }

  private clearTimers(): void {
    if (this.fadeTimer !== null) this.unschedule(this.fadeTimer);
    if (this.loadTimer !== null) this.unschedule(this.loadTimer);
    this.fadeTimer = null;
    this.loadTimer = null;
  }

  private automate(param: TempleAudioParam, ramp: Ramp, target: number, seconds: number): Ramp {
    const time = this.context?.currentTime ?? 0;
    const value = rampValue(ramp, time);
    param.cancelScheduledValues(time);
    param.setValueAtTime(value, time);
    if (seconds > 0) param.linearRampToValueAtTime(target, time + seconds);
    else param.setValueAtTime(target, time);
    return { from: value, to: target, start: time, end: time + seconds };
  }

  private setVoiceGain(voice: Voice, target: number, seconds = 0): void {
    voice.ramp = this.automate(voice.gain.gain, voice.ramp, target, seconds);
  }

  private holdVoices(): void {
    for (const voice of this.voices) {
      this.setVoiceGain(voice, rampValue(voice.ramp, this.context?.currentTime ?? 0));
    }
  }

  private updateMaster(): void {
    if (!this.master) return;
    const target = this.snapshot.muted ? 0 : templeVolumeToGain(this.snapshot.volume);
    this.masterRamp = this.automate(this.master.gain, this.masterRamp, target, 0.06);
  }

  private onContextChange = (): void => {
    const state = this.context?.state;
    if (!this.shouldPlay() || this.snapshot.status !== "playing" || state === "running") return;
    this.operation++;
    this.clearTimers();
    this.holdVoices();
    for (const voice of this.voices) voice.audio.pause();
    this.emit({
      status: state === "closed" ? "error" : "blocked",
      error: state === "closed" ? "音乐设备已关闭，请重新进入游戏。" : "音乐已被浏览器暂停，点击音乐按钮继续。",
      playingTrackId: null,
    });
  };

  private ensureEngine(): void {
    if (this.context) return;
    const context = (this.options.createContext ?? defaultContext)();
    this.context = context;
    try {
      this.master = context.createGain();
      this.master.gain.setValueAtTime(0, context.currentTime);
      this.master.connect(context.destination);
      this.updateMaster();
      for (let index = 0; index < 2; index++) {
        const audio = (this.options.createAudio ?? (() => new Audio()))();
        audio.loop = true;
        audio.preload = "none";
        audio.crossOrigin = "anonymous";
        const source = context.createMediaElementSource(audio);
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, context.currentTime);
        source.connect(gain);
        gain.connect(this.master);
        const voice: Voice = {
          audio,
          source,
          gain,
          track: null,
          ramp: { from: 0, to: 0, start: context.currentTime, end: context.currentTime },
          lease: 0,
          onError: () => {
            if (voice.track?.id === this.desired?.id && voice.lease === this.operation && this.shouldPlay()) {
              this.fail(voice.lease, voice, new Error("Media loading failed"));
            }
          },
        };
        audio.addEventListener("error", voice.onError);
        this.voices.push(voice);
      }
      context.addEventListener("statechange", this.onContextChange);
    } catch (error) {
      this.releaseEngine();
      throw error;
    }
  }

  private matchingVoice(track: TempleMusicTrack): Voice | undefined {
    return this.voices.find((voice) => voice.track?.id === track.id && voice.track.src === track.src);
  }

  private chooseVoice(track: TempleMusicTrack): Voice {
    const match = this.matchingVoice(track);
    if (match) return match;
    // On rapid A→B→C changes, retain the louder of A/B and reuse the quieter
    // slot. This bounds media elements/sources at two, even while loads await.
    const time = this.context?.currentTime ?? 0;
    const voice = this.voices.toSorted((left, right) => {
      const leftGain = left.audio.paused ? -1 : rampValue(left.ramp, time);
      const rightGain = right.audio.paused ? -1 : rampValue(right.ramp, time);
      return leftGain - rightGain;
    })[0];
    voice.audio.pause();
    this.setVoiceGain(voice, 0);
    voice.audio.removeAttribute("src");
    voice.audio.load();
    voice.track = { ...track };
    voice.audio.src = track.src;
    return voice;
  }

  private fail(operation: number, target: Voice | null, error: unknown): void {
    if (operation !== this.operation || !this.shouldPlay()) return;
    // Invalidate a play promise that might settle after a media error event.
    this.operation++;
    this.clearTimers();
    if (target) {
      target.audio.pause();
      this.setVoiceGain(target, 0);
    }
    const blocked = errorIsBlocked(error) || this.context?.state !== "running";
    const survivor = this.voices.find((voice) => voice !== target && !voice.audio.paused);
    if (blocked) {
      for (const voice of this.voices) voice.audio.pause();
      this.active = null;
    } else if (survivor) {
      this.setVoiceGain(survivor, 1, 0.15);
      this.active = survivor;
    } else this.active = null;
    this.emit({
      status: blocked ? "blocked" : "error",
      playingTrackId: this.active?.track?.id ?? null,
      error: blocked ? "点击音乐按钮即可继续播放。" : "这段音乐暂时无法加载，点击音乐按钮重试。",
    });
  }

  private beginPlayback(): Promise<void> {
    if (!this.desired || !this.shouldPlay()) return Promise.resolve();
    const operation = ++this.operation;
    this.clearTimers();
    try {
      this.ensureEngine();
    } catch {
      this.emit({ status: "error", error: "当前浏览器暂不支持背景音乐。", playingTrackId: null });
      return Promise.resolve();
    }
    this.holdVoices();
    const context = this.context!;
    const wasSilent = this.voices.every((voice) => voice.audio.paused);
    const target = this.chooseVoice(this.desired);
    if (wasSilent) this.setVoiceGain(target, 0);
    target.lease = operation;
    this.emit({ status: "loading", error: null });

    let resumed: Promise<void>;
    let playing: Promise<void>;
    try {
      // Keep both calls in this synchronous stack. Awaiting resume before play
      // loses user activation on browsers with stricter media policies.
      resumed = context.resume();
      // Attach a rejection handler immediately, even if the media API below
      // throws synchronously instead of returning a rejected promise.
      void resumed.catch(() => {});
      playing = target.audio.play();
    } catch (error) {
      this.fail(operation, target, error);
      return Promise.resolve();
    }
    this.loadTimer = this.schedule(() => {
      if (operation !== this.operation || !this.shouldPlay()) return;
      this.loadTimer = null;
      this.fail(operation, target, context.state === "running" ? new Error("Load timed out") : { name: "NotAllowedError" });
    }, 15_000);

    return Promise.all([resumed, playing])
      .then(() => {
        if (operation !== this.operation || !this.shouldPlay()) {
          // A stale completion must never revive paused/disposed audio. A slot
          // already leased to a newer operation belongs to that new operation.
          if (target.lease === operation || !this.shouldPlay()) target.audio.pause();
          return;
        }
        if (this.loadTimer !== null) this.unschedule(this.loadTimer);
        this.loadTimer = null;
        if (context.state !== "running") {
          this.fail(operation, target, { name: "NotAllowedError" });
          return;
        }
        this.active = target;
        const fadeSeconds = this.fadeMs / 1000;
        for (const voice of this.voices) this.setVoiceGain(voice, voice === target ? 1 : 0, fadeSeconds);
        const finish = () => {
          if (operation !== this.operation || !this.shouldPlay()) return;
          this.fadeTimer = null;
          for (const voice of this.voices) {
            if (voice !== target) voice.audio.pause();
          }
        };
        if (this.fadeMs === 0) finish();
        else this.fadeTimer = this.schedule(finish, this.fadeMs);
        this.emit({ status: "playing", error: null, playingTrackId: target.track!.id });
      })
      .catch((error: unknown) => this.fail(operation, target, error));
  }

  setTrack(track: TempleMusicTrack): void {
    if (this.snapshot.status === "disposed") return;
    if (!track.id || !track.src) {
      this.emit({ status: "error", error: "没有可用的背景音乐曲目。" });
      return;
    }
    const same = this.desired?.id === track.id && this.desired.src === track.src;
    this.desired = { ...track };
    this.emit({ trackId: track.id, title: track.title });
    if (!same && this.shouldPlay()) void this.beginPlayback();
  }

  start(track?: TempleMusicTrack): Promise<void> {
    if (this.snapshot.status === "disposed") return Promise.resolve();
    if (track) {
      this.desired = { ...track };
      this.emit({ trackId: track.id, title: track.title });
    }
    this.paused = false;
    this.emit({ started: true });
    if (this.snapshot.background) {
      this.emit({ status: "paused" });
      return Promise.resolve();
    }
    if (!this.desired) return Promise.resolve();
    if (
      this.snapshot.status === "playing" &&
      this.active?.track?.id === this.desired.id &&
      this.active.track.src === this.desired.src &&
      !this.active.audio.paused &&
      this.context?.state === "running"
    ) return Promise.resolve();
    return this.beginPlayback();
  }

  resume(track?: TempleMusicTrack): Promise<void> {
    return this.start(track);
  }

  private suspendPlayback(): void {
    this.operation++;
    this.clearTimers();
    this.holdVoices();
    for (const voice of this.voices) voice.audio.pause();
    this.emit({ status: this.snapshot.started ? "paused" : "idle", playingTrackId: null, error: null });
    // Both outcomes are intentionally handled. A later resume is queued after
    // this request, preventing rapid pause/resume from leaving the context off.
    if (this.context) void this.context.suspend().catch(() => {});
  }

  pause(): void {
    if (this.snapshot.status === "disposed") return;
    this.paused = true;
    this.suspendPlayback();
  }

  setBackground(background: boolean): void {
    if (this.snapshot.status === "disposed" || this.snapshot.background === background) return;
    this.emit({ background });
    if (background) this.suspendPlayback();
    else if (this.shouldPlay()) void this.beginPlayback();
  }

  setVolume(volume: number): void {
    if (this.snapshot.status === "disposed") return;
    this.emit({ volume: clampVolume(volume) });
    this.updateMaster();
  }

  setMuted(muted: boolean): void {
    if (this.snapshot.status === "disposed") return;
    this.emit({ muted });
    this.updateMaster();
  }

  private releaseEngine(): void {
    const context = this.context;
    if (context) context.removeEventListener("statechange", this.onContextChange);
    for (const voice of this.voices) {
      voice.audio.removeEventListener("error", voice.onError);
      voice.audio.pause();
      voice.audio.removeAttribute("src");
      voice.audio.load();
      voice.source.disconnect();
      voice.gain.disconnect();
    }
    this.voices = [];
    this.master?.disconnect();
    this.master = null;
    this.context = null;
    this.active = null;
    if (context) void context.close().catch(() => {});
  }

  dispose(): void {
    if (this.snapshot.status === "disposed") return;
    this.operation++;
    this.clearTimers();
    this.releaseEngine();
    this.desired = null;
    this.emit({ status: "disposed", playingTrackId: null, error: null });
    this.listeners.clear();
  }
}
