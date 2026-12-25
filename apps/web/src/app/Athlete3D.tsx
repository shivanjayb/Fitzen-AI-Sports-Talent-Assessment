/**
 * A 3D athlete doing one exercise, driven by the same engine poses as the drawn demonstrator (metres, 33 landmarks).
 * Drag to turn. Colours follow the nearest [data-theme]. Loaded on demand by <Athlete> in Figure.tsx.
 */
import { useEffect, useRef } from 'react';
import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial,
  SphereGeometry, TorusGeometry, Vector2, Vector3, WebGLRenderer, Matrix4, type BufferGeometry, type Material,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ExerciseDef } from '@fitzen/engines';
import { clipOf } from './Figure';
import { calm } from './motion';

const FPS = 30, SOLE = 0.04;
const JOINTS: Record<string, [number, number, number]> = {
  knee: [23, 25, 27], hip: [11, 23, 25], elbow: [11, 13, 15], shoulder: [23, 11, 13], ankle: [25, 27, 31], bodyLine: [11, 23, 27],
};
const LOOK = {
  dark: { body: '#e9e6e0', joint: '#5c5a57', prop: '#8b8a88', shadow: 0.5 },
  light: { body: '#35353a', joint: '#a5a29c', prop: '#6c6b69', shadow: 0.2 },
};
const lathe = (...p: [number, number][]) => new LatheGeometry(p.map(([r, y]) => new Vector2(r, y)), 28);

/** Joint positions for every frame of the cycle: engine metres, y up, soles on y = 0, jumps and travel kept. */
function posesOf(def: ExerciseDef) {
  const c = clipOf(def), used = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];
  const spread = (f: ReadonlyArray<{ x: number; y: number }>) => used.reduce((a, j) => a + Math.hypot(f[j]!.x - f[23]!.x, f[j]!.y - f[23]!.y), 0);
  const k = c.world.reduce((a, f) => a + spread(f), 0) / c.frames.reduce((a, f) => a + spread(f), 0);
  // World landmarks are hip-centred: the image pose gives back where the hips are.
  const off = c.frames.map((f, i) => {
    let x = 0, y = 0;
    for (const j of used) { x += f[j]!.x * k - c.world[i]![j]!.x; y += f[j]!.y * k - c.world[i]![j]!.y; }
    return [x / used.length, y / used.length] as const;
  });
  const mid = ((c.box.x0 + c.box.x1) / 2) * k, floor = c.box.floor * k + SOLE;
  const n = off.length;
  const poses = c.world.map((f, i) => {
    let x = 0, y = 0;
    for (let d = -2; d <= 2; d++) { const o = off[Math.min(n - 1, Math.max(0, i + d))]!; x += o[0] / 5; y += o[1] / 5; }
    return f.map((p) => new Vector3(p.x + x - mid, floor - p.y - y, -p.z));
  });
  return { poses, key: c.key, front: c.front, props: c.props };
}

export default function Athlete3D({ def, onReady }: { def: ExerciseDef; onReady: (ok: boolean) => void }) {
  const host = useRef<HTMLDivElement>(null), label = useRef<HTMLSpanElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    const box = host.current!, el = document.createElement('canvas'); // made here: a released WebGL canvas can't be used again
    el.setAttribute('role', 'img'); el.setAttribute('aria-label', `3D athlete doing ${def.name}. Drag to turn.`);
    box.prepend(el);
    let gl: WebGLRenderer;
    try { gl = new WebGLRenderer({ canvas: el, alpha: true, antialias: true }); } catch { el.remove(); ready.current(false); return; }
    gl.toneMapping = ACESFilmicToneMapping;
    gl.shadowMap.enabled = true; gl.shadowMap.type = PCFSoftShadowMap;
    const trash: { dispose: () => void }[] = [gl];
    const own = <T extends { dispose: () => void }>(x: T) => { trash.push(x); return x; };
    const scene = new Scene(), camera = new PerspectiveCamera(26, 1, 0.1, 40), rig = new Group();
    scene.add(rig);
    const room = new RoomEnvironment(), pmrem = own(new PMREMGenerator(gl));
    scene.environment = own(pmrem.fromScene(room, 0.04)).texture; room.dispose();
    scene.environmentIntensity = 0.55;
    const sun = new DirectionalLight('#fff4ea', 2.6);
    sun.position.set(-1.6, 3.6, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 7; sun.shadow.bias = -0.0006;
    Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 2.2, bottom: -1.2, near: 0.5, far: 9 });
    const rim = new DirectionalLight('#ff8a57', 1.5); rim.position.set(2.4, 1.6, -2.6);
    scene.add(sun, rim);

    const skin = own(new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28 }));
    const steel = own(new MeshStandardMaterial({ roughness: 0.3, metalness: 0.75 }));
    const kit = own(new MeshStandardMaterial({ roughness: 0.5, metalness: 0.45 }));
    const live = own(new MeshBasicMaterial({ color: '#ff5a1f', depthTest: false, transparent: true, toneMapped: false }));
    const white = own(new MeshBasicMaterial({ color: '#fff', depthTest: false, transparent: true, toneMapped: false }));
    const glass = own(new MeshStandardMaterial({ color: '#9a9a98', transparent: true, opacity: 0.16, depthWrite: false }));

    const { poses, key, front, props } = posesOf(def);
    let P = poses[key]!; // the pose being drawn, read by every updater
    const updates: (() => void)[] = [];
    const add = (geo: BufferGeometry, mat: Material, order = 0) => {
      const m = new Mesh(own(geo), mat);
      m.castShadow = m.receiveShadow = !order && mat !== glass; m.renderOrder = order;
      rig.add(m); return m;
    };
    const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), basis = new Matrix4(), tmp = new Vector3();
    const mid = (a: number, b: number) => new Vector3().addVectors(P[a]!, P[b]!).multiplyScalar(0.5);
    /** Points a mesh built along +y from a to b; `side` fixes the roll. */
    const span = (m: Mesh, a: Vector3, b: Vector3, side?: Vector3, stretch = true) => {
      Y.subVectors(b, a); const len = Y.length() || 1e-4; Y.divideScalar(len);
      X.copy(side ?? tmp.set(0, 0, 1)); X.addScaledVector(Y, -X.dot(Y));
      if (X.lengthSq() < 1e-4) X.set(1, 0, 0).addScaledVector(Y, -Y.x);
      X.normalize(); Z.crossVectors(X, Y);
      m.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z)); m.position.copy(a);
      if (stretch) m.scale.y = len;
    };
    const limb = (a: number, b: number, geo: BufferGeometry, mat: Material = skin, order = 0) => { const m = add(geo, mat, order); updates.push(() => span(m, P[a]!, P[b]!)); };
    const ball = (j: number, r: number, mat: Material = steel, order = 0) => { const m = add(new SphereGeometry(r, 24, 18), mat, order); updates.push(() => m.position.copy(P[j]!)); return m; };

    // ── Body: turned segments over darker joints, like a studio mannequin ──
    for (const s of [0, 1]) {
      limb(11 + s, 13 + s, lathe([0, 0.02], [0.05, 0.07], [0.054, 0.3], [0.045, 0.68], [0.036, 0.92], [0, 0.97]));
      limb(13 + s, 15 + s, lathe([0, 0.04], [0.038, 0.1], [0.043, 0.28], [0.034, 0.66], [0.025, 0.93], [0, 0.97]));
      limb(23 + s, 25 + s, lathe([0, -0.02], [0.074, 0.05], [0.083, 0.24], [0.068, 0.62], [0.052, 0.92], [0, 0.97]));
      limb(25 + s, 27 + s, lathe([0, 0.03], [0.05, 0.09], [0.059, 0.28], [0.045, 0.62], [0.03, 0.93], [0, 0.98]));
      ball(11 + s, 0.062, skin); ball(13 + s, 0.038); ball(15 + s, 0.026); ball(23 + s, 0.078, skin); ball(25 + s, 0.052); ball(27 + s, 0.034);
      const hand = add(new SphereGeometry(1, 20, 14), skin); hand.scale.set(0.022, 0.075, 0.04);
      updates.push(() => { span(hand, P[15 + s]!, P[19 + s]!, undefined, false); hand.position.addScaledVector(Y, 0.075); });
      const foot = add(lathe([0, -0.16], [0.03, -0.12], [0.041, 0.1], [0.045, 0.6], [0.034, 1.02], [0, 1.12]), skin);
      updates.push(() => span(foot, P[29 + s]!, P[31 + s]!));
    }
    const trunk = add(lathe([0, -0.16], [0.09, -0.13], [0.142, -0.02], [0.138, 0.12], [0.116, 0.36], [0.138, 0.64], [0.15, 0.82], [0.118, 0.97], [0.056, 1.05], [0, 1.07]), skin);
    const neck = add(new CylinderGeometry(0.043, 0.052, 1, 24).translate(0, 0.5, 0), steel);
    const head = add(lathe([0, -0.118], [0.04, -0.108], [0.066, -0.06], [0.082, 0.01], [0.078, 0.062], [0.05, 0.108], [0, 0.124]), skin);
    trunk.scale.z = 0.7; head.scale.z = 1.12;
    updates.push(() => {
      const sh = mid(11, 12), hip = mid(23, 24), across = new Vector3().subVectors(P[11]!, P[12]!), up = new Vector3().subVectors(P[0]!, sh).normalize();
      span(trunk, hip, sh, across);
      span(neck, sh, sh.clone().addScaledVector(up, 0.15), across);
      span(head, sh.clone().addScaledVector(up, 0.255), sh.clone().addScaledVector(up, 0.4), across, false);
    });

    // ── What Fitzen tracks: the near side, drawn over the body ──
    const main = def.angles.find((a) => a.kind === 'joint' && a.id === def.reps?.driver) ?? def.angles.find((a) => a.kind === 'joint');
    const joint = main?.kind === 'joint' ? JOINTS[main.joint] : undefined;
    const path = joint && joint[1] < 20 && joint[1] !== 11 ? [11, 13, 15] : [11, 23, 25, 27];
    for (let i = 1; i < path.length; i++) limb(path[i - 1]!, path[i]!, new CylinderGeometry(0.0065, 0.0065, 1, 10).translate(0, 0.5, 0), live, 5);
    for (const j of path) { ball(j, 0.021, live, 6); ball(j, 0.009, white, 7); }

    // ── Equipment ──
    const hands = () => mid(19, 20), ground = (m: Mesh, x: number, top: number, w: number, d: number) => { m.scale.set(w, Math.max(top, 0.02), d); m.position.set(x, Math.max(top, 0.02) / 2, 0); };
    const cube = (mat: Material = kit) => add(new BoxGeometry(1, 1, 1), mat);
    const rod = (len: number, r: number, plates: [number, number, number][]) => {
      const g = new Group();
      const part = (geo: BufferGeometry, mat: Material, at = 0) => { const m = new Mesh(own(geo.rotateX(Math.PI / 2)), mat); m.position.z = at; m.castShadow = m.receiveShadow = true; g.add(m); };
      part(new CylinderGeometry(r, r, len, 16), steel);
      for (const [at, radius, thick] of plates) for (const s of [-1, 1]) part(new CylinderGeometry(radius, radius, thick, 48), kit, at * s);
      if (front) g.rotation.y = Math.PI / 2;
      rig.add(g); return g;
    };
    const held = (r: number, colour: string, at: () => Vector3, y = 0) => {
      const m = add(new SphereGeometry(r, 32, 24), own(new MeshStandardMaterial({ color: colour, roughness: 0.55 })));
      updates.push(() => { m.position.copy(at()); m.position.y += y; });
    };
    for (const p of props) switch (p) {
      case 'barbell': case 'barbell-hips': {
        const bar = rod(1.7, 0.013, [[0.66, 0.2, 0.035], [0.71, 0.16, 0.03]]);
        updates.push(() => bar.position.copy(p === 'barbell' ? hands() : mid(23, 24)).setY((p === 'barbell' ? hands() : mid(23, 24)).y + (p === 'barbell' ? 0 : 0.1))); break;
      }
      case 'dumbbell': case 'dumbbells': for (const j of p === 'dumbbell' ? [19] : [19, 20]) { const d = rod(0.24, 0.014, [[0.09, 0.05, 0.06]]); updates.push(() => d.position.copy(p === 'dumbbell' ? hands() : P[j]!)); } break;
      case 'kettlebell': { held(0.095, '#3b3b40', hands, -0.13); const h = add(new TorusGeometry(0.055, 0.014, 12, 28), kit); updates.push(() => h.position.copy(hands()).setY(hands().y - 0.03)); break; }
      case 'medicine-ball': held(0.13, '#7a3a26', hands); break;
      case 'basketball': held(0.12, '#c8622a', () => P[19]!, 0.1); break;
      case 'shot': held(0.06, '#6b6b70', () => P[20]!); break;
      case 'cricket-ball': held(0.036, '#9c2a26', () => P[20]!); break;
      case 'gloves': held(0.075, '#a83232', () => P[19]!); held(0.075, '#a83232', () => P[20]!); break;
      case 'discus': { const m = add(new CylinderGeometry(0.11, 0.11, 0.035, 32), kit); updates.push(() => m.position.copy(P[20]!)); break; }
      case 'javelin': case 'racket': {
        const [e, h] = p === 'javelin' ? [14, 16] : [13, 19], m = add(new CylinderGeometry(0.012, 0.012, 1, 12), steel);
        const ring = p === 'racket' ? add(new TorusGeometry(0.13, 0.009, 12, 40), kit) : null;
        updates.push(() => {
          const v = new Vector3().subVectors(P[h]!, P[e]!).normalize(), a = P[h]!.clone().addScaledVector(v, ring ? 0 : -1), b = P[h]!.clone().addScaledVector(v, ring ? 0.32 : 1);
          span(m, a, b); m.position.lerpVectors(a, b, 0.5); ring?.position.copy(P[h]!).addScaledVector(v, 0.45);
        }); break;
      }
      case 'dowel': { const m = add(new CylinderGeometry(0.013, 0.013, 1, 12).translate(0, 0.5, 0), kit); updates.push(() => { const a = mid(23, 24), b = P[0]!.clone(), n = new Vector3(a.y - b.y, b.x - a.x, 0).normalize().multiplyScalar(0.15); if (n.x > 0) n.negate(); const up = b.clone().sub(a); span(m, a.clone().add(n).addScaledVector(up, -0.15), b.add(n).addScaledVector(up, 0.25)); }); break; }
      case 'mat': { const m = cube(); m.scale.set(2, 0.016, 0.75); m.position.y = 0.006; break; }
      case 'bench': { const m = cube(); updates.push(() => { const a = mid(11, 12), b = mid(23, 24); ground(m, (a.x + b.x) / 2, Math.min(a.y, b.y) - 0.115, Math.abs(a.x - b.x) + 0.45, 0.32); }); break; }
      case 'incline-bench': { const m = cube(), leg = cube(); updates.push(() => { const a = mid(23, 24), b = mid(11, 12); span(m, a, b, undefined, false); m.position.lerpVectors(a, b, 0.5).addScaledVector(Z.y > 0 ? Z.negate() : Z, 0.14); m.scale.set(0.32, a.distanceTo(b) + 0.35, 0.06); ground(leg, m.position.x, m.position.y - 0.05, 0.08, 0.28); }); break; }
      case 'bench-shoulders': { const m = cube(); updates.push(() => ground(m, mid(11, 12).x - 0.12, mid(11, 12).y - 0.11, 0.5, 0.9)); break; }
      case 'bench-rear-foot': { const m = cube(); updates.push(() => { const f = P[32]!.x < P[31]!.x ? P[32]! : P[31]!; ground(m, f.x - 0.1, f.y - 0.05, 0.5, 0.6); }); break; }
      case 'bench-hands': { const m = cube(); updates.push(() => ground(m, hands().x - 0.1, Math.min(P[15]!.y, P[16]!.y) - 0.03, 0.42, 0.9)); break; }
      case 'box': { const m = cube(), x = Math.max(poses[0]![31]!.x, poses[0]![32]!.x) + 0.7; ground(m, x, 0.5, 0.6, 0.7); break; }
      case 'reach-box': { const m = cube(); updates.push(() => ground(m, Math.max(P[31]!.x, P[32]!.x) + 0.22, 0.32, 0.38, 0.5)); break; }
      case 'blocks': for (const j of [31, 32]) { const m = cube(); updates.push(() => { m.scale.set(0.2, 0.09, 0.12); m.position.set(P[j]!.x - 0.1, 0.045, P[j]!.z); }); } break;
      case 'bar': case 'parallel-bars': for (const s of p === 'bar' ? [0] : [-1, 1]) {
        const m = add(new CylinderGeometry(0.018, 0.018, 1.9, 16), steel);
        m.rotation.set(p === 'bar' && !front ? Math.PI / 2 : 0, 0, p === 'bar' && !front ? 0 : Math.PI / 2);
        updates.push(() => { const h = mid(15, 16); m.position.set(h.x, h.y + (p === 'bar' ? 0.02 : -0.03), s ? P[s < 0 ? 16 : 15]!.z : 0); });
      } break;
      case 'wall': case 'wall-front': { const m = cube(glass); m.scale.set(0.05, 2.1, 1.8); updates.push(() => { const h = mid(23, 24), sh = mid(11, 12); m.position.set(p === 'wall' ? Math.min(h.x, sh.x) - 0.15 : Math.max(P[25]!.x, P[26]!.x) + 0.1, 1.05, 0); }); break; }
    }

    // ── Ground: a real shadow, and a dial like the one on Home ──
    const shade = own(new ShadowMaterial({ opacity: 0.4 }));
    const floor = new Mesh(own(new PlaneGeometry(12, 12)), shade); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const pad = document.createElement('canvas'); pad.width = pad.height = 512;
    const g = pad.getContext('2d')!; g.translate(256, 256); g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (let i = 0; i < 120; i++) { g.rotate(Math.PI / 60); g.globalAlpha = i % 10 ? 0.35 : 0.9; g.lineWidth = i % 10 ? 1.4 : 2.4; g.beginPath(); g.moveTo(0, i % 10 ? -238 : -230); g.lineTo(0, -248); g.stroke(); }
    const dialMat = own(new MeshBasicMaterial({ map: own(new CanvasTexture(pad)), transparent: true, depthWrite: false, toneMapped: false }));
    const dial = new Mesh(own(new PlaneGeometry(2.5, 2.5)), dialMat); dial.rotation.x = -Math.PI / 2; dial.position.y = 0.002; rig.add(dial);

    // ── Framing ──
    let top = 0.5, wide = 0.4;
    for (const f of poses) for (const p of f) { top = Math.max(top, p.y); wide = Math.max(wide, Math.abs(p.x)); }
    top += 0.12; wide = Math.max(wide + 0.15, props.includes('barbell') && front ? 0.95 : 0.55);
    const target = new Vector3(0, top * 0.48, 0);
    let yaw = front ? 0.25 : -0.5, spinTo = yaw, down: number | null = null, grabbed = 0, W = 1, H = 1;
    const size = () => {
      W = box.clientWidth || 1; H = box.clientHeight || 1;
      gl.setPixelRatio(Math.min(document.documentElement.dataset.lite === undefined ? 2 : 1.5, window.devicePixelRatio || 1)); gl.setSize(W, H, false);
      camera.aspect = W / H;
      const t = Math.tan((camera.fov * Math.PI) / 360), dist = Math.max((top * 0.5 + 0.18) / t, (wide + 0.12) / (t * camera.aspect)) + 0.5;
      camera.position.set(0, target.y + dist * 0.16, dist); camera.lookAt(target); camera.updateProjectionMatrix();
    };

    // ── Theme: colours ease to the new palette instead of jumping ──
    const now = { body: new Color(), joint: new Color(), prop: new Color(), shadow: 0 };
    const goal = { body: new Color(), joint: new Color(), prop: new Color(), shadow: 0 };
    const theme = () => {
      const l = LOOK[(box.closest('[data-theme]') as HTMLElement | null)?.dataset.theme === 'dark' ? 'dark' : 'light'];
      goal.body.set(l.body); goal.joint.set(l.joint); goal.prop.set(l.prop); goal.shadow = l.shadow;
    };
    const tint = (u: number) => {
      for (const k of ['body', 'joint', 'prop'] as const) now[k].lerp(goal[k], u);
      now.shadow += (goal.shadow - now.shadow) * u;
      skin.color.copy(now.body); steel.color.copy(now.joint); kit.color.copy(now.prop); shade.opacity = now.shadow; dialMat.color.copy(now.joint);
    };

    const pose: Vector3[] = poses[0]!.map(() => new Vector3());
    const a = new Vector3(), b = new Vector3();
    let was: [number, number] = [key, 0];
    const draw = (at: number, sway: number) => {
      was = [at, sway];
      const i = Math.floor(at) % poses.length, f = poses[i]!, h = poses[(i + 1) % poses.length]!, u = at % 1;
      pose.forEach((v, j) => v.lerpVectors(f[j]!, h[j]!, i + 1 < poses.length ? u : 0));
      P = pose; for (const fn of updates) fn();
      yaw += (spinTo - yaw) * 0.14; rig.rotation.y = yaw + sway;
      tint(0.12);
      gl.render(scene, camera);
      if (joint && label.current) {
        const deg = Math.round(a.subVectors(P[joint[0]]!, P[joint[1]]!).angleTo(b.subVectors(P[joint[2]]!, P[joint[1]]!)) * 57.2958);
        a.copy(P[joint[1]]!).applyMatrix4(rig.matrixWorld).project(camera);
        const x = Math.min(W - label.current.offsetWidth - 12, (a.x * 0.5 + 0.5) * W + 26);
        label.current.style.transform = `translate(${x.toFixed(1)}px,${((-a.y * 0.5 + 0.5) * H - 17).toFixed(1)}px)`;
        label.current.lastChild!.textContent = `${deg}°`;
      }
    };

    let raf = 0, visible = true, t0 = 0, last = 0, spent = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!t0) t0 = t;
      const dt = Math.min(100, t - last || 16); last = t; spent += dt;
      if (down === null && t - grabbed > 2600) spinTo += ((front ? 0.25 : -0.5) - spinTo) * 0.02;
      draw((spent / 1000) * FPS, Math.sin(spent / 2600) * 0.22);
    };
    const play = () => {
      cancelAnimationFrame(raf); last = 0;
      if (calm()) { tint(1); yaw = spinTo; draw(key, 0); } else if (visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const press = (e: PointerEvent) => { down = e.clientX; el.setPointerCapture(e.pointerId); };
    const drag = (e: PointerEvent) => { if (down === null) return; spinTo += (e.clientX - down) * 0.011; down = e.clientX; grabbed = performance.now(); if (calm()) play(); };
    const drop = () => { down = null; };
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); ready.current(false); };
    el.addEventListener('pointerdown', press); el.addEventListener('pointermove', drag); el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop); el.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', play);
    const ro = new ResizeObserver(() => { size(); draw(...was); }); ro.observe(box);
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; play(); }); io.observe(box);
    const mo = new MutationObserver(() => { theme(); if (calm()) play(); }); mo.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    size(); theme(); tint(1); draw(key, 0); ready.current(true); play();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); mo.disconnect(); document.removeEventListener('visibilitychange', play);
      el.removeEventListener('webglcontextlost', lost);
      trash.reverse().forEach((x) => x.dispose()); gl.forceContextLoss(); el.remove();
    };
  }, [def.id]);

  const named = def.angles.find((x) => x.kind === 'joint' && x.id === def.reps?.driver) ?? def.angles.find((x) => x.kind === 'joint');
  return <div ref={host} className="a3">
    {named?.kind === 'joint' && JOINTS[named.joint] && <span ref={label} className="a3-angle" aria-hidden><i>{named.label}</i><b /></span>}
  </div>;
}
