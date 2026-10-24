/** 체인에 잇는 기술 종류. */
export type SkillKind = 'nearMiss' | 'overtake' | 'slipstreamPass' | 'drift' | 'slipstream';

/** 화면에 쓰는 기술 이름. */
export const SKILL_LABEL: Record<SkillKind, string> = {
  nearMiss: 'NEAR MISS',
  overtake: 'OVERTAKE',
  slipstreamPass: 'SLIPSTREAM PASS',
  drift: 'DRIFT',
  slipstream: 'SLIPSTREAM',
};

/** 체인에 이은 기술 하나. */
export interface SkillLink {
  kind: SkillKind;
  points: number;
}

/** 체인이 끝난 순간: 여유가 다 지나 확정(banked)됐거나 크게 부딪혀 잃었다(broken). */
export interface ChainEvent {
  kind: 'banked' | 'broken';
  /** 확정됐거나 잃은 총점(배수 적용). */
  points: number;
  multiplier: number;
  links: number;
}

export interface ChainOptions {
  /** 다음 기술을 이을 수 있는 시간(초). */
  window: number;
  maxMultiplier: number;
}

export const SKILL_CHAIN: ChainOptions = { window: 4, maxMultiplier: 5 };

/**
 * 스킬 체인: 니어미스·드리프트·슬립스트림·추월을 여유 시간(4초) 안에 이어 가면 기술 수만큼 배수가 오르고(최대 ×5),
 * 모인 점수 전체에 배수를 곱한다. 여유가 다 지나면 확정, 크게 부딪히면 잃는다.
 * 드리프트처럼 이어지는 기술을 하는 동안(holding)에는 여유가 줄지 않는다.
 * 프레임마다 update → (충돌이면) break 순으로 부르고 lastEvent를 읽는다.
 */
export class SkillChain {
  /** 이번 체인에 모인 기술 점수 합(배수 전). */
  points = 0;
  /** 이어진 기술 수. */
  links = 0;
  /** 지금 이어지는 기술이 있어 여유가 멈춰 있다. */
  holding = false;
  /** 직전 update(또는 break)에서 체인이 끝났으면 그 내용, 아니면 null. */
  lastEvent: ChainEvent | null = null;
  private readonly opts: ChainOptions;
  private left = 0;

  constructor(opts: Partial<ChainOptions> = {}) {
    this.opts = { ...SKILL_CHAIN, ...opts };
  }

  get active(): boolean {
    return this.links > 0;
  }

  get multiplier(): number {
    return Math.min(this.opts.maxMultiplier, Math.max(1, this.links));
  }

  /** 배수를 곱한 지금 총점. */
  get total(): number {
    return this.active ? Math.round(this.points * this.multiplier) : 0;
  }

  /** 다음 기술까지 남은 여유(1 = 가득 → 0 = 곧 확정). 체인이 없으면 0. */
  get grace(): number {
    return this.active ? Math.max(0, this.left / this.opts.window) : 0;
  }

  /** 기술 하나를 잇고 여유를 다시 채운다. */
  add(kind: SkillKind, points: number): SkillLink {
    this.links++;
    this.points += points;
    this.left = this.opts.window;
    return { kind, points };
  }

  update(dt: number, holding: boolean): void {
    this.lastEvent = null;
    this.holding = holding && this.active;
    if (!this.active || this.holding) return;
    this.left -= dt;
    if (this.left > 0) return;
    this.lastEvent = { kind: 'banked', points: this.total, multiplier: this.multiplier, links: this.links };
    this.clear();
  }

  /** 크게 부딪힘: 진행 중인 체인을 잃는다. */
  break(): void {
    if (!this.active) return;
    this.lastEvent = { kind: 'broken', points: this.total, multiplier: this.multiplier, links: this.links };
    this.clear();
  }

  /** 알림 없이 비운다(레이스 다시 시작). */
  reset(): void {
    this.clear();
    this.lastEvent = null;
  }

  private clear(): void {
    this.points = 0;
    this.links = 0;
    this.left = 0;
    this.holding = false;
  }
}

/** 체인 확정 니트로 보너스(탱크 비율): ×1은 0, 배수 하나당 3%(×5 = 12%). */
export function chainNitro(multiplier: number): number {
  return 0.03 * Math.max(0, multiplier - 1);
}
