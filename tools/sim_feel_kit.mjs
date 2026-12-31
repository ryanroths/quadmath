// Stand-ins for the tests of sim-trick-feel.js in Node: a document with what
// it and sim-tricks.js's HUD use of one, a storage, and an audio bus that
// counts what is played on it.
export function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}

export function feelDoc() {
  const all = [];
  const el = (tag) => {
    const e = { tagName: String(tag).toUpperCase(), id: '', className: '', hidden: false, children: [], attrs: {}, parentNode: null, text: '' };
    e.style = { setProperty(k, v) { this[k] = v; } };
    e.classList = {
      contains: (c) => e.className.split(' ').includes(c),
      add: (c) => { if (!e.classList.contains(c)) e.className = (e.className + ' ' + c).trim(); },
      remove: (c) => { e.className = e.className.split(' ').filter((x) => x !== c).join(' '); },
    };
    const drop = (c) => { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c); c.parentNode = e; };
    e.appendChild = (c) => { drop(c); e.children.push(c); return c; };
    e.insertBefore = (c, at) => { drop(c); e.children.splice(e.children.indexOf(at), 0, c); return c; };
    e.setAttribute = (k, v) => { e.attrs[k] = v; };
    e.addEventListener = () => {};
    e.querySelector = (q) => (q === '#trickBar>i' ? find(e, (x) => x.id === 'trickBar').children[0] : find(e, (x) => '#' + x.id === q));
    Object.defineProperty(e, 'textContent', {
      get: () => (e.children.length ? e.children.map((c) => c.textContent).join('') : e.text),
      set: (v) => { e.children = []; e.text = String(v); },
    });
    Object.defineProperty(e, 'innerHTML', {
      set(h) { for (const m of h.matchAll(/<(\w+)[^>]*id="([^"]+)"[^>]*>/g)) { const c = el(m[1]); c.id = m[2]; e.appendChild(c); if (c.id === 'trickBar') c.appendChild(el('i')); } },
    });
    all.push(e);
    return e;
  };
  const find = (root, ok) => { for (const c of root.children) { if (ok(c)) return c; const d = find(c, ok); if (d) return d; } return null; };
  const doc = { hidden: false, head: el('head'), body: el('body'), createElement: el, createTextNode: (s) => { const t = el('#text'); t.text = s; return t; }, addEventListener: () => {} };
  doc.getElementById = (id) => find(doc.body, (x) => x.id === id) || find(doc.head, (x) => x.id === id);
  return doc;
}

// peaks: the loudest each note is set to reach; nodes: how many were started;
// into: how many were joined to the bus.
export function fakeAudio() {
  const a = { peaks: [], nodes: 0, into: 0 };
  const node = () => ({
    context: null, connect(to) { if (to === a.input) a.into += 1; }, start() { a.nodes += 1; }, stop() {},
    frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    gain: { value: 0, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime(v) { if (v > 0.001) a.peaks.push(v); } },
  });
  a.context = { state: 'running', currentTime: 0, createOscillator: node, createGain: () => Object.assign(node(), { context: a.context }) };
  a.input = {};
  return a;
}
