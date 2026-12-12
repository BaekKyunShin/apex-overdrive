import { LOGO_PATH } from './logo';

/** 로고 원본 주소(배포 기준 경로 아래). */
export function logoUrl(): string {
  return `${import.meta.env.BASE_URL}${LOGO_PATH}`;
}

let loading: Promise<HTMLImageElement> | undefined;
let ready: HTMLImageElement | null = null;

/** 로고 그림을 한 번만 받아 둔다(캔버스에 그리는 트랙 간판용). 실패하면 거절된 약속 — 간판은 먹색 판만 남는다. */
export function loadLogoImage(): Promise<HTMLImageElement> {
  loading ??= (async () => {
    const img = new Image();
    img.decoding = 'async';
    img.src = logoUrl();
    await img.decode();
    ready = img;
    return img;
  })();
  return loading;
}

/** 다 받은 로고 그림. 아직이면 null. */
export function logoImage(): HTMLImageElement | null {
  return ready;
}
