export type GameShortcut =
  | { type: 'fullscreen' }
  | { type: 'close' }
  | { type: 'open'; kind: 'hint' | 'inventory' | 'journal' | 'map' | 'pause' };

export interface GameShortcutContext {
  started: boolean;
  overlay: string | null;
  ending: boolean;
  transitioning: boolean;
  editing: boolean;
}

type ShortcutEvent = Pick<KeyboardEvent, 'key' | 'repeat' | 'ctrlKey' | 'altKey' | 'metaKey' | 'isComposing' | 'defaultPrevented'>;
const utilityKeys: Readonly<Record<string, 'hint' | 'inventory' | 'journal' | 'map'>> = {
  h: 'hint', b: 'inventory', j: 'journal', m: 'map',
};

/** Resolve UI intent only. The caller owns DOM focus, browser fullscreen and
 * cancellation; E and movement keys remain with the scene controller. */
export function resolveGameShortcut(event: ShortcutEvent, context: GameShortcutContext): GameShortcut | null {
  if (!context.started || context.editing || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return null;
  const key = event.key.toLowerCase();
  if (key === 'f') return { type: 'fullscreen' };
  if (key === 'escape') {
    if (context.overlay) return { type: 'close' };
    return context.ending || context.transitioning ? null : { type: 'open', kind: 'pause' };
  }
  const kind = Object.hasOwn(utilityKeys, key) ? utilityKeys[key] : undefined;
  if (!kind) return null;
  if (context.overlay === kind) return { type: 'close' };
  if (context.overlay || context.ending || context.transitioning) return null;
  return { type: 'open', kind };
}
