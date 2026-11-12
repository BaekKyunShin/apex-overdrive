import './records.css';
import { h } from '../../kit/dom';
import { cells } from '../../kit/parts';
import { careerCells, recordRows } from '../model';
import type { ScreenRender } from '../types';
import { backPrompt, frame } from './common';

/** 기록: 트랙별 최고 랩 + 통계 3칸. 고를 것이 없는 화면이라 뒤로 가기만 있다. */
export const records: ScreenRender = (ctx, root) => {
  const data = ctx.save.data;
  const body = frame(root, '기록');
  body.classList.add('mn-records');

  const rows = recordRows(data);
  const table = h('div', 'mn-records__table k-enter', body);
  for (const r of rows) {
    const row = h('div', 'mn-record', table);
    h('span', 'mn-record__k', row, r.track);
    h('span', `mn-record__v k-num${r.has ? '' : ' is-empty'}`, row, r.time);
    h('span', 'mn-record__m', row, r.has ? [r.car, r.conditions, r.date].filter(Boolean).join('  ·  ') : '');
  }
  if (!rows.some((r) => r.has)) h('p', 'mn-note k-enter', body, '레이스를 완주하면 그 트랙의 최고 랩이 여기에 남습니다.');

  cells(body, careerCells(data.stats), 'mn-records__career k-enter');
  if (!ctx.save.persistent) h('p', 'mn-warn k-enter', body, '이 브라우저에서는 기록을 저장할 수 없어 창을 닫으면 사라집니다.');

  return { prompts: [backPrompt(ctx)] };
};
