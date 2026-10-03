import assert from "node:assert/strict";
import { test } from "node:test";
import { TempleMusicController, templeVolumeToGain } from "./audio.ts";
import type {
  TempleAudioContext,
  TempleAudioElement,
  TempleAudioGain,
  TempleAudioNode,
  TempleAudioParam,
  TempleMusicTrack,
} from "./audio.ts";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

class FakeParam implements TempleAudioParam {
  value = 0;
  targets: number[] = [];
  cancelScheduledValues() {}
  setValueAtTime(value: number) {
    this.value = value;
    this.targets.push(value);
  }
  linearRampToValueAtTime(value: number) {
    this.value = value;
    this.targets.push(value);
  }
}

class FakeNode implements TempleAudioNode {
  connections: unknown[] = [];
  disconnected = false;
  connect(destination: unknown) { this.connections.push(destination); }
  disconnect() { this.disconnected = true; }
}

class FakeGain extends FakeNode implements TempleAudioGain {
  gain = new FakeParam();
}

class FakeAudio implements TempleAudioElement {
  src = "";
  loop = false;
  preload = "";
  crossOrigin: string | null = null;
  paused = true;
  playCalls = 0;
  loadCalls = 0;
  listeners = new Map<string, Set<() => void>>();
  nextPlay: Promise<void> | null = null;
  play() {
    this.playCalls++;
    this.paused = false;
    const result = this.nextPlay ?? Promise.resolve();
    this.nextPlay = null;
    return result;
  }
  pause() { this.paused = true; }
  load() { this.loadCalls++; }
  removeAttribute(name: string) { if (name === "src") this.src = ""; }
  addEventListener(type: string, listener: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: () => void) { this.listeners.get(type)?.delete(listener); }
  emit(type: string) { for (const listener of this.listeners.get(type) ?? []) listener(); }
}

class FakeContext implements TempleAudioContext {
  currentTime = 0;
  state = "suspended";
  destination = {};
  gains: FakeGain[] = [];
  sources: FakeNode[] = [];
  sourceAudio = new Set<TempleAudioElement>();
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  nextResume: Promise<void> | null = null;
  listeners = new Set<() => void>();
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createMediaElementSource(audio: TempleAudioElement) {
    assert.equal(this.sourceAudio.has(audio), false, "同一个媒体元素不能重复接入 source");
    this.sourceAudio.add(audio);
    const source = new FakeNode();
    this.sources.push(source);
    return source;
  }
  resume() {
    this.resumeCalls++;
    if (this.nextResume) {
      const pending = this.nextResume;
      this.nextResume = null;
      return pending;
    }
    this.state = "running";
    return Promise.resolve();
  }
  suspend() {
    this.suspendCalls++;
    this.state = "suspended";
    return Promise.resolve();
  }
  close() {
    this.closeCalls++;
    this.state = "closed";
    return Promise.resolve();
  }
  addEventListener(_type: string, listener: () => void) { this.listeners.add(listener); }
  removeEventListener(_type: string, listener: () => void) { this.listeners.delete(listener); }
  changeState(state: string) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

const outer: TempleMusicTrack = { id: "outer", src: "/outer.mp3", title: "外庭" };
const deep: TempleMusicTrack = { id: "deep", src: "/deep.mp3", title: "地下" };
const stellar: TempleMusicTrack = { id: "stellar", src: "/stellar.mp3", title: "星渊" };

function harness() {
  const context = new FakeContext();
  const audios: FakeAudio[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let timerId = 0;
  let contextCreates = 0;
  const controller = new TempleMusicController({
    createContext: () => { contextCreates++; return context; },
    createAudio: () => {
      const audio = new FakeAudio();
      audios.push(audio);
      return audio;
    },
    setTimeout: (callback, delay) => {
      const id = ++timerId;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (handle) => { timers.delete(handle as number); },
    fadeMs: 1000,
  });
  function flushFade() {
    context.currentTime += 1;
    for (const [id, timer] of [...timers]) {
      if (timer.delay === 1000) {
        timers.delete(id);
        timer.callback();
      }
    }
  }
  return { controller, context, audios, timers, flushFade, contextCreates: () => contextCreates };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

test("选择曲目不申请设备或播放，首次点击在同步用户手势内同时 resume/play", async () => {
  const h = harness();
  h.controller.setTrack(outer);
  assert.equal(h.contextCreates(), 0);
  assert.equal(h.controller.getState().status, "idle");
  const resume = deferred();
  h.context.nextResume = resume.promise;
  const playing = h.controller.start();
  assert.equal(h.context.resumeCalls, 1);
  assert.equal(h.audios.reduce((total, audio) => total + audio.playCalls, 0), 1);
  assert.equal(h.controller.getState().status, "loading");
  h.context.state = "running";
  resume.resolve();
  await playing;
  assert.equal(h.controller.getState().status, "playing");
  assert.equal(h.controller.getState().playingTrackId, outer.id);
  h.controller.dispose();
});

test("同曲跨关不重启；换曲交叉淡变结束停旧曲且始终复用两个 source", async () => {
  const h = harness();
  await h.controller.start(outer);
  h.flushFade();
  const first = h.audios.find((audio) => audio.src === outer.src)!;
  h.controller.setTrack({ ...outer, title: "外庭新标题" });
  await h.controller.resume();
  assert.equal(first.playCalls, 1);
  assert.equal(h.controller.getState().title, "外庭新标题");
  h.controller.setTrack(deep);
  await flushPromises();
  assert.equal(h.controller.getState().playingTrackId, deep.id);
  assert.equal(h.audios.filter((audio) => !audio.paused).length, 2);
  h.flushFade();
  assert.equal(first.paused, true);
  for (let index = 0; index < 12; index++) {
    h.controller.setTrack(index % 2 ? outer : stellar);
    await flushPromises();
  }
  h.flushFade();
  assert.equal(h.audios.length, 2);
  assert.equal(h.context.sources.length, 2);
  assert.equal(h.audios.filter((audio) => !audio.paused).length, 1);
  h.controller.dispose();
});

test("快速换曲时旧播放结果不能覆盖新曲，取消的淡变不能停新声部", async () => {
  const h = harness();
  await h.controller.start(outer);
  h.flushFade();
  const late = deferred();
  h.audios.find((audio) => audio.paused)!.nextPlay = late.promise;
  h.controller.setTrack(deep);
  assert.equal(h.controller.getState().status, "loading");
  h.controller.setTrack(stellar);
  await flushPromises();
  assert.equal(h.controller.getState().playingTrackId, stellar.id);
  late.resolve();
  await flushPromises();
  h.flushFade();
  assert.equal(h.controller.getState().playingTrackId, stellar.id);
  assert.equal(h.audios.find((audio) => audio.src === stellar.src)!.paused, false);
  assert.equal(h.context.sources.length, 2);
  h.controller.dispose();
});

test("隐藏页面停媒体与 context，返回页面受自动播放限制后可由点击重试", async () => {
  const h = harness();
  await h.controller.start(outer);
  h.flushFade();
  h.controller.setBackground(true);
  assert.equal(h.context.suspendCalls, 1);
  assert.equal(h.controller.getState().status, "paused");
  assert.equal(h.audios.every((audio) => audio.paused), true);
  const active = h.audios.find((audio) => audio.src === outer.src)!;
  active.nextPlay = Promise.reject({ name: "NotAllowedError" });
  h.controller.setBackground(false);
  await flushPromises();
  assert.equal(h.controller.getState().status, "blocked");
  assert.match(h.controller.getState().error!, /点击/);
  await h.controller.resume();
  assert.equal(h.controller.getState().status, "playing");
  assert.equal(active.src, outer.src);
  h.controller.pause();
  h.controller.setBackground(true);
  h.controller.setBackground(false);
  await flushPromises();
  assert.equal(h.controller.getState().status, "paused", "后台恢复不能撤掉显式暂停");
  h.controller.dispose();
});

test("静音和音量只改总线，分贝范围有限且留余量，不重启媒体", async () => {
  const h = harness();
  await h.controller.start(outer);
  h.flushFade();
  const calls = h.audios.reduce((total, audio) => total + audio.playCalls, 0);
  assert.equal(h.controller.getState().volume, 55);
  assert.equal(templeVolumeToGain(0), 0);
  assert.ok(templeVolumeToGain(55) > 0 && templeVolumeToGain(55) < templeVolumeToGain(100));
  assert.ok(templeVolumeToGain(100) < 1, "最高音量仍有混音余量");
  h.controller.setMuted(true);
  assert.equal(h.context.gains[0].gain.value, 0);
  h.context.currentTime += 1;
  h.controller.setVolume(150);
  assert.equal(h.controller.getState().volume, 100);
  assert.equal(h.context.gains[0].gain.value, 0);
  h.context.currentTime += 1;
  h.controller.setMuted(false);
  assert.equal(h.context.gains[0].gain.value, templeVolumeToGain(100));
  h.controller.setVolume(-1);
  assert.equal(h.context.gains[0].gain.value, 0);
  assert.equal(h.audios.reduce((total, audio) => total + audio.playCalls, 0), calls);
  h.controller.dispose();
});

test("新曲加载错误保留旧曲，媒体错误及超时都可重试且无旧 Promise 覆盖", async () => {
  const h = harness();
  await h.controller.start(outer);
  h.flushFade();
  const incoming = h.audios.find((audio) => audio.paused)!;
  incoming.nextPlay = Promise.reject({ name: "NotSupportedError" });
  h.controller.setTrack(deep);
  await flushPromises();
  assert.equal(h.controller.getState().status, "error");
  assert.equal(h.controller.getState().playingTrackId, outer.id);
  const pending = deferred();
  incoming.nextPlay = pending.promise;
  const retry = h.controller.resume();
  incoming.emit("error");
  assert.equal(h.controller.getState().status, "error");
  pending.resolve();
  await retry;
  assert.equal(h.controller.getState().status, "error");
  await h.controller.resume();
  assert.equal(h.controller.getState().playingTrackId, deep.id);
  h.controller.setTrack(stellar);
  await flushPromises();
  h.controller.pause();
  const target = h.audios.find((audio) => audio.src === stellar.src)!;
  target.nextPlay = deferred().promise;
  void h.controller.resume();
  const timeout = [...h.timers.values()].find((timer) => timer.delay === 15_000)!;
  timeout.callback();
  assert.equal(h.controller.getState().status, "error");
  await h.controller.resume();
  assert.equal(h.controller.getState().status, "playing");
  h.controller.dispose();
});

test("暂停或 dispose 后的异步播放不能起播，释放所有计时器、连接和事件", async () => {
  const h = harness();
  const late = deferred();
  const resume = deferred();
  h.context.nextResume = resume.promise;
  const start = h.controller.start(outer);
  // The synchronous start already used its first play promise; make resume the
  // outstanding half so disposal occurs while startup is still loading.
  h.controller.pause();
  h.context.state = "running";
  resume.resolve();
  await start;
  assert.equal(h.controller.getState().status, "paused");
  assert.equal(h.audios.every((audio) => audio.paused), true);
  h.audios.find((audio) => audio.src === outer.src)!.nextPlay = late.promise;
  const retry = h.controller.resume();
  let notifications = 0;
  h.controller.subscribe(() => notifications++);
  h.controller.dispose();
  const afterDispose = notifications;
  late.resolve();
  await retry;
  await h.controller.start(stellar);
  h.controller.setTrack(stellar);
  h.controller.setMuted(false);
  h.controller.dispose();
  assert.equal(h.controller.getState().status, "disposed");
  assert.equal(notifications, afterDispose);
  assert.equal(h.context.closeCalls, 1);
  assert.equal(h.context.listeners.size, 0);
  assert.equal(h.timers.size, 0);
  assert.equal(h.audios.every((audio) => audio.paused && audio.src === ""), true);
  assert.equal(h.audios.every((audio) => [...audio.listeners.values()].every((set) => set.size === 0)), true);
  assert.equal(h.context.sources.every((source) => source.disconnected), true);
  assert.equal(h.context.gains.every((gain) => gain.disconnected), true);
});

test("音乐设备不可用时回报状态，不影响游戏，可再次点击恢复", async () => {
  let fail = true;
  const context = new FakeContext();
  const controller = new TempleMusicController({
    createContext: () => {
      if (fail) throw new Error("No audio device");
      return context;
    },
    createAudio: () => new FakeAudio(),
    fadeMs: 0,
  });
  await controller.start(outer);
  assert.equal(controller.getState().status, "error");
  fail = false;
  await controller.resume();
  assert.equal(controller.getState().status, "playing");
  context.changeState("interrupted");
  assert.equal(controller.getState().status, "blocked");
  await controller.resume();
  assert.equal(controller.getState().status, "playing");
  controller.dispose();
});
