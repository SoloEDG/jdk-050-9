import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Crosshair, FlaskConical, X } from 'lucide-react';
import type { AmbiguityRow, HypothesisId, PeakGroupId, WorkspaceData } from '../model/types';
import { PEAK_GROUPS } from '../lib/ambiguity';
import { calibrationColumnEvents } from '../lib/response';
import { EnergyHistogram } from './charts';

export interface DrillTarget {
  group: PeakGroupId | null;
  hyp: HypothesisId;
  bin: number;
  ci: 0 | 1;
}

interface Props {
  data: WorkspaceData;
  row: AmbiguityRow | undefined;
  target: DrillTarget | null;
  onClose: () => void;
}

const TABLE_LIMIT = 80;

export function PeakDrillPanel({ data, row, target, onClose }: Props) {
  const [ci, setCi] = useState<0 | 1>(0);
  const [tab, setTab] = useState<'calib' | 'research'>('calib');

  useEffect(() => {
    if (target) {
      setCi(target.ci);
      setTab('calib');
    }
  }, [target]);

  const group = target?.group ? PEAK_GROUPS[target.group] : null;
  const response = target ? data.responses[ci] : null;
  const column = target ? data.responses[ci].columns[target.bin] : null;

  const calibEvents = useMemo(
    () => (target ? calibrationColumnEvents(data.scenario, ci, target.bin) : []),
    [data.scenario, target, ci],
  );

  const researchEvents = useMemo(() => {
    if (!target) return [];
    if (!group) return data.researchEvents[ci].filter(e => e.trueBin === target.bin);
    return data.researchEvents[ci].filter(e => group.windowBins.includes(e.trueBin));
  }, [data.researchEvents, target, group, ci]);

  if (!target || !response || !column) {
    return (
      <section className="spec-panel spec-drill spec-drill-empty" aria-label="峰证据核查">
        <h2><Crosshair size={16} /> 峰证据核查</h2>
        <p className="spec-empty-hint">点击源谱上的峰标记、歧义表中的峰行或响应热图的任意一列，这里会回到参与响应计算的标定事件、研究事件与漏检依据。</p>
      </section>
    );
  }

  const cond = response.condition;
  const pctValues = response.r.map(rowValues => rowValues[target.bin] * 100);
  const researchDetected = researchEvents.filter(e => e.detected).length;
  const researchMissed = researchEvents.length - researchDetected;
  const reasonEntries = Object.entries(column.missByReason).sort((a, b) => b[1] - a[1]);
  const researchReasons = new Map<string, number>();
  for (const e of researchEvents) {
    if (!e.detected) researchReasons.set(e.reason, (researchReasons.get(e.reason) ?? 0) + 1);
  }
  const tableRows = tab === 'calib' ? calibEvents : researchEvents;

  return (
    <section className="spec-panel spec-drill" aria-label="峰证据核查">
      <div className="spec-drill-head">
        <h2><Crosshair size={16} /> 峰证据核查</h2>
        <button className="icon spec-close" aria-label="关闭核查" onClick={onClose}><X size={15} /></button>
      </div>

      <div className="spec-drill-title">
        <span className="spec-badge" style={{ background: cond.color }}>{cond.tag}</span>
        <strong>{row?.title ?? group?.title ?? `第 ${target.bin + 1} 档响应列`}</strong>
      </div>
      <p className="spec-drill-sub mono">
        {target.hyp} 方案 · 第 {target.bin + 1} 档 · {column.energy.toFixed(3)} MeV
      </p>
      <p className="spec-drill-hint">{group ? group.hint : '该档的经验响应列由已知能量样本估计；下表可逐事件核查。'}</p>

      <div className="spec-segment spec-cond-tabs" role="tablist" aria-label="切换条件">
        {data.scenario.conditions.map((c, i) => (
          <button key={c.id} role="tab" aria-selected={ci === i}
            className={ci === i ? 'is-active' : ''}
            style={ci === i ? { background: c.color, borderColor: c.color } : undefined}
            onClick={() => setCi(i as 0 | 1)}>
            {c.tag}
          </button>
        ))}
      </div>

      <div className="spec-column-stats">
        <div><span>已知样本</span><b className="mono">{column.total}</b></div>
        <div><span>检出</span><b className="mono" style={{ color: cond.darkColor }}>{column.detected}</b></div>
        <div><span>漏检</span><b className="mono" style={{ color: '#b3477a' }}>{column.missed}</b></div>
        <div><span>效率 95% CI</span><b className="mono">{(column.efficiency * 100).toFixed(1)}%<small> [{(column.efficiencyCi[0] * 100).toFixed(1)}, {(column.efficiencyCi[1] * 100).toFixed(1)}]</small></b></div>
      </div>

      <EnergyHistogram
        ariaLabel={`${cond.tag}第 ${target.bin + 1} 档响应列`}
        height={158}
        yLabel="响应概率 %"
        formatY={v => `${v.toFixed(0)}%`}
        yMax={Math.max(10, Math.ceil(Math.max(...pctValues, 1) / 10) * 10)}
        bars={{ values: pctValues, color: cond.color, opacity: 0.75, label: `R[·, k=${target.bin + 1}]` }}
      />

      <div className="spec-miss-basis">
        <h3><AlertTriangle size={13} /> 漏检依据</h3>
        <ul>
          {reasonEntries.length === 0 && <li className="spec-muted">该档标定样本全部检出。</li>}
          {reasonEntries.map(([reason, count]) => (
            <li key={reason}><span>{reason}</span><b className="mono">{count} / {column.total}</b></li>
          ))}
          <li className="spec-miss-research">
            <span>研究采集能量窗{group ? `（档 ${group.windowBins.map(k => k + 1).join('、')}）` : `（第 ${target.bin + 1} 档）`}</span>
            <b className="mono">检出 {researchDetected} · 漏检 {researchMissed}</b>
          </li>
          {[...researchReasons.entries()].map(([reason, count]) => (
            <li key={`r-${reason}`} className="spec-miss-reason"><span>└ {reason}</span><b className="mono">{count}</b></li>
          ))}
        </ul>
      </div>

      <div className="spec-segment spec-table-tabs">
        <button aria-pressed={tab === 'calib'} className={tab === 'calib' ? 'is-active' : ''} onClick={() => setTab('calib')}>
          <FlaskConical size={13} /> 标定事件 {calibEvents.length}
        </button>
        <button aria-pressed={tab === 'research'} className={tab === 'research' ? 'is-active' : ''} onClick={() => setTab('research')}>
          <Crosshair size={13} /> 研究事件 {researchEvents.length}
        </button>
      </div>

      <div className="spec-event-table-wrap">
        <table className="spec-event-table">
          <thead>
            <tr><th>#</th><th>真实/已知 E</th><th>测量 E</th><th>结果</th><th>原因</th></tr>
          </thead>
          <tbody>
            {tableRows.slice(0, TABLE_LIMIT).map((e, i) => (
              <tr key={`${tab}-${e.id ?? i}`} className={e.detected ? '' : 'is-miss'}>
                <td className="mono">{i + 1}</td>
                <td className="mono">{e.trueEnergy.toFixed(3)}</td>
                <td className="mono">{e.measuredEnergy === null ? '—' : e.measuredEnergy.toFixed(3)}</td>
                <td>{e.detected ? <span className="spec-tag spec-tag-ok">检出</span> : <span className="spec-tag spec-tag-miss">漏检</span>}</td>
                <td className="spec-reason-cell">{e.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tableRows.length > TABLE_LIMIT && (
          <p className="spec-table-note">仅显示前 {TABLE_LIMIT} 条；全部事件由记录种子与档位流确定性重演，计数见上方汇总。</p>
        )}
        {tableRows.length === 0 && (
          <p className="spec-table-note">该能量范围在本次{tab === 'calib' ? '标定' : '研究'}采集中没有事件。</p>
        )}
      </div>
    </section>
  );
}
