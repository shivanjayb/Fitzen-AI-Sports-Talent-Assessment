import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { puppetProps, simulateExercise, type ExerciseDef, type Prop } from '@fitzen/engines';
import { photoOf } from './photos';
import { calm, useNearViewport } from './motion';

/**
 * The exercise demonstrator: the engine's synthetic athlete (the same one the demo mode measures),
 * drawn as a shaded, dressed human instead of a stick figure. One full rep / hold / attempt loops.
 */

type P = { x: number; y: number };
type Pose = P[];
const FPS = 30, ASPECT = 16 / 9;

interface Clip { frames: Pose[]; world: Pose3[]; key: number; box: { x0: number; x1: number; y0: number; floor: number }; props: Prop[]; front: boolean; backRack: boolean }
type Pose3 = ReadonlyArray<{ x: number; y: number; z: number }>;
const clips = new Map<string, Clip>();

/** One seamless cycle of the puppet's routine (frame counts mirror puppet.ts' schedule). */
export function clipOf(def: ExerciseDef): Clip {
  const hit = clips.get(def.id);
  if (hit) return hit;
  const all = simulateExercise(def, { reps: def.mode === 'reps' ? 2 : 1, seed: 1, fps: FPS, aspect: ASPECT })
    .map((f) => ({ image: f.landmarks.map((p) => ({ x: p.x * ASPECT, y: p.y })), world: f.world as Pose3 }));
  const mv = (s: number) => Math.max(1, Math.round(s * FPS)), hd = (s: number) => Math.ceil(s * FPS - 1e-9);
  // ponytail: slices assume puppet.ts' timings; if those change the loop seam may jump slightly.
  let cycle = all;
  if (def.mode === 'reps') { const s = hd(1.2), rs = 2.4; cycle = all.slice(s, s + mv(rs * 0.55) + hd(0.15) + mv(rs * 0.4) + hd(0.35)); }
  else if (def.mode === 'hold') { const s = hd(1.2) + mv(1.2); cycle = [...all.slice(hd(0.5), s + 75), ...all.slice(all.length - mv(1) - hd(0.8))]; }
  else cycle = all.slice(hd(0.6));
  const frames = cycle.map((f) => f.image);
  const f0 = frames[0]!, throwing = def.event?.trigger === 'wristPeak';
  let key = 0, best = -1;
  frames.forEach((f, i) => {
    // Throws: the release (fastest hand); everything else: the pose furthest from the start.
    let d = 0;
    if (throwing) { const g = frames[Math.max(0, i - 1)]!; for (const j of [15, 16]) d = Math.max(d, (f[j]!.x - g[j]!.x) ** 2 + (f[j]!.y - g[j]!.y) ** 2); }
    else for (const j of [15, 16, 23, 25, 27]) d += (f[j]!.x - f0[j]!.x) ** 2 + (f[j]!.y - f0[j]!.y) ** 2;
    if (d > best) { best = d; key = i; }
  });
  const used = [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, floor = -Infinity;
  for (const f of frames) for (const j of used) { const p = f[j]!; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); floor = Math.max(floor, p.y); }
  const c = { frames, world: cycle.map((f) => f.world), key, box: { x0, x1, y0, floor }, props: puppetProps(def), backRack: def.id === 'back-squat', front: def.camera === 'front' };
  clips.set(def.id, c);
  return c;
}

// ── Drawing ──────────────────────────────────────────────────────────────
type RGB = [number, number, number];
const SKIN: RGB = [176, 116, 82], HAIR: RGB = [28, 20, 16], TOP: RGB = [242, 242, 244], SHORTS: RGB = [40, 40, 46], SHOE: RGB = [37, 43, 53];
const rgb = ([r, g, b]: RGB, k = 1) => `rgb(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0})`;
const LIGHT = { x: -0.55, y: -0.83 };

/** Sphere shaded from the top left (head, hands). */
function ball(ctx: CanvasRenderingContext2D, c: P, r: number, col: RGB, dim: number) {
  const g = ctx.createRadialGradient(c.x + LIGHT.x * r * 0.45, c.y + LIGHT.y * r * 0.45, r * 0.1, c.x, c.y, r);
  g.addColorStop(0, rgb(col, dim * 1.25)); g.addColorStop(0.6, rgb(col, dim)); g.addColorStop(1, rgb(col, dim * 0.66));
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fillStyle = g; ctx.fill();
}

const lerpP = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function drawPose(ctx: CanvasRenderingContext2D, w: number, h: number, pose: Pose, clip: Clip) {
  const { x0, x1, y0, floor } = clip.box;
  const s = (clip.props.includes('javelin') ? .72 : 1) * Math.min((w * 0.74) / Math.max(x1 - x0, 1e-3), (h * 0.74) / Math.max(floor - y0, 1e-3));
  const ox = w / 2 - ((x0 + x1) / 2) * s, oy = h * 0.88 - floor * s;
  body(ctx, (i) => ({ x: pose[i]!.x * s + ox, y: pose[i]!.y * s + oy }), floor * s + oy, clip.front, clip.props, clip.backRack);
}

/** Draws the athlete in place over a demo session (landmarks in normalised image coordinates). */
export function drawAthlete(ctx: CanvasRenderingContext2D, lm: ReadonlyArray<{ x: number; y: number }>, ground: number, def?: ExerciseDef) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  body(ctx, (i) => ({ x: lm[i]!.x * W, y: lm[i]!.y * H }), ground * H, def?.camera === 'front', def ? puppetProps(def) : [], def?.id === 'back-squat');
}

// ── Equipment ─────────────────────────────────────────────────────────────
const IRON: RGB = [58, 62, 72], PAD: RGB = [44, 48, 58], WOOD: RGB = [156, 116, 76], STEEL: RGB = [196, 200, 208];
const BACK: Prop[] = ['bench', 'incline-bench', 'bench-shoulders', 'bench-rear-foot', 'bench-hands', 'box', 'bar', 'parallel-bars', 'wall', 'wall-front', 'mat', 'blocks', 'reach-box'];

function equipment(ctx: CanvasRenderingContext2D, T: (i: number) => P, U: number, fy: number, props: Prop[], front: boolean, layer: 'back' | 'hands', backRack=false) {
  const box = (x: number, y: number, w: number, h: number, c: RGB, r = U * 0.012) => {
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, rgb(c, 1.25)); g.addColorStop(1, rgb(c, 0.8));
    ctx.beginPath(); ctx.roundRect(x, y, w, Math.max(1, h), r); ctx.fillStyle = g; ctx.fill();
  };
  const line = (a: P, b: P, w: number, c: RGB) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.strokeStyle = rgb(c); ctx.stroke(); };
  const sh = lerpP(T(11), T(12), 0.5), hip = lerpP(T(23), T(24), 0.5), hands = lerpP(T(19), T(20), 0.5);
  const lo = (...ys: number[]) => Math.max(...ys);
  for (const p of props) {
    if ((layer === 'back') !== BACK.includes(p)) continue;
    switch (p) {
      case 'bench': { const top = lo(sh.y, hip.y) + U * 0.06, x = Math.min(sh.x, hip.x) - U * 0.08, w = Math.abs(sh.x - hip.x) + U * 0.2; box(x + U * 0.05, top, U * 0.04, fy - top, IRON); box(x + w - U * 0.09, top, U * 0.04, fy - top, IRON); box(x, top, w, U * 0.05, PAD); break; }
      case 'incline-bench': { const n = { x: -(hip.y - sh.y), y: hip.x - sh.x }, k = (U * 0.075) / (Math.hypot(n.x, n.y) || 1), off = (q: P) => ({ x: q.x + n.x * k * Math.sign(n.y || 1), y: q.y + n.y * k * Math.sign(n.y || 1) });
        const a = off(sh), b = off(hip); line(lerpP(a, b, 0.45), { x: lerpP(a, b, 0.45).x, y: fy }, U * 0.035, IRON); line({ x: b.x, y: b.y }, { x: b.x, y: fy }, U * 0.035, IRON); line(a, b, U * 0.06, PAD); break; }
      case 'bench-shoulders': { const top = sh.y + U * 0.06; box(sh.x - U * 0.22, top, U * 0.3, fy - top, PAD); break; }
      case 'bench-rear-foot': { const f = T(32).x < T(31).x ? T(32) : T(31), top = f.y + U * 0.015; box(f.x - U * 0.2, top, U * 0.3, fy - top, PAD); break; }
      case 'bench-hands': { const top = Math.min(T(15).y, T(16).y) + U * 0.02; box(hands.x - U * 0.24, top, U * 0.34, fy - top, PAD); break; }
      case 'box': { const x = Math.max(T(31).x, T(32).x) + U * 0.22; box(x, fy - U * 0.28, U * 0.36, U * 0.28, WOOD); break; }
      case 'bar': { const y = Math.min(T(15).y, T(16).y) - U * 0.01, a = Math.min(T(15).x, T(16).x) - U * 0.3, b = Math.max(T(15).x, T(16).x) + U * 0.3; line({ x: a, y: 0 }, { x: a, y }, U * 0.03, IRON); line({ x: b, y: 0 }, { x: b, y }, U * 0.03, IRON); line({ x: a, y }, { x: b, y }, U * 0.022, STEEL); break; }
      case 'parallel-bars': { const y = Math.max(T(15).y, T(16).y) + U * 0.01, a = hands.x - U * 0.4, b = hands.x + U * 0.4; line({ x: a + U * 0.05, y }, { x: a + U * 0.05, y: fy }, U * 0.03, IRON); line({ x: b - U * 0.05, y }, { x: b - U * 0.05, y: fy }, U * 0.03, IRON); line({ x: a, y }, { x: b, y }, U * 0.026, STEEL); break; }
      case 'wall': { const x = Math.min(sh.x, hip.x) - U * 0.075; box(x - U * 0.12, 0, U * 0.12, fy, [120, 124, 136], 0); break; }
      case 'wall-front': { const x = Math.max(T(25).x, T(26).x) + U * 0.05; box(x, 0, U * 0.12, fy, [120, 124, 136], 0); break; }
      case 'mat': { const xs = [11, 12, 23, 24, 27, 28, 31, 32, 0].map((i) => T(i).x); box(Math.min(...xs) - U * 0.1, fy - U * 0.012, Math.max(...xs) - Math.min(...xs) + U * 0.2, U * 0.02, [70, 92, 160], U * 0.01); break; }
      case 'blocks': for (const i of [31, 32]) box(T(i).x - U * 0.1, fy - U * 0.05, U * 0.12, U * 0.05, IRON); break;
      case 'reach-box': { const x = Math.max(T(31).x, T(32).x); box(x, fy - U * 0.17, U * 0.2, U * 0.17, WOOD); break; }
      case 'barbell': case 'barbell-hips':
        if (front) { const y = hands.y, a = Math.min(T(15).x, T(16).x) - U * 0.25, b = Math.max(T(15).x, T(16).x) + U * 0.25; line({ x: a, y }, { x: b, y }, U * 0.02, STEEL); box(a - U * 0.03, y - U * 0.12, U * 0.05, U * 0.24, IRON); box(b - U * 0.02, y - U * 0.12, U * 0.05, U * 0.24, IRON); }
        else {
          // Slight perspective offset keeps the grip and face visible.
          const grip = p === 'barbell-hips' ? hip : hands;
          const plate = {x:grip.x + (backRack ? -1 : 1)*U*.11,y:grip.y};
          line(grip,plate,U*.016,STEEL);
          for (const [radius,color] of [[.073,SHORTS],[.064,IRON],[.052,SHORTS],[.019,STEEL],[.009,IRON]] as const) {
            ctx.beginPath();ctx.arc(plate.x,plate.y,U*radius,0,Math.PI*2);ctx.fillStyle=rgb(color);ctx.fill();
          }
        }
        break;
      case 'dumbbell': case 'dumbbells': for (const i of p === 'dumbbell' ? [19] : [20, 19]) ball(ctx, T(i), U * 0.045, IRON, i === 20 && !front ? 0.62 : 1); break;
      case 'kettlebell': { const h = T(19); ball(ctx, { x: h.x, y: h.y + U * 0.06 }, U * 0.055, IRON, 1); break; }
      case 'medicine-ball': ball(ctx, { x: hands.x + U * 0.04, y: hands.y }, U * 0.075, [150, 60, 40], 1); break;
      case 'basketball': { const h = T(19); ball(ctx, { x: h.x + U * 0.02, y: h.y - U * 0.06 }, U * 0.065, [224, 110, 32], 1); break; }
      case 'shot': ball(ctx, T(20), U * 0.04, IRON, 1.1); break;
      case 'cricket-ball': ball(ctx, T(20), U * 0.022, [180, 30, 30], 1.1); break;
      case 'discus': { const h = T(20); ctx.beginPath(); ctx.ellipse(h.x, h.y, U * 0.06, U * 0.02, 0, 0, 7); ctx.fillStyle = rgb(IRON, 1.2); ctx.fill(); break; }
      case 'javelin': { const e = T(14), h = T(16), d = Math.hypot(h.x - e.x, h.y - e.y) || 1, v = { x: (h.x - e.x) / d, y: (h.y - e.y) / d };
        line({ x: h.x - v.x * U * 0.7, y: h.y - v.y * U * 0.7 }, { x: h.x + v.x * U * 0.7, y: h.y + v.y * U * 0.7 }, U * 0.012, STEEL); break; }
      case 'racket': { const e = T(13), h = T(19), d = Math.hypot(h.x - e.x, h.y - e.y) || 1, v = { x: (h.x - e.x) / d, y: (h.y - e.y) / d }, c = { x: h.x + v.x * U * 0.28, y: h.y + v.y * U * 0.28 };
        line(h, { x: h.x + v.x * U * 0.17, y: h.y + v.y * U * 0.17 }, U * 0.014, IRON); ctx.beginPath(); ctx.ellipse(c.x, c.y, U * 0.11, U * 0.075, Math.atan2(v.y, v.x), 0, 7); ctx.lineWidth = U * 0.012; ctx.strokeStyle = rgb(IRON); ctx.stroke(); break; }
      case 'gloves': for (const i of [20, 19]) ball(ctx, T(i), U * 0.045, [190, 30, 40], i === 20 && !front ? 0.62 : 1); break;
      case 'dowel': { const nose = T(0), u = { x: nose.x - hip.x, y: nose.y - hip.y }, d = Math.hypot(u.x, u.y) || 1, b = { x: (u.y / d) * U * 0.09, y: (-u.x / d) * U * 0.09 };
        line({ x: hip.x + b.x - u.x * 0.15, y: hip.y + b.y - u.y * 0.15 }, { x: nose.x + b.x + u.x * 0.25, y: nose.y + b.y + u.y * 0.25 }, U * 0.018, WOOD); break; }
    }
  }
}

function body(ctx: CanvasRenderingContext2D, T: (i: number) => P, fy: number, front = false, props: Prop[] = [], backRack=false) {
  const sh = lerpP(T(11), T(12), 0.5), hip = lerpP(T(23), T(24), 0.5), nose = T(0);
  const L = Math.hypot(nose.x - sh.x, nose.y - sh.y) || 1, U = L / 0.11; // puppet's head offset is 0.11 body units
  if (!Number.isFinite(U) || U < .001) return;
  const ux = (nose.x - sh.x) / L, uy = (nose.y - sh.y) / L;

  // Floor shadow, shrinking as the athlete leaves the ground.
  const feet = lerpP(T(27), T(28), 0.5), lift = Math.max(0, fy - Math.max(T(31).y, T(32).y, T(29).y));
  const sw = U * 0.42 * Math.max(0.35, 1 - lift / (U * 0.6));
  const sg = ctx.createRadialGradient(feet.x, fy, 0, feet.x, fy, sw);
  sg.addColorStop(0, 'rgba(0,0,0,0.42)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.translate(feet.x, fy); ctx.scale(1, 0.16); ctx.translate(-feet.x, -fy);
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(feet.x, fy, sw, 0, 7); ctx.fill(); ctx.restore();

  equipment(ctx, T, U, fy, props, front, 'back');

  const far = front ? .95 : .68;
  // Draw in segment-local coordinates so contours rotate with each joint.
  function segment(a:P,b:P,draw:(length:number)=>void) {
    ctx.save();
    ctx.translate(a.x,a.y);
    ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x));
    ctx.scale(U,U);
    draw(Math.hypot(b.x-a.x,b.y-a.y)/U);
    ctx.restore();
  }
  function contour(a:P,b:P,widths:number[],color:RGB,light:number,cap=true) {
    segment(a,b,d=>{
      const radius=Math.max(...widths);
      const g=ctx.createLinearGradient(0,-radius,0,radius);
      g.addColorStop(0,rgb(color,light*.69));g.addColorStop(.6,rgb(color,light*1.08));g.addColorStop(1,rgb(color,light*.87));
      ctx.fillStyle=g;
      const end=widths.length-1;
      ctx.beginPath();ctx.moveTo(0,-widths[0]!);
      for(let i=1;i<=end;i++){
        const x=(i-.5)*d/end;
        ctx.bezierCurveTo(x,-widths[i-1]!,x,-widths[i]!,i*d/end,-widths[i]!);
      }
      if(cap)ctx.arc(d,0,widths[end]!,-Math.PI/2,Math.PI/2);
      else ctx.lineTo(d,widths[end]!);
      for(let i=end;i>0;i--){
        const x=(i-.5)*d/end;
        ctx.bezierCurveTo(x,widths[i]!,x,widths[i-1]!, (i-1)*d/end,widths[i-1]!);
      }
      ctx.arc(0,0,widths[0]!,Math.PI/2,Math.PI*1.5);ctx.fill();
    });
  }
  const arm=(o:number,dim:number)=>{
    const S=T(11+o),E=T(13+o),W=T(15+o),H=T(19+o);
    contour(S,E,[.033,.038,.032,.03,.022],SKIN,dim);
    contour(E,W,[.022,.026,.023,.017,.014],SKIN,dim);
    const palm = W.y > fy-U*.04 && E.y < W.y
      ? {x:W.x+U*.057,y:W.y+.009*U} : H;
    contour(W,palm,[.014,.019,.016,.01],SKIN,dim);
    contour(S,lerpP(S,E,.34),[.041,.043,.038],TOP,dim,false);
    contour(lerpP(W,E,.15),lerpP(W,E,.04),[.017,.016],SHORTS,dim,false);
  };
  function leg(o:number,dim:number){
    const H=T(23+o), K=T(25+o), A=T(27+o), heel=T(29+o),toe=T(31+o);
    contour(H,K,[.055,.06,.052,.044,.032],SKIN,dim);
    contour(K,A,[.031,.033,.036,.031,.024,.018,.017],SKIN,dim);
    contour(H,lerpP(H,K,.56),[.061,.064,.062,.056],SHORTS,dim,false);
    contour(lerpP(A,K,.24),A,[.025,.021,.02],TOP,dim,false);
    contour(A,lerpP(heel,toe,.32),[.023,.024],SHOE,dim);
    const tip=front?{x:A.x+(o===0?1:-1)*U*.05,y:heel.y+U*.02}:toe;
    segment(heel,tip,d=>{
      const side=tip.x>=heel.x?1:-1;
      ctx.scale(d,side);
      ctx.beginPath();ctx.moveTo(-.1,.013);ctx.lineTo(-.08,-.027);
      ctx.quadraticCurveTo(.1,-.042,.42,-.035);ctx.lineTo(.78,-.014);
      ctx.quadraticCurveTo(1.18,-.012,1.08,.011);ctx.closePath();ctx.fillStyle=rgb(SHOE,dim);ctx.fill();
      ctx.fillStyle=rgb(TOP,dim);ctx.fillRect(-.10,.006,1.18,.009);
      ctx.fillStyle=rgb([255,99,35],dim);ctx.fillRect(.11,-.021,.24,.009);
    });
  }
  const hc={x:sh.x+ux*U*.122,y:sh.y+uy*U*.122};
  arm(1,far);leg(1,far);
  if(front)leg(0,1);
  contour(sh,hc,[.034,.028,.03],SKIN,.88);
  const w=front?1.49:1;
  contour(sh,hip,[.069,.078,.071,.059,.057,.068].map(v=>v*w),TOP,1);
  contour(hip,lerpP(hip,sh,.18),[.069*w,.063*w],SHORTS,1,false);
  if(!front)leg(0,1);
  // Face, jaw and hair follow the neck even in inverted poses.
  ctx.save();ctx.translate(hc.x,hc.y);ctx.rotate(Math.atan2(ux,-uy));ctx.scale(U,U);
  const dot=(x:number,y:number,rx:number,ry:number,color:RGB)=>{
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=rgb(color);ctx.fill();
  };
  dot(0,-.005,.053,.06,SKIN);
  dot(front?0:.013,.021,.041,.047,SKIN);
  if(!front){
    ctx.fillStyle=rgb(SKIN);ctx.beginPath();ctx.moveTo(.045,-.012);ctx.lineTo(.064,.018);ctx.lineTo(.043,.021);ctx.fill();
    dot(.04,.002,.004,.003,HAIR);
    dot(.042,.035,.009,.002,[121,69,52]);
  }else for(const sign of [-1,1])dot(sign*.022,.005,.005,.003,HAIR);
  dot(-.006,-.041,.057,.034,HAIR);
  dot(front?-.046:-.032,-.012,front?.012:.029,.042,HAIR);
  if(front)dot(.046,-.012,.012,.039,HAIR);
  dot(front?-.049:-.01,.008,.011,.015,SKIN);
  ctx.restore();
  arm(0,1);
  equipment(ctx,T,U,fy,props,front,'hands',backRack);
}

function paint(canvas: HTMLCanvasElement, pose: Pose, clip: Clip) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawPose(ctx, canvas.width, canvas.height, pose, clip);
}

// ── Static artwork (cards) ───────────────────────────────────────────────
const arts = new Map<string, string>();
/** Data URL of the exercise's most characteristic pose, rendered once per exercise and frame. */
export function figureArt(def: ExerciseDef, frame: 'key' | 'start' | 'mid' = 'key', w = 480, h = 360): string {
  const id = `${def.id}:${frame}:${w}x${h}`;
  let url = arts.get(id);
  if (url) return url;
  const clip = clipOf(def), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const i = frame === 'start' ? 0 : frame === 'mid' ? Math.round(clip.key / 2) : clip.key;
  paint(c, clip.frames[i]!, clip);
  url = c.toDataURL('image/png');
  arts.set(id, url);
  return url;
}

/** Card artwork: one pose as a lazily rendered image. */
export function FigureArt({ def, frame = 'key', w, h }: { def: ExerciseDef; frame?: 'key' | 'start' | 'mid'; w?: number; h?: number }) {
  const [ref, near] = useNearViewport<HTMLDivElement>();
  return <div ref={ref} className="figure">{near && <img src={figureArt(def, frame, w, h)} alt="" draggable={false} />}</div>;
}

/**
 * Exercise artwork: a real photo of a person doing it (start and end positions crossfade when `play`, or on hover
 * in cards), else (or when the photo can't load offline) the drawn demonstrator (animated when `play`).
 */
export function ExerciseArt({ def, frame = 'key', play = false, w, h }: { def: ExerciseDef; frame?: 'key' | 'start' | 'mid'; play?: boolean; w?: number; h?: number }) {
  const p = photoOf(def.id);
  const [failed, setFailed] = useState(false); // offline and not cached yet: the drawn demonstrator needs no network
  if (!p || failed) return play ? <Figure def={def} /> : <FigureArt def={def} frame={frame} w={w} h={h} />;
  const frames = frame === 'start' ? p.frames.slice(0, 1) : p.frames;
  return (
    <div className={`photo${frames.length > 1 ? ' two' : ''}${play ? ' cycle' : ''}${p.tall ? ' tall' : ''}`}>
      {frames.map((src) => <img key={src} src={src} alt="" draggable={false} loading={play ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />)}
    </div>
  );
}

/** Square thumbnail for lists. */
export const Thumb = ({ def, size = 50 }: { def: ExerciseDef; size?: number }) => (
  <div className="ex-glyph art" data-cat={def.category} style={{ width: size, height: size }} aria-hidden><ExerciseArt def={def} w={240} h={240} /></div>
);

/** Live demonstrator: loops one rep, pauses off-screen and under Reduce Motion. */
export default function Figure({ def, playing = true }: { def: ExerciseDef; playing?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const clip = clipOf(def);
    let visible = true, raf = 0, t0 = performance.now();
    const size = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.max(1, Math.round(r.width * dpr)); el.height = Math.max(1, Math.round(r.height * dpr));
    };
    const draw = (i: number) => paint(el, clip.frames[i]!, clip);
    const still = () => draw(clip.key);
    const tick = (now: number) => {
      draw(Math.max(0, Math.floor(((now - t0) / 1000) * FPS)) % clip.frames.length); // rAF time can precede t0
      raf = requestAnimationFrame(tick);
    };
    const run = () => { cancelAnimationFrame(raf); if (playing && visible && !calm() && !document.hidden) { t0 = performance.now(); raf = requestAnimationFrame(tick); } else still(); };
    size(); run();
    const ro = new ResizeObserver(() => { size(); run(); });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; run(); });
    io.observe(el);
    document.addEventListener('visibilitychange', run);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', run); };
  }, [def.id, playing]);
  // The wrapper takes the layout box; a canvas sized by insets alone would grow with its own pixel buffer.
  return <div className="figure-live"><canvas ref={canvas} role="img" aria-label={`Animated demonstration of ${def.name}`} /></div>;
}

const Athlete3D = lazy(() => import('./Athlete3D'));
/** Very weak or data-saving devices keep the photo; everything else gets the 3D athlete once it is on screen. */
const can3D = () => {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return !n.connection?.saveData && (n.deviceMemory ?? 8) > 2 && (n.hardwareConcurrency ?? 8) > 2;
};

/** The 3D athlete, or the photo demonstration (or `children`) where 3D can't run. */
export function Athlete({ def, children }: { def: ExerciseDef; children?: ReactNode }) {
  const [ref, near] = useNearViewport<HTMLDivElement>('400px');
  const [idle, setIdle] = useState(false); // after the page itself has settled
  const [ok, setOk] = useState<boolean>();
  useEffect(() => {
    if (!near || !can3D()) return;
    const id = window.setTimeout(() => setIdle(true), 250);
    return () => clearTimeout(id);
  }, [near]);
  return <div ref={ref} className="athlete" data-ready={ok || undefined}>
    {(!can3D() || ok === false) && (children ?? <ExerciseArt def={def} play />)}
    {idle && ok !== false && <Lost onLost={() => setOk(false)}><Suspense fallback={null}><Athlete3D def={def} onReady={setOk} /></Suspense></Lost>}
  </div>;
}
/** Offline before the 3D code was cached: keep the photo. */
class Lost extends Component<{ children: ReactNode; onLost: () => void }, { lost: boolean }> {
  override state = { lost: false };
  static getDerivedStateFromError() { return { lost: true }; }
  override componentDidCatch() { this.props.onLost(); }
  override render() { return this.state.lost ? null : this.props.children; }
}
