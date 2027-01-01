import { ACESFilmicToneMapping, CatmullRomCurve3, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer, type BufferGeometry, type Material } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Shape } from './Object3D';

const steel = () => new MeshPhysicalMaterial({ color: 0xd9dade, metalness: 1, roughness: .2 });
const rubber = () => new MeshPhysicalMaterial({ color: 0x232326, metalness: .25, roughness: .42, clearcoat: .55, clearcoatRoughness: .3 });
const ember = () => new MeshPhysicalMaterial({ color: 0xff5a1f, metalness: .3, roughness: .3, clearcoat: 1, clearcoatRoughness: .15 });

/** Profile spun around an axis: [radius, height] pairs. */
const spun = (points: number[][], material: Material) => new Mesh(new LatheGeometry(points.map(([r, h]) => new Vector2(r, h)), 96), material);

function build(shape: Shape) {
  const g = new Group();
  const add = (geometry: BufferGeometry, material: Material, place?: (m: Mesh) => void) => { const m = new Mesh(geometry, material); place?.(m); g.add(m); };
  if (shape === 'dumbbell') {
    const plate = [[0, -.2], [.86, -.2], [.95, -.15], [1, -.07], [1, .07], [.95, .15], [.86, .2], [.5, .2], [.46, .15], [0, .15]];
    const small = plate.map(([r, h]) => [r! * .76, h! * .9]);
    add(new CylinderGeometry(.15, .15, 3.5, 48), steel());
    add(new CylinderGeometry(.175, .175, 1.15, 48), rubber());
    for (const side of [-1, 1]) {
      const big = spun(plate, rubber()), outer = spun(small, rubber()), ring = new Mesh(new TorusGeometry(.7, .035, 24, 96), ember()), cap = spun([[0, .12], [.2, .12], [.27, .06], [.27, -.12], [0, -.12]], steel());
      big.position.y = side * .92; outer.position.y = side * 1.31; ring.position.y = side * 1.135; ring.rotation.x = Math.PI / 2; cap.position.y = side * 1.62;
      if (side < 0) { big.rotation.x = Math.PI; outer.rotation.x = Math.PI; cap.rotation.x = Math.PI; }
      g.add(big, outer, ring, cap);
    }
    g.rotation.z = 1.05;
  } else if (shape === 'kettlebell') {
    add(new SphereGeometry(1.05, 96, 64), rubber(), (m) => { m.scale.y = .94; m.position.y = -.35; });
    add(new CylinderGeometry(.62, .66, .16, 64), steel(), (m) => { m.position.y = -1.3; });
    add(new TorusGeometry(1.045, .045, 24, 128), ember(), (m) => { m.rotation.x = Math.PI / 2; m.position.y = -.35; });
    const arch = new CatmullRomCurve3([[-.62, .32], [-.74, .85], [-.6, 1.3], [0, 1.45], [.6, 1.3], [.74, .85], [.62, .32]].map(([x, y]) => new Vector3(x, y, 0)));
    add(new TubeGeometry(arch, 96, .165, 32), steel());
  } else {
    const disc = spun([[0, -.09], [1.1, -.09], [1.22, -.03], [1.22, .03], [1.1, .09], [1.02, .09], [.98, .05], [0, .05]], steel());
    disc.rotation.x = Math.PI / 2; g.add(disc);
    add(new TorusGeometry(.72, .05, 24, 96), ember(), (m) => { m.position.z = .06; });
    for (const h of [-.26, 0, .26]) add(new CylinderGeometry(.075, .075, .44 + (h + .26) * .7, 32), ember(), (m) => { m.position.set(h, (h + .26) * .35 - .1, .1); });
    add(new TorusGeometry(.17, .045, 20, 48), steel(), (m) => { m.position.y = 1.36; });
  }
  return g;
}

export function mount(el: HTMLElement, shape: Shape, still: boolean) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene(), camera = new PerspectiveCamera(28, 1, .1, 50), spin = new Group(), item = build(shape);
  const bake = new PMREMGenerator(renderer), room = new RoomEnvironment();
  const env = bake.fromScene(room, .03); scene.environment = env.texture; bake.dispose(); room.dispose();
  const key = new DirectionalLight(0xffffff, 2.4), rim = new DirectionalLight(0xff8a57, 3);
  key.position.set(3, 5, 4); rim.position.set(-5, 1, -3);
  spin.add(item); scene.add(spin, key, rim);
  camera.position.z = 8;
  el.append(renderer.domElement);

  let turn = -.5, tilt = .22, speed = .0035, held = false, visible = true, frame = 0, last = 0;
  const draw = () => { spin.rotation.set(tilt, turn, 0); renderer.render(scene, camera); };
  const loop = (now: number) => {
    const step = Math.min(3, (now - last) / 16.7 || 1); last = now;
    if (!held) { speed += (.0035 - speed) * .03 * step; tilt += (.22 - tilt) * .04 * step; turn += speed * step; }
    draw(); frame = requestAnimationFrame(loop);
  };
  const wake = () => {
    cancelAnimationFrame(frame);
    if (still) draw(); else if (visible && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(loop); }
  };
  const size = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = el;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.position.z = w < h ? 8 * h / w : 8; camera.updateProjectionMatrix(); draw();
  });
  const seen = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; wake(); });
  const down = (e: PointerEvent) => { held = true; el.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { if (!held) return; speed = e.movementX * .008; turn += speed; tilt = Math.max(-.7, Math.min(.9, tilt + e.movementY * .006)); if (still) draw(); };
  const up = () => { held = false; };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  document.addEventListener('visibilitychange', wake);
  size.observe(el); seen.observe(el); el.dataset.ready = '';

  return () => {
    cancelAnimationFrame(frame); size.disconnect(); seen.disconnect(); document.removeEventListener('visibilitychange', wake);
    el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
    scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose(); } });
    env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); delete el.dataset.ready;
  };
}
