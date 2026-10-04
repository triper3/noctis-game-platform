import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { TempleLevel } from '../levels';
import type { TempleRoomState } from '../model';
import { TempleRenderer } from './renderer';
import type { TempleEffectKind, VfxQuality } from './vfx';

export interface TempleSceneHandle {
  goTo(id: string): void;
  emit(kind: TempleEffectKind, id?: string): void;
  reset(): void;
  focus(): void;
}
interface Props {
  level: TempleLevel;
  room: TempleRoomState;
  paused: boolean;
  inputEnabled: boolean;
  quality: VfxQuality;
  reducedMotion: boolean;
  markers: boolean;
  onInteract(id: string): void;
  onFeedback(message: string): void;
  onPause(): void;
  onReady(ready: boolean): void;
}

export const TempleScene = forwardRef<TempleSceneHandle, Props>(function TempleScene(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<TempleRenderer | null>(null);
  const latest = useRef(props); latest.current = props;
  const [status, setStatus] = useState('正在唤醒神庙…');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [nearby, setNearby] = useState('');
  const [pointerLocked, setPointerLocked] = useState(false);
  useImperativeHandle(ref, () => ({
    goTo(id) { engine.current?.goTo(id); },
    emit(kind, id) { engine.current?.emit(kind, id); },
    reset() { engine.current?.resetPlayer(); },
    focus() { host.current?.focus({ preventScroll: true }); },
  }), []);
  useEffect(() => {
    let cancelled = false;
    let renderer: TempleRenderer;
    try {
      renderer = new TempleRenderer(host.current!, {
        onInteract: id => latest.current.onInteract(id),
        onFeedback: message => latest.current.onFeedback(message),
        onNear: setNearby,
        onProgress: setStatus,
        onPointerLock: setPointerLocked,
        onPointerUnlock: () => { if (latest.current.inputEnabled && !latest.current.paused) latest.current.onPause(); },
      });
      engine.current = renderer;
      void renderer.initialize().then(() => {
        if (cancelled) return;
        renderer.setLevel(latest.current.level, latest.current.room);
        renderer.setOptions(latest.current);
        setReady(true); setStatus(''); latest.current.onReady(true);
      }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : '立体场景加载失败'); });
    } catch (e) { setError(e instanceof Error ? e.message : '当前浏览器无法建立三维渲染'); }
    return () => { cancelled = true; engine.current?.dispose(); engine.current = null; latest.current.onReady(false); };
  }, []);
  useEffect(() => { if (ready) engine.current?.setLevel(props.level, props.room); }, [ready, props.level, props.room]);
  useEffect(() => { engine.current?.setOptions(props); }, [props.paused, props.inputEnabled, props.quality, props.reducedMotion, props.markers]);
  const stick = (x: number, z: number) => engine.current?.setStick(x, z);
  return <div className={`temple-3d-stage temple-first-person ${props.inputEnabled ? '' : 'input-suspended'}`} data-ready={ready}>
    <div ref={host} className="temple-3d-canvas" tabIndex={0} role="application" aria-label="第一人称古庙：WASD或方向键行走，拖动环顾，E探索；H提示、B背包、J手记、M地图、F全屏、Esc暂停。手机左侧方向键行走，滑动画面环顾。" />
    {(status || error) && <div className={`temple-3d-loading ${error ? 'error' : ''}`} role="status"><span className="temple-loading-orbit" /><b>{error || status}</b>{error && <p>请刷新重试，并使用支持 WebGL2 的浏览器。已有游戏进度会保留。</p>}</div>}
    {ready && <div className={`temple-reticle ${nearby?'is-focused':''}`} aria-hidden="true"><i/><b/></div>}
    {ready && props.inputEnabled && !pointerLocked && <div className="temple-view-controls"><button className="temple-pointer-mode" onClick={() => void engine.current?.requestPointerLook()} title="移动鼠标持续环顾；Esc释放并暂停">自由环顾</button></div>}
    {nearby && props.inputEnabled && <button className="temple-near-interaction" onClick={() => engine.current?.interactNearby()}><kbd>E</kbd>{nearby}<span>探索</span></button>}
    <div className="temple-touch-pad" aria-label="触屏行走：方向随视线变化">
      {[['向前行走',0,-1,'↑'],['向左行走',-1,0,'←'],['向后行走',0,1,'↓'],['向右行走',1,0,'→']].map(([label,x,z,glyph]) => <button key={String(label)} disabled={!ready||!props.inputEnabled} aria-label={String(label)} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); stick(Number(x),Number(z)); }} onPointerUp={() => stick(0,0)} onPointerCancel={() => stick(0,0)} onLostPointerCapture={() => stick(0,0)}>{glyph}</button>)}
    </div>
  </div>;
});
