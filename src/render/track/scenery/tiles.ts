import { Box3, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, Object3D, Sphere, Vector3, type TypedArray } from 'three';
import { meshTraits, probeWorthy } from '../../env/reflectionProbe';

/**
 * 도시 전체를 한 덩어리로 그리던 장식(인스턴싱 건물·옥상 설비·방파석, 지면 격자)을 XZ 격자 칸으로 나눈다.
 * 칸마다 경계구가 작아져 three의 절두체 컬링이 화면·그림자맵(170m)·반사 프로브 밖 칸을 통째로 건너뛴다.
 * 삼각형·인스턴스·재질·순서는 그대로라 화면이 같다(설계 3-4절 ④). 정점·색인 버퍼는 원본과 같이 쓴다(GPU 메모리 추가 없음).
 */

/** XZ 격자 칸 번호(size m 칸). */
export function tileOf(x: number, z: number, size: number): number {
  const ix = Math.floor(x / size) + 32768;
  const iz = Math.floor(z / size) + 32768;
  return ix * 65536 + iz;
}

/** 칸 번호를 주는 함수(XZ → 칸). */
export type TileKey = (x: number, z: number) => number;

/** 점 번호를 칸별로 묶는다(칸은 처음 나온 순서, 칸 안은 원래 순서). size를 주면 전역 격자(tileOf). */
export function groupByTile(xs: ArrayLike<number>, zs: ArrayLike<number>, size: number | TileKey): number[][] {
  const keyOf: TileKey = typeof size === 'number' ? (x, z) => tileOf(x, z, size) : size;
  const groups = new Map<number, number[]>();
  for (let i = 0; i < xs.length; i++) {
    const key = keyOf(xs[i]!, zs[i]!);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(i);
  }
  return [...groups.values()];
}

/** 범위의 넓은 쪽을 나눔 수로 나눈 칸 크기(하한 이상). */
export function tileSizeFor(minX: number, maxX: number, minZ: number, maxZ: number, divisions: number, minSize: number): number {
  return Math.max(minSize, Math.max(maxX - minX, maxZ - minZ) / divisions);
}

/** 범위 왼쪽 아래 모서리에 맞춘 나눔 수 × 나눔 수 격자(범위 밖은 끝 칸). 칸 수가 나눔 수² 를 넘지 않는다. */
export function boundedGrid(minX: number, maxX: number, minZ: number, maxZ: number, divisions: number, minSize: number): TileKey {
  const size = tileSizeFor(minX, maxX, minZ, maxZ, divisions, minSize);
  const n = Math.max(1, Math.ceil(Math.max(maxX - minX, maxZ - minZ) / size - 1e-9));
  const cell = (v: number, lo: number): number => Math.min(n - 1, Math.max(0, Math.floor((v - lo) / size)));
  return (x, z) => cell(x, minX) * n + cell(z, minZ);
}

function hooked(o: Object3D): boolean {
  return o.onBeforeRender !== Object3D.prototype.onBeforeRender;
}

/** 나눈 칸이 원본의 겉모습·그림자·층·반사 프로브 선택을 그대로 갖게 한다. */
function inherit(src: Mesh, dst: Mesh, k: number, worthy: boolean): void {
  dst.name = src.name ? `${src.name}:tile${k}` : `tile${k}`;
  dst.castShadow = src.castShadow;
  dst.receiveShadow = src.receiveShadow;
  dst.layers.mask = src.layers.mask;
  dst.renderOrder = src.renderOrder;
  dst.frustumCulled = src.frustumCulled;
  dst.visible = src.visible;
  dst.customDepthMaterial = src.customDepthMaterial;
  dst.customDistanceMaterial = src.customDistanceMaterial;
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.scale.copy(src.scale);
  dst.matrixAutoUpdate = src.matrixAutoUpdate;
  dst.matrix.copy(src.matrix);
  // 반사 프로브는 원본 기준으로 고른다: 나눠서 삼각형이 줄어든 칸이 새로 비치면 차 반사가 달라진다.
  dst.userData = { ...src.userData, probeWorthy: worthy };
}

function originalWorthy(mesh: Mesh): boolean {
  const forced = mesh.userData['probeWorthy'];
  if (typeof forced === 'boolean') return forced;
  const t = meshTraits(mesh);
  return t !== null && probeWorthy(t);
}

/** 인스턴스 위치(행렬 이동 성분)로 칸을 나눈다. 한 칸뿐이거나 카메라마다 갱신하는 메시는 원본 그대로. */
export function splitInstanced(mesh: InstancedMesh, size: number | TileKey): InstancedMesh[] {
  if (hooked(mesh)) return [mesh];
  const m = mesh.instanceMatrix.array;
  const xs = new Float64Array(mesh.count);
  const zs = new Float64Array(mesh.count);
  for (let i = 0; i < mesh.count; i++) {
    xs[i] = m[i * 16 + 12]!;
    zs[i] = m[i * 16 + 14]!;
  }
  const groups = groupByTile(xs, zs, size);
  if (groups.length <= 1) return [mesh];
  const worthy = originalWorthy(mesh);
  const src = mesh.geometry;
  const out: InstancedMesh[] = [];
  let k = 0;
  for (const ids of groups) {
    const geo = new BufferGeometry();
    geo.setIndex(src.index);
    for (const [name, attr] of Object.entries(src.attributes)) {
      const ia = attr as InstancedBufferAttribute;
      if (ia.isInstancedBufferAttribute) {
        const item = ia.itemSize;
        const arr = new (ia.array.constructor as new (n: number) => TypedArray)(ids.length * item);
        ids.forEach((id, j) => {
          for (let c = 0; c < item; c++) arr[j * item + c] = ia.array[id * item + c]!;
        });
        geo.setAttribute(name, new InstancedBufferAttribute(arr, item, ia.normalized, ia.meshPerAttribute));
      } else {
        geo.setAttribute(name, attr);
      }
    }
    for (const g of src.groups) geo.addGroup(g.start, g.count, g.materialIndex);
    geo.setDrawRange(src.drawRange.start, src.drawRange.count);
    const tile = new InstancedMesh(geo, mesh.material, ids.length);
    const tm = tile.instanceMatrix.array;
    ids.forEach((id, j) => {
      for (let c = 0; c < 16; c++) tm[j * 16 + c] = m[id * 16 + c]!;
    });
    if (mesh.instanceColor) {
      const col = mesh.instanceColor.array;
      const arr = new Float32Array(ids.length * 3);
      ids.forEach((id, j) => arr.set([col[id * 3]!, col[id * 3 + 1]!, col[id * 3 + 2]!], j * 3));
      tile.instanceColor = new InstancedBufferAttribute(arr, 3);
    }
    inherit(mesh, tile, k++, worthy);
    tile.computeBoundingSphere();
    tile.computeBoundingBox();
    out.push(tile);
  }
  return out;
}

const tmp = new Vector3();

/** 색인 메시(지면 격자 등)의 삼각형을 무게중심 칸별로 나눈다. 정점 버퍼는 같이 쓰고 칸마다 색인·경계구만 따로. */
export function splitIndexed(mesh: Mesh, size: number | TileKey): Mesh[] {
  const keyOf: TileKey = typeof size === 'number' ? (x, z) => tileOf(x, z, size) : size;
  const src = mesh.geometry;
  const index = src.index;
  const pos = src.getAttribute('position');
  if (!index || !pos || src.groups.length > 0 || hooked(mesh) || Array.isArray(mesh.material)) return [mesh];
  const groups = new Map<number, number[]>();
  const tris = index.count / 3;
  for (let t = 0; t < tris; t++) {
    const a = index.getX(t * 3);
    const b = index.getX(t * 3 + 1);
    const c = index.getX(t * 3 + 2);
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = keyOf(cx, cz);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(t);
  }
  if (groups.size <= 1) return [mesh];
  const worthy = originalWorthy(mesh);
  const Arr = index.array.constructor as new (n: number) => TypedArray;
  const out: Mesh[] = [];
  let k = 0;
  for (const list of groups.values()) {
    const idx = new Arr(list.length * 3);
    const box = new Box3();
    list.forEach((t, j) => {
      for (let c = 0; c < 3; c++) {
        const v = index.getX(t * 3 + c);
        idx[j * 3 + c] = v;
        box.expandByPoint(tmp.fromBufferAttribute(pos, v));
      }
    });
    const geo = new BufferGeometry();
    for (const [name, attr] of Object.entries(src.attributes)) geo.setAttribute(name, attr);
    geo.setIndex(new BufferAttribute(idx, 1));
    geo.boundingBox = box;
    const sphere = new Sphere();
    box.getCenter(sphere.center);
    let r2 = 0;
    for (const t of list)
      for (let c = 0; c < 3; c++) r2 = Math.max(r2, sphere.center.distanceToSquared(tmp.fromBufferAttribute(pos, index.getX(t * 3 + c))));
    sphere.radius = Math.sqrt(r2);
    geo.boundingSphere = sphere;
    const tile = new Mesh(geo, mesh.material);
    inherit(mesh, tile, k++, worthy);
    out.push(tile);
  }
  return out;
}

export interface SceneryTiling {
  /** 이보다 삼각형이 적으면 나누지 않는다(덜 그리는 정점보다 느는 그리기 횟수가 비싸다). */
  minTriangles: number;
  /** 넓은 쪽을 몇 칸으로(칸 수 ≤ 나눔 수²). */
  divisions: number;
  /** 칸 한 변 하한(m). */
  minSize: number;
}

/** 삼각형이 많은 장식만 자기 범위를 나눔 수 × 나눔 수 칸 이하로 나눈다(인스턴싱 → 인스턴스 위치, 색인 메시 → 삼각형 무게중심). */
export function splitScenery(mesh: Mesh | InstancedMesh, opts: SceneryTiling): Mesh[] {
  const t = meshTraits(mesh);
  if (!t || t.triangles < opts.minTriangles) return [mesh];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const im = mesh as InstancedMesh;
  if (im.isInstancedMesh) {
    const m = im.instanceMatrix.array;
    for (let i = 0; i < im.count; i++) {
      const x = m[i * 16 + 12]!;
      const z = m[i * 16 + 14]!;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    return splitInstanced(im, boundedGrid(minX, maxX, minZ, maxZ, opts.divisions, opts.minSize));
  }
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const b = geo.boundingBox!;
  return splitIndexed(mesh, boundedGrid(b.min.x, b.max.x, b.min.z, b.max.z, opts.divisions, opts.minSize));
}
