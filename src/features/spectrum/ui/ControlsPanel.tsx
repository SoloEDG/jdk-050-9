import { Dices, RotateCcw, CheckCircle2, Loader2, ListOrdered, SlidersHorizontal } from 'lucide-react';
import type { SpectrumSettings, WorkspaceData } from '../model/types';
import { EXAMPLE_SCENARIO } from '../model/scenario';

interface Props {
  settings: SpectrumSettings;
  onChange: (patch: Partial<SpectrumSettings>) => void;
  onReset: () => void;
  onRandomSeed: () => void;
  data: WorkspaceData;
  boundsStatus: 'idle' | 'computing' | 'done';
}

const STEPS = [
  { key: 'calib', title: '已知能量样本标定', detail: '每档能量采 n 个已知样本，估计迁移+漏检响应' },
  { key: 'observe', title: '双条件研究观测', detail: '同一混合源在两组磁场/阈值下各采一份直方图' },
  { key: 'invert', title: '联合非负恢复', detail: '两份响应堆叠的泊松 EM，x ≥ 0 同时拟合' },
  { key: 'bounds', title: '误差界与歧义判定', detail: '标定+研究联合 bootstrap，重演同一界' },
] as const;

export function ControlsPanel({ settings, onChange, onReset, onRandomSeed, data, boundsStatus }: Props) {
  const stepState = (key: string): 'done' | 'active' | 'pending' => {
    if (key === 'calib' || key === 'observe' || key === 'invert') return 'done';
    return boundsStatus === 'done' ? 'done' : boundsStatus === 'computing' ? 'active' : 'pending';
  };

  return (
    <aside className="spec-controls" aria-label="工作区设置">
      <div className="spec-column-heading"><SlidersHorizontal size={14} /> 反演设置与流程</div>

      <section className="spec-section">
        <h2>示例场景</h2>
        <p className="spec-scenario-title">{EXAMPLE_SCENARIO.title}</p>
        <p className="spec-scenario-desc">{EXAMPLE_SCENARIO.description}</p>

        <label className="spec-line-field">
          <span>随机种子</span>
          <input type="number" aria-label="随机种子" min={0} max={4294967295} step={1}
            value={settings.seed}
            onChange={e => onChange({ seed: Math.max(0, Math.min(4294967295, Math.floor(Number(e.target.value) || 0))) })} />
          <button className="icon" type="button" aria-label="随机换种子" title="随机换一组种子（故事结构保持）" onClick={onRandomSeed}><Dices size={15} /></button>
        </label>
        <button className="spec-reset" type="button" onClick={onReset}><RotateCcw size={13} /> 恢复示例默认参数</button>

        <label className="spec-range">
          <span>每档标定样本数 <output className="mono">{settings.calibPerBin}</output></span>
          <input type="range" aria-label="每档标定样本数" min={400} max={4000} step={200}
            value={settings.calibPerBin} onChange={e => onChange({ calibPerBin: +e.target.value })} />
          <small>越大，响应列估计越稳；改后全部标定与误差界按同种子重算。</small>
        </label>
        <label className="spec-range">
          <span>Bootstrap 重复次数 <output className="mono">{settings.bootstrapCount}</output></span>
          <input type="range" aria-label="Bootstrap 重复次数" min={40} max={240} step={20}
            value={settings.bootstrapCount} onChange={e => onChange({ bootstrapCount: +e.target.value })} />
        </label>
        <label className="spec-range">
          <span>联合 EM 迭代 <output className="mono">{settings.iterationCount}</output></span>
          <input type="range" aria-label="联合 EM 迭代次数" min={80} max={500} step={20}
            value={settings.iterationCount} onChange={e => onChange({ iterationCount: +e.target.value })} />
        </label>
      </section>

      <section className="spec-section">
        <h2><ListOrdered size={15} /> 处理流程</h2>
        <ol className="spec-steps">
          {STEPS.map((step, i) => {
            const state = stepState(step.key);
            return (
              <li key={step.key} className={`spec-step is-${state}`}>
                <span className="spec-step-mark">
                  {state === 'done' ? <CheckCircle2 size={15} /> : state === 'active' ? <Loader2 size={15} className="spec-spin" /> : <b className="mono">{i + 1}</b>}
                </span>
                <div><strong>{step.title}</strong><small>{step.detail}</small></div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="spec-section">
        <h2>两种探测条件与标定结果</h2>
        {data.responses.map(resp => {
          const c = resp.condition;
          const efficiency = resp.totalDetected / resp.totalEvents;
          return (
            <article key={c.id} className="spec-condition-card" style={{ borderLeftColor: c.color }}>
              <header>
                <span className="spec-badge" style={{ background: c.color }}>{c.tag}</span>
                <strong>{c.name}</strong>
              </header>
              <dl className="spec-cond-params">
                <div><dt>磁场</dt><dd className="mono">{c.fieldTesla.toFixed(1)} T</dd></div>
                <div><dt>触发阈值</dt><dd className="mono">{c.thresholdMeV.toFixed(2)} MeV</dd></div>
                <div><dt>迁移 σ</dt><dd className="mono">{c.migrationSigma.toFixed(2)} MeV</dd></div>
                <div><dt>场偏置</dt><dd className="mono">{c.shiftMeV > 0 ? '+' : ''}{c.shiftMeV.toFixed(2)} MeV</dd></div>
              </dl>
              <p className="spec-cond-summary">{c.summary}</p>
              <div className="spec-calib-stats mono">
                <span>样本 {resp.totalEvents}</span>
                <span>检出 {resp.totalDetected}</span>
                <span>总效率 {(efficiency * 100).toFixed(1)}%</span>
              </div>
            </article>
          );
        })}
      </section>
    </aside>
  );
}
