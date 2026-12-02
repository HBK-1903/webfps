// Player movement/aim controller. Pure state + fixed-step friendly update.

import { PLAYER } from './config.js';
import { moveCircle, clipVelocity } from './collision.js';
import { updateWeapon, activeWeapon, switchWeapon, startReload, tryShoot, releaseTrigger, cancelReload } from './weapon.js';
import { eyePoint } from './actor.js';
import { directionFromAngles, performShot } from './combat.js';

export function createPlayerController(actor) {
  return {
    actor,
    yaw: actor.yaw,
    pitch: 0,
    ads: false,
    // 0 = hip, 1 = fully aimed. The sight takes ~200ms to settle, and the
    // accuracy bonus must follow the *same* curve: the player used to get the
    // full ADS spread reduction on the frame the button went down, while the
    // sight was still visibly off-axis for a fifth of a second.
    adsBlend: 0,
    localX: 0,
    localZ: 0,
    sprint: false,
    crouchHeld: false,
    bobPhase: 0,
    shakeTime: 0,
    shotsThisFrame: [],
    kickPitch: 0,
  };
}

function setAngles(pc, yaw, pitch) {
  pc.yaw = yaw;
  pc.pitch = Math.max(-(PLAYER.pitchLimit * Math.PI) / 180, Math.min((PLAYER.pitchLimit * Math.PI) / 180, pitch));
  pc.actor.yaw = yaw;
  pc.actor.pitch = pc.pitch;
}

/** Apply mouse delta (already scaled by sensitivity). */
export function addLook(pc, dxDeg, dyDeg) {
  const yaw = pc.yaw + (dxDeg * Math.PI) / 180;
  const pitch = pc.pitch - (dyDeg * Math.PI) / 180;
  setAngles(pc, wrapYaw(yaw), pitch);
}

function wrapYaw(y) {
  const t = Math.PI * 2;
  let r = y % t;
  if (r > Math.PI) r -= t;
  if (r < -Math.PI) r += t;
  return r;
}

/**
 * Quake's `PM_Friction`.
 *
 *   control = max(speed, stopSpeed)          -> friction stops scaling at low speed
 *   newspeed = max(0, speed - control * friction * dt)
 *   velocity *= newspeed / speed
 *
 * The `stopSpeed` floor is the detail that makes this feel crisp rather than
 * slimy: without it the last 0.2 m/s crawls on for another second, because
 * friction proportional to an already tiny speed takes forever to reach zero.
 * It only runs when there is no input: pressing a key means you are driving, and
 * friction fighting the stick is what made the old model feel like ice at speed
 * and glue at low speed.
 */
function applyFriction(a, dt) {
  const speed = Math.hypot(a.vx, a.vz);
  if (speed < 1e-4) {
    a.vx = 0;
    a.vz = 0;
    return;
  }
  const control = Math.max(speed, PLAYER.stopSpeed ?? 0);
  const newspeed = Math.max(0, speed - control * PLAYER.friction * dt);
  const scale = newspeed / speed;
  a.vx *= scale;
  a.vz *= scale;
}

/**
 * Quake's `PM_Accelerate`. Only ever adds speed *along the wish direction*, up
 * to `wishSpeed`, and never more than the shortfall:
 *
 *   current = dot(velocity, wishdir)
 *   add = min(wishSpeed - current, accel * wishSpeed * dt)
 *
 * Two consequences worth keeping. It cannot overshoot the wish speed in one
 * frame, so the frame-rate independence holds without a clamp. And it cannot
 * accelerate you sideways beyond your wish direction, so there is no strafe
 * acceleration: that is a speed-jump mechanic, and this game has no jump to
 * spend it on — adding it would just let players drift diagonally forever.
 */
function accelerate(a, wishX, wishZ, wishSpeed, dt) {
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen < 1e-6 || wishSpeed <= 0) return;
  const dirX = wishX / wishLen;
  const dirZ = wishZ / wishLen;
  // `wishX/wishZ` arrive as velocity vectors (speed already folded in); the
  // direction is what matters and `wishSpeed` is the magnitude. Keeping them
  // separate is what stops a diagonal input from getting 1.41x the speed.
  const current = a.vx * dirX + a.vz * dirZ;
  const add = wishSpeed - current;
  if (add <= 0) return;
  const step = Math.min(add, PLAYER.accel * wishSpeed * dt);
  a.vx += dirX * step;
  a.vz += dirZ * step;
}

/**
 * @param {object} input {forward, right, sprint, crouch}
 * @param {object} ctx {boxes, dt}
 */
export function updatePlayer(pc, input, ctx) {
  const a = pc.actor;
  const dt = ctx.dt;
  if (!a.alive) {
    pc.ads = false;
    releaseTrigger(activeWeapon(a.loadout));
    return;
  }
  const w = activeWeapon(a.loadout);
  const wantCrouch = Boolean(input.crouch);
  const crouchTarget = wantCrouch ? 1 : 0;
  a.crouch += (crouchTarget - a.crouch) * Math.min(1, PLAYER.crouchLerpSpeed * dt);
  if (Math.abs(a.crouch - crouchTarget) < 0.01) a.crouch = crouchTarget;

  // The ADS blend runs on the same rate the viewmodel uses for its sight
  // (1 - (1 - 14*dt) per frame in viewmodel.js), so what the player sees and
  // what the spread cone does are the same curve.
  const adsTarget = pc.ads ? 1 : 0;
  pc.adsBlend += (adsTarget - pc.adsBlend) * Math.min(1, PLAYER.adsLerpSpeed * dt);
  if (Math.abs(pc.adsBlend - adsTarget) < 0.01) pc.adsBlend = adsTarget;

  const moving = Math.abs(input.forward) > 0.01 || Math.abs(input.right) > 0.01;
  const sprinting = Boolean(input.sprint) && input.forward > 0.1 && !pc.ads && a.crouch < 0.5;
  pc.sprint = sprinting;
  let speed = PLAYER.walkSpeed;
  if (sprinting) speed = PLAYER.sprintSpeed;
  if (a.crouch > 0.5) speed = PLAYER.crouchSpeed;
  if (pc.ads) speed *= PLAYER.adsSpeedFactor;
  if (w.switching) speed *= 0.85;

  // Desired velocity in world space from camera yaw.
  let wx = 0;
  let wz = 0;
  if (moving) {
    const len = Math.hypot(input.forward, input.right) || 1;
    const f = input.forward / len;
    const r = input.right / len;
    const sin = Math.sin(pc.yaw);
    const cos = Math.cos(pc.yaw);
    // forward = (-sin? ) derived from directionFromAngles(yaw,0) = (sin,0,-cos)
    wx = (sin * f + cos * r) * speed;
    wz = (-cos * f + sin * r) * speed;
  }

  // Quake's order for a moving player: accelerate, then friction *only if there
  // was no input*. Friction fighting the stick every frame is what caps you below
  // your own walk speed — the first run of this model measured 4.49 / 4.90.
  // Friction is a stop, not drag: it runs when nobody is driving.
  accelerate(a, wx, wz, speed, dt);
  if (!moving) applyFriction(a, dt);

  const moved = moveCircle(a.x, a.z, a.vx * dt, a.vz * dt, PLAYER.radius, ctx.boxes);
  if (moved.blocked) {
    // Slide, do not stop. Clipping against the contact normal keeps every part
    // of the velocity that runs *along* the wall and throws away only the part
    // going into it. The old code damped both components to 35% on contact,
    // which a player pressing W+D into a wall could never recover from: the next
    // frame collided again and damped again. Measured, 4.90 m/s -> 0.00 in three
    // frames, while the geometry says 45 degrees into a wall should leave 3.46.
    const clipped = clipVelocity(a.vx, a.vz, moved.nx, moved.nz);
    const retain = PLAYER.wallSlideRetain ?? 1;
    a.vx = clipped.vx * retain;
    a.vz = clipped.vz * retain;
  }
  a.x = moved.x;
  a.z = moved.z;
  const spd = Math.hypot(a.vx, a.vz);
  a.speedFactor = Math.min(1, spd / PLAYER.walkSpeed);

  // Weapon timers (only advance while the match is running).
  if (ctx.advanceTime !== false) updateWeapon(w, dt);
  // Auto-reload an empty mag for convenience.
  if (w.mag === 0 && !w.reloading && w.reserve > 0) startReload(w);
  // Camera kick from recoil decays here so the view returns calmly.
  pc.kickPitch += (0 - pc.kickPitch) * Math.min(1, 12 * dt);
  pc.bobPhase += spd * dt * 2.4;
}

/** Fire handling with weapon state; returns array of shot outcomes. */
export function playerTryFire(pc, { actors, boxes, rng = Math.random }) {
  const a = pc.actor;
  const out = [];
  if (!a.alive) return out;
  const w = activeWeapon(a.loadout);
  const shot = tryShoot(w, {
    aimPitch: pc.pitch,
    aimYaw: pc.yaw,
    moving: a.speedFactor > 0.15,
    adsBlend: pc.adsBlend,
    triggerHeld: w.triggerHeld,
    rng,
  });
  if (!shot) return out;
  const eye = eyePoint(a);
  const dir = directionFromAngles(shot.yaw, shot.pitch);
  const origin = { x: eye.x, y: eye.y, z: eye.z };
  const result = performShot({ attacker: a, origin, dir, actors, boxes, weapon: w.def });
  out.push({ shot, result, origin, dir });
  return out;
}

export function playerReload(pc) {
  return startReload(activeWeapon(pc.actor.loadout));
}

export function playerSwitch(pc, slotId) {
  const ok = switchWeapon(pc.actor.loadout, slotId);
  if (ok) pc.ads = false;
  return ok;
}

export function playerReleaseTrigger(pc) {
  releaseTrigger(activeWeapon(pc.actor.loadout));
}

export function stopPlayerWeapon(pc) {
  const w = activeWeapon(pc.actor.loadout);
  cancelReload(w);
  releaseTrigger(w);
}

/** Camera pitch including recoil kick (visual only, aim uses pc.pitch). */
export function cameraPitch(pc) {
  return Math.max(
    -(PLAYER.pitchLimit * Math.PI) / 180,
    Math.min((PLAYER.pitchLimit * Math.PI) / 180, pc.pitch - (pc.kickPitch * Math.PI) / 180),
  );
}
