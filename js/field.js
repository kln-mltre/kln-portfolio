// The field of the test: one mark per check, laid on a plane that recedes into the dark like a
// city seen from a height. A rule that was followed is a sharp point. A rule that was missed has
// left the plane, towards the reader, and is out of focus: the disc a lens makes of a light it
// is not set on. Each setup pulls more of them back into focus, and the counter behind follows.
// How many marks there are and how many are sharp comes from the page (data-checks and
// data-followed on the chapters, see index.html); where each one sits is drawn for this page.
import { update, span, easeInOut, lerp } from './scroll.js';
import { seeded } from './seeded.js';

// The plane, in units of its own depth. It leans away from the reader, by so many radians; less
// on a narrow screen, where it has the height to itself.
const LEAN = { wide: 1.04, narrow: 0.78 };
const CAMERA = 2.7;
// It turns by this much on either side of straight, over the whole act.
const TURN = 0.2;
// A missed mark stands this far off the plane, at most, and its disc is this wide (radius, in
// parts of the plane's size).
const LIFT = [0.06, 0.46];
const DISC = [0.05, 0.098];
// How far on either side of a change of chapter the marks move, as a fraction of the act.
const CHANGE = 0.045;
// The discs float a little at rest (in units of the plane, radians per millisecond).
const DRIFT = 0.012;
const DRIFT_PACE = 0.0005;
const QUARTER_PIXEL = 0.25;
// How far the marks reach from the middle of the field, to the side (wide) and down (narrow), in
// parts of its size; and what they keep clear of: the caption up the right-hand edge, the words.
const REACH = { side: 1.24, foot: 0.8 };
const CAPTION = 42;
const CLEAR = 12;
const PAPER = '244, 241, 234';
const RED = '210, 27, 16';
const TAU = Math.PI * 2;

// A light out of focus: an even disc, a little brighter at its rim, with a soft edge.
function disc(colour) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  const fade = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  [[0, 0.6], [0.7, 0.68], [0.88, 1], [0.94, 0.8], [1, 0]].forEach(([at, alpha]) => fade.addColorStop(at, `rgba(${colour}, ${alpha})`));
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
  return canvas;
}

// The marks, on a loose grid. `rank` is the order in which they come back into focus: the marks
// ranked under the number of misses of a setup are the ones it misses.
function lay(count, columns) {
  const rnd = seeded(29);
  const rows = Math.ceil(count / columns);
  const marks = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    // The last row may be short: it is centred.
    const inRow = Math.min(columns, count - row * columns);
    return {
      x: (i % columns) - (inRow - 1) / 2 + (rnd() - 0.5) * 0.34,
      y: row - (rows - 1) / 2 + (rnd() - 0.5) * 0.34,
      lift: lerp(LIFT[0], LIFT[1], rnd()),
      disc: lerp(DISC[0], DISC[1], rnd()),
      phase: rnd() * TAU,
      draw: rnd(),
    };
  });
  [...marks].sort((a, b) => a.draw - b.draw).forEach((mark, rank) => { mark.rank = rank; });
  return { marks, columns, rows };
}

// The counter behind the field: the figures of the setups on two reels, which only turn forwards.
function initReels(title, figures) {
  const holder = title.querySelector('.act__digits');
  const from = figures[0];
  const strips = [10, 1].map((unit) => {
    const reel = document.createElement('span');
    reel.className = 'reel';
    const strip = document.createElement('span');
    strip.className = 'reel__strip';
    const last = Math.floor(figures[figures.length - 1] / unit) - Math.floor(from / unit);
    for (let i = 0; i <= last; i += 1) {
      const cell = document.createElement('i');
      cell.textContent = String((Math.floor(from / unit) + i) % 10);
      strip.append(cell);
    }
    reel.append(strip);
    return { unit, reel, strip };
  });
  holder.replaceChildren(...strips.map(({ reel }) => reel));
  // value: the figure shown. The tens turn with the last unit before them, as on a counter.
  return (value) => {
    const units = value - from;
    strips[1].strip.style.setProperty('--roll', units.toFixed(3));
    const tens = Math.floor(value / 10) - Math.floor(from / 10) + Math.max(value % 10 - 9, 0);
    strips[0].strip.style.setProperty('--roll', tens.toFixed(3));
  };
}

// acts: where the scroll is in the act (js/acts.js).
// still: capture mode, where nothing floats and a frame is drawn on request.
export function initField({ acts, still, reduced }) {
  const act = document.getElementById('trial');
  const canvas = document.getElementById('field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // From here the act is pinned (css/work.css); every measure below it has moved.
  act.parentElement.classList.add('is-live');
  update(true);

  // The setups, in the order they are read: when, how many checks, how many rules missed.
  const setups = [...act.querySelectorAll('.chapter[data-checks]')].map((el) => {
    const checks = Number(el.dataset.checks);
    const followed = Number(el.dataset.followed);
    return { from: Number(el.dataset.at.split(',')[0]), checks, missed: checks - followed, share: Math.round((followed / checks) * 100) };
  });
  const most = Math.max(...setups.map((setup) => setup.checks));
  const count = initReels(act.querySelector('.act__title'), setups.map((setup) => setup.share));
  const discs = { red: disc(RED), paper: disc(PAPER) };

  const wide = window.matchMedia('(min-width: 900px)');
  const geo = { cx: 0, cy: 0, r: 100, open: { cy: 0, r: 100 }, dpr: 1, wide: false };
  let plane = null;
  const words = act.querySelector('.act__col');
  const lead = act.querySelector('.chapter--lead');
  const leadEnd = Number(lead.dataset.at.split(',')[1]);
  const state = { v: -1 };
  let dirty = true;

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    geo.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * geo.dpr);
    canvas.height = Math.round(h * geo.dpr);
    if (!plane || geo.wide !== wide.matches) plane = lay(most, wide.matches ? 14 : 11);
    geo.wide = wide.matches;
    // Wide: low on the right, under the opening line and clear of the column of words. Narrow:
    // in the room left between the figure (its foot is at 12svh and 0.41 of the width) and the
    // words (215 px at the longest, css/work.css).
    // A phone on its side: on the right, the figure and the words keeping the left.
    const head = 0.12 * h + 0.41 * w;
    const room = Math.max(h - 215 - head, 120);
    const flat = !geo.wide && w > h;
    geo.cx = w * (geo.wide ? 0.66 : flat ? 0.75 : 0.5);
    geo.cy = geo.wide ? h * 0.72 : flat ? h * 0.52 : head + room * 0.42;
    geo.r = geo.wide ? Math.min((w * 0.34 - CAPTION) / REACH.side, h * 0.5) : flat ? Math.min(w * 0.22, h * 0.54) : Math.min(w * 0.48, room / 1.25);
    // The opening words stand higher than the chapters: on a short screen the field is first
    // seen a little smaller and higher, clear of them, and takes its place once they are read.
    geo.open = { cy: geo.cy, r: geo.r };
    if (!geo.wide && !flat) {
      const over = geo.cy + REACH.foot * geo.r - (words.offsetTop + lead.offsetTop - CLEAR);
      if (over > 0) geo.open = { cy: geo.cy - over / 2, r: geo.r - over / 2 / REACH.foot };
    }
    dirty = true;
  };

  // How far the change to setup `index` has gone at v: 0 before it, 1 once it is the one read.
  const reached = (index, v) => (reduced ? Number(v >= setups[index].from) : span(v, setups[index].from - CHANGE, setups[index].from + CHANGE));

  let drawnAt = 0;
  function draw(time = 0) {
    dirty = false;
    drawnAt = time;
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    const { v } = state;

    let shown = setups[0].share;
    for (let i = 1; i < setups.length; i += 1) shown = lerp(shown, setups[i].share, easeInOut(reached(i, v)));
    count(shown);
    if (v <= -1 || v >= 2 || !plane) return;

    const appear = reduced ? 1 : span(v, -0.7, -0.1);
    const turn = reduced ? 0 : lerp(-TURN, TURN, span(v, -0.4, 1.4));
    const [cosT, sinT] = [Math.cos(turn), Math.sin(turn)];
    const lean = geo.wide ? LEAN.wide : LEAN.narrow;
    const [cosL, sinL] = [Math.cos(lean), Math.sin(lean)];
    const scale = 1.7 / Math.max(plane.columns, plane.rows);
    const stretch = geo.wide ? 1.28 : 1;
    const drift = reduced || still ? 0 : DRIFT;
    const settled = easeInOut(span(v, leadEnd, leadEnd + CHANGE * 2));
    const [cy, r] = [lerp(geo.open.cy, geo.cy, settled), lerp(geo.open.r, geo.r, settled)];

    const placed = plane.marks.map((mark) => {
      // Out of focus: 1 while the setup being read misses the mark, 0 once it is followed. Each
      // one comes back in its turn, the last within the stretch of the change.
      let off = Number(mark.rank < setups[0].missed);
      let there = 1;
      for (let i = 1; i < setups.length; i += 1) {
        const late = (mark.rank % 9) / 9;
        const p = easeInOut(span(reached(i, v), late * 0.5, 0.5 + late * 0.5));
        off = lerp(off, Number(mark.rank < setups[i].missed), p);
        // A setup with fewer checks than the first shows fewer marks: they are the last ranked.
        there = lerp(there, Number(mark.rank < setups[i].checks), p);
      }
      const x = mark.x * scale * stretch;
      const y = mark.y * scale;
      const [px, py] = [x * cosT - y * sinT, x * sinT + y * cosT];
      const height = mark.lift * off + Math.sin(time * DRIFT_PACE + mark.phase) * drift * off;
      // The plane leans back: what is far on it is higher in the frame, and further away.
      const up = py * cosL - height * sinL;
      const away = -py * sinL - height * cosL;
      const near = CAMERA / (CAMERA + away);
      return { mark, off, there, near, x: geo.cx + px * near * r, y: cy + up * near * r };
    });

    // The sharp marks first, then the discs in front of them, their light adding up.
    placed.forEach(({ off, there, near, x, y }) => {
      const alpha = there * appear * (1 - off) ** 2 * (0.35 + 0.65 * span(near, 0.78, 1.15));
      if (alpha < 0.01) return;
      ctx.fillStyle = `rgba(${PAPER}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, (geo.wide ? 3.3 : 2.1) * near, 0, TAU);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'lighter';
    placed.forEach(({ mark, off, there, near, x, y }) => {
      if (off < 0.01 || there < 0.01) return;
      // The narrower the disc, the brighter: the same light on less of the frame.
      const radius = Math.max(mark.disc * off * near * near * r, 3);
      ctx.globalAlpha = Math.min(there * appear * Math.min(off * 4, 1) * lerp(0.85, 0.44, off), 1);
      ctx.drawImage(discs.red, x - radius, y - radius, radius * 2, radius * 2);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  acts.on('trial', (v) => { state.v = v; dirty = true; });
  resize();
  new ResizeObserver(resize).observe(canvas);

  // Drawn when something changed; at rest, once the discs may have floated far enough to show.
  const floated = (time) => (time - drawnAt) * DRIFT_PACE * DRIFT * geo.r * geo.dpr;
  let onScreen = false;
  new IntersectionObserver((entries) => { onScreen = entries[0].isIntersecting; }).observe(act);
  const loop = (time) => {
    if (dirty || (onScreen && !reduced && !still && floated(time) >= QUARTER_PIXEL)) draw(time);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { draw: () => draw(0) };
}
