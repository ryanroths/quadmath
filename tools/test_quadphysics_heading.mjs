// Angle and Horizon level against the body's tilt at any heading (the js
// core's Angle bug: notes/freestyle-board/js85-angle-page-check.md). Flown as
// the page's js core flies: the 85 preset, 1 kHz, windowed yaw FF, one 1 ms
// step a tick. Measured without quadphysics.js's own tilt helpers: the thrust
// axis's lean relative to the nose (0 = forward, -90 = right) and its tilt.
// Node stdlib only: `node --test tools/test_quadphysics_heading.mjs`
import test from 'node:test';
import assert from 'node:assert/strict';
import { QuadPhysics, PRESETS, PHYSICS_HZ_FAST } from '../quadphysics.js';

const D = Math.PI / 180;
const axisQ = (x, y, z, a) => { const s = Math.sin(a / 2); return { x: x * s, y: y * s, z: z * s, w: Math.cos(a / 2) }; };
const qMul = (a, b) => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
const rotate = (q, v) => {
  const p = qMul(qMul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return { x: p.x, y: p.y, z: p.z };
};
const wrapDeg = (a) => Math.atan2(Math.sin(a * D), Math.cos(a * D)) / D;

function hoverThrottle(qp) {
  const out = Math.pow((qp.cfg.mass * 9.81) / (qp.cfg.maxThrustPerMotor * 4), 1 / (qp.cfg.thrustExp || 2));
  return Math.max(0, Math.min(1, (out - qp.cfg.idleThrottle) / (1 - qp.cfg.idleThrottle)));
}

// The quad at headingDeg (about up), then tilted by bodyTilt (a body-frame
// rotation), armed in mode, high over the open floor.
function makeQuad(mode, headingDeg, bodyTilt) {
  const qp = new QuadPhysics(PRESETS.whoop85);
  qp.setPhysicsHz(PHYSICS_HZ_FAST);
  qp.windowedYawFF = true;
  qp.setFlightMode(mode);
  qp.reset({ x: 0, y: 0, z: 20 });
  const yaw = axisQ(0, 0, 1, headingDeg * D);
  qp.quaternion = bodyTilt ? qMul(yaw, bodyTilt) : yaw;
  qp.arm();
  return qp;
}

// Thrust axis relative to the nose: dir 0 = forward, -90 = right; tilt from up.
function lean(q) {
  const up = rotate(q, { x: 0, y: 0, z: 1 });
  const nose = rotate(q, { x: 1, y: 0, z: 0 });
  return {
    dir: wrapDeg((Math.atan2(up.y, up.x) - Math.atan2(nose.y, nose.x)) / D),
    tilt: Math.acos(Math.max(-1, Math.min(1, up.z))) / D,
  };
}

// Hands-off 0.3 s, then the stick held 0.9 s: the lean at its end and the most tilt.
function flyStick(qp, stick) {
  const dt = 1 / qp.physicsHz;
  const thr = hoverThrottle(qp);
  const zero = { roll: 0, pitch: 0, yaw: 0 };
  for (let i = 0; i < 300; i++) qp.step(dt, zero, thr, { r: 0, p: 0, y: 0 });
  let most = 0;
  for (let i = 0; i < 900; i++) {
    qp.step(dt, zero, thr, stick);
    most = Math.max(most, lean(qp.quaternion).tilt);
  }
  return { ...lean(qp.quaternion), most };
}

for (const heading of [0, -90, -180]) {
  test(`Angle pitch +0.5 leans forward at heading ${heading}`, () => {
    const r = flyStick(makeQuad('angle', heading), { r: 0, p: 0.5, y: 0 });
    assert.ok(Math.abs(r.dir) < 10, `leans ${r.dir.toFixed(1)} deg off the nose`);
    assert.ok(r.most > 25 && r.most < 35, `most tilt ${r.most.toFixed(1)} deg (stick asks 30)`);
  });
  test(`Angle roll +0.5 leans right at heading ${heading}`, () => {
    const r = flyStick(makeQuad('angle', heading), { r: 0.5, p: 0, y: 0 });
    assert.ok(Math.abs(wrapDeg(r.dir + 90)) < 10, `leans ${r.dir.toFixed(1)} deg (right is -90)`);
    assert.ok(r.most > 25 && r.most < 35, `most tilt ${r.most.toFixed(1)} deg (stick asks 30)`);
  });
  for (const mode of ['angle', 'horizon']) {
    for (const [name, tilt] of [['roll', axisQ(1, 0, 0, 40 * D)], ['pitch', axisQ(0, 1, 0, 40 * D)]]) {
      test(`${mode} hands-off levels a 40 deg ${name} straight back at heading ${heading}`, () => {
        const qp = makeQuad(mode, heading, tilt);
        const dt = 1 / qp.physicsHz;
        const thr = hoverThrottle(qp);
        const dir0 = lean(qp.quaternion).dir;
        let swing = 0, at250 = 0;
        for (let i = 1; i <= 1000; i++) {
          qp.step(dt, { roll: 0, pitch: 0, yaw: 0 }, thr, { r: 0, p: 0, y: 0 });
          const l = lean(qp.quaternion);
          if (l.tilt > 2) swing = Math.max(swing, Math.abs(wrapDeg(l.dir - dir0)));
          if (i === 250) at250 = l.tilt;
        }
        const end = lean(qp.quaternion).tilt;
        assert.ok(at250 < 10, `${at250.toFixed(1)} deg from level at 0.25 s`);
        assert.ok(end < 2, `still ${end.toFixed(1)} deg from level after 1 s`);
        assert.ok(swing < 10, `the lean swung ${swing.toFixed(1)} deg round while levelling`);
      });
    }
  }
}
