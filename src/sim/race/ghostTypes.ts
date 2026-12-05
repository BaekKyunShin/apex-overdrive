import type { SteerMode } from '../vehicle/types';

/** 움직임은 틱 몇 개마다 하나(4 = 30Hz). */
export const MOTION_EVERY = 4;

/** 반투명한 차 재생용 한 순간의 자세(물리 상태에서 바로 읽는다). */
export interface MotionFrame {
  x: number;
  y: number;
  z: number;
  /** 진행 방향(rad, −π~π로 접는다). */
  yaw: number;
  /** 노면 법선 x·z(y는 1 − x² − z²로 되살린다). */
  nx: number;
  nz: number;
  bodyPitch: number;
  bodyRoll: number;
  /** 앞바퀴 조향각(rad). */
  steer: number;
  /** 전방 속도(m/s). 바퀴 회전에 쓴다. */
  speed: number;
  brake: boolean;
  reverse: boolean;
}

/** 조작이 바뀐 틱 하나. 그 틱부터 다음 변화까지 같은 조작이다. */
export interface InputChange {
  tick: number;
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  steerMode: SteerMode;
}

/** 한 판의 조작 기록: 같은 차·트랙·조건에서 이것만으로 같은 주행이 다시 나온다(같은 엔진). */
export interface InputLog {
  changes: InputChange[];
  /** 트랙 복귀를 한 틱 번호(그 틱 시작에 했다). */
  recovers: number[];
  /** 돈 틱 수. */
  ticks: number;
}
