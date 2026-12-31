// SPDX-License-Identifier: GPL-3.0-or-later. Part of the QuadMath simulator; see SIM-NOTICE.txt.
// The Trick Trainer's ghost: a ducted whoop, built here from plain shapes to
// our own design. Told apart from any side: front ducts, nose and camera hood
// orange, the rest of the top cyan and white, everything below dark with a
// yellow battery, so upside down is a dark quad with a yellow stripe.
//
// Three draw calls: the body (one merged mesh, coloured by vertex), the prop
// discs (one mesh) and the blades (one instanced mesh, the only part that
// moves). Built in millimetres, x right, y up, -z forward.
export const SIZES = Object.freeze({
  65: Object.freeze({ arm: 23, prop: 15.5, blades: 4 }),
  75: Object.freeze({ arm: 26.5, prop: 20, blades: 3 }),
});
// Drawn at twice life size (scene units per mm; 3.5 units are a metre), as big as the box ghost it replaced.
export const MM = 0.0072;

const C = { cyan: 0x19d3ee, orange: 0xff5a1f, white: 0xeef6f8, dark: 0x181c23, grey: 0x3a414c, metal: 0x8d98a5, yellow: 0xffc928, glass: 0x05070a, red: 0xff2038 };
const DUCT_UP = 5, DUCT_DOWN = -6;

// A box with its edges rounded by r.
function soft(T, w, h, d, r) {
  const g = new T.BoxGeometry(w, h, d, 5, 5, 5), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, d / 2];
  const v = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    let len = 0;
    for (let k = 0; k < 3; k++) {
      const step = Math.round((p.getComponent(i, k) / half[k] + 1) * 2.5), H = half[k];
      v[k] = [-H, -H + r * 0.3, -H + r, H - r, H - r * 0.3, H][step];
      q[k] = v[k] - Math.max(-H + r, Math.min(H - r, v[k]));
      len += q[k] * q[k];
    }
    len = Math.sqrt(len) || 1;
    for (let k = 0; k < 3; k++) { p.setComponent(i, k, v[k] - q[k] + q[k] / len * r); n.setComponent(i, k, q[k] / len); }
  }
  return g;
}

// Pieces to one geometry, each with its colour.
function merged(T, pieces) {
  const parts = pieces.map(([g, color]) => [g.index ? g.toNonIndexed() : g, new T.Color(color)]);
  const n = parts.reduce((a, [g]) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 3);
  let at = 0;
  for (const [g, c] of parts) {
    P.set(g.attributes.position.array, at * 3); N.set(g.attributes.normal.array, at * 3);
    for (let i = 0; i < g.attributes.position.count; i++) c.toArray(K, (at + i) * 3);
    at += g.attributes.position.count;
  }
  for (const [g] of pieces) g.dispose();
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('color', new T.BufferAttribute(K, 3));
  return out;
}

function bodyPieces(T, frame, camDeg) {
  const { arm, prop } = SIZES[frame], out = [], big = frame === 75;
  const add = (g, color, x = 0, y = 0, z = 0) => { g.translate(x, y, z); out.push([g, color]); return g; };
  const lathe = (pts) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 28);
  const ri = prop + 1, ro = prop + 2.6;
  for (const x of [-arm, arm]) for (const z of [-arm, arm]) {
    const front = z < 0, color = front ? C.orange : C.cyan;
    // The duct: a rolled lip and the upper wall in colour, the lower wall and the inside dark.
    add(lathe([[ro, 0], [ro, DUCT_UP - 1.2], [ro - 0.3, DUCT_UP - 0.2], [ro - 0.9, DUCT_UP], [ri, DUCT_UP - 0.6], [ri, DUCT_UP - 2.2]]), color, x, 0, z);
    add(lathe([[ri, DUCT_UP - 2.2], [ri, DUCT_DOWN], [ri + 0.8, DUCT_DOWN - 0.5], [ro, DUCT_DOWN + 0.4], [ro, 0]]), C.dark, x, 0, z);
    // The motor on its three struts.
    add(new T.CylinderGeometry(3.6, 4.2, 5.4, 14), C.metal, x, -1.6, z);
    add(new T.CylinderGeometry(1.5, 1.5, 2, 8), color, x, 3.2, z);
    const inward = Math.atan2(-z, -x);
    for (const turn of [0, 2.1, -2.1]) {
      const g = new T.BoxGeometry(ri, 1.6, 2);
      g.translate(ri / 2, 0, 0); g.rotateY(-(inward + turn));
      add(g, C.grey, x, DUCT_DOWN + 1.6, z);
    }
  }
  // The frame between the ducts, and a bumper across each end.
  add(soft(T, arm * 1.15, 2.6, arm * 1.75, 1.2), C.dark, 0, DUCT_DOWN + 1.6, 0);
  add(soft(T, arm * 0.95, 1.8, arm * 1.35, 0.8), C.grey, 0, DUCT_DOWN + 5, 0);
  for (const s of [-1, 1]) add(soft(T, 2 * arm - 2 * ri + 6, 4.2, 2.6, 1.2), s < 0 ? C.orange : C.cyan, 0, 1.6, s * (arm + ri * 0.62));
  // The canopy: a drop, tall behind the camera and drawn out to the tail.
  const top = new T.SphereGeometry(1, 22, 11, 0, Math.PI * 2, 0, Math.PI / 2), p = top.attributes.position;
  const wide = arm * 0.5, tall = big ? 18 : 16.5, back = arm * 0.98, fore = arm * 0.62;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), tail = Math.max(0, z);
    p.setXYZ(i, x * wide * (1 - 0.35 * tail), y * tall * (1 - 0.3 * tail), z > 0 ? z * back : z * fore);
  }
  top.computeVertexNormals();
  add(top, C.white, 0, DUCT_DOWN + 5.4, 0);
  // A cyan spine along it, so the top has a line to follow through a turn.
  const spine = new T.TorusGeometry(1, 0.055, 6, 18, Math.PI * 0.5);
  spine.rotateY(-Math.PI / 2); spine.scale(16, tall * 0.985, back * 0.93);
  const sp = spine.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getY(i) * (1 - 0.3 * Math.max(0, sp.getZ(i) / back)));
  add(spine, C.cyan, 0, DUCT_DOWN + 5.9, 0);
  // The camera at the flight's own tilt, in an orange hood.
  const cam = [];
  cam.push([soft(T, 10, 10, 8, 1.4), C.dark]);
  for (const s of [-1, 1]) cam.push([soft(T, 1.8, 12.5, 12, 0.8).translate(s * 6, 0.3, -0.6), C.orange]);
  cam.push([soft(T, 13.6, 1.8, 12, 0.8).translate(0, 6.2, -0.6), C.orange]);
  const tube = (r, len, z, color) => { const g = new T.CylinderGeometry(r, r, len, 16); g.rotateX(Math.PI / 2); g.translate(0, 0, z); cam.push([g, color]); };
  tube(3.7, 5, -5.6, C.grey); tube(2.9, 0.5, -8.2, C.glass);
  for (const [g, color] of cam) { g.rotateX(camDeg * Math.PI / 180); add(g, color, 0, DUCT_DOWN + 13.5, -arm * 0.52); }
  // The nose, under the camera and out past the bumper.
  add(new T.SphereGeometry(1, 16, 10).scale(5.2, 3, 8.5), C.orange, 0, 1.4, -(arm + ri * 0.62 + 1));
  // The tail: a leaning antenna and a red light.
  const wire = new T.CylinderGeometry(0.55, 0.7, 17, 6), tip = new T.CylinderGeometry(1.3, 1.3, 4.5, 8);
  for (const [g, y] of [[wire, 8], [tip, 17]]) { g.translate(0, y, 0); g.rotateX(0.75); add(g, C.dark, 0, DUCT_DOWN + 8, arm * 0.72); }
  add(soft(T, 6, 2.6, 1.6, 0.7), C.red, 0, 1.8, arm + ri * 0.62 + 1.5);
  // The battery: on the 65 let into the frame's bottom, on the 75 strapped under it.
  if (big) {
    add(soft(T, 13, 8.5, 42, 2), C.yellow, 0, DUCT_DOWN - 4.4, 1);
    for (const z of [-8, 10]) add(soft(T, 14.2, 9.7, 4, 1.6), C.dark, 0, DUCT_DOWN - 4.3, z);
  } else {
    add(soft(T, 11.5, 6, 38, 1.8), C.yellow, 0, DUCT_DOWN - 0.6, 1);
    for (const z of [-13, 15]) add(soft(T, 15, 2.2, 3, 0.9), C.grey, 0, DUCT_DOWN - 3, z);
  }
  return out;
}

// One prop's blades, flat round the hub.
function bladeGeometry(T, { prop, blades }) {
  const g = [];
  for (let i = 0; i < blades; i++) {
    const b = new T.BoxGeometry(prop - 1.6, 0.5, 4.4, 3, 1, 1), p = b.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / (prop - 1.6) + 0.5; p.setZ(k, p.getZ(k) * (0.75 + 0.6 * u - 0.75 * u * u)); }
    b.rotateX(0.35); b.translate(prop / 2 + 0.6, 0, 0); b.rotateY(i * 2 * Math.PI / blades); b.computeVertexNormals();
    g.push([b, C.white]);
  }
  return merged(T, g);
}

// makeTrainerQuad(THREE, { frame: 65 | 75, camDeg }): { group, set({ frame,
// camDeg }), spin(throttle 0..1, seconds) }. set builds again only when one changed.
export function makeTrainerQuad(T, first = {}) {
  const group = new T.Group();
  group.name = 'trainerQuad'; group.scale.setScalar(MM);
  // Its own colours a little lit from inside, so it reads in a dark hall as in the sun.
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 });
  paint.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*0.3;'); };
  const blur = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false });
  const m = new T.Matrix4();
  let key = '', body = null, discs = null, props = null, turn = 0, at = [];
  function pose() {
    at.forEach(([x, z, way], i) => { m.makeRotationY(way * turn); m.setPosition(x, 2.4, z); props.setMatrixAt(i, m); });
    props.instanceMatrix.needsUpdate = true;
  }
  function set({ frame, camDeg }) {
    const f = Number(frame) >= 70 ? 75 : 65, deg = Number.isFinite(camDeg) ? Math.max(0, Math.min(80, camDeg)) : 30;
    if (key === f + ':' + deg) return;
    key = f + ':' + deg;
    for (const o of [body, discs, props]) if (o) { group.remove(o); o.geometry.dispose(); if (o.dispose) o.dispose(); }
    const size = SIZES[f], a = size.arm;
    at = [[-a, -a, 1], [a, -a, -1], [-a, a, -1], [a, a, 1]];
    body = new T.Mesh(merged(T, bodyPieces(T, f, deg)), paint);
    // Each prop's disc twice: pale from above, dark from below.
    discs = new T.Mesh(merged(T, at.flatMap(([x, z]) => [[-1, 2.6, C.white], [1, 2.1, C.dark]].map(([s, y, color]) => [new T.CircleGeometry(size.prop, 24).rotateX(s * Math.PI / 2).translate(x, y, z), color]))), blur);
    props = new T.InstancedMesh(bladeGeometry(T, size), paint, 4);
    props.frustumCulled = false; // its bounds would be asked for again every frame
    group.add(body, discs, props);
    pose();
  }
  set(first);
  return {
    group, set,
    // Faster and more of a blur with throttle. Never more than 42 degrees a
    // frame: past half the gap between four blades they look to turn backwards.
    spin(throttle, s) {
      const u = Math.max(0, Math.min(1, Number(throttle) || 0));
      turn = (turn + Math.min(0.73, (1.5 + 5.5 * Math.sqrt(u)) * 2 * Math.PI * Math.max(0, s || 0))) % (Math.PI * 2);
      blur.opacity = 0.14 + 0.26 * u;
      pose();
    },
  };
}
