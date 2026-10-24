import { N8AOPostPass } from 'n8ao';
import { BloomEffect, EffectComposer, EffectPass, RenderPass } from 'postprocessing';
import { HalfFloatType, NoToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type Camera, type PerspectiveCamera, type Scene } from 'three';
import { FinishEffect, type ToneMode } from './finishEffect';
import type { MotionBlur } from './motionBlur';
import type { QualitySettings } from './quality';
import { SpeedEffect } from './speedEffect';

export interface PipelineOptions {
  /** 낮은 품질이나 비교 테스트에서 속도 효과를 아예 빼고 만든다. */
  speedEffect?: boolean;
  /** 카메라 모션 블러(깊이 버퍼 필요). 기본: 품질 낮음이 아니면 켠다. */
  motionBlur?: boolean;
  toneMode?: ToneMode;
  /** 픽셀 읽기(테스트·스크린샷)용. */
  preserveDrawingBuffer?: boolean;
}

/**
 * 렌더러 + 후처리 합성기. 효과 목록은 만들 때 고정하고 세기만 바꾼다(셰이더 재컴파일 방지).
 * 순서: 장면(HDR, MSAA) → AO → [속도 블러(+카메라 모션 블러) → 블룸 → 마무리(톤매핑·색 보정)] 한 패스.
 * 전체 화면 패스를 하나 더 두면 MSAA 버퍼 쓰기·해상이 늘어 비싸므로 모션 블러도 효과 패스 안에서 모은다.
 */
export class RenderPipeline {
  readonly renderer: WebGLRenderer;
  readonly composer: EffectComposer;
  readonly speed?: SpeedEffect;
  readonly bloom: BloomEffect;
  readonly finish: FinishEffect;
  /** 앰비언트 오클루전(품질 낮음에서는 없음). */
  readonly ao?: N8AOPostPass;
  /** 카메라 모션 블러(품질 낮음에서는 없음). 세기 0이면 화면이 바뀌지 않는다. */
  readonly motionBlur?: MotionBlur;
  private readonly renderPass: RenderPass;
  private quality: QualitySettings;

  constructor(canvas: HTMLCanvasElement, scene: Scene, camera: Camera, quality: QualitySettings, opts: PipelineOptions = {}) {
    this.quality = quality;
    const renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
    });
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    // 합성기가 한 프레임에 여러 번 그리므로 통계는 프레임 단위로 직접 초기화한다.
    renderer.info.autoReset = false;
    this.renderer = renderer;

    this.composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: quality.msaa });
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.2, luminanceSmoothing: 0.35, intensity: 0.5, radius: 0.72, levels: quality.bloomLevels });
    this.finish = new FinishEffect(opts.toneMode ?? 'aces');
    const effects = [this.bloom, this.finish];
    // 모션 블러는 깊이 버퍼가 필요하다(블룸·톤매핑 전 선형 HDR에서 번져야 밝은 불빛이 자연스럽게 끌린다).
    const perspective = (camera as PerspectiveCamera).isPerspectiveCamera === true;
    const motionBlur = (opts.motionBlur ?? quality.level !== 'low') && perspective;
    if (opts.speedEffect !== false) {
      this.speed = new SpeedEffect(motionBlur ? (camera as PerspectiveCamera) : undefined);
      this.motionBlur = this.speed.motion;
      effects.unshift(this.speed as never);
    }
    this.composer.addPass(this.renderPass);
    if (quality.ao) {
      // 물체가 맞닿는 곳(벽 밑, 차 밑, 건물 사이)의 은은한 그늘. 톤매핑 전 선형 값에 곱한다.
      const ao = new N8AOPostPass(scene, camera, 1, 1);
      ao.configuration.aoRadius = 1.8;
      ao.configuration.distanceFalloff = 1;
      ao.configuration.intensity = 2.4;
      ao.configuration.gammaCorrection = false;
      ao.configuration.halfRes = quality.level !== 'high';
      ao.setQualityMode(quality.level === 'high' ? 'Medium' : 'Low');
      this.composer.addPass(ao);
      this.ao = ao;
    }
    this.composer.addPass(new EffectPass(camera, ...effects));
  }

  setSize(width: number, height: number): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio));
    this.composer.setSize(width, height, false);
  }

  setQuality(q: QualitySettings): void {
    this.quality = q;
    this.composer.multisampling = q.msaa;
  }

  render(dt: number): void {
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
    this.renderer.dispose();
  }
}
