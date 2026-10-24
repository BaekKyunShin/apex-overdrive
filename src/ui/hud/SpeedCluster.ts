import { clamp, damp } from '../../core/math';
import { AttrSlot, ClassSlot, HiddenSlot, TextSlot, h, n1, svg } from './dom';
import { formatDriftAngle, gearLabel, speedDigits } from './format';
import {
  DIAL_START_DEG,
  DIAL_SWEEP_DEG,
  arcPath,
  dialAngle,
  gMeterDot,
  polarPoint,
  powerFraction,
  powerTicks,
  rpmFraction,
  shiftLightCount,
  tachScale,
  tachTicks,
  type DialTick,
} from './gauge';
import type { HudState } from './types';

// 회전계 SVG(viewBox 0 0 240 240) 치수
const C = 120;
const ARC_R = 104;
const TICK_OUT = 94;
const MAJOR_IN = 86;
const MINOR_IN = 90;
const LABEL_R = 74;
const TIP_IN = 96;
const TIP_OUT = 113;
const DIAL_END_DEG = DIAL_START_DEG + DIAL_SWEEP_DEG;
/** 니트로 아크: 회전계 아래쪽 틈을 왼쪽(228°)에서 오른쪽(132°)으로 채운다. */
const NITRO_FROM_DEG = 228;
const NITRO_TO_DEG = 132;

const LED_COUNT = 10;
/** 리미터 플래그가 프레임마다 깜박여도 경고가 끊기지 않게 붙잡아 두는 시간(초). */
const LIMITER_HOLD = 0.2;
const G_RANGE = 1.5;
const G_R = 44;

let uid = 0;

function tickPath(ticks: readonly DialTick[], inner: number): string {
  let d = '';
  for (const t of ticks) {
    const a = polarPoint(C, C, TICK_OUT, dialAngle(t.fraction));
    const b = polarPoint(C, C, inner, dialAngle(t.fraction));
    d += `M${n1(a.x)} ${n1(a.y)}L${n1(b.x)} ${n1(b.y)}`;
  }
  return d;
}

/** 오른쪽 아래 계기: 위쪽 240° rpm 아크 + 아래쪽 니트로 아크인 원형 계기, 속도·기어·시프트 램프, 옆에 G미터·드리프트 태그. */
export class SpeedCluster {
  private readonly speedLead: TextSlot;
  private readonly speedValue: TextSlot;
  private readonly gearEl: HTMLDivElement;
  private readonly gear: TextSlot;
  private readonly shiftCue: ClassSlot;
  private readonly fill: AttrSlot;
  private readonly tip: AttrSlot;
  private readonly fillPath: SVGPathElement;
  private readonly redzone: SVGPathElement;
  private readonly ticks: { major: SVGPathElement; minor: SVGPathElement; redMajor: SVGPathElement; redMinor: SVGPathElement };
  private readonly labels: SVGGElement;
  private readonly gradRpm: string;
  private readonly gradEv: string;
  private readonly electric: ClassSlot;
  private readonly leds: HTMLElement[] = [];
  private readonly ledsHidden: HiddenSlot;
  private readonly ledsLimiter: ClassSlot;
  private readonly hot: ClassSlot;
  private readonly nitroGroup: SVGGElement;
  private readonly nitroFill: AttrSlot;
  private readonly nitroActive: ClassSlot;
  private readonly nitroEmpty: ClassSlot;
  private readonly drift: ClassSlot;
  private readonly driftAngle: TextSlot;
  private readonly gDot: AttrSlot;
  private readonly gValue: TextSlot;
  private dialKey = '';
  private ledLit = 0;
  private limiterHold = 0;
  private gLat = 0;
  private gLong = 0;
  private lastGear = 0;

  constructor(parent: HTMLElement) {
    const id = ++uid;
    const root = h('div', 'hud-cluster', parent);
    this.electric = new ClassSlot(root, 'is-electric');

    const leds = h('div', 'hud-leds', root);
    for (let i = 0; i < LED_COUNT; i++) this.leds.push(h('i', '', leds));
    this.ledsHidden = new HiddenSlot(leds);
    this.ledsLimiter = new ClassSlot(leds, 'is-limiter');

    const disc = h('div', 'hud-tach hud-glass', root);
    this.hot = new ClassSlot(disc, 'is-hot');
    const s = svg('svg', { class: 'hud-tach__svg', viewBox: '0 0 240 240' }, disc);
    const defs = svg('defs', {}, s);
    this.gradRpm = `hud-rpm-${id}`;
    this.gradEv = `hud-ev-${id}`;
    const nitroGrad = `hud-nitro-${id}`;
    const grad = (gid: string, x1: number, x2: number, stops: [number, string][]): void => {
      const lg = svg('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1, y1: 0, x2, y2: 0 }, defs);
      for (const [o, c] of stops) svg('stop', { offset: o, 'stop-color': c }, lg);
    };
    // 낮은 rpm은 은은한 흰색, 위로 갈수록 밝아지다 레드라인 근처에서 빨강으로
    grad(this.gradRpm, 14, 226, [
      [0, '#a9bbd2'],
      [0.45, '#eef4fc'],
      [0.75, '#ffffff'],
      [0.9, '#ff8792'],
      [1, '#ff2a3c'],
    ]);
    grad(this.gradEv, 14, 226, [
      [0, '#a9bbd2'],
      [0.6, '#e9f1fb'],
      [1, '#ffffff'],
    ]);
    grad(nitroGrad, 46, 194, [
      [0, '#1a8fff'],
      [0.6, '#34e0ff'],
      [1, '#c9f9ff'],
    ]);

    const full = arcPath(C, C, ARC_R, DIAL_START_DEG, DIAL_END_DEG);
    svg('path', { class: 'hud-tach__track', d: full }, s);
    this.redzone = svg('path', { class: 'hud-tach__redzone', d: '' }, s);
    this.fillPath = svg('path', { class: 'hud-tach__fill', d: full, pathLength: 1000, 'stroke-dasharray': '0 1000' }, s);
    this.fill = new AttrSlot(this.fillPath, 'stroke-dasharray');
    this.ticks = {
      minor: svg('path', { class: 'hud-tach__tick', d: '' }, s),
      major: svg('path', { class: 'hud-tach__tick is-major', d: '' }, s),
      redMinor: svg('path', { class: 'hud-tach__tick is-red', d: '' }, s),
      redMajor: svg('path', { class: 'hud-tach__tick is-major is-red', d: '' }, s),
    };
    this.labels = svg('g', { class: 'hud-tach__labels' }, s);
    const tip = svg('g', { class: 'hud-tach__tip', transform: `rotate(${DIAL_START_DEG} ${C} ${C})` }, s);
    svg('line', { x1: C, y1: C - TIP_OUT, x2: C, y2: C - TIP_IN }, tip);
    this.tip = new AttrSlot(tip, 'transform');

    const nitro = svg('g', { class: 'hud-nitro' }, s);
    this.nitroGroup = nitro;
    const nitroArc = arcPath(C, C, ARC_R, NITRO_FROM_DEG, NITRO_TO_DEG);
    svg('path', { class: 'hud-nitro__track', d: nitroArc }, nitro);
    const nitroFill = svg(
      'path',
      { class: 'hud-nitro__fill', d: nitroArc, pathLength: 1000, stroke: `url(#${nitroGrad})`, 'stroke-dasharray': '0 1000' },
      nitro,
    );
    // 10칸으로 나누는 홈
    svg('path', { class: 'hud-nitro__cells', d: nitroArc, pathLength: 100, 'stroke-dasharray': '0.8 9.2', 'stroke-dashoffset': 0.4 }, nitro);
    this.nitroFill = new AttrSlot(nitroFill, 'stroke-dasharray');
    this.nitroActive = new ClassSlot(nitro, 'is-active');
    this.nitroEmpty = new ClassSlot(nitro, 'is-empty');

    const speed = h('div', 'hud-speed hud-num', disc);
    this.speedLead = new TextSlot(h('span', 'hud-speed__lead', speed));
    this.speedValue = new TextSlot(h('span', 'hud-speed__value', speed));
    h('div', 'hud-speed__unit hud-k', disc, 'KM/H');
    const gear = h('div', 'hud-gear hud-num', disc);
    this.gearEl = gear;
    this.gear = new TextSlot(gear);
    this.shiftCue = new ClassSlot(gear, 'is-shift');

    // ── 계기 왼쪽: 드리프트 태그와 G미터(작은 위성 다이얼) ──
    const drift = h('div', 'hud-drift', disc);
    h('span', 'hud-drift__label', drift, 'DRIFT');
    this.driftAngle = new TextSlot(h('span', 'hud-drift__angle hud-num', drift));
    this.drift = new ClassSlot(drift, 'is-on');

    const g = h('div', 'hud-g hud-glass', disc);
    const gs = svg('svg', { class: 'hud-g__svg', viewBox: '-50 -50 100 100' }, g);
    svg('path', { class: 'hud-g__cross', d: `M-${G_R} 0H${G_R}M0 -${G_R}V${G_R}` }, gs);
    svg('circle', { class: 'hud-g__ring is-inner', r: n1(G_R / G_RANGE) }, gs);
    svg('circle', { class: 'hud-g__ring', r: G_R }, gs);
    this.gDot = new AttrSlot(svg('circle', { class: 'hud-g__dot', r: 5.5, transform: 'translate(0 0)' }, gs), 'transform');
    const gv = h('div', 'hud-g__value', g);
    this.gValue = new TextSlot(h('span', 'hud-num', gv));
    h('span', 'hud-k', gv, 'G');
  }

  /** 니트로 아크의 화면 사각형(드리프트 점수가 날아갈 곳). */
  nitroRect(): DOMRect {
    return this.nitroGroup.getBoundingClientRect();
  }

  /** 드리프트 점수가 니트로로 들어온 순간 아크를 번쩍인다. */
  pulseNitro(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.nitroGroup.animate(
      [
        { filter: 'drop-shadow(0 0 0 rgba(52, 224, 255, 0)) brightness(1)' },
        { filter: 'drop-shadow(0 0 10px rgba(52, 224, 255, 1)) brightness(1.9)', offset: 0.18 },
        { filter: 'drop-shadow(0 0 0 rgba(52, 224, 255, 0)) brightness(1)' },
      ],
      { duration: 720, easing: 'ease-out' },
    );
  }

  /** 올려 변속한 순간: 기어 칸이 튀어 오르며 하얗게, rpm 아크가 함께 번쩍인다. */
  private shiftFlash(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.gearEl.animate(
      [
        { transform: 'scale(1.34)', filter: 'brightness(2.3) drop-shadow(0 0 8px rgba(255, 255, 255, 0.9))' },
        { transform: 'scale(1)', filter: 'brightness(1) drop-shadow(0 0 0 rgba(255, 255, 255, 0))' },
      ],
      { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' },
    );
    this.fillPath.animate(
      [{ filter: 'drop-shadow(0 0 9px rgba(255, 255, 255, 1)) brightness(1.7)' }, { filter: 'drop-shadow(0 0 3px rgba(255, 255, 255, 0.3)) brightness(1)' }],
      { duration: 340, easing: 'ease-out' },
    );
  }

  private rebuildDial(s: HudState): void {
    const scale = tachScale(s.idleRpm, s.redlineRpm);
    const ticks = s.electric ? powerTicks() : tachTicks(scale);
    const pick = (major: boolean, red: boolean): DialTick[] => ticks.filter((t) => t.major === major && t.red === red);
    this.ticks.minor.setAttribute('d', tickPath(pick(false, false), MINOR_IN));
    this.ticks.major.setAttribute('d', tickPath(pick(true, false), MAJOR_IN));
    this.ticks.redMinor.setAttribute('d', tickPath(pick(false, true), MINOR_IN));
    this.ticks.redMajor.setAttribute('d', tickPath(pick(true, true), MAJOR_IN));
    this.labels.replaceChildren();
    for (const t of ticks) {
      if (t.label === undefined) continue;
      const p = polarPoint(C, C, LABEL_R, dialAngle(t.fraction));
      const text = svg('text', { class: t.red ? 'hud-tach__label is-red' : 'hud-tach__label', x: n1(p.x), y: n1(p.y) }, this.labels);
      text.textContent = t.label;
    }
    const red = s.electric ? '' : arcPath(C, C, ARC_R, dialAngle(rpmFraction(s.redlineRpm, scale)), DIAL_END_DEG);
    this.redzone.setAttribute('d', red);
    this.fillPath.setAttribute('stroke', `url(#${s.electric ? this.gradEv : this.gradRpm})`);
    this.electric.set(s.electric);
    this.ledsHidden.set(s.electric);
  }

  update(s: HudState, dt: number): void {
    const key = s.electric ? 'ev' : `${s.idleRpm}:${s.redlineRpm}`;
    if (key !== this.dialKey) {
      this.dialKey = key;
      this.rebuildDial(s);
    }

    const digits = speedDigits(s.speedKmh);
    this.speedLead.set(digits.lead);
    this.speedValue.set(digits.value);
    this.gear.set(gearLabel(s.gear, s.electric));
    if (!s.electric && this.lastGear >= 1 && s.gear > this.lastGear) this.shiftFlash();
    this.lastGear = s.gear;

    const f = s.electric ? powerFraction(s.rpm, s.redlineRpm) : rpmFraction(s.rpm, tachScale(s.idleRpm, s.redlineRpm));
    this.fill.set(`${n1(f * 1000)} 1000`);
    this.tip.set(`rotate(${n1(dialAngle(f))} ${C} ${C})`);

    this.limiterHold = s.limiter ? LIMITER_HOLD : Math.max(0, this.limiterHold - dt);
    const limiter = this.limiterHold > 0;
    const lit = s.electric ? 0 : shiftLightCount(s.rpm, s.idleRpm, s.redlineRpm, LED_COUNT);
    if (lit !== this.ledLit) {
      const [lo, hi] = lit > this.ledLit ? [this.ledLit, lit] : [lit, this.ledLit];
      for (let i = lo; i < hi; i++) this.leds[i]!.classList.toggle('is-on', i < lit);
      this.ledLit = lit;
    }
    this.ledsLimiter.set(limiter);
    this.shiftCue.set(lit === LED_COUNT);
    this.hot.set(limiter);

    const n = clamp(s.nitro, 0, 1);
    this.nitroFill.set(`${n1(n * 1000)} 1000`);
    this.nitroActive.set(s.nitroActive);
    this.nitroEmpty.set(n < 0.02);

    // 드리프트 점수 계기가 떠 있으면 각도를 거기서 보여 주므로 이 태그는 접는다.
    const tag = s.drifting && !(s.drift && s.drift.points > 0);
    this.drift.set(tag);
    if (tag) this.driftAngle.set(formatDriftAngle(s.driftAngleDeg));

    // 충돌 순간 같은 튐을 눌러 점이 떨리지 않게 살짝 거른다.
    this.gLat = damp(this.gLat, s.gLat, 12, dt);
    this.gLong = damp(this.gLong, s.gLong, 12, dt);
    const dot = gMeterDot(this.gLat, this.gLong, G_RANGE);
    this.gDot.set(`translate(${n1(dot.x * G_R)} ${n1(dot.y * G_R)})`);
    this.gValue.set(Math.hypot(this.gLat, this.gLong).toFixed(1));
  }
}
