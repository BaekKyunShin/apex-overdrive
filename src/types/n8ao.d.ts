// n8ao(앰비언트 오클루전 후처리)는 타입 선언을 싣지 않아 쓰는 부분만 선언한다.
declare module 'n8ao' {
  import type { Camera, Color, Scene } from 'three';
  import type { Pass } from 'postprocessing';

  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    /** setSize로 받은 크기(픽셀). */
    readonly width: number;
    readonly height: number;
    /** 장면에 투명 재질이 있으면 transparencyAware를 저절로 켤지(기본 켬). */
    autoDetectTransparency: boolean;
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      color: Color;
      halfRes: boolean;
      gammaCorrection: boolean;
      screenSpaceRadius: boolean;
      aoSamples: number;
      denoiseSamples: number;
      denoiseRadius: number;
      /** 투명 물체를 따로 두 번 더 그려 그 위에는 AO를 덜 입힌다. */
      transparencyAware: boolean;
    };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
  }
}
