import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { resolveGameShortcut } from './game-shortcuts.ts';
import type { GameShortcutContext } from './game-shortcuts.ts';

const playing: GameShortcutContext = { started: true, overlay: null, ending: false, transitioning: false, editing: false };
const keyEvent = (key: string, flags: Partial<Parameters<typeof resolveGameShortcut>[0]> = {}) => ({
  key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, defaultPrevented: false, ...flags,
});

test('utility keys open one menu and the same key closes it without replacing another menu', () => {
  const keys = { h: 'hint', b: 'inventory', j: 'journal', m: 'map' } as const;
  for (const [key, kind] of Object.entries(keys)) {
    assert.deepEqual(resolveGameShortcut(keyEvent(key), playing), { type: 'open', kind });
    assert.deepEqual(resolveGameShortcut(keyEvent(key.toUpperCase()), playing), { type: 'open', kind });
    assert.deepEqual(resolveGameShortcut(keyEvent(key), { ...playing, overlay: kind }), { type: 'close' });
    for (const other of [...Object.values(keys).filter(value => value !== kind), 'object', 'mechanism', 'pause', 'audio']) {
      assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, overlay: other }), null);
    }
  }
});

test('browser shortcuts, held keys, IME and editable controls never dispatch game UI actions', () => {
  for (const key of ['h', 'b', 'j', 'm', 'f', 'Escape']) {
    for (const flag of ['repeat', 'ctrlKey', 'altKey', 'metaKey', 'isComposing', 'defaultPrevented'] as const) {
      assert.equal(resolveGameShortcut(keyEvent(key, { [flag]: true }), playing), null, `${key}: ${flag}`);
      assert.equal(resolveGameShortcut(keyEvent(key, { [flag]: true }), { ...playing, overlay: 'inventory' }), null);
    }
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, editing: true }), null);
  }
});

test('Escape closes the current overlay and pauses only an active unobstructed world', () => {
  assert.deepEqual(resolveGameShortcut(keyEvent('Escape'), playing), { type: 'open', kind: 'pause' });
  for (const overlay of ['inventory', 'journal', 'hint', 'map', 'object', 'mechanism', 'pause', 'audio']) {
    assert.deepEqual(resolveGameShortcut(keyEvent('Escape'), { ...playing, overlay }), { type: 'close' });
    assert.deepEqual(resolveGameShortcut(keyEvent('Escape'), { ...playing, overlay, ending: true, transitioning: true }), { type: 'close' });
  }
  assert.equal(resolveGameShortcut(keyEvent('Escape'), { ...playing, ending: true }), null);
  assert.equal(resolveGameShortcut(keyEvent('Escape'), { ...playing, transitioning: true }), null);
});

test('fullscreen remains available during menus, endings and transitions but never starts from the title', () => {
  for (const context of [playing, { ...playing, overlay: 'mechanism' }, { ...playing, ending: true }, { ...playing, transitioning: true }]) {
    assert.deepEqual(resolveGameShortcut(keyEvent('f'), context), { type: 'fullscreen' });
  }
  for (const key of ['f', 'Escape', 'h', 'b', 'j', 'm']) {
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, started: false }), null);
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, started: false, overlay: 'audio' }), null);
  }
});

test('ending and room transition screens cannot open utility menus behind their presentation', () => {
  for (const key of ['h', 'b', 'j', 'm']) {
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, ending: true }), null);
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, transitioning: true }), null);
  }
});

test('scene movement and interaction retain exclusive ownership of their keys', () => {
  for (const key of ['e', 'E', 'w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter', 'Tab', 'x', 'constructor', '__proto__']) {
    assert.equal(resolveGameShortcut(keyEvent(key), playing), null);
    assert.equal(resolveGameShortcut(keyEvent(key), { ...playing, overlay: 'inventory' }), null);
  }
});
