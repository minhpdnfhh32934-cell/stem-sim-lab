import * as THREE from 'three';
import type { Game } from '../../game/Game';
import {
  createTwoHandSample,
  sampleTwoHandAt,
  type TwoHandSample,
} from '../../gameplay/action/twoHand';
import type { NpcView } from '../../gameplay/npc/NpcSystem';
import { ATTACH_KINDS } from '../../simulation/experiment';
import { AssemblyHandRig } from './assemblyHandRig';
import {
  createHandTimelineSample,
  type HandTimelineSample,
  prefersReducedMotion,
  sampleAssemblyHand,
  timelineDuration,
} from './assemblyHandTimeline';
import { Actor } from './body/actor';
import type { ContactShadows } from './contactShadows';
import { QUALITY } from './quality';
import type { PersonView } from './body/person';

/** The soft shadow under a person's feet (m). */
const CONTACT_RADIUS = 0.42;

/** A job's progress bar over a person's head (Phase Y-5): its width, height (m) and gap over the head. */
const BAR_W = 0.62;
const BAR_H = 0.07;
const BAR_GAP = 0.24;

/** A person's view for the actor, written in place each frame. */
type Writable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * The world's people drawn (Phase Y): an actor (the character page's, the player characters' own
 * body and style) for each person whose scene is resident, posed every frame from the NpcSystem's
 * view of them — where they stand or walk (their legs in step with the footsteps heard), seated,
 * what their hands do (a part pointed at, a card tapped on a door's reader), where they look — at
 * their scene's offset in the session frame. Built during a load for its scene and the scenes next
 * door (`prepare`), else when first seen; hidden (its buffers freed) while their scene is not
 * resident; freed with the renderer. Built in a door's frame, the teacher took ~80 ms of it (RTX 5070, 2026-11-13).
 */
export class NpcActors {
  private readonly actors = new Map<string, Entry>();
  private readonly shadow = new THREE.MeshBasicMaterial({ colorWrite: false });
  private readonly barBack = barMaterial(0x1d2433, 0.75);
  private readonly barFill = barMaterial(0x5fd38a, 1);
  /** A paper (Phase Y-5): upright in a hand, or flat on a desk; one sheet, shared. */
  private readonly sheet = new THREE.BoxGeometry(0.21, 0.297, 0.001);
  private readonly hand = new THREE.Vector3();
  private readonly sheetMaterial = new THREE.MeshStandardMaterial({
    color: '#f7f4ea',
    roughness: 0.9,
  });
  private readonly look = { x: 0, z: 0 };
  /** Where the part a person points at is (world, m), this frame. */
  private readonly target = new THREE.Vector3();
  /** Where their other hand steadies the apparatus in a two-handed job (world, m), this frame. */
  private readonly steady = new THREE.Vector3();
  private time = 0;
  /** Less motion asked for: it may change during play. */
  reduced = prefersReducedMotion();

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly game: Game,
    /** Their shadow on the floor: a soft disc (a shadow map would be drawn again every frame). */
    private readonly contact: ContactShadows,
    /** The open Explain view's part `partId` in the world, into `out`; false if not shown. */
    private readonly partAt: (partId: string, out: THREE.Vector3) => boolean = () => false,
    /**
     * Whether floor point (x, z) (session frame) is in a room drawn now (roomSleep.ts: neither
     * asleep nor hidden behind a shut door). A person elsewhere is neither posed nor drawn.
     */
    private readonly drawnAt: (x: number, z: number) => boolean = () => true,
  ) {}

  update(dt: number): void {
    this.time += dt;
    const views = this.game.npcs.views;
    for (let i = 0; i < views.length; i++) {
      const view = views[i];
      if (view) this.pose(view, dt);
    }
  }

  /**
   * Builds, hidden, the people of `sceneIds` not built yet: during a load, out of sight, so their
   * programs compile with the scene's hidden parts and a door never builds one.
   */
  prepare(sceneIds: ReadonlySet<string>): void {
    while (this.prepareOne(sceneIds));
  }

  /**
   * `prepare` one person at a time (a world entry builds them over several frames, 2026-12-13):
   * builds, hidden, the first of `sceneIds`' people not built yet; false when none was left.
   */
  prepareOne(sceneIds: ReadonlySet<string>): boolean {
    for (const view of this.game.npcs.views) {
      if (sceneIds.has(view.sceneId) && !this.actors.has(view.npc.id)) {
        this.entryOf(view).actor.group.visible = false;
        return true;
      }
    }
    return false;
  }

  dispose(): void {
    for (const id of [...this.actors.keys()]) this.remove(id);
    this.shadow.dispose();
    this.barBack.dispose();
    this.barFill.dispose();
    this.sheet.dispose();
    this.sheetMaterial.dispose();
  }

  private pose(view: NpcView, dt: number): void {
    const offset = this.game.scenes.offsetOf(view.sceneId);
    if (!offset) {
      this.hide(view.npc.id);
      return;
    }
    const entry = this.entryOf(view);
    const x = view.x + offset[0];
    const z = view.z + offset[2];
    // In a room not drawn (asleep, or behind a shut door; perf audit 2026-12-15): still posed, so
    // they are as they should be the frame their room is drawn again (left unposed, they eased
    // from a stale pose — sat down, stood up, turned — in front of whoever walked in), but not
    // drawn, its buffers kept. Before, a person's ~15-20 skinned draws (never frustum culled) and
    // bone uploads ran every frame wherever they stood: the hub's teacher seen from the wing.
    const drawn = this.drawnAt(x, z);
    if (drawn) {
      entry.actor.group.visible = true;
      entry.shown = true;
    }
    const person = entry.person;
    person.x = x;
    person.z = z;
    person.heading = view.heading;
    person.speed = view.speed;
    person.sit = view.sit > 0.5;
    person.gesture = view.gesture;
    person.stride = view.stride;
    person.card = view.card;
    person.paper = view.paper === 'hand';
    person.pen = view.pen === 'none' ? null : view.pen;
    // Pointing at a part of the apparatus explained, or a card held to a door's reader: they
    // look at it too.
    let pointing = false;
    if (view.reaching) {
      this.target.set(view.reachX + offset[0], view.reachY, view.reachZ + offset[2]);
      pointing = true;
    } else if (view.point !== null) pointing = this.partAt(view.point, this.target);
    this.look.x = pointing ? this.target.x : view.lookX + offset[0];
    this.look.z = pointing ? this.target.z : view.lookZ + offset[2];
    const look = pointing || view.looking ? this.look : null;
    // A two-handed job (fitting, loading, plugging): its timeline says when the other hand is out
    // on the apparatus, steadying it (the player's own, `twoHand.ts`).
    const kind = attachKind(view.work);
    const two = kind !== undefined && view.steadying;
    if (two) sampleTwoHandAt(kind, view.workPhase, entry.two);
    const steadying = two && pointing && entry.two.steady.weight > 0.5;
    if (steadying)
      this.steady.set(view.steadyX + offset[0], view.steadyY, view.steadyZ + offset[2]);
    const quality = QUALITY[this.game.graphicsQuality];
    entry.actor.setMotion(quality.motion);
    entry.actor.update(
      person,
      dt,
      this.time,
      look,
      pointing ? this.target : null,
      steadying ? this.steady : null,
    );
    this.fingers(entry, view, two);
    if (!drawn) {
      this.unseen(entry);
      return;
    }
    this.contact.place(entry.key, person.x, 0, person.z, CONTACT_RADIUS);
    this.progress(entry, view, person);
    this.deskPaper(entry, view, offset);
  }

  /**
   * The working hand's fingers at a job (the teacher's demonstration): the assembly view's own
   * procedural hand, at the phase of the grip, turn, insert or screw they are at, on the wrist
   * (fingers down the hand's −y; mirrored on the left hand); hidden when they do none. A
   * two-handed job (`two`) runs the two-handed timeline's working-hand phases (`handT`).
   */
  private fingers(entry: Entry, view: NpcView, two: boolean): void {
    const kind = attachKind(view.work);
    if (!kind) {
      if (entry.rig) entry.rig.root.visible = false;
      return;
    }
    if (!entry.rig) {
      const rig = new AssemblyHandRig();
      rig.root.rotation.x = -Math.PI / 2; // the rig's fingers run along −z, the body hand's along −y
      entry.rig = rig;
    }
    // On the hand that does the job (the one reaching for the socket).
    const side = entry.actor.working;
    const wrist = side === 1 ? entry.actor.model.bones.handR : entry.actor.model.bones.handL;
    if (entry.rig.root.parent !== wrist) {
      wrist.add(entry.rig.root);
      entry.rig.root.scale.x = side;
    }
    if (two) sampleAssemblyHand(kind, entry.two.handT, false, entry.sample);
    else
      sampleAssemblyHand(
        kind,
        view.workPhase * timelineDuration(kind, this.reduced),
        this.reduced,
        entry.sample,
      );
    entry.rig.applySample(entry.sample);
  }

  /** Their actor, built the first time. */
  private entryOf(view: NpcView): Entry {
    const id = view.npc.id;
    let entry = this.actors.get(id);
    if (!entry) {
      const actor = new Actor(view.npc.character, this.shadow, 3);
      // Seen from outside: every part drawn, the head too (the player's own is hidden from them).
      for (const mesh of actor.model.meshes) mesh.layers.set(0);
      // A person always moves a little (breathing, gestures): a shadow-map caster would have every
      // light's map drawn again each frame (the shadow cache). A contact shadow instead.
      actor.model.shadows.body.castShadow = false;
      actor.model.shadows.coat.castShadow = false;
      actor.group.name = `npc-${id}`;
      this.parent.add(actor.group);
      entry = {
        actor,
        key: `npc-${id}`,
        bar: null,
        desk: null,
        shown: false,
        rig: null,
        sample: createHandTimelineSample(),
        two: createTwoHandSample(),
        person: {
          id,
          x: 0,
          z: 0,
          heading: 0,
          speed: 0,
          sit: false,
          gesture: 'idle',
          look: null,
          called: false,
          stride: 0,
          card: false,
        },
      };
      this.actors.set(id, entry);
    }
    return entry;
  }

  /**
   * Their scene is not resident: kept, hidden (built again it would cost a door's frame), its
   * buffers freed — uploaded again when next drawn (a few ms), so what a scene holds on the GPU
   * does not grow with the props they happened to use elsewhere (resources.spec).
   */
  private hide(id: string): void {
    const entry = this.actors.get(id);
    if (!entry?.shown) return; // never drawn since built or freed: nothing on the GPU to free
    entry.shown = false;
    entry.actor.group.visible = false;
    entry.actor.group.traverse((o) => (o as Partial<THREE.Mesh>).geometry?.dispose());
    if (entry.bar) entry.bar.back.visible = false;
    if (entry.desk) entry.desk.visible = false;
    this.contact.remove(entry.key);
  }

  /** In a room not drawn now: hidden with their bar, paper and floor disc; its buffers kept. */
  private unseen(entry: Entry): void {
    if (!entry.actor.group.visible) return;
    entry.actor.group.visible = false;
    if (entry.bar) entry.bar.back.visible = false;
    if (entry.desk) entry.desk.visible = false;
    this.contact.place(entry.key, 0, 0, 0, 0); // radius 0: no disc
  }

  /**
   * Their paper: flat on the desk while they write on it (or mark it), facing as they do; or
   * upright under their right hand, its face to whom they hold it out (along their heading).
   */
  private deskPaper(
    entry: { actor: Actor; desk: THREE.Mesh | null },
    view: NpcView,
    offset: readonly [number, number, number],
  ): void {
    if (view.paper === 'none') {
      if (entry.desk) entry.desk.visible = false;
      return;
    }
    if (!entry.desk) {
      entry.desk = new THREE.Mesh(this.sheet, this.sheetMaterial);
      entry.desk.name = `npc-paper-${view.npc.id}`;
      entry.desk.rotation.order = 'YXZ';
      this.parent.add(entry.desk);
    }
    const sheet = entry.desk;
    sheet.visible = true;
    sheet.rotation.y = view.heading;
    if (view.paper === 'desk') {
      sheet.rotation.x = -Math.PI / 2;
      sheet.position.set(view.paperX + offset[0], view.paperY, view.paperZ + offset[2]);
      return;
    }
    // Held by its top edge between thumb and fingers: hanging below the hand.
    sheet.rotation.x = 0;
    entry.actor.model.bones.handR.getWorldPosition(this.hand);
    sheet.position.set(this.hand.x, this.hand.y - 0.13, this.hand.z);
  }

  /** A job's progress (writing a test) as a bar over their head, facing the camera; none: hidden. */
  private progress(
    entry: { actor: Actor; bar: Bar | null },
    view: NpcView,
    person: PersonView,
  ): void {
    const p = view.progress;
    if (p === null) {
      if (entry.bar) entry.bar.back.visible = false;
      return;
    }
    if (!entry.bar) {
      const back = new THREE.Sprite(this.barBack);
      const fill = new THREE.Sprite(this.barFill);
      back.scale.set(BAR_W, BAR_H, 1);
      back.renderOrder = 10;
      fill.renderOrder = 11;
      back.add(fill);
      back.name = `npc-progress-${view.npc.id}`;
      this.parent.add(back);
      entry.bar = { back, fill };
    }
    const { back, fill } = entry.bar;
    back.visible = true;
    back.position.set(person.x, view.npc.character.appearance.heightM + BAR_GAP, person.z);
    const k = Math.min(1, Math.max(0.001, p));
    // The fill is a child: its scale is a fraction of the bar, its left edge held at the bar's.
    fill.scale.set(k * 0.94, 0.6, 1);
    fill.center.set(0.5 / k, 0.5);
  }

  private remove(id: string): void {
    const entry = this.actors.get(id);
    if (!entry) return;
    entry.actor.group.removeFromParent();
    entry.bar?.back.removeFromParent();
    entry.desk?.removeFromParent();
    entry.rig?.dispose();
    entry.actor.dispose();
    this.contact.remove(entry.key);
    this.actors.delete(id);
  }
}

interface Bar {
  readonly back: THREE.Sprite;
  readonly fill: THREE.Sprite;
}

/** `work` as an attach kind, or undefined (no closure: called per person per frame). */
function attachKind(work: string): (typeof ATTACH_KINDS)[number] | undefined {
  for (let i = 0; i < ATTACH_KINDS.length; i++) {
    const kind = ATTACH_KINDS[i];
    if (kind === work) return kind;
  }
  return undefined;
}

/** A flat bar colour: not lit, not tone mapped, drawn over what is at its depth. */
function barMaterial(color: number, opacity: number): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
}

/** A person's actor and what is drawn with it. */
interface Entry {
  actor: Actor;
  person: Writable<PersonView>;
  key: string;
  bar: Bar | null;
  desk: THREE.Mesh | null;
  /** Drawn since built or last freed (`hide`): its buffers are on the GPU. */
  shown: boolean;
  /** The assembly hand's fingers on the right wrist, built when first needed. */
  rig: AssemblyHandRig | null;
  readonly sample: HandTimelineSample;
  /** A two-handed job's timeline (both hands), sampled at its phase. */
  readonly two: TwoHandSample;
}
