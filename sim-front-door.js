// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The front door: the pilot names the dice rolls, and what a radio's or
// gamepad's sticks and arm switch do on the main screen. No page, no storage:
// sim.html draws it.
import { stepEasyArm, throttleSafeToArm } from './sim-3d.js?v=daedead6558e';
import { stepArmSwitch } from './sim-touch.js?v=fdade88506ec';
import { PILOT_NAME_MAX, pilotNameProblem } from './sim-pilot-names.js?v=265d8504aeef';

// ---------- The dice ----------
// One word of each list, then often a number: letters and digits only, inside
// the boards' own length, and checked by the boards' own rules
// (sim-pilot-names.js). tools/test_sim_front_door.mjs checks every pair.
export const NAME_FIRST = [
  'Propwash', 'Turtle', 'DuctTape', 'Gap', 'Brushless', 'Whoopy', 'Tiny', 'Ducted', 'Battery', 'Throttle',
  'Yaw', 'Acro', 'Horizon', 'Solder', 'Canopy', 'Punchout', 'Hover', 'Static', 'Sofa', 'Kitchen',
  'Hallway', 'Doorframe', 'Ceiling', 'Carpet', 'Micro', 'Lipo', 'Failsafe', 'Zippy', 'Wobbly', 'Buzzy',
  'Sideways', 'Inverted', 'Rogue', 'Midnight', 'Lucky', 'Turbo',
];
export const NAME_SECOND = [
  'Pete', 'Mode', 'Dave', 'Snacker', 'Goblin', 'Otter', 'Badger', 'Moth', 'Bee', 'Wasp',
  'Gecko', 'Falcon', 'Biscuit', 'Waffle', 'Noodle', 'Pickle', 'Ripper', 'Diver', 'Surfer', 'Hopper',
  'Pilot', 'Ninja', 'Wizard', 'Captain', 'Rocket', 'Comet', 'Gremlin', 'Raccoon', 'Hornet', 'Sparky',
];
const NUMBER_SHARE = 0.4;

// random: () => [0, 1). not: the name in the box, which a press never gives
// again.
export function rollPilotName(random = Math.random, not = '') {
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  for (let i = 0; i < 200; i++) {
    let name = pick(NAME_FIRST) + pick(NAME_SECOND);
    if (random() < NUMBER_SHARE) {
      const n = String(1 + Math.min(98, Math.floor(random() * 99)));
      if (name.length + n.length <= PILOT_NAME_MAX) name += n;
    }
    if (name.length <= PILOT_NAME_MAX && name !== not && !pilotNameProblem(name)) return name;
  }
  return not === 'PropwashPete' ? 'TurtleMode77' : 'PropwashPete';
}

// ---------- A radio or gamepad on the main screen ----------
// Roll past DOOR_ROLL lights that side's button: left the first (the run),
// right the second (Free Fly); pitch pulled back lights the third (the Trick
// Trainer). Held or let go it stays, so there is no
// re-centring to do and no wrap.
export const DOOR_ROLL = 0.5;

// One look at the pad. state: {} to start, and again whenever something else
// has the screen (a picker, Tune, the name box): whatever is on by then has to
// be seen off again. sample: r, p, t (the sticks as mapped), threeD, dt (s),
// unsafe (the connect-time stick check, sim-3d.js sticksUnsafe, still fails),
// sw (the arm switch, -1..1; null with none: Easy mode), autoArm.
// Returns { state, pick: 'run' | 'free' | 'train' | null, go, why }: go flies the lit
// button. why: what holds it, or null: 'switch-on' (on since before it was
// seen off), 'throttle', 'sticks'.
export function stepDoorPad(state, sample) {
  const s = sample || {};
  const was = state || {};
  const next = { seen: !!was.seen || !s.unsafe, arm: was.arm || { prev: null }, easy: was.easy || {}, late: was.late || null };
  const r = Number(s.r) || 0, p = Number(s.p) || 0;
  const pick = p <= -DOOR_ROLL && -p > Math.abs(r) ? 'train' : r <= -DOOR_ROLL ? 'run' : r >= DOOR_ROLL ? 'free' : null;
  if (s.sw == null) {
    const out = stepEasyArm(next.easy, { t: s.t, threeD: s.threeD, dt: s.dt, armed: false, autoArm: s.autoArm, ready: next.seen });
    next.easy = out.state;
    return { state: next, pick, go: !!out.arm, why: next.seen ? null : 'sticks' };
  }
  const low = throttleSafeToArm(s.t, s.threeD);
  const out = stepArmSwitch(next.arm, { value: s.sw, armed: false, hasSwitch: true, throttleSafe: low && next.seen });
  next.arm = out.state;
  if (out.blocked) next.late = low ? 'sticks' : 'throttle';
  else if (!(s.sw > 0.5)) next.late = null;
  return { state: next, pick, go: !!out.arm, why: out.arm ? null : s.sw > 0.5 ? next.late || 'switch-on' : null };
}

// The line under the buttons.
export function doorPadLine(info) {
  const i = info || {}, tail = ' · roll to switch' + (i.trainer ? ', pull back for the trainer' : '');
  if (i.calibrate) return 'Calibrate this radio before it can fly';
  if (i.loading) return 'Betaflight is loading';
  if (i.why === 'switch-on') return 'Arm switch is on: flip it off first' + tail;
  if (i.why === 'throttle') return 'Throttle down, then arm again' + tail;
  if (i.why === 'sticks' && i.hasSwitch) return 'Centre the sticks, then arm again' + tail;
  if (i.hasSwitch) return 'Arm to fly' + tail;
  if (!i.autoArm) return 'Click a button to fly' + tail;
  return 'Arm to fly: throttle down 1 s, then up' + tail;
}
