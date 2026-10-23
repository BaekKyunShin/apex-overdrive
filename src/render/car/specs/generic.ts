import type { CarSpec } from '../../../sim/vehicle/types';
import type { BodySpec, Stamp, WingType } from '../bodySpec';

/**
 * 히어로 카가 아닌 차의 기본 차체(M4에서 차종별로 다듬는다).
 * 엔진 배치별 비율(긴 후드의 FR GT, 캡포워드 MR 슈퍼카, 전기 GT)로 치수에 맞춰 만든다.
 */
interface Style {
  frontOverhang: number;
  /** 앞축에서 카울까지(휠베이스 비율, 뒤쪽 +). */
  cowl: number;
  /** 앞유리·지붕·뒷유리 평면 길이(m). */
  windshield: number;
  roof: number;
  rearGlass: number;
  /** 높이(전고 비율): 후드 앞·카울·덱 앞·덱 뒤. */
  hoodFront: number;
  hoodCowl: number;
  deck: number;
  tail: number;
  wing: WingType;
  noseRadius: number;
}

const STYLES: Record<'FR' | 'MR' | 'EV', Style> = {
  FR: { frontOverhang: 0.92, cowl: 0.4, windshield: 0.62, roof: 0.62, rearGlass: 0.62, hoodFront: 0.56, hoodCowl: 0.7, deck: 0.74, tail: 0.68, wing: 'none', noseRadius: 0.45 },
  MR: { frontOverhang: 1.05, cowl: 0.06, windshield: 0.82, roof: 0.42, rearGlass: 0.3, hoodFront: 0.5, hoodCowl: 0.68, deck: 0.8, tail: 0.76, wing: 'pedestal', noseRadius: 0.36 },
  EV: { frontOverhang: 0.95, cowl: 0.2, windshield: 0.7, roof: 0.75, rearGlass: 0.65, hoodFront: 0.55, hoodCowl: 0.66, deck: 0.72, tail: 0.68, wing: 'none', noseRadius: 0.4 },
};

const PAINT: Record<string, { paint: number; metallic: number; carbonRoof?: boolean; caliper: number; rim: number }> = {
  'mazda-rx7': { paint: 0xb5121b, metallic: 0.2, caliper: 0xc8c8c8, rim: 0xbfc3c8 },
  'ford-mustang-gt500': { paint: 0x1d3f8f, metallic: 0.7, caliper: 0xc81e1e, rim: 0x222326 },
  'bmw-m4-csl': { paint: 0xc9ccd0, metallic: 0.5, carbonRoof: true, caliper: 0xd4202a, rim: 0x2b2c30 },
  'porsche-taycan-turbo-gt': { paint: 0x5e6670, metallic: 0.8, caliper: 0xf2c100, rim: 0x2b2c30 },
  'nissan-gtr-nismo': { paint: 0xf1f1f1, metallic: 0.05, carbonRoof: true, caliper: 0xd51a22, rim: 0x2a2b2e },
  'audi-r8-v10': { paint: 0x2f6b3a, metallic: 0.7, caliper: 0xd4202a, rim: 0x2b2c30 },
  'mercedes-amg-gt-black-series': { paint: 0xff7a12, metallic: 0.4, carbonRoof: true, caliper: 0xd4202a, rim: 0x1d1e21 },
  'ferrari-812-competizione': { paint: 0xc40a10, metallic: 0.3, caliper: 0xf2c100, rim: 0x2b2c30 },
  'mclaren-720s': { paint: 0xff6d0a, metallic: 0.5, caliper: 0x1d1e21, rim: 0x1d1e21 },
  'lamborghini-aventador-svj': { paint: 0x7ccf2c, metallic: 0.6, carbonRoof: true, caliper: 0xf2c100, rim: 0x1d1e21 },
  'bugatti-chiron-super-sport': { paint: 0x0c2c66, metallic: 0.8, caliper: 0xb8bcc2, rim: 0x9ea3aa },
};

export function genericBodySpec(car: CarSpec): BodySpec {
  const d = car.dims;
  const style = STYLES[car.engine.electric ? 'EV' : car.layout === 'MR' ? 'MR' : 'FR'];
  const H = d.height;
  const L = d.length;
  const af = d.wheelbase * (1 - car.weightFront);
  const zF = af + style.frontOverhang;
  const zR = zF - L;
  const T = (z: number) => Math.min(1, Math.max(0, (z - zR) / L));
  const ar = -d.wheelbase * car.weightFront;
  const cowl = af - d.wheelbase * style.cowl;
  const roofF = cowl - style.windshield;
  const roofR = roofF - style.roof;
  const glassB = roofR - style.rearGlass;
  const belt = H * 0.7;
  // 펜더 꼭대기는 바퀴 아치보다 높아야 한다(낮은 후드의 MR 차).
  const archTop = d.wheelRadius * 2 + 0.045;
  const fenderF = Math.max(H * (style.hoodFront + 0.08), archTop + 0.07);
  const hoodEdgeF = Math.max(H * (style.hoodFront + 0.05), archTop + 0.01);
  const roofEdge = H - 0.06;
  const tc = T(cowl);
  const tf = T(roofF);
  const tr = T(roofR);
  const tg = T(glassB);
  const mid = (a: number, b: number) => (a + b) / 2;
  const p = PAINT[car.id] ?? { paint: 0xcccccc, metallic: 0.5, caliper: 0xd4202a, rim: 0x2b2c30 };
  const midEngine = car.layout === 'MR';
  const stamps: Stamp[] = [
    { kind: 'headlight', axis: 'front', center: [d.width * 0.36, H * style.hoodFront - 0.02], half: [0.16, 0.045], radius: 0.03, depth: [zF - 0.6, zF + 0.1], facing: 0.15, style: 0 },
    { kind: 'opening', axis: 'front', center: [0, 0.3], half: [0.42, 0.09], radius: 0.05, depth: [zF - 0.5, zF + 0.1] },
    { kind: 'opening', axis: 'front', center: [d.width * 0.36, 0.27], half: [0.14, 0.07], radius: 0.04, depth: [zF - 0.5, zF + 0.1] },
    { kind: 'taillight', axis: 'rear', center: [d.width * 0.36, H * style.tail - 0.04], half: [0.17, 0.03], radius: 0.02, depth: [-zR - 0.6, -zR + 0.1], facing: 0.1, style: 2 },
    { kind: 'trim', axis: 'rear', center: [0, 0.27], half: [d.width * 0.42, 0.11], radius: 0.05, depth: [-zR - 0.4, -zR + 0.1], facing: 0.05 },
    { kind: 'seam', axis: 'side', center: [mid(cowl + 0.05, roofR + 0.1), 0.6], half: [Math.abs(cowl - roofR) / 2 + 0.05, 0.36], radius: 0.06, depth: [0.6, 1.1] },
  ];
  if (midEngine) stamps.push({ kind: 'opening', axis: 'side', center: [ar + 0.62, 0.62], half: [0.2, 0.11], radius: 0.06, rotate: -12, depth: [0.6, 1.1] });
  return {
    frontOverhang: style.frontOverhang,
    profiles: {
      top: [
        [0, H * style.tail - 0.06],
        [0.02, H * style.tail],
        [T(ar), H * style.deck],
        [tg, H * (style.deck + 0.03)],
        [tr, H - 0.01],
        [mid(tr, tf), H],
        [tf, H - 0.02],
        [tc, H * style.hoodCowl],
        [T(af), H * (style.hoodFront + 0.06)],
        [0.97, H * style.hoodFront],
        [1, H * style.hoodFront - 0.12],
      ],
      roofEdge: [
        [0, H * style.tail - 0.07],
        [0.02, H * style.tail - 0.01],
        [T(ar), H * style.deck - 0.02],
        [tg, H * style.deck],
        [tr, roofEdge - 0.03],
        [mid(tr, tf), roofEdge],
        [tf, roofEdge - 0.04],
        [tc, H * style.hoodCowl - 0.005],
        [T(af), hoodEdgeF],
        [0.97, H * style.hoodFront - 0.01],
        [1, H * style.hoodFront - 0.12],
      ],
      belt: [
        [0, H * style.tail - 0.08],
        [0.03, H * style.tail],
        [T(ar), Math.max(belt, H * style.deck - 0.02)],
        [tr, belt + 0.01],
        [tc, Math.min(belt - 0.02, H * style.hoodCowl - 0.004)],
        [T(af), fenderF],
        [0.97, H * style.hoodFront],
        [1, H * style.hoodFront - 0.1],
      ],
      mid: [
        [0, 0.55],
        [T(ar), 0.62],
        [0.5, 0.56],
        [T(af), 0.6],
        [1, 0.42],
      ],
      bottom: [
        [0, 0.3],
        [0.06, 0.2],
        [0.15, 0.16],
        [0.9, 0.15],
        [1, 0.16],
      ],
      wBody: [
        [0, 0.88],
        [0.06, 0.97],
        [T(ar), 1],
        [0.5, 0.95],
        [T(af), 0.98],
        [0.95, 0.94],
        [1, 0.86],
      ],
      wBelt: [
        [0, 0.8],
        [T(ar), 0.86],
        [tr, 0.8],
        [tc, 0.78],
        [T(af), 0.8],
        [1, 0.7],
      ],
      wRoof: [
        [0, 0.7],
        [tg, 0.66],
        [tr, 0.6],
        [mid(tr, tf), 0.62],
        [tf, 0.62],
        [tc, 0.74],
        [Math.min(0.98, tc + 0.05), 0.68],
        [1, 0.62],
      ],
      wLow: [
        [0, 0.88],
        [0.5, 0.92],
        [1, 0.88],
      ],
    },
    nose: { radius: style.noseRadius, power: midEngine ? 3 : 2.4 },
    tail: { radius: 0.3, power: 3.2 },
    glass: { cowl: tc, roofFront: tf, roofRear: tr, quarter: midEngine ? tr - 0.03 : tg + 0.02, rearGlassBottom: tg, pillar: 0.07 },
    archGap: 0.045,
    archFlare: 0.025,
    stamps,
    parts: {
      wing: car.carClass === 'S' && style.wing !== 'none' ? style.wing : 'none',
      wingHeight: H * style.deck + 0.22,
      wingT: 0.04,
      wingSpan: 0.82,
      wingChord: 0.28,
      exhausts: car.engine.electric ? [] : [{ x: d.width * 0.3, y: 0.3, r: 0.045 }],
      mirrors: { t: Math.min(0.98, tc - 0.02), style: 'door' },
      splitter: car.carClass !== 'B',
      diffuserFins: 4,
      sideSkirt: 0.03,
    },
    wheel: {
      spokes: midEngine ? 10 : 5,
      spokeHub: midEngine ? 0.016 : 0.03,
      spokeRim: midEngine ? 0.01 : 0.02,
      split: !midEngine,
      concave: 0.03,
      rimColor: p.rim,
      lipColor: p.rim,
      caliperColor: p.caliper,
      tireFront: 0.255 + (car.carClass === 'S' ? 0.02 : 0),
      tireRear: 0.3 + (car.carClass === 'S' ? 0.03 : 0),
      rimRadius: d.wheelRadius - 0.09,
    },
    livery: { paint: p.paint, metallic: p.metallic, carbonRoof: p.carbonRoof },
    letters: { text: car.brand.toUpperCase(), y: H * style.tail - 0.12, width: 0.42, height: 0.035, tracking: 0.35 },
  };
}
