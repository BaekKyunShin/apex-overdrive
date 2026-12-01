import { TRACKS } from '../src/data/tracks';
import { BUILDING_STYLE, planCity } from '../src/render/track/scenery/cityPlan';
import { buildTrack } from '../src/sim/track/track';

// 트랙 설계 확인용: 평면도(곡률 색), 고도 그래프, 기본 수치. 도시형 배경이 있는 트랙은 바다·건물·관중석·피트도 그린다.
// URL: ?track=coast&seed=7&density=1&pad=300(평면도 여백 m)
const id = new URLSearchParams(location.search).get('track') ?? 'proving';
const def = TRACKS.find((t) => t.id === id) ?? TRACKS[0]!;
const track = buildTrack(def.layout);

const canvas = document.querySelector<HTMLCanvasElement>('#plan')!;
const W = (canvas.width = window.innerWidth * devicePixelRatio);
const H = (canvas.height = window.innerHeight * devicePixelRatio);
canvas.style.width = `${window.innerWidth}px`;
canvas.style.height = `${window.innerHeight}px`;
const g = canvas.getContext('2d')!;

let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
for (let i = 0; i < track.count; i++) {
  minX = Math.min(minX, track.px[i]!); maxX = Math.max(maxX, track.px[i]!);
  minZ = Math.min(minZ, track.pz[i]!); maxZ = Math.max(maxZ, track.pz[i]!);
  minY = Math.min(minY, track.py[i]!); maxY = Math.max(maxY, track.py[i]!);
}
const params = new URLSearchParams(location.search);
const pad = Number(params.get('pad') ?? (def.scenery ? 300 : 0));
minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
const planH = H * 0.78;
const scale = Math.min((W * 0.9) / (maxX - minX), (planH * 0.9) / (maxZ - minZ));
// 화면 위쪽 = +Z, 오른쪽 = -X (위에서 내려다본 모습과 같은 손잡이)
const sx = (x: number): number => W / 2 - (x - (minX + maxX) / 2) * scale;
const sz = (z: number): number => planH / 2 - (z - (minZ + maxZ) / 2) * scale;

g.fillStyle = '#0b0e14';
g.fillRect(0, 0, W, H);
if (def.scenery) {
  g.save();
  g.beginPath();
  g.rect(0, 0, W, planH);
  g.clip();
  const plan = planCity(track, def, Number(params.get('seed') ?? 7), Number(params.get('density') ?? 1));
  // 바다(해안선 남쪽)
  g.fillStyle = '#10324a';
  g.beginPath();
  g.moveTo(sx(plan.seaEdge[0]![0]), sz(minZ - 5000));
  for (const [x, z] of plan.seaEdge) g.lineTo(sx(x), sz(z));
  g.lineTo(sx(plan.seaEdge[plan.seaEdge.length - 1]![0]), sz(minZ - 5000));
  g.closePath();
  g.fill();
  // 건물(양식별 색, 높을수록 밝게)
  const hue: Record<number, number> = { [BUILDING_STYLE.glass]: 200, [BUILDING_STYLE.office]: 40, [BUILDING_STYLE.residential]: 15, [BUILDING_STYLE.warehouse]: 280, [BUILDING_STYLE.pit]: 0 };
  const rect = (b: { x: number; z: number; yaw: number; w: number; d: number }) => {
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), lx = Math.cos(b.yaw), lz = -Math.sin(b.yaw);
    g.beginPath();
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).forEach(([u, v], k) => {
      const x = b.x + lx * u * (b.w / 2) + fx * v * (b.d / 2);
      const z = b.z + lz * u * (b.w / 2) + fz * v * (b.d / 2);
      if (k === 0) g.moveTo(sx(x), sz(z));
      else g.lineTo(sx(x), sz(z));
    });
    g.closePath();
    g.fill();
  };
  for (const b of plan.buildings) {
    g.fillStyle = `hsl(${hue[b.style] ?? 0} ${b.style === BUILDING_STYLE.pit ? 0 : 35}% ${22 + Math.min(45, b.h * 0.35)}%)`;
    rect(b);
  }
  if (plan.pit) {
    g.fillStyle = '#e8e8e8';
    rect(plan.pit);
  }
  // 관중석 띠
  g.strokeStyle = '#ff2a3c';
  g.lineWidth = 6;
  for (const st of plan.grandstands) {
    g.beginPath();
    for (let i = st.index0; i !== st.index1; i = (i + 1) % track.count) {
      const wall = st.side > 0 ? track.wallLeft[i]! : track.wallRight[i]!;
      const off = st.side * (wall + 13);
      const x = track.px[i]! + track.lx[i]! * off;
      const z = track.pz[i]! + track.lz[i]! * off;
      if (i === st.index0) g.moveTo(sx(x), sz(z));
      else g.lineTo(sx(x), sz(z));
    }
    g.stroke();
  }
  g.fillStyle = '#5fd35f';
  for (const t of plan.trees) g.fillRect(sx(t.x) - 1.5, sz(t.z) - 1.5, 3, 3);
  g.restore();
}
for (let i = 0; i < track.count; i++) {
  const j = (i + 1) % track.count;
  const k = track.curvature[i]!;
  const hue = k > 0 ? 200 : 20;
  const light = 30 + Math.min(50, Math.abs(k) * 4000);
  g.strokeStyle = `hsl(${hue} 90% ${light}%)`;
  g.lineWidth = Math.max(2, track.halfWidth[i]! * 2 * scale);
  g.beginPath();
  g.moveTo(sx(track.px[i]!), sz(track.pz[i]!));
  g.lineTo(sx(track.px[j]!), sz(track.pz[j]!));
  g.stroke();
}
// 출발선과 진행 방향
const s0 = Math.round(def.startS / track.spacing) % track.count;
g.fillStyle = '#fff';
g.beginPath();
g.arc(sx(track.px[s0]!), sz(track.pz[s0]!), 8, 0, Math.PI * 2);
g.fill();
for (let m = 0; m < track.length; m += 500) {
  const i = Math.round(m / track.spacing) % track.count;
  g.fillStyle = '#ffd23f';
  g.font = `${12 * devicePixelRatio}px monospace`;
  g.fillText(`${m}`, sx(track.px[i]!) + 10, sz(track.pz[i]!));
}
// 고도 그래프
const top = planH + 10;
const gh = H - planH - 20;
g.strokeStyle = '#34e0ff';
g.lineWidth = 2;
g.beginPath();
for (let i = 0; i < track.count; i++) {
  const x = 20 + (i / track.count) * (W - 40);
  const y = top + gh - ((track.py[i]! - minY) / Math.max(1, maxY - minY)) * gh;
  if (i === 0) g.moveTo(x, y);
  else g.lineTo(x, y);
}
g.stroke();

let minR = Infinity;
let minAt = 0;
for (let i = 0; i < track.count; i++) {
  const r = 1 / Math.max(1e-6, Math.abs(track.curvature[i]!));
  if (r < minR) {
    minR = r;
    minAt = i;
  }
}
g.strokeStyle = '#ff2a3c';
g.lineWidth = 3;
g.beginPath();
g.arc(sx(track.px[minAt]!), sz(track.pz[minAt]!), 18, 0, Math.PI * 2);
g.stroke();
document.querySelector('#info')!.textContent =
  `${def.name.en}  length ${(track.length / 1000).toFixed(2)} km\n` +
  `elevation ${minY.toFixed(1)}..${maxY.toFixed(1)} m   tightest radius ${minR.toFixed(1)} m at ${Math.round(minAt * track.spacing)} m (red ring)\n` +
  `blue = left turn, orange = right turn (brighter = tighter)`;
