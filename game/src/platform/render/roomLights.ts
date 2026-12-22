import * as THREE from 'three';
import { DEFAULT_PENUMBRA, LIGHT_SLOTS, type RoomLight } from '../../world/lighting';
import type { LightBudget } from './quality';

/**
 * Shadow map of a key light until the preset sets its own (`mapSize`, quality.ts): one room each
 * (the old sun spread 1024² over a whole scene).
 */
const SHADOW_MAP = 1024;

/**
 * The layer of the light in the air (WebGPU, G2-2: gpu/air.ts, removed): its pass draws only that layer,
 * and three lights a pass with the lights on its layers. The lights that shine in it are on it too.
 */
export const AIR_LAYER = 8;

/**
 * The room lights (world/lighting.ts) as a fixed set of spot lights: LIGHT_SLOTS.key that cast
 * shadows and LIGHT_SLOTS.other that do not, made once. Rooms come and go by filling and emptying
 * slots, never by adding lights, so a door opening changes no shader. An empty slot is dark and
 * its shadow map is not drawn.
 */
export class RoomLightPool {
  private readonly keys: THREE.SpotLight[] = [];
  private readonly others: THREE.SpotLight[] = [];
  /** Which light each slot holds (`lightKey`), or null: free. */
  private readonly keyOwners: (string | null)[] = Array<string | null>(LIGHT_SLOTS.key).fill(null);
  private readonly otherOwners: (string | null)[] = Array<string | null>(LIGHT_SLOTS.other).fill(
    null,
  );
  /** Lights the last assignment had no slot for (a third scene left open): drawn without them. */
  dropped = 0;
  /** Shown (enhanced scenes), casting (the preset), and how many slots draw (`budget`). */
  private drawn = true;
  private casting = true;
  private limit: LightBudget = {
    key: LIGHT_SLOTS.key,
    shadowed: LIGHT_SLOTS.key,
    other: LIGHT_SLOTS.other,
  };

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < LIGHT_SLOTS.key; i++) this.keys.push(spot(scene, true));
    for (let i = 0; i < LIGHT_SLOTS.other; i++) this.others.push(spot(scene, false));
  }

  /**
   * Puts `lights` in the slots (the current scene's first, when there are too few); the rest go
   * dark. A light already in a slot keeps it: a room waking or going to sleep moves no other room's
   * lights, so their shadow maps stay as drawn (moved, each map was drawn again, and for a frame
   * showed another room's shadows — a flash as the player walked between rooms).
   */
  assign(lights: readonly RoomLight[]): void {
    this.dropped = 0;
    const keys = lights.map(lightKey);
    const wanted = new Set(keys);
    const { key: keySlots, other: otherSlots, shadowed } = this.limit;
    // More lights than slots (a third scene open, or a lite budget): assigned afresh in order, the
    // current scene's first, as before. Under a budget that shadows fewer keys than it draws, the
    // keys always so: the first (the player's room's: the caller's order) takes the casting slot.
    const keyLights = lights.filter((l) => l.role === 'key').length;
    if (keyLights > keySlots || shadowed < keySlots) this.keyOwners.fill(null);
    if (lights.length - keyLights > otherSlots) this.otherOwners.fill(null);
    // Slots the budget does not draw hold nothing.
    for (let i = keySlots; i < this.keyOwners.length; i++) this.keyOwners[i] = null;
    for (let i = otherSlots; i < this.otherOwners.length; i++) this.otherOwners[i] = null;
    // Slots whose light is gone are free; the others keep theirs.
    for (const owners of [this.keyOwners, this.otherOwners]) {
      owners.forEach((owner, i) => {
        if (owner !== null && !wanted.has(owner)) owners[i] = null;
      });
    }
    lights.forEach((light, n) => {
      const key = keys[n] ?? '';
      const [slots, owners, drawn] =
        light.role === 'key'
          ? [this.keys, this.keyOwners, keySlots]
          : [this.others, this.otherOwners, otherSlots];
      let i = owners.indexOf(key);
      if (i < 0) i = owners.indexOf(null);
      if (i >= drawn) i = -1;
      const slot = slots[i];
      if (i < 0 || !slot) {
        this.dropped++;
        return;
      }
      owners[i] = key;
      slot.position.fromArray(light.position);
      slot.target.position.fromArray(light.target);
      slot.color.set(light.color);
      slot.intensity = light.intensity;
      slot.userData.full = light.intensity; // what dim scales
      slot.angle = light.angle;
      slot.penumbra = light.penumbra;
      slot.distance = light.range; // also the shadow camera's far plane (SpotLightShadow)
      // Its map is drawn when the light or what it shows changes (shadowCache.ts), not each frame.
    });
    const dark = (slots: THREE.SpotLight[], owners: (string | null)[]) =>
      slots.forEach((slot, i) => {
        if (owners[i] !== null || slot.intensity === 0) return;
        slot.intensity = 0;
        // Drawn once more, then left: the shaders sample every key's map, which must exist (a
        // depth texture) even for a dark slot, or WebGL refuses the draw.
        slot.shadow.needsUpdate = true;
      });
    dark(this.keys, this.keyOwners);
    dark(this.others, this.otherOwners);
  }

  /**
   * Each light of room `roomId` at `share(light)` of its own intensity (the lights-on show:
   * row by row, then ramped up): no shader changes, no allocation. A share of 1 is its own
   * intensity exactly, as the next assignment also puts it.
   */
  dim(roomId: string, share: (light: THREE.SpotLight) => number): void {
    this.scale(this.keys, this.keyOwners, roomId, share);
    this.scale(this.others, this.otherOwners, roomId, share);
  }

  private scale(
    slots: readonly THREE.SpotLight[],
    owners: readonly (string | null)[],
    roomId: string,
    share: (light: THREE.SpotLight) => number,
  ): void {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const owner = owners[i];
      if (!slot || owner?.startsWith(roomId) !== true || owner.charAt(roomId.length) !== '|') {
        continue;
      }
      const full = (slot.userData.full as number | undefined) ?? 0;
      const s = share(slot);
      slot.intensity = s >= 1 ? full : full * s;
    }
  }

  /** Shown in enhanced scenes; hiding them changes the shaders, so only the preset does. */
  set visible(on: boolean) {
    this.drawn = on;
    this.show();
  }

  /** The key lights' shadows (the graphics quality). */
  set shadows(on: boolean) {
    this.casting = on;
    this.show();
  }

  /**
   * How many slots draw and cast (quality.ts `lightBudget`; N11 Tier 2, 2026-12-13): the others
   * are hidden, so the shaders leave them out (a change recompiles them, as a preset does). The
   * next assignment fills the slots drawn.
   */
  get budget(): LightBudget {
    return this.limit;
  }

  set budget(budget: LightBudget) {
    const { key, shadowed, other } = this.limit;
    this.limit = budget;
    if (budget.key === key && budget.shadowed === shadowed && budget.other === other) return;
    this.show();
  }

  private show(): void {
    const { key, shadowed, other } = this.limit;
    this.keys.forEach((light, i) => {
      light.visible = this.drawn && i < key;
      light.castShadow = this.casting && i < shadowed;
    });
    this.others.forEach((light, i) => (light.visible = this.drawn && i < other));
  }

  /**
   * The key lights' shadow maps, `size` px a side (the graphics quality). Every key slot, dark ones
   * too: three resizes a map only when it draws it, and a dark slot draws only when asked.
   */
  set mapSize(size: number) {
    for (const light of this.keys) {
      if (light.shadow.mapSize.x === size) continue;
      light.shadow.mapSize.set(size, size);
      light.shadow.needsUpdate = true;
    }
  }

  /** How far the key lights' shadow edges are blurred (the graphics quality). */
  set softness(radius: number) {
    for (const light of this.keys) light.shadow.radius = radius;
  }

  /** Each slot as the renderer draws it (tests and the developer panel). */
  get slots(): readonly THREE.SpotLight[] {
    return [...this.keys, ...this.others];
  }

  dispose(): void {
    for (const light of [...this.keys, ...this.others]) {
      light.removeFromParent();
      light.target.removeFromParent();
      light.dispose(); // its shadow map
    }
  }
}

/** A light's identity across assignments: its room and where it hangs. */
const lightKey = (light: RoomLight) => `${light.roomId}|${light.position.join(',')}`;

function spot(scene: THREE.Scene, key: boolean): THREE.SpotLight {
  const light = new THREE.SpotLight('#ffffff', 0, 0, Math.PI / 4, DEFAULT_PENUMBRA, 2);
  light.castShadow = key;
  light.layers.enable(AIR_LAYER);
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true; // its map made on the first frame (see assign)
  if (key) {
    light.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    light.shadow.camera.near = 0.1;
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.02;
  }
  scene.add(light, light.target);
  return light;
}
