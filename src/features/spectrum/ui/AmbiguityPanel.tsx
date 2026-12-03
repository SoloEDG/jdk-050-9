import { CheckCircle2, ChevronRight, Crosshair, HelpCircle, Loader2, ShieldQuestion, XCircle } from 'lucide-react';
import type { AmbiguityRow, BoundsResult, HypothesisId, WorkspaceData } from '../model/types';
import { HYPOTHESIS_COLORS } from '../model/scenario';
import type { DrillTarget } from './PeakDrillPanel';

interface Props {
  data: WorkspaceData;
  rows: AmbiguityRow[];
  bounds: BoundsResult | null;
  boundsStatus: 'idle' | 'computing' | 'done';
  selected: HypothesisId;
  onSelect: (id: HypothesisId) => void;
  onDrill: (target: DrillTarget) => void;
}

const STATUS_STYLE: Record<AmbiguityRow['status'], { label: string; cls: string }> = {
  unresolved: { label: '仍无法区分', cls: 'spec-status-amb' },
  resolved: { label: '条件②已区分', cls: 'spec-status-ok' },
  shared: { label: '两响应一致', cls: 'spec-status-shared' },
};

export function AmbiguityPanel({ data, rows, bounds, boundsStatus, selected, onSelect, onDrill }: Props) {
  const statOf = (id: HypothesisId) => data.candidateStats.find(s => s.id === id);

  return (
    <section className="spec-panel spec-ambiguity" aria-label="歧义判定">
      <div className="spec-panel-head">
        <h2><ShieldQuestion size={16} /> 合并证据 · 歧义判定</h2>
        <span className="spec-fp mono" title="误差界指纹">
          {boundsStatus === 'computing' && <><Loader2 size={12} className="spec-spin" /> 误差界计算中</>}
          {boundsStatus === 'done' && bounds && <>界指纹 {bounds.fingerprint.slice(0, 6)}</>}
          {boundsStatus === 'idle' && <>待计算</>}
        </span>
      </div>

      <div className="spec-candidate-grid">
        {data.scenario.hypotheses.map(h => {
          const stat = statOf(h.id);
          const p = bounds?.candidateP[h.id];
          const isSelected = selected === h.id;
          const excluded = !h.finalist;
          return (
            <button
              key={h.id}
              className={`spec-candidate ${h.finalist ? 'is-finalist' : 'is-excluded'} ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={isSelected}
              disabled={excluded}
              onClick={() => onSelect(h.id)}
              title={excluded ? `${h.title}已被条件②排除` : `在图上切换到${h.title}并重新预测两份观测`}
            >
              <span className="spec-cand-top">
                <i className="spec-cand-dot" style={{ background: HYPOTHESIS_COLORS[h.id] }} />
                <b>{h.title}</b>
                {h.finalist
                  ? (isSelected ? <CheckCircle2 size={15} style={{ color: HYPOTHESIS_COLORS[h.id] }} /> : <ChevronRight size={15} />)
                  : <XCircle size={15} className="spec-excluded-icon" />}
              </span>
              <span className="spec-cand-sub">{h.subtitle}</span>
              <span className="spec-cand-meta mono">
                ΔG²合={stat ? stat.joint.toFixed(0) : '—'}
                {p !== undefined && <span className={p >= 0.05 ? 'spec-p-ok' : 'spec-p-no'}> · p={p < 0.01 ? '<0.01' : p.toFixed(2)}</span>}
                {boundsStatus === 'computing' && p === undefined && <span> · <Loader2 size={10} className="spec-spin" /></span>}
              </span>
              <span className={`spec-cand-verdict ${excluded ? 'spec-verdict-out' : isSelected ? 'spec-verdict-on' : 'spec-verdict-maybe'}`}>
                {excluded ? '条件②排除高能 3.125 MeV' : isSelected ? '当前图上方案 · 仍可行' : '仍可行 · 点击切换'}
              </span>
            </button>
          );
        })}
      </div>
      <p className="spec-method-note">
        <HelpCircle size={12} />
        可行性由“标定重抽样 + 研究泊松”联合 bootstrap 判定（p≥0.05 视为与两份观测相容）。甲/乙是合并证据后仅剩的两套可行源谱。
      </p>

      <div className="spec-rows">
        {rows.map(row => {
          const st = STATUS_STYLE[row.status];
          return (
            <article key={row.group} className={`spec-ambig-row spec-row-${row.status}`}>
              <div className="spec-row-head">
                <h3>{row.title}</h3>
                <span className={`spec-status-badge ${st.cls}`}>{st.label}</span>
              </div>
              <p className="spec-row-evidence">{row.evidence}</p>
              <div className="spec-dg-chips mono">
                <span>条件① ΔG² = {row.deltaG[0].toFixed(1)}</span>
                <span>条件② ΔG² = {row.deltaG[1].toFixed(1)}</span>
              </div>
              <div className="spec-position-chips">
                {row.positions.map(pos => (
                  <button key={`${pos.hyp}-${pos.bin}`}
                    className="spec-pos-chip"
                    style={{ borderColor: HYPOTHESIS_COLORS[pos.hyp], color: HYPOTHESIS_COLORS[pos.hyp] }}
                    onClick={() => onDrill({ group: row.group, hyp: pos.hyp, bin: pos.bin, ci: row.group === 'low' ? 0 : 1 })}
                    title="查看该峰参与响应计算的标定事件与漏检依据">
                    <Crosshair size={12} /> {pos.label}
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
