import './settings.css';
import { field, fieldHint, segmented, type Choice } from '../../kit/parts';
import { ASSIST_CHOICES, QUALITY_CHOICES, VOLUME_CHOICES } from '../model';
import type { ScreenRender } from '../types';
import { MOVE_ALL, SELECT, backPrompt, frame } from './common';

/** 설정: 그래픽 품질·주행 보조·소리 크기. 고르는 즉시 저장한다. */
export const settings: ScreenRender = (ctx, root) => {
  const save = ctx.save;
  const s = save.data.settings;
  const body = frame(root, '설정');
  body.classList.add('mn-settings');

  const row = <T>(label: string, choices: readonly Choice<T>[], value: T, onChange: (v: T) => void, hint?: string): void => {
    const r = field(body, label, 'k-enter');
    segmented(r, { label, choices, value, onChange });
    if (hint) fieldHint(r, hint);
  };

  row('그래픽 품질', QUALITY_CHOICES, s.quality, (v) => save.update((d) => (d.settings.quality = v)), '높음·중간은 해상도 자동 조절로 60fps를 유지합니다. 다음 실행부터 적용됩니다.');
  row('주행 보조', ASSIST_CHOICES, s.assists, (v) => save.update((d) => (d.settings.assists = v)), '전체는 ABS·구동력 제어·자세 제어·드리프트 보조를 모두 켭니다. 드리프트만은 ABS와 드리프트 보조만 남깁니다.');
  row('소리 크기', VOLUME_CHOICES, s.volume, (v) => save.update((d) => (d.settings.volume = v)));

  return { prompts: [MOVE_ALL, SELECT, backPrompt(ctx)] };
};
