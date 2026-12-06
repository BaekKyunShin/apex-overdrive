import {
  Color,
  DoubleSide,
  InstancedMesh,
  LessDepth,
  LessEqualDepth,
  Matrix4,
  Mesh,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import type { Conditions } from '../../data/conditions';
import type { GhostPose } from '../../sim/race/ghostPlayback';
import type { CarSpec } from '../../sim/vehicle/types';
import { buildCar, contactShadowTexture, type CarModel } from './buildCar';
import { isLampLens, lampLevels } from './carMaterials';
import { modelFitFor } from './carModels';
import { createAiCar, loadCarTemplate } from './modelCar';

/** 반투명한 차의 기본 불투명도(카메라가 가까이 오거나 기록이 끝나면 여기서 줄어든다). */
export const GHOST_OPACITY = 0.32;
/** 카메라 거리(m): 이 안에서는 사라지고, FAR 밖에서는 다 보인다. */
const FADE_NEAR = 2;
const FADE_FAR = 6;
/**
 * 깊이만 먼저 쓰고(20) 그 깊이와 같은 면만 색을 칠한다(21). 투명 물체 목록 안에서의 순서로,
 * 깊이를 쓰지 않는 비·연기·공기 줄무늬·슬립스트림(9~12)보다 뒤에 그린다:
 * 반투명한 차 뒤의 비·연기는 차 너머로 비쳐 보이고(먼저 그리면 차 깊이에 가려 사라진다),
 * 대신 차 앞의 연기·빗줄기 위로는 반투명한 차가 한 겹(불투명도 0.32 이하) 덧칠된다 — 덜 거슬리는 쪽을 골랐다.
 */
const DEPTH_ORDER = 20;
const COLOR_ORDER = 21;
const TAU = Math.PI * 2;
/**
 * 시간대별 흰빛 세기. 조명을 받지 않아 어둠 속에서도 보이지만, 밤에는 장면 노출이 올라가 그대로 두면
 * 반투명이 아니라 하얀 차처럼 뜬다 — 연기(CarFx)처럼 주변 밝기에 맞춰 낮춘다.
 */
const LIGHT: Record<Conditions['time'], number> = { day: 1, sunset: 0.8, night: 0.32 };
/**
 * 테두리 빛의 바닥: 몸체는 위처럼 낮추되 테두리는 이만큼 남긴다 — 밤·안개에서 30m 앞 반투명한 차의 윤곽이 보이게.
 * 낮(1)에는 몸체와 같아 모습이 그대로다.
 */
const RIM_FLOOR = 0.85;

/** 카메라 거리 → 불투명도 배수: 2m 안 0 → 6m 이상 1(smoothstep). NaN이면 0. */
export function ghostFade(distance: number): number {
  if (!(distance > FADE_NEAR)) return 0;
  if (distance >= FADE_FAR) return 1;
  const t = (distance - FADE_NEAR) / (FADE_FAR - FADE_NEAR);
  return t * t * (3 - 2 * t);
}

const VERTEX = /* glsl */ `
attribute vec4 aPbr;
varying vec3 vGhostNormal;
varying vec3 vGhostView;
varying vec3 vGhostColor;
varying vec4 vGhostPbr;
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 mvPosition = vec4(position, 1.0);
  vec3 objectNormal = normal;
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    objectNormal = mat3(instanceMatrix) * objectNormal;
  #endif
  mvPosition = modelViewMatrix * mvPosition;
  vGhostNormal = normalMatrix * objectNormal;
  vGhostView = -mvPosition.xyz;
  #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
    vGhostColor = color.rgb;
  #else
    vGhostColor = vec3(1.0);
  #endif
  vGhostPbr = aPbr;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

/**
 * 조명을 받지 않는 차가운 흰빛(× 시간대 세기) + 면이 비스듬할수록 밝고 짙은 테두리(프레넬, × 테두리 세기 — 밤에도 덜 어두워진다)
 * — 밤·안개에서도 윤곽이 보인다.
 * 램프 속(가벼운 버전 정점 무늬 7, 렌즈는 뺐다)은 AI 차와 같은 규칙으로 빛나고, 그 빛은 불투명도와 상관없이 더한다.
 * 미등 속은 uTailFloor만큼은 늘 빛난다(전조등을 켜는 조건에서 1): 렌즈를 뗀 미등 속이 어두운 색인 차(911·R8)도 미등 모양이 보인다.
 * 직접 만든 차(실사 모델을 못 받았을 때)는 차체에 정점 무늬(aPbr)가 없어 램프가 빛나지 않는다.
 *
 * 깊이(gl_FragDepth): 표준 깊이(가까울수록 작다)면 uDepthBias만큼 빼고, 뒤집힌 깊이(가까울수록 크다 — three가 Less를
 * Greater로 바꾼다)면 더한다. 로그 깊이는 three와 같은 식으로 쓴 뒤 뺀다. 게임은 표준 깊이(시험은 세 방식 모두).
 * 로그 깊이와 뒤집힌 깊이를 함께 쓰는 경우는 따지지 않았다.
 */
const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRim;
uniform float uOpacity;
uniform float uLight;
uniform float uRimLight;
uniform float uTailFloor;
uniform float uLampHead;
uniform float uLampTail;
uniform float uDepthBias;
varying vec3 vGhostNormal;
varying vec3 vGhostView;
varying vec3 vGhostColor;
varying vec4 vGhostPbr;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
void main() {
  float nLen = length(vGhostNormal);
  float facing = nLen > 1e-5 ? abs(dot(vGhostNormal / nLen, normalize(vGhostView))) : 1.0;
  float rim = pow(1.0 - facing, 2.0);
  float alpha = uOpacity * (0.45 + 0.55 * rim);
  vec3 color = mix(uColor * uLight, uRim * uRimLight, rim);
  if (floor(vGhostPbr.w + 0.5) == 7.0) {
    bool head = vGhostPbr.z > 0.0;
    float glow = smoothstep(0.22, 0.75, dot(vGhostColor, vec3(0.299, 0.587, 0.114)));
    if (!head) glow = max(glow, uTailFloor);
    vec3 lamp = glow * (head ? vec3(1.0, 0.95, 0.88) * uLampHead : vec3(1.0, 0.012, 0.008) * uLampTail);
    // 혼합 뒤 화면에 lamp × (불투명도 배수)만큼 더해지게 알파로 나눠 둔다.
    color += lamp * (uOpacity / GHOST_OPACITY) / max(alpha, 1e-4);
  }
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  // 색 칠은 맨 앞 깊이보다 조금 앞을 써(깊이 시험 Less) 같은 깊이의 겹친 면(모델의 뒤집힌 복제 면·붙인 장식)이 두 번 칠해지지 않는다.
  #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
    #include <logdepthbuf_fragment>
    gl_FragDepth -= uDepthBias;
  #elif defined( USE_REVERSED_DEPTH_BUFFER )
    gl_FragDepth = gl_FragCoord.z + uDepthBias;
  #else
    gl_FragDepth = gl_FragCoord.z - uDepthBias;
  #endif
}
`;

/** 색 칠이 쓰는 깊이를 맨 앞 면보다 당기는 양(24비트 깊이 버퍼 눈금 4칸 — 그 안쪽 면만 같은 깊이로 본다). */
const DEPTH_BIAS = 2 ** -22;

/**
 * 고스트 재질 한 벌: 깊이 먼저(색 안 씀, 맨 앞 면의 깊이를 쓴다)와 색(투명, 그 깊이를 통과한 맨 앞 면을 한 번만 칠한다).
 * 둘은 셰이더·정의가 같아 프로그램 하나를 같이 쓰고 깊이가 비트까지 같다(두 패스가 엇갈려 지글거리지 않는다).
 * 색 패스는 깊이를 DEPTH_BIAS만큼 당겨 쓰고 Less로 시험한다 — 같은 깊이에 겹친 면은 처음 하나만 칠해진다.
 * 차가 바뀌어도 이 재질을 계속 쓴다(셰이더 재컴파일 없음, 세기는 유니폼으로만).
 */
function createGhostMaterials(): { color: ShaderMaterial; depth: ShaderMaterial } {
  const uniforms = {
    ...UniformsUtils.clone(UniformsLib.fog),
    uColor: { value: new Color(0xdfe9ff) },
    // 테두리만 아주 옅은 얼음빛 파랑(#9ad7ff보다 옅게 — 사용자 「아주 옅은」): 흰 차 곁에서도 반투명한 차의 윤곽이 칠한 흰색과 갈린다
    // (몸체는 차가운 흰빛 그대로).
    uRim: { value: new Color(0xc4e8ff) },
    uOpacity: { value: GHOST_OPACITY },
    uLight: { value: 1 },
    uRimLight: { value: 1 },
    uTailFloor: { value: 0 },
    uLampHead: { value: 0 },
    uLampTail: { value: 0 },
  };
  const make = (bias: number): ShaderMaterial => {
    const m = new ShaderMaterial({
      // 유니폼 값 객체는 두 재질이 같이 쓰고, 깊이 당김만 따로.
      uniforms: { ...uniforms, uDepthBias: { value: bias } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      defines: { GHOST_OPACITY: GHOST_OPACITY.toFixed(4) },
      vertexColors: true,
      fog: true,
      transparent: true,
      // 안팎이 뒤집힌 면이 있는 모델도 구멍 없이: 양면 + 한 번에(깊이 먼저가 앞뒤를 가린다).
      side: DoubleSide,
      forceSinglePass: true,
    });
    // 정점 무늬가 없는 지오메트리(유리·직접 만든 차체)는 무늬 0(램프 아님).
    (m as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { ...m.defaultAttributeValues, aPbr: [0, 0, 0, 0] };
    return m;
  };
  const color = make(DEPTH_BIAS);
  color.name = 'apex-ghost';
  color.depthWrite = true;
  color.depthFunc = LessDepth;
  const depth = make(0);
  depth.name = 'apex-ghost-depth';
  depth.colorWrite = false;
  depth.depthWrite = true;
  depth.depthFunc = LessEqualDepth;
  return { color, depth };
}

/** 메시가 지금 그려지는가(root까지 모든 조상이 보임). */
function drawn(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false;
  return true;
}

/**
 * 차 모델을 반투명한 차 모습으로 한 번 바꾼다. 그리지 않는 부품(가까운 버전 전용)·접지 그림자·램프 렌즈는 떼어 내고,
 * 나머지 메시는 고스트 색 재질로 바꿔 끼우고(공용 재질은 건드리지 않는다) 같은 지오메트리로 깊이만 쓰는 짝을 자식으로 붙인다.
 * 렌즈를 떼면 그 뒤 램프 속이 맨 앞 면이 되어 빛난다.
 */
function applyGhostLook(model: CarModel, color: ShaderMaterial, depth: ShaderMaterial): void {
  const root = model.root;
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  const shadowTex = contactShadowTexture();
  for (const mesh of meshes) {
    const mat = mesh.material as Material & { map?: unknown };
    if (!drawn(mesh, root) || (shadowTex && mat.map === shadowTex) || isLampLens(mat)) {
      mesh.removeFromParent();
      continue;
    }
    mesh.material = color;
    const inst = mesh as InstancedMesh;
    let pre: Mesh;
    if (inst.isInstancedMesh) {
      const p = new InstancedMesh(inst.geometry, depth, inst.count);
      // 바퀴를 돌리면 원본 인스턴스 행렬이 바뀐다 — 같은 버퍼를 같이 쓴다.
      p.instanceMatrix = inst.instanceMatrix;
      pre = p;
    } else pre = new Mesh(mesh.geometry, depth);
    pre.name = 'ghost-depth';
    pre.frustumCulled = mesh.frustumCulled;
    for (const m of [mesh, pre]) {
      m.castShadow = false;
      m.receiveShadow = false;
      // N8AO가 투명 물체로 보고 한 번 더 그리지 않게.
      m.userData['treatAsOpaque'] = true;
    }
    mesh.renderOrder = COLOR_ORDER;
    pre.renderOrder = DEPTH_ORDER;
    mesh.add(pre);
  }
}

const up = new Vector3();
const fwd = new Vector3();
const left = new Vector3();
const basis = new Matrix4();
const ZERO = [0, 0, 0, 0] as const;

/**
 * 기록의 반투명한 차: 기록을 낸 차의 가벼운 모델을 한 가지 차가운 흰빛으로, 앞면만 보이게 그린다.
 * 그림자·충돌 없음, 카메라가 가까이 오면 흐려지고, 기록이 끝나면(fade) 사라진다.
 */
export interface GhostCarOptions {
  /** 모델 받기. 기본은 AI 차와 같은 가벼운 실사 모델, 없거나 못 받으면 직접 만든 차(시험은 실패하는 받기를 넣는다). */
  load?: (spec: CarSpec, devModel: boolean) => Promise<CarModel>;
}

export class GhostCar {
  /** 0~1: 전조등(밤·악천후). 미등도 같이 밝아진다. */
  headlights = 0;
  private readonly scene: Scene;
  private readonly load: (spec: CarSpec, devModel: boolean) => Promise<CarModel>;
  private readonly color: ShaderMaterial;
  private readonly depth: ShaderMaterial;
  private model: CarModel | undefined;
  /** 지금 보이려는 차(`id|dev`). */
  private key: string | undefined;
  private loading: Promise<void> | undefined;
  /** show마다 늘어난다: 늦게 도착한 옛 모델을 버린다. */
  private token = 0;
  private shown = false;
  private disposed = false;
  private readonly spin = [0, 0, 0, 0];
  private readonly steer = [0, 0, 0, 0];

  constructor(scene: Scene, opts: GhostCarOptions = {}) {
    this.scene = scene;
    this.load = opts.load ?? loadGhostModel;
    const m = createGhostMaterials();
    this.color = m.color;
    this.depth = m.depth;
  }

  /** 지금 장면에 있는 반투명한 차의 루트(모델을 받기 전이면 undefined). */
  get root(): Object3D | undefined {
    return this.model?.root;
  }

  /**
   * 그 차로 보인다. 같은 차면 모델을 그대로 쓰고, 다른 차면 새로 받는다(가벼운 실사 모델, 못 받으면 직접 만든 차).
   * 받는 순서(플레이어 차 먼저)는 부르는 쪽이 정한다. 다음 update까지는 숨어 있다.
   * 받기나 모습 바꾸기가 실패하면 거부하고(받은 모델은 버린다), 같은 차를 다시 보이면 처음부터 다시 받는다.
   */
  show(spec: CarSpec, devModel: boolean): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.shown = true;
    const key = `${spec.id}|${devModel ? 'dev' : ''}`;
    if (key === this.key && this.loading) return this.loading;
    this.key = key;
    this.drop();
    const token = ++this.token;
    const loading = this.load(spec, devModel).then((model) => {
      if (token !== this.token || this.disposed) {
        model.dispose();
        return;
      }
      try {
        applyGhostLook(model, this.color, this.depth);
      } catch (e) {
        model.dispose();
        throw e;
      }
      model.root.visible = false;
      this.model = model;
      this.spin.fill(0);
      this.scene.add(model.root);
    });
    this.loading = loading;
    // 실패를 기억해 두지 않는다: 그사이 다른 show가 없었으면 같은 차도 다시 받게 비운다(거부는 부른 쪽이 받는다).
    loading.catch(() => {
      if (token !== this.token) return;
      this.key = undefined;
      this.loading = undefined;
    });
    return loading;
  }

  /**
   * 시간대·날씨: 흰빛·테두리 세기와 전조등, 전조등을 켜는 조건(밤·노을·악천후)이면 미등 모양 전체를 밝힌다
   * (셰이더는 그대로, 유니폼만). 낮 맑음·흐림 없는 날의 모습은 바뀌지 않는다.
   */
  apply(c: Pick<Conditions, 'time' | 'headlights'>): void {
    const u = this.color.uniforms;
    u['uLight']!.value = LIGHT[c.time];
    u['uRimLight']!.value = Math.max(LIGHT[c.time], RIM_FLOOR);
    u['uTailFloor']!.value = c.headlights ? 1 : 0;
    this.headlights = c.headlights ? 1 : 0;
  }

  /** 숨긴다(모델은 남겨 다음 show에서 다시 쓴다). */
  hide(): void {
    this.shown = false;
    if (this.model) this.model.root.visible = false;
  }

  /**
   * 기록의 자세로 놓는다. camera: 카메라 위치(가까우면 흐려진다), dt: 바퀴를 굴릴 시간(s),
   * fade: 기록 끝 배수(`GhostPlayback.fadeAt`, 0이면 숨는다).
   */
  update(pose: GhostPose, camera: Vector3, dt: number, fade = 1): void {
    const model = this.model;
    if (!model) return;
    const root = model.root;
    root.position.set(pose.x, pose.y, pose.z);
    // CarView와 같은 기준: 노면 법선에 맞춰 기울이고, 그 위에서 yaw 방향을 본다.
    up.set(pose.nx, pose.ny, pose.nz).normalize();
    fwd.set(Math.sin(pose.yaw), 0, Math.cos(pose.yaw));
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    left.crossVectors(up, fwd).normalize();
    basis.makeBasis(left, up, fwd);
    root.quaternion.setFromRotationMatrix(basis);
    model.body.rotation.set(-pose.bodyPitch, 0, pose.bodyRoll, 'YXZ');

    // 바퀴: 회전은 속도로 굴리고, 조향은 앞바퀴만 기록값, 서스펜션은 움직이지 않는다.
    const step = Number.isFinite(dt) ? pose.speed * dt : 0;
    for (let i = 0; i < 4; i++) {
      const w = model.wheels[i]!;
      this.spin[i] = (this.spin[i]! + step / w.radius) % TAU;
      this.steer[i] = w.front ? pose.steer : 0;
    }
    model.updateWheels(this.spin, this.steer, ZERO);

    const lv = lampLevels({ headlights: this.headlights, brake: pose.brake ? 1 : 0, drl: 1 });
    const u = this.color.uniforms;
    u['uLampHead']!.value = lv.head;
    u['uLampTail']!.value = lv.tail;
    const f = fade > 0 ? Math.min(1, fade) : 0;
    const opacity = GHOST_OPACITY * ghostFade(camera.distanceTo(root.position)) * f;
    u['uOpacity']!.value = opacity;
    root.visible = this.shown && opacity > 0;
  }

  dispose(): void {
    this.disposed = true;
    this.shown = false;
    this.token++;
    this.drop();
    this.color.dispose();
    this.depth.dispose();
  }

  /** 지금 모델을 장면에서 빼고 버린다(재질은 남긴다). */
  private drop(): void {
    const model = this.model;
    if (!model) return;
    this.model = undefined;
    model.root.removeFromParent();
    model.root.traverse((o) => {
      if (o.name === 'ghost-depth' && (o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    });
    model.dispose();
  }
}

/**
 * 반투명한 차의 기본 모델 받기: 가벼운 실사 모델(AI 차와 같은 원본), 실사 모델이 없거나 못 받으면 직접 만든 차.
 * Game은 받는 순서(플레이어 차 먼저)를 지키려고 이것을 상대 차 받기 문(LoadGate)에 넣어 쓴다.
 */
export async function loadGhostModel(spec: CarSpec, devModel: boolean): Promise<CarModel> {
  const fit = modelFitFor(spec, devModel);
  if (fit) {
    try {
      return createAiCar(await loadCarTemplate(spec, fit), spec, 0xffffff);
    } catch (e) {
      console.warn(`반투명한 차 모델을 받지 못해 직접 만든 차로 보인다(${spec.id})`, e);
    }
  }
  return buildCar(spec);
}
