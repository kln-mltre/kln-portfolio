// The KLNOS plate: the working system drawn as a graph, on a 2D canvas, round the request it is
// serving. One mark per rule, lock and note, as counted on 29 December 2026; where they sit and
// which lines join them is drawn for this page. It grows with the scroll, and the kind of mark
// the current chapter is about is lit and named.
import { update, span, easeOut, easeInOut, lerp } from './scroll.js';
import { seeded } from './seeded.js';

const RULES = 105;
const MISSES = 54;             // the rules that come with a past mistake
const PICKED = 15;             // the most a request is given
const NOTES = 180;
const LOCKS = ['pay', 'delete for good', 'publish in my name', 'write to a stranger'];
const PROJECTS = ['KLNOS', 'UKit', 'Courses'];
const ALONE = ['UKit’s messages', 'courses and mail', 'Instagram'];
const NOTES_PER_PROJECT = 44;
const LOOPS = 3;               // how many rules are shown being made, on Sunday
// The band the rules stand in, and the fence the locks stand on, in graph radii.
const BAND = [0.17, 0.6];
const FENCE = 0.72;
// The furthest a mark sits from the centre, in graph radii.
const EXTENT = 1.26;
// The plate is first seen from closer, by this much, on the request and its rules; the view then
// draws back as the rest comes in.
const CLOSE = 1.42;
// What the plate and its names keep clear of the words round them, in pixels.
const CLEAR = 14;
// The line of a name, and how much of it the letters take.
const LINE = 16;
const CAPS = 12;
// Each mark drifts round its place by this much (graph radii), at these paces (radians per ms).
const DRIFT = 0.011;
const DRIFT_PACE = [0.00045, 0.00038];
// At rest, the plate is drawn again once a mark may have moved this far, in device pixels.
const QUARTER_PIXEL = 0.25;
const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// A mark of each kind: how big, what shape, how visible when its chapter is not being read.
const LOOK = {
  hub: { size: 3.8, shape: 'square', base: 1 },
  helper: { size: 4.2, shape: 'ring', base: 0.5 },
  rule: { size: 1.9, shape: 'square', base: 0.32 },
  lock: { size: 3.6, shape: 'diamond', base: 0.5 },
  project: { size: 4.6, shape: 'dot', base: 0.7 },
  note: { size: 1.1, shape: 'dot', base: 0.28 },
  agent: { size: 6.5, shape: 'ring', base: 0.5 },
};
const PAPER = '244, 241, 234';
const RED = '210, 27, 16';

// Positions are in graph radii round the centre; `born` is the point of the act (see js/acts.js)
// at which a mark or a line appears; `kinds`, the chapters that light it.
function build(windows) {
  const rnd = seeded(11);
  const nodes = [];
  const edges = [];
  const add = (kind, kinds, x, y, born, more = {}) => {
    nodes.push({ kind, kinds, x, y, born, phase: rnd() * TAU, ...more });
    return nodes.length - 1;
  };
  const polar = (degrees, radius) => [Math.cos((degrees * Math.PI) / 180) * radius, Math.sin((degrees * Math.PI) / 180) * radius];
  const link = (a, b, kinds, born) => edges.push({ a, b, kinds, born: born ?? Math.max(nodes[a].born, nodes[b].born) + 0.01 });
  const opens = (kind) => windows[kind][0];
  const half = (kind) => (windows[kind][0] + windows[kind][1]) / 2;

  const hub = add('hub', ['rule'], 0, 0, -0.75, { label: 'the request' });
  const projects = PROJECTS.map((name, i) => add('project', [], ...polar(-52 + i * 120 + (rnd() - 0.5) * 12, 1), opens('miss') - 0.045 + i * 0.012, { label: name }));

  // The rules, spread evenly over their band; they are there before the request picks any.
  const rules = Array.from({ length: RULES }, (_, i) => {
    const radius = Math.sqrt(lerp(BAND[0] ** 2, BAND[1] ** 2, (i + 0.5) / RULES)) + (rnd() - 0.5) * 0.02;
    return add('rule', [], Math.cos(i * GOLDEN) * radius, Math.sin(i * GOLDEN) * radius, -0.45 + rnd() * 0.4);
  });
  const shuffled = rules.map((id) => [rnd(), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
  const picked = shuffled.slice(0, PICKED);
  picked.forEach((id, i) => {
    nodes[id].kinds.push('rule');
    link(hub, id, ['rule'], opens('rule') + i * 0.003);
  });
  // An agent called for help stands apart from the request, with rules of its own: some of the
  // same, most of them others.
  const helper = add('helper', ['rule'], ...polar(158, 0.31), half('rule'), { label: 'a helper' });
  link(hub, helper, ['rule'], half('rule'));
  [...picked.slice(0, 3), ...shuffled.slice(PICKED, PICKED + 8)].forEach((id, i) => {
    if (!nodes[id].kinds.includes('rule')) nodes[id].lateFrom = half('rule') + 0.012;
    if (!nodes[id].kinds.includes('rule')) nodes[id].kinds.push('rule');
    link(helper, id, ['rule'], half('rule') + 0.012 + i * 0.003);
  });
  // The rules that come with a past mistake: a ring round each, and a line to the project
  // nearest to it.
  const nearest = (id) => projects.reduce((best, p) => (Math.hypot(nodes[p].x - nodes[id].x, nodes[p].y - nodes[id].y) < Math.hypot(nodes[best].x - nodes[id].x, nodes[best].y - nodes[id].y) ? p : best));
  rules.map((id) => [rnd(), id]).sort((a, b) => a[0] - b[0]).slice(0, MISSES).forEach(([, id], i) => {
    nodes[id].kinds.push('miss');
    nodes[id].ring = opens('miss') + (i / MISSES) * 0.05;
    link(id, nearest(id), ['miss'], nodes[id].ring);
  });
  LOCKS.forEach((name, i) => add('lock', ['lock'], ...polar(-2 + i * 90, FENCE), opens('lock') + i * 0.02, { label: name }));
  // Notes gather round the project they belong to; the rest float between them.
  const noteBorn = () => opens('note') - 0.01 + rnd() * 0.08;
  projects.forEach((project) => {
    for (let i = 0; i < NOTES_PER_PROJECT; i += 1) {
      const angle = rnd() * TAU;
      const distance = 0.06 + rnd() ** 0.8 * 0.2;
      const id = add('note', ['note'], nodes[project].x + Math.cos(angle) * distance, nodes[project].y + Math.sin(angle) * distance, noteBorn());
      link(id, project, ['note']);
    }
  });
  for (let i = NOTES_PER_PROJECT * PROJECTS.length; i < NOTES; i += 1) {
    const [x, y] = polar(rnd() * 360, 0.82 + rnd() * 0.36);
    add('note', ['note'], x, y, noteBorn());
  }
  ALONE.forEach((name, i) => add('agent', ['agent'], ...polar(8 + i * 120, 0.98), opens('agent') + i * 0.022, { label: name }));

  // On Sunday, two corrections with the same cause meet and make a rule.
  const loops = shuffled.slice(-LOOPS).map((id, i) => {
    nodes[id].kinds.push('loop');
    const angle = Math.atan2(nodes[id].y, nodes[id].x);
    return { id, late: i * 0.16, from: [-0.36, 0.3].map((aside) => [Math.cos(angle + aside) * 1.08, Math.sin(angle + aside) * 1.08]) };
  });
  return { nodes, edges, loops };
}

function mark(ctx, shape, x, y, s) {
  if (shape === 'square') { ctx.fillRect(x - s, y - s, s * 2, s * 2); return; }
  ctx.beginPath();
  if (shape === 'diamond') {
    const d = s * 1.3;
    ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y);
    ctx.closePath();
  } else {
    ctx.arc(x, y, s, 0, TAU);
  }
  ctx.fill();
}

// A name in two lines, broken where the longer one is shortest.
function halves(label) {
  const words = label.split(' ');
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  return cuts.sort((a, b) => Math.max(...a.map((line) => line.length)) - Math.max(...b.map((line) => line.length)))[0] || [label];
}

// acts: where the scroll is in the act (js/acts.js).
// still: capture mode, where nothing drifts and a frame is drawn on request.
export function initBrain({ acts, still, reduced }) {
  const act = document.getElementById('klnos');
  const canvas = document.getElementById('brain');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // From here the act is pinned (css/work.css); every measure below it has moved.
  act.parentElement.classList.add('is-live');
  update(true);

  // When each kind is the one being read, as fractions of the act.
  const windows = {};
  act.querySelectorAll('.chapter[data-kind]').forEach((el) => { windows[el.dataset.kind] = el.dataset.at.split(',').map(Number); });
  const lastChapter = Math.max(...Object.values(windows).map((w) => w[1]));
  const { nodes, edges, loops } = build(windows);
  const title = act.querySelector('.act__title');
  const words = act.querySelector('.act__col');
  const lead = act.querySelector('.chapter--lead');

  const wide = window.matchMedia('(min-width: 900px)');
  const geo = { cx: 0, cy: 0, r: 100, head: 0, foot: 0, open: { cy: 0, close: CLOSE }, dpr: 1, wide: false };
  const state = { v: -1 };
  let dirty = true;

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    geo.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * geo.dpr);
    canvas.height = Math.round(h * geo.dpr);
    geo.wide = wide.matches;
    // Wide: right of the column of words, which keeps the left-hand quarter; below 1200 px the
    // column takes more than its quarter, so the graph moves right and draws in a little, or
    // a project is named under the standfirst. Narrow: in the room left between the title (its
    // foot is at 12svh and 0.23 of the width) and the words (255 px at the longest, css/work.css).
    const tight = geo.wide && w < 1200;
    // On a phone held on its side: on the right, clear of the words.
    const flat = !geo.wide && w > h;
    geo.cx = w * (geo.wide ? (tight ? 0.66 : 0.63) : flat ? 0.75 : 0.5);
    const head = 0.12 * h + 0.23 * w;
    const room = Math.max(h - 255 - head, 120);
    geo.cy = geo.wide || flat ? h * 0.5 : head + room / 2;
    geo.foot = geo.wide || flat ? h - 8 : head + room - 4;
    geo.r = (geo.wide ? Math.min(w * (tight ? 0.3 : 0.34), h * 0.47) : flat ? Math.min(w * 0.24, h * 0.48) : Math.min(w * 0.49, room * 0.57)) / EXTENT;
    // The names stay under the title. The opening words stand higher than the chapters: on a
    // short screen the plate is first seen from less close, and higher, or it runs through them.
    geo.head = geo.wide || flat ? 0 : title.offsetTop + title.offsetHeight + 4;
    // The lock at the head of the ring keeps the height of its name above it.
    if (!geo.wide && !flat) geo.r = Math.min(geo.r, (geo.cy - geo.head - CAPS - 6) / FENCE);
    geo.open = { cy: geo.cy, close: CLOSE };
    if (!geo.wide && !flat) {
      const floor = words.offsetTop + lead.offsetTop - CLEAR;
      const reach = Math.min(BAND[1] * geo.r * CLOSE, (floor - geo.head) / 2);
      geo.open = { cy: Math.min(geo.cy, floor - reach), close: reach / (BAND[1] * geo.r) };
    }
    dirty = true;
  };

  let drawnAt = 0;
  function draw(time = 0) {
    dirty = false;
    drawnAt = time;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    const v = state.v;
    if (v <= -1 || v >= 2) return;

    const grown = (born) => (reduced ? 1 : easeOut(span(v, born, born + 0.06)));
    const light = {};
    Object.entries(windows).forEach(([kind, [from, to]]) => {
      light[kind] = easeInOut(span(v, from - 0.015, from + 0.025)) * (1 - easeInOut(span(v, to - 0.015, to + 0.025)));
    });
    const lightOf = (kinds) => kinds.reduce((most, kind) => Math.max(most, light[kind]), 0);
    // After the last chapter the whole plate is evenly lit.
    const rest = easeInOut(span(v, lastChapter - 0.015, lastChapter + 0.03));
    // The plate turns a little as the act goes by, and each mark drifts on its own.
    const turn = reduced ? 0 : -0.26 + v * 0.52;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const drift = reduced || still ? 0 : DRIFT;
    const back = reduced ? 1 : easeInOut(span(v, windows.rule[0] + 0.03, windows.lock[0]));
    const r = geo.r * lerp(geo.open.close, 1, back);
    const cy = lerp(geo.open.cy, geo.cy, back);
    const place = (x, y) => [geo.cx + (x * cos - y * sin) * r, cy + (x * sin + y * cos) * r];
    const at = nodes.map((n) => place(
      n.x + Math.sin(time * DRIFT_PACE[0] + n.phase) * drift,
      n.y + Math.cos(time * DRIFT_PACE[1] + n.phase * 1.7) * drift,
    ));
    const small = geo.wide ? 1 : 0.8;
    const ink = (colour, alpha) => `rgba(${colour}, ${alpha.toFixed(3)})`;
    const ring = (x, y, radius) => { ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.stroke(); };

    // The fence the locks stand on, round everything an agent can do by itself.
    const fence = grown(windows.lock[0] - 0.01);
    if (fence > 0) {
      ctx.strokeStyle = ink(PAPER, (0.07 + light.lock * 0.4 + rest * 0.12) * fence);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(geo.cx, cy, FENCE * r, -Math.PI / 2, -Math.PI / 2 + TAU * fence);
      ctx.stroke();
    }

    ctx.lineWidth = 1;
    edges.forEach((edge) => {
      const p = grown(edge.born);
      if (p <= 0) return;
      const lit = lightOf(edge.kinds);
      const alpha = edge.kinds[0] === 'rule' ? 0.07 + lit * 0.5 + rest * 0.16 : 0.045 + lit * 0.2 + rest * 0.06;
      const [ax, ay] = at[edge.a];
      const [bx, by] = at[edge.b];
      ctx.strokeStyle = ink(PAPER, alpha);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + (bx - ax) * p, ay + (by - ay) * p);
      ctx.stroke();
    });

    // Sunday: each pair of corrections leaves the edge of the plate and meets where the rule is.
    const week = reduced ? 1 : span(v, windows.loop[0] - 0.01, windows.loop[1] - 0.045);
    const made = loops.map(({ id, late, from }) => {
      const p = easeInOut(span(week, late, late + 0.68));
      if (light.loop > 0.01) {
        const [tx, ty] = at[id];
        from.forEach(([fx, fy]) => {
          const [sx, sy] = place(fx, fy);
          const [x, y] = [lerp(sx, tx, p), lerp(sy, ty, p)];
          ctx.strokeStyle = ink(PAPER, 0.3 * light.loop);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = ink(PAPER, light.loop);
          mark(ctx, 'dot', x, y, 2.6 * small);
        });
      }
      return [id, easeOut(span(p, 0.8, 1))];
    });
    const madeAt = new Map(made);

    nodes.forEach((node, index) => {
      const p = grown(node.born);
      if (p <= 0) return;
      const look = LOOK[node.kind];
      // What a chapter lights, it lights once the scroll has got to it: the helper's rules after
      // the helper, a new rule once its two corrections have met.
      let lit = lightOf(node.kinds);
      if (node.lateFrom && light.rule > 0) lit *= grown(node.lateFrom);
      if (madeAt.has(index) && light.loop > 0) lit *= madeAt.get(index);
      const [x, y] = at[index];
      const size = look.size * small * (0.5 + p * 0.5) * (1 + lit * (node.kind === 'rule' ? 0.7 : 0.22));
      const alpha = (look.base + (1 - look.base) * Math.max(lit, rest * 0.5)) * p;
      if (look.shape === 'ring') {
        // A ring is cut out of the lines that reach it, then drawn.
        ctx.fillStyle = '#0b0b0a';
        mark(ctx, 'dot', x, y, size);
        ctx.strokeStyle = ink(PAPER, alpha);
        ctx.lineWidth = 1.3;
        ring(x, y, size);
        ctx.lineWidth = 1;
      } else {
        ctx.fillStyle = ink(node.kind === 'hub' ? RED : PAPER, alpha);
        mark(ctx, look.shape, x, y, size);
      }
      // The past mistake a rule comes with.
      if (node.ring) {
        const held = grown(node.ring);
        if (held > 0) { ctx.strokeStyle = ink(PAPER, held * (0.1 + light.miss * 0.75 + rest * 0.16)); ring(x, y, 5.6 * small * lerp(1.7, 1, held)); }
      }
    });

    // The names, over every mark and line.
    nodes.forEach((node, index) => {
      const p = grown(node.born);
      if (!node.label || p <= 0) return;
      const [x, y] = at[index];
      // Projects keep their name, except where other names are read round the plate; the other
      // marks are named while their chapter is read.
      const named = node.kind === 'project' ? p * (0.5 + 0.5 * Math.max(light.note, light.miss, rest)) * (1 - Math.max(light.lock, light.agent)) : lightOf(node.kinds) * p;
      if (named < 0.02) return;
      let dx = x - geo.cx;
      let dy = y - cy;
      const length = Math.hypot(dx, dy);
      if (length < 1) { dx = 0.72; dy = -0.7; } else { dx /= length; dy /= length; }
      const gap = LOOK[node.kind].size * small + 9;
      ctx.font = `${node.kind === 'project' || node.kind === 'lock' || node.kind === 'agent' ? (geo.wide ? 15 : 13) : (geo.wide ? 13.5 : 12)}px "Malartre Texte", Georgia, serif`;
      ctx.textAlign = dx > 0.35 ? 'left' : dx < -0.35 ? 'right' : 'center';
      ctx.textBaseline = dy > 0.6 ? 'top' : dy < -0.6 ? 'bottom' : 'middle';
      // The name stays inside the frame, and on the dark: the lines stop where it is written.
      const widthOf = (lines) => Math.max(...lines.map((line) => ctx.measureText(line).width));
      const shift = { left: 0, right: -1, center: -0.5 };
      const [least, most] = geo.wide ? [34, canvas.clientWidth - 42] : [10, canvas.clientWidth - 10];
      const fits = (lines, tx) => tx + shift[ctx.textAlign] * widthOf(lines) >= least && tx + (1 + shift[ctx.textAlign]) * widthOf(lines) <= most;
      let lines = [node.label];
      let tx = x + dx * gap;
      let ty = y + dy * gap;
      // Under the title, a name that would reach it is set closer to its mark, or beside it.
      if (ctx.textBaseline === 'bottom') ty = Math.min(Math.max(ty, geo.head + CAPS), y - 5);
      if (ty - (ctx.textBaseline === 'bottom' ? CAPS - 5 : LINE / 2) < geo.head) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        tx = x + gap;
        ty = Math.max(y, geo.head + LINE / 2);
      }
      // Too long for the room beside its mark, it breaks in two lines, the first level with it.
      if (!fits(lines, tx)) lines = halves(node.label);
      const width = widthOf(lines);
      // Still held back by the edge, it would run over its own mark: it goes under it.
      const held = Math.min(Math.max(tx, least - shift[ctx.textAlign] * width), most - (1 + shift[ctx.textAlign]) * width);
      if (Math.abs(held - tx) > 2) ty += gap + 6;
      tx = held;
      ty = Math.min(ty, geo.foot - (lines.length - 1) * LINE);
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(11, 11, 10, ${(named * 0.9).toFixed(3)})`;
      lines.forEach((line, i) => ctx.strokeText(line, tx, ty + i * LINE));
      ctx.lineWidth = 1;
      ctx.fillStyle = ink(PAPER, named);
      lines.forEach((line, i) => ctx.fillText(line, tx, ty + i * LINE));
    });
  }

  acts.on('klnos', (v) => { state.v = v; dirty = true; });
  resize();
  new ResizeObserver(resize).observe(canvas);

  // Draw when something changed; at rest, while the act is on screen, once the drift may have
  // moved a mark far enough to show. The marks drift a few pixels over many seconds: drawing
  // the whole plate every frame for it cost as much as everything else on the page at rest.
  const drifted = (time) => (time - drawnAt) * Math.max(...DRIFT_PACE) * Math.SQRT2 * DRIFT * geo.r * CLOSE * geo.dpr;
  let onScreen = false;
  new IntersectionObserver((entries) => { onScreen = entries[0].isIntersecting; }).observe(act);
  const loop = (time) => {
    if (dirty || (onScreen && !reduced && !still && drifted(time) >= QUARTER_PIXEL)) draw(time);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // The labels are type: the plate is ready once their face is in.
  const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
  return fonts.then(() => { resize(); return { draw: () => draw(0) }; });
}
