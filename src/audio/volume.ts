/**
 * 설정의 소리 크기(0~1) → 실제 배수. 순수 계산(Web Audio를 모른다).
 * 기준(보통 = 저장 기본값 0.8)이 지금까지 다듬어 온 소리 크기 그대로고, 0은 무음이다.
 */
export const REFERENCE_VOLUME = 0.8;

/** 출력 배수: 귀에 고르게 들리도록 제곱 곡선(작게 0.4 ≈ −12dB, 크게 1 ≈ +4dB). */
export function volumeGain(volume: number): number {
  if (Number.isNaN(volume)) return 1;
  const v = Math.min(1, Math.max(0, volume)) / REFERENCE_VOLUME;
  return v * v;
}

/** 배수를 거는 자리 둘. */
export interface VolumeStages {
  /** 컴프레서·클리퍼 앞(마스터)에 곱하는 배수. 1 이상. */
  drive: number;
  /** 맨 끝(클리퍼 뒤)에 곱하는 배수. 0~1. */
  output: number;
}

/**
 * 줄일 때는 맨 끝에서 줄인다(컴프레서가 다듬은 소리 그대로 작아진다).
 * 키울 때는 컴프레서 앞에서 민다: 맨 끝에서 1배를 넘기면 클리퍼가 막아 둔 상한을 넘어 찢어진다.
 */
export function volumeStages(volume: number): VolumeStages {
  const g = volumeGain(volume);
  return { drive: Math.max(1, g), output: Math.min(1, g) };
}
