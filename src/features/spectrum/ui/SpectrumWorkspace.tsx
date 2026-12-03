import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Layers, Waves } from 'lucide-react';
import { WorkspaceSwitch } from '../../../app/WorkspaceSwitch';
import type {
  BoundsResult,
  HypothesisId,
  PeakGroupId,
  SpectrumRecord,
  SpectrumSettings,
  WorkspaceData,
} from '../model/types';
import { HYPOTHESIS_COLORS, getHypothesis } from '../model/scenario';
import { buildAmbiguityRows } from '../lib/ambiguity';
import { buildWorkspaceData, computeBounds, toBoundsSnapshot } from '../lib/analysis';
import { predictWith } from '../lib/invert';
import {
  makeSpectrumRecord,
  readSpectrumRecords,
  upsertSpectrumRecord,
  writeSpectrumRecords,
  DEFAULT_SETTINGS,
} from '../model/records';
import { importSpectrumRecord } from '../lib/exchange';
import { EnergyHistogram, ResponseHeatmap, type PeakMarker } from './charts';
import { ControlsPanel } from './ControlsPanel';
import { AmbiguityPanel } from './AmbiguityPanel';
import { PeakDrillPanel, type DrillTarget } from './PeakDrillPanel';
import { SpectrumRecordsPanel, type ReplayStatus } from './SpectrumRecordsPanel';
import '../spectrum.css';

type BoundsStatus = 'idle' | 'computing' | 'done';

function groupForBin(k: number): PeakGroupId | null {
  if (k === 4 || k === 5) return 'low';
  if (k === 12 || k === 13) return 'high';
  if (k === 16) return 'ref';
  return null;
}

/** 热图列点击时，按该档对应的示例方案标注核查上下文。 */
function hypForBin(k: number, fallback: HypothesisId): HypothesisId {
  if (k === 4) return 'A';
  if (k === 5) return 'B';
  if (k === 12) return 'C';
  if (k === 13 || k === 16) return 'A';
  return fallback;
}

export function SpectrumWorkspace({ onSwitchWorkspace }: { onSwitchWorkspace: (workspace: 'chamber') => void }) {
  const [settings, setSettings] = useState<SpectrumSettings>(DEFAULT_SETTINGS);
  const [selected, setSelected] = useState<HypothesisId>('A');
  const [drill, setDrill] = useState<DrillTarget | null>(null);
  const [bounds, setBounds] = useState<BoundsResult | null>(null);
  const [boundsStatus, setBoundsStatus] = useState<BoundsStatus>('idle');
  const [library, setLibrary] = useState(() => readSpectrumRecords());
  const [status, setStatus] = useState('');
  const [replay, setReplay] = useState<ReplayStatus | null>(null);
  const boundsToken = useRef(0);
  const pendingReplay = useRef<SpectrumRecord | null>(null);

  const data: WorkspaceData = useMemo(() => buildWorkspaceData(settings), [settings]);
  const rows = useMemo(() => buildAmbiguityRows(data), [data]);
  const selectedHyp = getHypothesis(data.scenario, selected);

  // 误差界 bootstrap（防抖 + 令牌，避免拖动滑块时重复计算）。
  useEffect(() => {
    const token = ++boundsToken.current;
    setBoundsStatus('computing');
    const timer = window.setTimeout(() => {
      try {
        const result = computeBounds(data);
        if (token !== boundsToken.current) return;
        setBounds(result);
        setBoundsStatus('done');
        const pending = pendingReplay.current;
        if (pending?.bounds) {
          const match = result.fingerprint === pending.bounds.fingerprint;
          setReplay({
            recordId: pending.id,
            match,
            stored: pending.bounds.fingerprint.slice(0, 8),
            recomputed: result.fingerprint.slice(0, 8),
            message: match
              ? '记录保存的种子、样本数与 bootstrap 参数已原样重演，逐档误差界与候选 p 值一致。'
              : '参数相同但指纹不同（可能来自不同代码版本）；当前误差界以本次重算为准。',
          });
          pendingReplay.current = null;
        }
      } catch (error) {
        if (token === boundsToken.current) {
          setBoundsStatus('idle');
          setStatus(`误差界计算失败：${(error as Error).message}`);
        }
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [data]);

  function patchSettings(patch: Partial<SpectrumSettings>) {
    setSettings(prev => ({ ...prev, ...patch }));
    setReplay(null);
  }
  function resetExample() {
    setSettings(DEFAULT_SETTINGS);
    setSelected('A');
    setDrill(null);
    setReplay(null);
    pendingReplay.current = null;
    setStatus('已恢复双响应歧义示例默认参数');
  }
  function randomSeed() {
    patchSettings({ seed: Math.floor(Math.random() * 1_000_000_000) });
  }

  function pickColumn(ci: 0 | 1, k: number, hyp: HypothesisId = selected) {
    setDrill({ group: groupForBin(k), hyp, bin: k, ci });
  }

  function saveRecord(title: string) {
    const record = makeSpectrumRecord(
      title,
      settings,
      selected,
      boundsStatus === 'done' && bounds ? toBoundsSnapshot(bounds) : null,
      {
        jointFit: data.jointFit,
        rows,
        candidateP: bounds?.candidateP ?? { A: 0, B: 0, C: 0, D: 0 },
      },
    );
    const records = upsertSpectrumRecord(record, library.records);
    try {
      writeSpectrumRecords(records);
      setLibrary({ records, message: '' });
      setStatus(bounds ? '记录已保存：含种子与误差界指纹，可随时重演' : '记录已保存（误差界仍在计算，稍后可再保存一次）');
    } catch {
      setLibrary({ records, message: '本地存储空间不足，记录已在当前列表中，可下载 JSON 归档' });
      setStatus('本地存储失败，请使用下载归档');
    }
  }

  function openRecord(record: SpectrumRecord) {
    pendingReplay.current = record;
    setSettings(record.settings);
    setSelected(record.selected === 'A' || record.selected === 'B' ? record.selected : 'A');
    setDrill(null);
    setReplay(null);
    setStatus(`已恢复记录《${record.title}》，正在按种子 ${record.settings.seed} 重演误差界…`);
  }

  async function readRecord(file: File) {
    try {
      const record = await importSpectrumRecord(file);
      const records = upsertSpectrumRecord(record, library.records);
      writeSpectrumRecords(records);
      setLibrary({ records, message: '记录已导入' });
      openRecord(record);
    } catch (error) {
      setStatus((error as Error).message);
    }
  }

  function removeRecord(id: string) {
    const records = library.records.filter(r => r.id !== id);
    try { writeSpectrumRecords(records); } catch { /* 忽略存储异常 */ }
    setLibrary(prev => ({ ...prev, records }));
    setStatus('记录已删除');
  }

  // 源谱图峰标记：当前方案的三个峰 + 另一套可行方案的低能竞争峰（空心）。
  const sourcePeaks: PeakMarker[] = selectedHyp.peaks.map(p => ({
    bin: p.bin,
    value: selectedHyp.spectrum[p.bin],
    color: HYPOTHESIS_COLORS[selected],
    label: p.energy.toFixed(2),
    active: drill?.bin === p.bin && drill.hyp === selected,
    onPick: () => setDrill({ group: p.group, hyp: selected, bin: p.bin, ci: p.group === 'low' ? 0 : 1 }),
  }));
  const otherFinalist: HypothesisId = selected === 'A' ? 'B' : 'A';
  const otherHyp = getHypothesis(data.scenario, otherFinalist);
  const otherLow = otherHyp.peaks[0];
  sourcePeaks.push({
    bin: otherLow.bin,
    value: otherHyp.spectrum[otherLow.bin],
    color: HYPOTHESIS_COLORS[otherFinalist],
    label: `${otherFinalist} ${otherLow.energy.toFixed(2)}`,
    hollow: true,
    active: drill?.bin === otherLow.bin && drill.hyp === otherFinalist,
    onPick: () => setDrill({ group: 'low', hyp: otherFinalist, bin: otherLow.bin, ci: 0 }),
  });

  const divisionDisplay = data.division.values.map(v => (v === null ? 0 : Math.min(v, 1600)));
  const divisionPeaks = data.division.blownBins.map(b => ({
    bin: b.k,
    value: Math.min(b.corrected, 1600),
    color: '#b3477a',
    label: `${b.k + 1}档 ×${Math.round(b.corrected)}`,
    onPick: () => pickColumn(1, b.k),
  }));
  const averageMarkers = [
    { bin: 4, hyp: 'A' as HypothesisId, label: 'L₁ 甲位', color: HYPOTHESIS_COLORS.A },
    { bin: 5, hyp: 'B' as HypothesisId, label: 'L₂ 乙位', color: HYPOTHESIS_COLORS.B },
    { bin: 12, hyp: 'C' as HypothesisId, label: 'H₁ 丙位', color: HYPOTHESIS_COLORS.C },
  ].map(m => ({
    bin: m.bin,
    value: data.averageFit[m.bin],
    color: m.color,
    label: m.label,
    onPick: () => pickColumn(0, m.bin, m.hyp),
  }));

  const drillRow = drill ? rows.find(r => r.group === drill.group) : undefined;

  function pickSourceBin(k: number) {
    const group = groupForBin(k);
    setDrill({ group, hyp: selected, bin: k, ci: group === 'high' ? 1 : 0 });
  }

  return (
    <main className="lab spec-lab" data-testid="spectrum-workspace">
      <header className="topbar spec-topbar">
        <div className="brand">
          <div className="brand-icon spec-brand-icon"><BarChart3 size={25} /></div>
          <div>
            <span className="edition mono">SPECTRUM INVERSION / JDK-021</span>
            <h1>真实能谱反演工作区</h1>
          </div>
        </div>
        <div className="spec-top-actions">
          <WorkspaceSwitch value="spectrum" onChange={workspace => { if (workspace === 'chamber') onSwitchWorkspace('chamber'); }} />
          <div className="stage-state mono">
            <Activity size={12} />
            {boundsStatus === 'done' && bounds
              ? `误差界 B=${bounds.bootstrapCount} · ${bounds.fingerprint.slice(0, 6)}`
              : boundsStatus === 'computing' ? '联合反演与误差界计算中' : '就绪'}
          </div>
        </div>
      </header>

      <div className="spec-workbench">
        <ControlsPanel
          settings={settings}
          onChange={patchSettings}
          onReset={resetExample}
          onRandomSeed={randomSeed}
          data={data}
          boundsStatus={boundsStatus}
        />

        <div className="spec-stage">
          <section className="spec-card">
            <div className="spec-card-head">
              <h2><Waves size={16} /> 源谱恢复 · 切换两套仍可行的方案</h2>
              <div className="spec-hyp-switch" role="group" aria-label="切换可行源谱并重新预测观测">
                {(['A', 'B'] as HypothesisId[]).map(id => {
                  const hyp = getHypothesis(data.scenario, id);
                  return (
                    <button key={id} type="button" aria-pressed={selected === id}
                      data-testid={`hypothesis-switch-${id}`}
                      className={selected === id ? 'is-active' : ''}
                      style={selected === id ? { background: HYPOTHESIS_COLORS[id], borderColor: HYPOTHESIS_COLORS[id] } : undefined}
                      onClick={() => setSelected(id)}>
                      {hyp.title} · {id === 'A' ? '低峰 1.125' : '低峰 1.375'} MeV
                    </button>
                  );
                })}
              </div>
            </div>
            <EnergyHistogram
              ariaLabel="源谱：联合非负恢复、95% 误差带与选中可行方案"
              height={286}
              yLabel="源计数"
              bars={{ values: data.jointFit, color: '#356851', opacity: 0.5, label: '联合恢复 x̂（联合 EM）' }}
              bands={bounds ? [{ low: bounds.low, high: bounds.high, color: '#2f9e7e' }] : []}
              series={[{ values: selectedHyp.spectrum, color: HYPOTHESIS_COLORS[selected], label: `${selectedHyp.title}（切换后重绘）`, width: 2.4 }]}
              peaks={sourcePeaks}
              selectedBin={drill?.bin ?? null}
              onPickBin={pickSourceBin}
            />
            <div className="spec-legend">
              <span><i style={{ background: '#356851' }} />联合恢复柱</span>
              <span><i className="spec-legend-band" />95% bootstrap 误差带</span>
              <span><i style={{ background: HYPOTHESIS_COLORS[selected] }} />{selectedHyp.title} 源谱阶梯</span>
              <span className="spec-legend-hint">点击菱形峰或柱档 → 核查参与计算的事件与漏检依据</span>
            </div>
          </section>

          <section className="spec-card">
            <div className="spec-card-head">
              <h2><Layers size={16} /> 响应矩阵：先用已知能量样本标定每种条件</h2>
              <span className="spec-card-note mono">每档 {settings.calibPerBin} 样本 · 点击热图列核查</span>
            </div>
            <div className="spec-heat-row">
              <ResponseHeatmap response={data.responses[0]} selectedK={drill?.ci === 0 ? drill.bin : null} onPickColumn={k => pickColumn(0, k, hypForBin(k, selected))} />
              <ResponseHeatmap response={data.responses[1]} selectedK={drill?.ci === 1 ? drill.bin : null} onPickColumn={k => pickColumn(1, k, hypForBin(k, selected))} />
            </div>
            <p className="spec-card-footnote">
              条件①第 4/5 列与第 12/13 列几乎重合——两对相邻峰在该响应下不可区分；条件②低能列趋近全零（阈值漏检），高能列沿 −0.42 MeV 场偏置与迁移带展开。
            </p>
          </section>

          {([0, 1] as const).map(ci => (
            <ObservationCard
              key={ci}
              data={data}
              ci={ci}
              selected={selected}
              drillBin={drill?.ci === ci ? drill.bin : null}
              onPickBin={k => pickColumn(ci, k)}
            />
          ))}

          <section className="spec-card spec-naive-card">
            <div className="spec-card-head">
              <h2><AlertTriangle size={16} className="spec-warn-icon" /> 两种朴素做法为何会误导（实时计算对照）</h2>
            </div>
            <div className="spec-naive-grid">
              <div className="spec-naive-col">
                <h3>逐档除效率 x[k] = y₂[k] / η₂[k]</h3>
                <EnergyHistogram
                  ariaLabel="逐档除效率结果与零响应假峰"
                  height={218}
                  yLabel="校正计数（截断）"
                  yMax={1600}
                  formatY={v => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
                  bars={{ values: divisionDisplay, color: '#b3477a', opacity: 0.72, label: '逐档除法（>1600 截断）' }}
                  infiniteBins={data.division.fakeBins.map(f => ({ k: f.k, label: '∞' }))}
                  peaks={divisionPeaks}
                  onPickBin={k => pickColumn(1, k)}
                />
                <ul className="spec-naive-warn">
                  <li>零响应档（η=0）却收到跨档迁移计数：
                    {data.division.fakeBins.length
                      ? data.division.fakeBins.map(f => <b key={f.k} className="mono">第{f.k + 1}档(y={f.observed})→∞</b>)
                      : '本次无'}
                  </li>
                  <li>极小效率档被放大：
                    {data.division.blownBins.length
                      ? data.division.blownBins.slice(0, 4).map(b => <b key={b.k} className="mono">第{b.k + 1}档→{Math.round(b.corrected)}</b>)
                      : '无'}
                  </li>
                  <li>把迁移矩阵当成对角效率，假峰完全是除法在零分母上制造的。</li>
                </ul>
              </div>
              <div className="spec-naive-col">
                <h3>两响应各自拟合后再平均</h3>
                <EnergyHistogram
                  ariaLabel="两个单响应拟合的平均解"
                  height={218}
                  yLabel="平均源计数"
                  bars={{ values: data.averageFit, color: '#6f6390', opacity: 0.7, label: '(x①+x②)/2' }}
                  series={[
                    { values: data.fitByCondition[0], color: data.responses[0].condition.color, label: '条件①单独拟合', dashed: true, width: 1.6 },
                    { values: data.fitByCondition[1], color: data.responses[1].condition.color, label: '条件②单独拟合', dashed: true, width: 1.6 },
                  ]}
                  peaks={averageMarkers}
                  onPickBin={k => pickColumn(0, k)}
                />
                <ul className="spec-naive-warn">
                  <li>条件①单解把两对互斥峰拆成四个半高位置（L₁/L₂、H₁/H₂）。</li>
                  <li>条件②单解只稳落在高能 H₂ 与参考峰，低能区受阈值与效率放大支配。</li>
                  <li>平均把<b>互斥的峰位并排保留</b>（图中 L₁、L₂、H₁ 标记），得到一份对两份观测都不是最优的“折中谱”；正确做法是堆叠响应联合拟合。</li>
                </ul>
              </div>
            </div>
          </section>
        </div>

        <aside className="spec-analysis">
          <AmbiguityPanel
            data={data}
            rows={rows}
            bounds={bounds}
            boundsStatus={boundsStatus}
            selected={selected}
            onSelect={id => setSelected(id === 'A' || id === 'B' ? id : selected)}
            onDrill={target => setDrill(target)}
          />
          <PeakDrillPanel data={data} row={drillRow} target={drill} onClose={() => setDrill(null)} />
          <SpectrumRecordsPanel
            records={library.records}
            status={library.message || status}
            replay={replay}
            save={saveRecord}
            open={openRecord}
            read={readRecord}
            remove={removeRecord}
          />
        </aside>
      </div>

      <footer className="footer spec-footer mono">
        <span>JDK-021 / 合成真实能谱反演工作区（响应由已知能量样本标定）</span>
        <span>能量单位 MeV · 确定性种子 {settings.seed} · bootstrap B={settings.bootstrapCount} · EM {settings.iterationCount} 次</span>
      </footer>
    </main>
  );
}

function ObservationCard({ data, ci, selected, drillBin, onPickBin }: {
  data: WorkspaceData;
  ci: 0 | 1;
  selected: HypothesisId;
  drillBin: number | null;
  onPickBin: (k: number) => void;
}) {
  const response = data.responses[ci];
  const y = data.observed[ci];
  const hyp = getHypothesis(data.scenario, selected);
  const prediction = predictWith(response.r, hyp.spectrum);
  const stat = data.candidateStats.find(s => s.id === selected);
  const dev = stat ? stat.perCondition[ci] : 0;
  const totalPred = prediction.reduce((a, b) => a + b, 0);
  const color = HYPOTHESIS_COLORS[selected];

  return (
    <section className="spec-card">
      <div className="spec-card-head">
        <h2>
          <i className="spec-cond-dot" style={{ background: response.condition.color }} />
          观测{ci === 0 ? '①' : '②'} · {response.condition.name}
        </h2>
        <div className="spec-obs-meta mono">
          观测计数 {data.observedTotals[ci]} · {hyp.title}预测 {Math.round(totalPred)} · 偏差 {dev.toFixed(1)}
        </div>
      </div>
      <EnergyHistogram
        ariaLabel={`条件${ci === 0 ? '一' : '二'}观测能谱与${hyp.title}预测`}
        height={232}
        yLabel="观测计数"
        bars={{ values: y, color: '#22352d', opacity: 0.82, label: `观测直方图 y${ci + 1}` }}
        series={[{ values: prediction, color, label: `R${ci + 1} · ${hyp.title} 重新预测`, width: 2.3 }]}
        selectedBin={drillBin}
        onPickBin={onPickBin}
      />
      <div className="spec-legend">
        <span><i style={{ background: '#22352d' }} />研究观测 y{ci + 1}（含迁移与漏检）</span>
        <span><i style={{ background: color }} />切换方案后的预测 R{ci + 1}·x</span>
        <span className="spec-legend-hint">切换甲/乙时本图预测随之重绘；甲/乙在条件①下几乎重合</span>
      </div>
    </section>
  );
}
