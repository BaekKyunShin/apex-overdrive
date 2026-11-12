import { CARS } from '../src/data/cars';
import { CAR_THUMB, carThumbBox, carThumbUrl } from '../src/data/carThumbs';

/**
 * 차 썸네일 확인 페이지(scripts/assets/car-thumbs.mjs가 구운 public/assets/cars/thumbs/*.webp).
 * 위: 차고 띠처럼 12장을 패널 색(--graphite) 위에 한 줄로 — 바퀴가 접지선 한 줄에 서고 차 크기 차이가 보여야 한다.
 * 아래: 고른 차를 실제 쓰는 크기(레티나 절반 = 480px)로 어두운 패널과 흰 판(포커스 플레이트) 위에.
 * URL: ?car=<id>. 키: ← → 차 변경, B 차체 경계(메타의 x0·x1·y0) 표시.
 */
const app = document.querySelector<HTMLElement>('#app')!;
let index = Math.max(0, CARS.findIndex((c) => c.id === new URLSearchParams(location.search).get('car')));

/** 썸네일 한 장(가로 width CSS px) + 접지선 + 차체 경계. */
function shot(id: string, width: number): HTMLElement {
  const k = width / CAR_THUMB.width;
  const el = document.createElement('span');
  el.className = 'shot';
  const img = document.createElement('img');
  img.src = carThumbUrl(id);
  img.width = width;
  img.height = Math.round(CAR_THUMB.height * k);
  img.alt = id;
  const ground = document.createElement('i');
  ground.className = 'ground';
  ground.style.top = `${CAR_THUMB.groundY * k}px`;
  el.append(img, ground);
  const b = carThumbBox(id);
  if (b) {
    const box = document.createElement('i');
    box.className = 'box';
    box.style.cssText = `left:${b.x0 * k}px;top:${b.y0 * k}px;width:${(b.x1 - b.x0) * k}px;height:${(CAR_THUMB.groundY - b.y0) * k}px`;
    el.append(box);
  }
  return el;
}

function render(): void {
  const car = CARS[index]!;
  const strip = document.createElement('div');
  strip.className = 'strip';
  CARS.forEach((c, i) => {
    const cell = document.createElement('button');
    cell.className = i === index ? 'cell is-selected' : 'cell';
    cell.append(shot(c.id, CAR_THUMB.width / 4), `${c.brand} ${c.model}`);
    cell.addEventListener('click', () => {
      index = i;
      render();
    });
    strip.append(cell);
  });
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.append(strip);

  const detail = document.createElement('section');
  detail.className = 'detail';
  for (const kind of ['panel', 'paper']) {
    const plate = document.createElement('div');
    plate.className = `plate ${kind}`;
    const title = document.createElement('h2');
    title.textContent = `${car.brand} ${car.model}`;
    const note = document.createElement('small');
    const b = carThumbBox(car.id);
    note.textContent = `${CAR_THUMB.width}×${CAR_THUMB.height}px · ${CAR_THUMB.pxPerMeter}px/m · 접지선 y ${CAR_THUMB.groundY}` + (b ? ` · 차체 x ${b.x0}~${b.x1}, y ${b.y0}~` : ' · 썸네일 없음');
    plate.append(title, shot(car.id, CAR_THUMB.width / 2), note);
    detail.append(plate);
  }
  app.replaceChildren(panel, detail);
  strip.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowRight') index = (index + 1) % CARS.length;
  else if (e.code === 'ArrowLeft') index = (index - 1 + CARS.length) % CARS.length;
  else if (e.code === 'KeyB') document.body.classList.toggle('show-box');
  else return;
  render();
});

render();
document.documentElement.dataset.ready = '1';
