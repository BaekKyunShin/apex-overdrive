/**
 * 정방형(equirect) 하늘 사진 좌표 계산. three.js의 equirectUv와 같은 규칙:
 * u = atan2(z, x)/2π + 0.5, v = asin(y)/π + 0.5 (v = 1이 천정, 데이터의 0번 행이 맨 위).
 * 에셋 변환 스크립트(Node)에서도 그대로 불러 쓰므로 다른 모듈을 import하지 않는다.
 */

export type Vec3 = [number, number, number];

export function dirToEquirectUv(x: number, y: number, z: number): [number, number] {
  const u = Math.atan2(z, x) / (2 * Math.PI) + 0.5;
  const v = Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI + 0.5;
  return [u, v];
}

export function equirectUvToDir(u: number, v: number): Vec3 {
  const phi = (u - 0.5) * 2 * Math.PI;
  const theta = (v - 0.5) * Math.PI;
  const c = Math.cos(theta);
  return [Math.cos(phi) * c, Math.sin(theta), Math.sin(phi) * c];
}

function luminance(data: ArrayLike<number>, o: number): number {
  return 0.2126 * data[o]! + 0.7152 * data[o + 1]! + 0.0722 * data[o + 2]!;
}

export interface SunInfo {
  dir: Vec3;
  elevationDeg: number;
  /** 수평 방위각(도): atan2(x, z) — 게임의 sunDirection과 같은 규칙. */
  azimuthDeg: number;
  /** 태양 주변 평균 밝기(선형). */
  peak: number;
}

/** 위쪽 반구(지평선 위)에서 가장 밝은 영역의 밝기 가중 중심을 태양 방향으로 본다. 데이터는 RGBA float. */
export function findSun(data: ArrayLike<number>, width: number, height: number): SunInfo {
  let best = -1;
  let bi = 0;
  const top = Math.floor(height / 2);
  for (let r = 0; r < top; r++) {
    for (let c = 0; c < width; c++) {
      const l = luminance(data, (r * width + c) * 4);
      if (l > best) {
        best = l;
        bi = r * width + c;
      }
    }
  }
  const br = Math.floor(bi / width);
  const bc = bi % width;
  // 최고 밝기의 25% 이상인 주변 픽셀로 가중 평균(방향 벡터를 더해 경계 넘김에도 안전).
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sum = 0;
  const rad = Math.max(2, Math.round(width / 128));
  for (let dr = -rad; dr <= rad; dr++) {
    const r = br + dr;
    if (r < 0 || r >= height) continue;
    for (let dc = -rad; dc <= rad; dc++) {
      const c = (bc + dc + width) % width;
      const l = luminance(data, (r * width + c) * 4);
      if (l < best * 0.25) continue;
      const d = equirectUvToDir((c + 0.5) / width, 1 - (r + 0.5) / height);
      sx += d[0] * l;
      sy += d[1] * l;
      sz += d[2] * l;
      sum += l;
    }
  }
  const n = Math.hypot(sx, sy, sz) || 1;
  const dir: Vec3 = [sx / n, sy / n, sz / n];
  return {
    dir,
    elevationDeg: (Math.asin(dir[1]) * 180) / Math.PI,
    azimuthDeg: (Math.atan2(dir[0], dir[2]) * 180) / Math.PI,
    peak: sum > 0 ? sum / Math.max(1, (2 * rad + 1) ** 2) : best,
  };
}

/** 위쪽 반구 픽셀 밝기의 p 백분위(0~1). 8비트 저장 배율을 정하는 데 쓴다. */
export function percentileLuminance(data: ArrayLike<number>, width: number, height: number, p: number): number {
  const top = Math.max(1, Math.floor(height / 2));
  const step = Math.max(1, Math.floor((width * top) / 200_000));
  const values: number[] = [];
  for (let i = 0; i < width * top; i += step) values.push(luminance(data, i * 4));
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(p * (values.length - 1)))]!;
}
