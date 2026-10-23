import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Material, type Object3D } from 'three';
import type { Conditions } from '../../data/conditions';
import type { TrackDef } from '../../data/tracks/types';
import type { Track } from '../../sim/track/track';
import { patchMaterial } from '../core/materialPatch';
import type { QualitySettings } from '../core/quality';
import { buildCurbGeometry, buildEmbankmentGeometry, buildFenceGeometry, buildRoadGeometry, buildRunoffGeometry, buildWallGeometry } from './roadMesh';
import { buildCityScenery } from './scenery/city';
import { LAMP_OFFSET, LAMP_SPACING, type LampSpot } from './scenery/cityPlan';
import { createFenceMaterial, createRoadMaterial, createRunoffMaterial, createWallMaterial, type LampLayout } from './trackMaterials';

export interface TrackScene {
  group: Group;
  bakeProps?: Object3D;
  lamps: readonly LampSpot[];
  applyConditions(c: Conditions): void;
  dispose(): void;
}

/** 가로등 목록 → 도로 셰이더용 슬롯 표(있음·머리 위치). */
function lampLayout(track: Track, lamps: readonly LampSpot[]): LampLayout {
  const slots = Math.floor((track.length - LAMP_OFFSET) / LAMP_SPACING) + 1;
  const present = new Array<boolean>(slots).fill(false);
  const headOut = new Array<number>(slots).fill(1.4);
  for (const l of lamps) {
    const k = Math.round((l.index * track.spacing - LAMP_OFFSET) / LAMP_SPACING);
    if (k < 0 || k >= slots) continue;
    present[k] = true;
    const hw = track.halfWidth[l.index]!;
    const lat = Math.abs((l.headX - track.px[l.index]!) * track.lx[l.index]! + (l.headZ - track.pz[l.index]!) * track.lz[l.index]!);
    headOut[k] = lat - hw;
  }
  return { spacing: LAMP_SPACING, offset: LAMP_OFFSET, present, headOut, height: 8.7 };
}

/** 트랙(도로·런오프·연석·벽·펜스) + 테마 장식. */
export function buildTrackScene(track: Track, def: TrackDef, quality: QualitySettings, seed: number): TrackScene {
  const group = new Group();
  group.name = `track:${def.id}`;
  const materials: Material[] = [];
  const geometries: BufferGeometry[] = [];
  const add = (geo: BufferGeometry, mat: Material, cast: boolean, receive = true): Mesh => {
    const m = new Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    group.add(m);
    geometries.push(geo);
    if (!materials.includes(mat)) materials.push(mat);
    return m;
  };

  const city = def.theme === 'city' ? buildCityScenery(track, def, quality, seed) : undefined;
  const lamps = city?.lamps ?? [];
  add(buildRoadGeometry(track), createRoadMaterial(def.startS, city ? lampLayout(track, lamps) : undefined), false);
  add(buildRunoffGeometry(track), createRunoffMaterial(), false);
  const curbMat = patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), {
    key: 'apex-curb',
    fragmentAfter: [['#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.2, uWetness);']],
  });
  add(buildCurbGeometry(track), curbMat, false);
  add(buildWallGeometry(track), createWallMaterial(), true);
  if (city) {
    add(buildFenceGeometry(track), createFenceMaterial(), false, false);
    group.add(city.group);
  } else {
    let minY = Infinity;
    for (let i = 0; i < track.count; i++) minY = Math.min(minY, track.py[i]!);
    const groundY = minY - 0.6;
    add(buildEmbankmentGeometry(track, groundY), new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), false);
    const ground = new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2).translate(0, groundY, 0);
    add(ground, new MeshStandardMaterial({ color: 0x2c4720, roughness: 1 }), false);
  }

  return {
    group,
    bakeProps: city?.bakeProps,
    lamps,
    applyConditions(c) {
      city?.applyConditions(c);
    },
    dispose() {
      city?.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
