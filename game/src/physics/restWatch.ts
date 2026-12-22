import type { RigidBody } from '@dimforge/rapier3d-compat';

/**
 * What a body's last read showed, for skipping the reads of a body at rest (`rememberPrevious`).
 * A sleeping Rapier body is not simulated, so its pose and velocity change only through a call on
 * it; `watchBody` marks every such call, so a cached read is reused only when nothing can have
 * changed it.
 */
export interface RestWatch {
  /** Its body's changing calls are marked (`watchBody`); an unwatched read is never reused. */
  readonly watched: boolean;
  /** A call that may change the body was made since the last read (or nothing was read yet). */
  touched: boolean;
  /** The body was asleep at the last read (and that read is what the entry holds). */
  readAsleep: boolean;
  /** The world step count at the last read (or reuse): a reuse needs exactly one step since. */
  readStep: number;
}

/**
 * RigidBody methods known to only read: they leave `touched` alone. Every other method — those
 * listed nowhere included, so one a Rapier upgrade adds counts as a change — marks it.
 */
export const BODY_READS: ReadonlySet<string> = new Set([
  'isValid',
  'isSleeping',
  'isMoving',
  'isEnabled',
  'isFixed',
  'isKinematic',
  'isDynamic',
  'isCcdEnabled',
  'translation',
  'rotation',
  'linvel',
  'angvel',
  'nextTranslation',
  'nextRotation',
  'mass',
  'invMass',
  'effectiveInvMass',
  'localCom',
  'worldCom',
  'invPrincipalInertia',
  'principalInertia',
  'principalInertiaLocalFrame',
  'effectiveWorldInvInertia',
  'effectiveAngularInertia',
  'gravityScale',
  'dominanceGroup',
  'linearDamping',
  'angularDamping',
  'bodyType',
  'numColliders',
  'collider',
  'userForce',
  'userTorque',
  'softCcdPrediction',
]);

/** A watch for a body whose calls are not marked: its reads are never reused. */
export function unwatched(): RestWatch {
  return { watched: false, touched: true, readAsleep: false, readStep: -1 };
}

/**
 * Whether the pose and velocity last read from a body (held, unchanged, by its entry) are what it
 * would read now, `asleep` being what it says now and `steps` the world's step count. Yes only
 * when: its calls are watched and none was made since that read; it was asleep at that read and
 * is now; and exactly one world step ran between (Rapier decides who sleeps once per step, before
 * moving the awake: a body asleep before and after one step was not moved by it).
 */
export function restUnchanged(watch: RestWatch, asleep: boolean, steps: number): boolean {
  return (
    watch.watched && asleep && watch.readAsleep && !watch.touched && watch.readStep === steps - 1
  );
}

/** After a read (or a reuse) at step count `steps`, the body being `asleep`. */
export function markRead(watch: RestWatch, asleep: boolean, steps: number): void {
  watch.touched = false;
  watch.readAsleep = asleep;
  watch.readStep = steps;
}

/**
 * A new watch, `touched` (nothing read yet), with each changing method of `body` replaced on this
 * instance by one that marks it, then calls the prototype's. Rapier hands back this same object
 * for the body's handle, so every caller goes through the marks.
 */
export function watchBody(body: RigidBody): RestWatch {
  const watch: RestWatch = { watched: true, touched: true, readAsleep: false, readStep: -1 };
  const own = body as unknown as Record<string, unknown>;
  // The whole prototype chain (nearest first: an override wins), up to Object's.
  for (
    let proto = Object.getPrototypeOf(body) as object | null;
    proto !== null && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto) as object | null
  ) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor' || BODY_READS.has(name)) continue;
      if (Object.prototype.hasOwnProperty.call(own, name)) continue;
      const method = Object.getOwnPropertyDescriptor(proto, name)?.value as unknown;
      if (typeof method !== 'function') continue;
      const call = method as (...args: unknown[]) => unknown;
      own[name] = function (this: unknown, ...args: unknown[]): unknown {
        watch.touched = true;
        return call.apply(this, args);
      };
    }
  }
  return watch;
}
