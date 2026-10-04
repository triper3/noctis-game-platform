export const FIRST_PERSON_EYE_HEIGHT = 1.65;
export const FIRST_PERSON_FOV = 72;
export const FIRST_PERSON_MAX_PITCH = Math.PI * 0.44;
export const FIRST_PERSON_REACH = 2.65;

export interface FirstPersonLook { yaw: number; pitch: number }
export interface FocusPoint { x: number; y: number; z: number }

/** YXZ rotation: yaw zero faces -Z; mouse right turns right without camera roll. */
export function applyFirstPersonLook(look: FirstPersonLook, dx: number, dy: number, sensitivity = 0.0022): FirstPersonLook {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { ...look };
  const yaw = look.yaw - dx * sensitivity;
  return {
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch: Math.max(-FIRST_PERSON_MAX_PITCH, Math.min(FIRST_PERSON_MAX_PITCH, look.pitch - dy * sensitivity)),
  };
}

/** Movement uses yaw only, keeping walking on y=0 while looking up or down. */
export function cameraRelativeMovement(strafe: number, backward: number, yaw: number): { x: number; z: number } {
  const length = Math.hypot(strafe, backward);
  if (!length || !Number.isFinite(length) || !Number.isFinite(yaw)) return { x: 0, z: 0 };
  const x = strafe / Math.max(1, length), z = backward / Math.max(1, length);
  return { x: x * Math.cos(yaw) + z * Math.sin(yaw), z: -x * Math.sin(yaw) + z * Math.cos(yaw) };
}

export function lookAtFirstPerson(from: FocusPoint, to: FocusPoint): FirstPersonLook {
  const dx = to.x - from.x, dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.max(-FIRST_PERSON_MAX_PITCH, Math.min(FIRST_PERSON_MAX_PITCH, Math.atan2(to.y - from.y, Math.hypot(dx, dz)))) };
}

/** Accessibility cone around the reticle; never accepts an obscured or distant object. */
export function firstPersonFocusScore(from: FocusPoint, to: FocusPoint, look: FirstPersonLook, obscured: boolean): number | null {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const horizontal = Math.hypot(dx, dz), distance = Math.hypot(dx, dy, dz);
  if (obscured || !Number.isFinite(distance) || !distance || horizontal > FIRST_PERSON_REACH) return null;
  const cosine = (-dx * Math.sin(look.yaw) * Math.cos(look.pitch) + dy * Math.sin(look.pitch) - dz * Math.cos(look.yaw) * Math.cos(look.pitch)) / distance;
  return cosine >= Math.cos(Math.PI / 7) ? cosine - horizontal * 0.025 : null;
}
