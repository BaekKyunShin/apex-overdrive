import './setup.css';
import { TRACKS } from '../../../data/tracks';
import { h } from '../../kit/dom';
import { button, field, segmented, type Choice } from '../../kit/parts';
import { LAP_CHOICES, OPPONENT_CHOICES, TIME_CHOICES, WEATHER_CHOICES, nextRace } from '../model';
import type { ScreenRender } from '../types';
import { MOVE_ALL, SELECT, backPrompt, frame } from './common';

/** 고를 수 있는 트랙(지금은 도심 서킷만 — 시험 트랙은 개발용). */
const TRACK_CHOICES: readonly Choice<string>[] = TRACKS.filter((t) => t.id === 'city').map((t) => ({ value: t.id, label: t.name.ko }));

/**
 * 레이스 설정: 트랙·시간대·날씨·랩·상대를 세그먼트로 고른다. 시간대·날씨는 고르는 즉시 배경 장면에 적용된다.
 * 처음 포커스는 출발 버튼(메인에서 Enter 두 번이면 달린다).
 */
export const setup: ScreenRender = (ctx, root) => {
  const save = ctx.save;
  const last = save.data.last;
  const body = frame(root, '레이스 설정');
  body.classList.add('mn-setup');

  const row = <T>(label: string, choices: readonly Choice<T>[], value: T, onChange: (v: T) => void): void => {
    segmented(field(body, label, 'k-enter'), { label, choices, value, onChange });
  };
  const preview = (): void => ctx.on.previewConditions(save.data.last.timeOfDay, save.data.last.weather);

  row('트랙', TRACK_CHOICES, last.trackId, (v) => {
    save.update((d) => (d.last.trackId = v));
    drawBest();
  });
  row('시간대', TIME_CHOICES, last.timeOfDay, (v) => {
    save.update((d) => (d.last.timeOfDay = v));
    preview();
  });
  row('날씨', WEATHER_CHOICES, last.weather, (v) => {
    save.update((d) => (d.last.weather = v));
    preview();
  });
  row('랩 수', LAP_CHOICES, last.laps, (v) => save.update((d) => (d.last.laps = v)));
  row('상대 차', OPPONENT_CHOICES, last.opponents, (v) => save.update((d) => (d.last.opponents = v)));

  const carRow = field(body, '차', 'k-enter');
  h('span', 'mn-setup__car', carRow, `${ctx.car.brand} ${ctx.car.model}`);

  const bestRow = field(body, '최고 랩', 'k-enter');
  const best = h('span', 'mn-setup__best k-num', bestRow);
  const drawBest = (): void => {
    const lap = nextRace(save.data).bestLap;
    best.textContent = lap ?? '아직 기록 없음';
    best.classList.toggle('is-empty', lap === null);
  };
  drawBest();

  // 버튼 줄: 위의 세그먼트 줄에서 내려오면 가까운 버튼이 아니라 출발이 포커스를 받는다.
  const actions = h('div', 'mn-setup__actions k-enter', body);
  actions.dataset.navGroup = '';
  const go = button(actions, '출발', () => ctx.startRace(), 'go');
  go.dataset.navEntry = '';
  button(actions, '차 바꾸기', () => ctx.go('garage'));

  return {
    prompts: [MOVE_ALL, SELECT, backPrompt(ctx)],
    focus: go,
  };
};
