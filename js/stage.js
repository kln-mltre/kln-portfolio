// The work stage: one WebGL canvas pinned behind the words, a phone for UKit, filmed like a
// product. The act is one travel of the camera: from the whole object to close-ups on one part
// of the screen then the next, and back to the whole object (js/shots.js holds the path). The piece of screen a sentence is about stays in focus while the rest of the
// screen blurs (js/shapes.js); on a wide screen the sentence is set beside the object
// (js/finder.js). A line in the margin reads out the shot: lens, distance, turn.
// Everything here moves with the scroll and at its pace: nothing holds, nothing rushes, and
// nothing hijacks the scroll itself.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { update, span, lerp, released, RELEASE } from './scroll.js';
import { PHONE_KEYS, along, soft } from './shots.js';
import { createPhone, PHONE_WIDTH, PHONE_HEIGHT, PHONE_MM } from './phone.js';
import { createFinder } from './finder.js';

const FOV = 30;
const CAMERA_Z = 5.2;
const VIEW_H = 2 * CAMERA_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
// What a full-frame camera would need to see as this one does: the lens named in the margin.
const LENS = Math.round(12 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
// How the phone floats at rest (amplitude in scene units, pace in radians per millisecond).
const PHONE_FLOAT = [0.012, 0.0011];
// At rest, a new frame once the float has moved something this far, in device pixels: a frame
// that differs by less cannot be told from the one before.
const QUARTER_PIXEL = 0.25;

// acts: where the scroll is in each act (js/acts.js).
// still: capture mode, where nothing floats and a frame is drawn on request.
// mono: the screen stays in black and white (kept to compare the two looks).
export function initStage({ acts, still, reduced, mono }) {
  const canvas = document.getElementById('stage');
  const work = canvas.closest('.acts');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null; // no WebGL: the page keeps its still captures
  }
  // From here the act is pinned (css/work.css); every measure on the page has moved.
  work.classList.add('is-live');
  update(true);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  camera.position.set(0, 0, CAMERA_Z);

  // A key light from the upper left and a rim from behind, so dark objects keep an edge on black.
  // No light from the front right: on the glass it would mirror straight into the camera when
  // the phone turns that way, and hide the screen.
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-2.5, 3, 4);
  const rim = new THREE.DirectionalLight(0xffffff, 3.4);
  rim.position.set(3, 1.5, -3.5);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.3));

  let dirty = true;
  let loaded = false;
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });
  const load = () => { loaded = true; draw(); resolveReady(); };
  const refined = () => { dirty = true; if (loaded) idle(warm, { timeout: 2000 }); };
  const phone = createPhone(load, refined);
  scene.add(phone.group);
  const finder = createFinder(document.getElementById('finder'));

  // The sentences that are about a piece of a screen: when their chapter is read, and which
  // piece (data-rect, see index.html).
  const callouts = [...work.querySelectorAll('.callout[data-rect]')].map((el) => {
    const [from, to] = el.closest('.chapter').dataset.at.split(',').map(Number);
    return {
      from, to,
      rect: el.dataset.rect.split(',').map(Number),
      text: el.textContent.trim(),
      more: el.classList.contains('callout--more'),
      corners: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    };
  });
  // The line in the margin of the act that reads out the shot.
  const readout = document.querySelector('#ukit .act__data');
  let shown = '';
  const read = () => {
    const metres = CAMERA_Z / phone.group.scale.x / PHONE_MM / 1000;
    const turn = Math.round(THREE.MathUtils.radToDeg(phone.group.rotation.y));
    const text = `Lens ${LENS} mm. Distance ${metres.toFixed(2)} m. Turn ${turn < 0 ? '\u2212' : ''}${Math.abs(turn)}\u00b0.`;
    if (text !== shown) { shown = text; readout.textContent = text; }
  };

  // The stylesheet lays the words out differently from 900px up (css/work.css): the phone
  // follows the same switch.
  const wide = window.matchMedia('(min-width: 900px)');
  // travel: how many screens the phone's act is pinned for.
  const fit = { wide: false, keys: PHONE_KEYS.narrow, viewW: 1, phone: 1, travel: 2.8 };
  const first = document.getElementById('ukit');
  const words = first.querySelector('.act__col');
  const lead = first.querySelector('.chapter--lead');
  const facts = first.querySelector('.chapter--facts');
  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fit.viewW = VIEW_H * camera.aspect;
    fit.wide = wide.matches;
    fit.travel = Math.max(first.offsetHeight / height - 1, 0.1);
    // The size of the phone when it is seen whole; the close-ups zoom on it.
    fit.phone = fit.wide
      ? Math.min((VIEW_H * 0.76) / PHONE_HEIGHT, (fit.viewW * 0.25) / PHONE_WIDTH)
      : Math.min((VIEW_H * 0.56) / PHONE_HEIGHT, (fit.viewW * 0.64) / PHONE_WIDTH);
    fit.keys = PHONE_KEYS[!fit.wide ? 'narrow' : width < 1280 ? 'tight' : 'wide'];
    if (!fit.wide) {
      // On a short screen the whole phone ran into the words under it, at both ends of the act:
      // it moves up, and draws in once it is near the top of the frame.
      const half = (fit.phone * PHONE_HEIGHT * 1.03) / VIEW_H / 2;
      const above = (shot, el) => {
        const foot = (words.offsetTop + el.offsetTop - 20) / height;
        const zoom = Math.min(shot.zoom, (foot - 0.09) / 2 / half);
        return { ...shot, zoom, fy: Math.min(shot.fy, foot - half * zoom) };
      };
      const [opening, ...shots] = fit.keys;
      fit.keys = [above(opening, lead), ...shots.slice(0, -1), above(shots.at(-1), facts)];
    }
    dirty = true;
  };

  // Moves the object so that the point `locate` finds on it lands at (fx, fy) of the frame.
  const aim = new THREE.Vector3();
  const frame = (group, locate, fx, fy) => {
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    locate(aim);
    // A point nearer the camera than the plane of the page looks further from the centre.
    const depth = CAMERA_Z / (CAMERA_Z - aim.z);
    group.position.set(((fx - 0.5) * fit.viewW) / depth - aim.x, ((0.5 - fy) * VIEW_H) / depth - aim.y, 0);
  };

  const state = { phone: -1 };

  // With reduced motion the phone stands whole and still, and only shows while its act is
  // pinned; the screens change in steps.
  function posePhone(at, time) {
    const g = phone.group;
    g.visible = reduced ? at > -0.6 && at < 1.12 : at > -1 && at < 1.97;
    if (!g.visible) return;
    const v = reduced ? Math.min(Math.max(at, 0), 1) : at;
    const enter = soft(span(v, -1, 0));
    const t = span(v, 0, 1);
    // Leaves as the words of its act do (js/acts.js): it starts up a little before the pin
    // ends and is at the pace of the scroll a little after.
    const exit = Math.min(released(v <= 1 ? (v - 1) * fit.travel : v - 1, RELEASE), 1);
    const float = reduced || still ? 0 : Math.sin(time * PHONE_FLOAT[1]) * PHONE_FLOAT[0];
    const { keys } = fit;
    const look = reduced ? keys[0] : along(keys, t);
    // Enters showing its back and turns to face the reader; leaves upward, turning away.
    g.rotation.set(lerp(0.55, 0.12, enter) - exit * 0.5, reduced ? -0.3 : lerp(-2.9, look.ry, enter) + exit * 1.7, reduced ? 0 : float * 1.5);
    g.scale.setScalar(fit.phone * look.zoom * lerp(0.82, 1, enter));
    frame(g, (out) => phone.glass(look.u, look.v, out), look.fx, look.fy);
    g.position.y += lerp(-0.5, 0, enter) + exit * 3.4 + float;
    // The welcome page of the app while the phone comes in and the opening line is read, then
    // one screen per chapter (data-at in index.html).
    phone.setScreen(reduced
      ? (t < 0.1 ? 0 : t < 0.35 ? 1 : t < 0.67 ? 2 : 3)
      : soft(span(t, 0.09, 0.19)) + soft(span(t, 0.29, 0.41)) + soft(span(t, 0.61, 0.73)));
    // The app's colours come in as the phone turns to face the reader.
    phone.setColour(mono ? 0 : soft(span(v, -0.3, 0.16)));
  }

  let drawnAt = 0;
  function draw(time = performance.now()) {
    drawnAt = time;
    posePhone(state.phone, time);
    // The piece of screen being talked about stays sharp; the rest of the screen goes out of focus.
    phone.clear();
    const held = [];
    callouts.forEach((c) => {
      const v = state.phone;
      let p = reduced
        ? Number(v >= c.from && v < c.to)
        : soft(span(v, c.from + 0.02, c.from + 0.11)) * (1 - soft(span(v, c.to - 0.07, c.to - 0.012)));
      // The second sentence of a chapter is kept for wide screens.
      if (c.more && !fit.wide) p = 0;
      const slot = c.more ? 1 : 0;
      const quad = phone.group.visible ? phone.show(slot, c.rect[0], c.rect.slice(1), p, c.corners) : null;
      if (quad) held.push([c, p]);
    });
    // The room turns a little with the scroll: reflections travel across the glass and the metal.
    // It turns faster as the phone leaves.
    if (scene.environmentRotation) scene.environmentRotation.y = state.phone <= 1 ? (state.phone - 1) * 0.5 : state.phone - 1;
    renderer.render(scene, camera);
    dirty = false;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    // Where the phone ends on the right, at mid height: the sentences are set clear of it.
    const reach = (phone.glass(1.06, 0.5, aim).project(camera).x * 0.5 + 0.5) * width;
    finder.draw(held.map(([c, p]) => ({
      quad: c.corners.map((corner) => { corner.project(camera); return [(corner.x * 0.5 + 0.5) * width, (0.5 - corner.y * 0.5) * height]; }),
      p,
      text: fit.wide ? c.text : null,
      reach,
    })));
    if (phone.group.visible) read();
  }

  acts.on('ukit', (v) => { state.phone = v; dirty = true; });

  resize();
  new ResizeObserver(resize).observe(canvas);

  // How far the float has carried the phone since the last frame, in device pixels, at the part
  // that moves most: it also rocks on itself, so its far corners move further.
  const pixelsPerUnit = () => renderer.domElement.height / VIEW_H;
  const moved = (time) => {
    if (!phone.group.visible) return 0;
    const [amount, pace] = PHONE_FLOAT;
    const shift = Math.abs(Math.sin(time * pace) - Math.sin(drawnAt * pace)) * amount;
    const corner = phone.group.scale.x * Math.hypot(PHONE_WIDTH, PHONE_HEIGHT) / 2;
    return shift * (1 + 1.5 * corner) * pixelsPerUnit();
  };

  // Render when something changed; at rest, while the section is on screen, when the float has
  // moved enough to show. It is slow (a fraction of a pixel per frame on a wide shot): drawing
  // every frame for it kept a modest graphics chip busy the whole time the phone was seen.
  let onScreen = false;
  new IntersectionObserver((entries) => { onScreen = entries[0].isIntersecting; }).observe(work);
  const loop = (time) => {
    if (dirty || (onScreen && !reduced && !still && loaded && moved(time) >= QUARTER_PIXEL)) draw(time);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // What the first sight of the phone would cost in the middle of a scroll, paid while the page
  // is still: every shader compiled and every picture sent to the graphics chip. On a modest
  // machine that first sight froze the page for a moment as the phone came in.
  const warm = () => {
    const { visible } = phone.group;
    phone.group.visible = true;
    renderer.compile(scene, camera);
    phone.group.visible = visible;
    const textures = new Set();
    scene.traverse((object) => {
      [].concat(object.material || []).forEach((material) => {
        Object.values(material).forEach((value) => { if (value && value.isTexture) textures.add(value); });
        Object.values(material.uniforms || {}).forEach(({ value }) => { if (value && value.isTexture) textures.add(value); });
      });
    });
    textures.forEach((texture) => { if (texture.image) renderer.initTexture(texture); });
  };
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
  ready.then(() => idle(warm, { timeout: 2000 }));

  return ready.then(() => ({ draw }));
}
