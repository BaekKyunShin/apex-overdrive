import type { Vehicle } from '../../sim/vehicle/vehicle';

/** M1 임시 계기판: 속도·기어·RPM 막대. M3에서 정식 HUD로 교체한다. */
export class MiniHud {
  private readonly speed: HTMLDivElement;
  private readonly gear: HTMLDivElement;
  private readonly rpmFill: HTMLDivElement;
  private readonly flags: HTMLDivElement;

  constructor(parent: HTMLElement) {
    const root = document.createElement('div');
    root.style.cssText =
      'position:absolute;right:36px;bottom:30px;text-align:right;font-family:var(--font-display);color:#fff;' +
      'text-shadow:0 2px 12px rgba(0,0,0,.6);pointer-events:none';
    root.innerHTML = `
      <div style="display:flex;align-items:flex-end;justify-content:flex-end;gap:14px">
        <div data-gear style="font-size:44px;font-weight:700;font-style:italic;color:var(--accent);line-height:1">1</div>
        <div><div data-speed class="num" style="font-size:86px;font-weight:700;font-style:italic;line-height:.9">0</div>
        <div style="font-size:14px;letter-spacing:.3em;opacity:.7">KM/H</div></div>
      </div>
      <div style="margin-top:8px;width:260px;height:6px;background:rgba(255,255,255,.15);margin-left:auto;transform:skewX(-20deg)">
        <div data-rpm style="height:100%;width:0;background:linear-gradient(90deg,#34e0ff,#fff 70%,#ff2a3c)"></div>
      </div>
      <div data-flags style="margin-top:6px;font-size:12px;letter-spacing:.15em;opacity:.8;min-height:16px"></div>`;
    parent.appendChild(root);
    this.speed = root.querySelector('[data-speed]')!;
    this.gear = root.querySelector('[data-gear]')!;
    this.rpmFill = root.querySelector('[data-rpm]')!;
    this.flags = root.querySelector('[data-flags]')!;
  }

  update(v: Vehicle): void {
    this.speed.textContent = String(Math.round(Math.abs(v.speed) * 3.6));
    const g = v.gearbox.gear;
    this.gear.textContent = g === -1 ? 'R' : String(g);
    const e = v.params.engine;
    const t = e.electric ? Math.min(1, v.rpm / e.redlineRpm) : (v.rpm - e.idleRpm) / (e.redlineRpm - e.idleRpm);
    this.rpmFill.style.width = `${Math.max(0, Math.min(1, t)) * 100}%`;
    const tags: string[] = [];
    if (v.drifting) tags.push('DRIFT');
    if (v.nitroActive) tags.push('NITRO');
    if (v.airborne) tags.push('AIR');
    this.flags.textContent = tags.join('  ');
  }
}
