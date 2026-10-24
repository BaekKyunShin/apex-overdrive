import {
  ClampToEdgeWrapping,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Camera,
  type Material,
  type Mesh,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { SKY_META, type Conditions, type Rgb, type SkyKey } from '../../data/conditions';
import { DEG } from '../../core/math';
import { GLOBAL_UNIFORMS } from '../core/materialPatch';
import type { RenderPipeline } from '../core/pipeline';
import type { QualitySettings } from '../core/quality';
import { Sky } from './sky';

const tmp = new Vector3();
const tmpColor = new Color();
/** 반사맵을 굽는 위치(차·카메라 눈높이). 원점(y=0)에서 구우면 바닥 원판이 눈높이와 겹쳐 안 찍힌다. */
const BAKE_EYE = new Vector3(0, 2, 0);
/** 밤 창문 불빛 평균색(반사맵 속 먼 건물). */
const WINDOW_GLOW = new Color(1, 0.82, 0.6);
/** 밤 가로등 아래 노면 빛 색. */
const LAMP_GLOW = new Color(1, 0.8, 0.58);
const lightSpace = new Matrix4();
const lightSpaceInv = new Matrix4();

function rgb(c: Rgb, out = new Color()): Color {
  return out.setRGB(c[0], c[1], c[2]);
}

/** 태양 고도·방위(도) → 하늘 쪽을 가리키는 단위 벡터. */
export function sunDirection(elevationDeg: number, azimuthDeg: number, out = new Vector3()): Vector3 {
  const e = elevationDeg * DEG;
  const a = azimuthDeg * DEG;
  return out.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
}

export interface ApplyOptions {
  /** 반사맵에 같이 구울 주변 실루엣(도시 건물 고리 등). 원점 기준. */
  bakeProps?: Object3D;
}

/**
 * 하늘·태양(달)·하늘빛·안개·반사맵을 한곳에서 관리한다.
 * 광원 수는 고정(태양 1 + 반구광 1)이고 조건이 바뀌면 값만 바꾼다.
 */
export class Environment {
  readonly sky = new Sky();
  readonly sun = new DirectionalLight(0xffffff, 3);
  readonly hemi = new HemisphereLight(0xffffff, 0x444444, 0.5);
  readonly fog = new FogExp2(0xffffff, 0.001);
  readonly sunDir = new Vector3(0, 1, 0);
  conditions?: Conditions;
  private readonly scene: Scene;
  private readonly renderer: WebGLRenderer;
  private envTarget?: WebGLRenderTarget;
  private shadowHalf = 85;
  private lightningTimer = 3;
  private readonly photoSkies = new Map<SkyKey, Promise<Texture | null>>();
  private readonly loadedSkies = new Map<SkyKey, Texture>();
  private bakeProps?: Object3D;
  private flashLevel = 0;
  private flashDecay = 0;
  /** 반사맵 굽기용 주변 재질: 도시 평균 반사율(외벽·바닥)로 햇빛·하늘빛을 받아 그늘을 채울 되튐 빛이 된다. */
  private readonly bakeFacade = new MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  private readonly bakeGround = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  private pipeline?: RenderPipeline;

  constructor(scene: Scene, renderer: WebGLRenderer, quality: QualitySettings) {
    this.scene = scene;
    this.renderer = renderer;
    scene.add(this.sky.mesh, this.sun, this.sun.target, this.hemi);
    scene.fog = this.fog;
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    s.radius = quality.shadowRadius;
    s.bias = -0.0003;
    s.normalBias = 0.035;
    const cam = s.camera;
    cam.near = 1;
    cam.far = 700;
    this.setShadowExtent(this.shadowHalf);
  }

  setShadowExtent(half: number): void {
    this.shadowHalf = half;
    const cam = this.sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.updateProjectionMatrix();
  }

  /** 현재 번개 밝기(0~1). */
  get flash(): number {
    return this.flashLevel;
  }

  apply(c: Conditions, pipeline?: RenderPipeline, opts: ApplyOptions = {}): void {
    this.conditions = c;
    sunDirection(c.sunElevationDeg, c.sunAzimuthDeg, this.sunDir);
    const night = c.time === 'night';

    rgb(c.sunColor, this.sun.color);
    this.sun.intensity = c.sunIntensity;
    rgb(c.hemiSky, this.hemi.color);
    rgb(c.hemiGround, this.hemi.groundColor);
    this.hemi.intensity = c.hemiIntensity;
    rgb(c.fogColor, this.fog.color);
    this.fog.density = c.fogDensity;
    const sunFog = new Color(c.sunColor[0], c.sunColor[1], c.sunColor[2]).lerp(rgb(c.fogColor), night ? 0.85 : 0.45 + c.overcast * 0.5);
    GLOBAL_UNIFORMS.uFogSunColor.value.copy(sunFog).multiplyScalar(night ? 1 : 1.15);
    GLOBAL_UNIFORMS.uWetness.value = c.wetness;
    GLOBAL_UNIFORMS.uSnow.value = c.snowCover;
    GLOBAL_UNIFORMS.uWindowLights.value = c.windowLights;
    GLOBAL_UNIFORMS.uStreetLights.value = c.streetLights;

    const clear = 1 - c.cloudCover;
    const horizon = rgb(c.skyHorizon);
    const fog = rgb(c.fogColor);
    // 지평선 가까운 하늘을 안개색에 맞춰 먼 건물과 하늘 사이에 띠가 생기지 않게 한다.
    horizon.lerp(fog, 0.55);
    const zenith = rgb(c.skyZenith);
    const lit = rgb(c.sunColor).multiplyScalar(night ? 0.08 : 0.55 + 0.6 * clear).add(tmpColor.copy(horizon).multiplyScalar(0.6));
    const shade = zenith.clone().lerp(horizon, 0.5).multiplyScalar(night ? 0.6 : 0.62);
    this.sky.set({
      zenith,
      horizon,
      ground: horizon.clone().multiplyScalar(0.45),
      sunDir: this.sunDir,
      sunColor: rgb(c.sunColor),
      sunDisk: night ? 0 : (c.time === 'sunset' ? 30 : 60) * clear,
      sunGlow: night ? 0.2 : (c.sunIntensity / 3.3) * (c.time === 'sunset' ? 1.6 : 0.8),
      haze: night ? 0 : c.time === 'sunset' ? 0.75 * clear + 0.1 : 0.12,
      moon: night,
      cloudCover: c.cloudCover,
      cloudLit: lit,
      cloudShade: shade,
      stars: c.stars * clear,
    });

    if (pipeline) {
      this.pipeline = pipeline;
      pipeline.setExposure(c.exposure, c.autoExposure);
      pipeline.setGrade(c);
      pipeline.setBloom({ intensity: c.bloomIntensity, threshold: c.bloomThreshold, radius: c.bloomRadius });
      pipeline.setAo({ radius: c.aoRadius, intensity: c.aoIntensity, falloff: c.aoFalloff });
    }
    this.bakeProps = opts.bakeProps;
    this.applyPhotoSky(c);
    this.bake(c, opts.bakeProps);
  }

  /** 실사 하늘 사진을 적용한다. 아직 안 받았으면 받는 동안 계산 하늘을 쓰고, 도착하면 바꿔 끼우고 반사맵을 다시 굽는다. */
  private applyPhotoSky(c: Conditions): void {
    const meta = SKY_META[c.skyMap];
    const tex = this.loadedSkies.get(c.skyMap);
    const fog = rgb(c.fogColor);
    const tint = new Color(c.skyTint[0], c.skyTint[1], c.skyTint[2]);
    const fogBlend = Math.min(0.85, c.fogDensity / 0.006);
    this.sky.setPhoto(tex ?? null, meta.scale * c.skyIntensity, tint, c.skyRotationDeg * DEG, fog, fogBlend);
    if (tex) return;
    void this.loadPhotoSky(c.skyMap).then((loaded) => {
      if (!loaded || this.conditions !== c) return;
      this.sky.setPhoto(loaded, meta.scale * c.skyIntensity, tint, c.skyRotationDeg * DEG, fog, fogBlend);
      this.bake(c, this.bakeProps);
    });
  }

  private loadPhotoSky(key: SkyKey): Promise<Texture | null> {
    let p = this.photoSkies.get(key);
    if (!p) {
      p = new TextureLoader()
        .loadAsync(`${import.meta.env.BASE_URL}assets/sky/${key}.webp`)
        .then((t) => {
          t.colorSpace = SRGBColorSpace;
          t.wrapS = RepeatWrapping;
          t.wrapT = ClampToEdgeWrapping;
          t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          this.loadedSkies.set(key, t);
          return t;
        })
        .catch(() => null);
      this.photoSkies.set(key, p);
    }
    return p;
  }

  /**
   * 하늘 + 주변 실루엣을 PMREM 반사맵으로 굽는다(조건이 바뀔 때만).
   * 주변(건물 고리·바닥)은 도시 평균 반사율 재질로 바꿔 구워, 그늘진 벽·차·창이 하늘빛과 함께
   * 햇빛 받은 건물·노면에서 튀는 빛을 받게 한다(밤에는 창문·가로등 불빛).
   */
  private bake(c: Conditions, props?: Object3D): void {
    const envScene = new Scene();
    envScene.fog = new FogExp2(this.fog.color.getHex(), this.fog.density * 0.6);
    envScene.add(this.sky.cloneForBake(1500));
    const sun = new DirectionalLight(this.sun.color, this.sun.intensity);
    sun.position.copy(this.sunDir).multiplyScalar(100);
    envScene.add(sun, new HemisphereLight(this.hemi.color, this.hemi.groundColor, this.hemi.intensity));
    const swapped: [Mesh, Material | Material[]][] = [];
    if (props) {
      rgb(c.facadeAlbedo, this.bakeFacade.color);
      this.bakeFacade.emissive.copy(WINDOW_GLOW).multiplyScalar(c.windowLights * 0.09);
      rgb(c.groundAlbedo, this.bakeGround.color);
      this.bakeGround.emissive.copy(LAMP_GLOW).multiplyScalar(c.groundGlow * c.streetLights);
      props.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        const box = m.geometry.boundingBox!;
        swapped.push([m, m.material]);
        m.material = box.max.y - box.min.y < 1 ? this.bakeGround : this.bakeFacade;
      });
      envScene.add(props);
    }
    const pmrem = new PMREMGenerator(this.renderer);
    const target = pmrem.fromScene(envScene, 0, 0.5, 3000, { size: 512, position: BAKE_EYE });
    pmrem.dispose();
    for (const [m, mat] of swapped) m.material = mat;
    if (props) envScene.remove(props);
    this.envTarget?.dispose();
    this.envTarget = target;
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = c.envIntensity;
  }

  /**
   * 매 프레임: 하늘을 카메라에 붙이고, 그림자 범위를 차 앞쪽으로 옮기고(텍셀 단위로 고정해 떨림 방지),
   * 번개를 친다.
   */
  update(dt: number, focus: Vector3, camera: Camera): void {
    const c = this.conditions;
    const cp = camera.position;
    this.updateLightning(dt, c);
    // 번개처럼 짧게 번쩍이는 빛에는 눈 적응이 반응하지 않게 붙잡는다.
    this.pipeline?.holdExposure(this.flashLevel > 0.01);
    this.sky.update(dt, cp.x, cp.y, cp.z, this.flashLevel);
    GLOBAL_UNIFORMS.uTime.value += dt;
    GLOBAL_UNIFORMS.uFogSunDirView.value.copy(this.sunDir).transformDirection(camera.matrixWorldInverse);

    camera.getWorldDirection(tmp);
    tmp.y = 0;
    if (tmp.lengthSq() > 1e-6) tmp.normalize();
    const cx = focus.x + tmp.x * this.shadowHalf * 0.45;
    const cy = focus.y;
    const cz = focus.z + tmp.z * this.shadowHalf * 0.45;
    // 빛 공간에서 텍셀 크기 단위로 반올림.
    lightSpace.lookAt(new Vector3(0, 0, 0), tmp.copy(this.sunDir).negate(), new Vector3(0, 1, 0));
    lightSpaceInv.copy(lightSpace).invert();
    const p = new Vector3(cx, cy, cz).applyMatrix4(lightSpaceInv);
    const texel = (this.shadowHalf * 2) / this.sun.shadow.mapSize.x;
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(lightSpace);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.sunDir, 350);
    this.sun.target.updateMatrixWorld();
  }

  private updateLightning(dt: number, c: Conditions | undefined): void {
    if (!c?.lightning) {
      this.flashLevel = 0;
      return;
    }
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.flashLevel = 1;
      this.flashDecay = 5 + Math.random() * 6;
      this.lightningTimer = 6 + Math.random() * 12;
    }
    // 한두 번 깜빡이며 사그라든다.
    this.flashLevel = Math.max(0, this.flashLevel - dt * this.flashDecay);
    const flicker = this.flashLevel > 0.3 && Math.random() < 0.15 ? 0.4 : 0;
    this.hemi.intensity = c.hemiIntensity * (1 + (this.flashLevel + flicker) * 6);
  }
}
