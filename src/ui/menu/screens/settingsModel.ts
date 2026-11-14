import { qualitySettings, renderLadder } from '../../../render/core/quality';
import type { QualityChoice } from '../../../save/store';
import { FULL_ASSISTS, NO_ASSISTS, type Assists } from '../../../sim/vehicle/types';
import type { Choice } from '../../kit/parts';
import { VOLUME_CHOICES } from '../model';

/**
 * 설정 화면의 순수 뷰모델: 고른 값이 실제로 무엇을 바꾸는지 — 품질 표·보조 장치 구성에서 읽어 글자로 만든다.
 * DOM을 모른다.
 */

type AssistLevel = 0 | 1 | 2;
type AssistKey = 'abs' | 'traction' | 'stability' | 'drift';

/**
 * 주행 보조 단계가 켜는 장치. 게임(`src/app/Game.ts`의 ASSIST_LEVELS)과 같아야 한다:
 * 0 전체 · 1 드리프트만(ABS + 드리프트 보조) · 2 끔. 자동 변속은 어느 단계에서나 켜져 있다.
 */
export const ASSIST_SETS: Readonly<Record<AssistLevel, Assists>> = {
  0: FULL_ASSISTS,
  1: { ...NO_ASSISTS, abs: true, drift: true },
  2: NO_ASSISTS,
};

/** 장치마다 무엇을 돕는지(`src/sim/vehicle/vehicle.ts`의 보조 코드 그대로). */
const ASSIST_SYSTEMS: readonly { key: AssistKey; name: string; what: string }[] = [
  { key: 'abs', name: 'ABS', what: '급제동해도 바퀴가 잠기지 않아 조향이 듣습니다' },
  { key: 'traction', name: '구동력 제어', what: '가속할 때 바퀴가 헛돌지 않게 힘을 줄입니다' },
  { key: 'stability', name: '자세 제어', what: '차가 돌기 시작하면 출력을 줄이고 자세를 바로잡습니다' },
  { key: 'drift', name: '드리프트 보조', what: '핸드브레이크나 브레이크 탭으로 걸고, 각을 잡아 줍니다' },
];

const ASSIST_SUMMARY: Readonly<Record<AssistLevel, string>> = {
  0: '제동·가속·코너에서 차가 미끄러지지 않게 모두 잡아 줍니다. 드리프트는 핸드브레이크나 브레이크 탭으로 겁니다.',
  1: '구동력 제어와 자세 제어를 끕니다. 가속 페달을 깊게 밟으면 뒤가 미끄러질 수 있고, 드리프트 각은 계속 잡아 줍니다.',
  2: '보조 없이 달립니다. 급제동하면 바퀴가 잠겨 조향이 듣지 않고, 미끄러진 차는 직접 잡아야 합니다.',
};

export interface AssistSystem {
  key: AssistKey;
  name: string;
  /** 무엇을 돕는지 한 줄. */
  what: string;
  on: boolean;
}

export interface AssistDetail {
  summary: string;
  /** 네 장치(늘 같은 순서)와 이 단계에서 켜지는지. */
  systems: AssistSystem[];
}

export function assistDetail(level: AssistLevel): AssistDetail {
  const set = ASSIST_SETS[level];
  return { summary: ASSIST_SUMMARY[level], systems: ASSIST_SYSTEMS.map((s) => ({ ...s, on: set[s.key] })) };
}

const QUALITY_LEAD: Readonly<Record<QualityChoice, string>> = {
  low: '가장 가볍습니다. 그림자와 장식을 줄이고 주변 그림자(AO)를 끕니다.',
  medium: '화질과 속도의 균형입니다.',
  high: '가장 선명합니다.',
};

/** 설명 칸 표의 한 줄: 이름 · 그것이 무엇인지 · 이 단계의 값. */
export interface DetailLine {
  name: string;
  what: string;
  value: string;
}

export interface QualityDetail {
  summary: string;
  /** 해상도 · 계단 제거 · 그림자 · 장식 밀도 — 품질 표(`src/render/core/quality.ts`)의 실제 값. */
  lines: DetailLine[];
  /** 이 화면에서 자동 조절이 도는 단계인가. */
  auto: boolean;
}

/** 소수 끝의 0을 뗀 배율("1.5", "1.25", "1"). */
function ratio(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/**
 * 그래픽 품질 단계의 실제 수치. devicePixelRatio = 이 화면의 배율(해상도 상한과 자동 조절 여부가 여기에 달렸다).
 */
export function qualityDetail(level: QualityChoice, devicePixelRatio: number): QualityDetail {
  const q = qualitySettings(level);
  const ladder = renderLadder(q, devicePixelRatio);
  const auto = ladder.length > 1;
  const top = ladder[0]!.pixelRatio;
  const bottom = ladder[ladder.length - 1]!.pixelRatio;
  // 자동 조절이 실제로 낮추는 것: 해상도 단계가 있으면 해상도, MSAA 단계뿐이면(화면 배율 1) 계단 제거.
  const follow = !auto
    ? '해상도는 자동으로 바뀌지 않습니다.'
    : `프레임이 떨어지면 ${top > bottom ? '해상도' : '계단 제거'}를 자동으로 낮춰 60 fps를 지킵니다.`;
  return {
    summary: `${QUALITY_LEAD[level]} ${follow}`,
    lines: [
      { name: '해상도', what: '화면 픽셀 하나를 몇 배로 그리는지', value: top > bottom ? `최대 ${ratio(top)}×` : `${ratio(top)}×` },
      { name: '계단 제거', what: '물체 가장자리의 계단 현상을 줄입니다', value: q.msaa > 0 ? `MSAA ${q.msaa}×` : '끔' },
      { name: '그림자', what: '그림자 지도 크기. 클수록 가장자리가 또렷합니다', value: String(q.shadowMapSize) },
      { name: '장식 밀도', what: '건물·가로수·소품을 얼마나 촘촘히 세우는지', value: `${Math.round(q.sceneryDensity * 100)}%` },
    ],
    auto,
  };
}

/** 그래픽 품질은 게임을 켤 때 한 번 읽는다(`src/app/App.ts` launchFor). */
export const QUALITY_NOTE = '바꾼 품질은 게임을 다시 열면 적용됩니다.';

export interface VolumeStep {
  name: string;
  /** 0~1. */
  level: number;
  /** "80%". */
  value: string;
  /** 지금 고른 단계인가. */
  on: boolean;
}

export interface VolumeDetail {
  summary: string;
  /** 0~100. */
  percent: number;
  /** 고를 수 있는 단계마다 한 줄. */
  steps: VolumeStep[];
}

const toPercent = (volume: number): number => Math.round(Math.min(1, Math.max(0, volume)) * 100);

export function volumeDetail(volume: number, choices: readonly Choice<number>[] = VOLUME_CHOICES): VolumeDetail {
  const percent = toPercent(volume);
  return {
    summary: percent === 0 ? '엔진·타이어·효과음을 모두 끕니다.' : '엔진·타이어·효과음을 합친 전체 크기입니다.',
    percent,
    steps: choices.map((c) => ({ name: c.label, level: c.value, value: `${toPercent(c.value)}%`, on: c.value === volume })),
  };
}
