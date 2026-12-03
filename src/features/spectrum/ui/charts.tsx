import { useEffect, useRef, useState } from 'react';
import { BIN_COUNT, ENERGY_CENTERS, ENERGY_EDGES, ENERGY_MAX } from '../model/types';
import type { ResponseData } from '../model/types';

/** 监听容器宽度，保证 SVG 坐标按实际像素渲染。 */
export function useElementWidth<T extends HTMLElement>(fallback = 720) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  const fraction = value / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

export interface StepSeries {
  values: number[];
  color: string;
  label: string;
  dashed?: boolean;
  width?: number;
}

export interface BandSeries {
  low: number[];
  high: number[];
  color: string;
}

export interface PeakMarker {
  bin: number;
  value: number;
  color: string;
  label: string;
  active?: boolean;
  hollow?: boolean;
  onPick: () => void;
}

export interface InfiniteBin {
  k: number;
  label: string;
}

interface EnergyHistogramProps {
  height?: number;
  yMax?: number;
  yLabel?: string;
  bars?: { values: number[]; color: string; opacity?: number; label?: string; stroke?: string };
  series?: StepSeries[];
  bands?: BandSeries[];
  peaks?: PeakMarker[];
  infiniteBins?: InfiniteBin[];
  onPickBin?: (k: number) => void;
  selectedBin?: number | null;
  ariaLabel: string;
  /** 数值格式化（坐标轴/提示） */
  formatY?: (v: number) => string;
}

const M = { left: 48, right: 14, top: 18, bottom: 30 };

export function EnergyHistogram({
  height = 248,
  yMax: yMaxProp,
  yLabel,
  bars,
  series = [],
  bands = [],
  peaks = [],
  infiniteBins = [],
  onPickBin,
  selectedBin = null,
  ariaLabel,
  formatY = v => String(Math.round(v)),
}: EnergyHistogramProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(Math.max(320, 760));
  const [hoverK, setHoverK] = useState<number | null>(null);

  const plotW = Math.max(120, width - M.left - M.right);
  const plotH = height - M.top - M.bottom;
  const x = (energy: number) => M.left + (energy / ENERGY_MAX) * plotW;
  const allValues: number[] = [];
  if (bars) allValues.push(...bars.values);
  for (const s of series) allValues.push(...s.values);
  for (const b of bands) allValues.push(...b.high);
  for (const p of peaks) allValues.push(p.value);
  const dataMax = Math.max(1, ...allValues);
  const yMax = yMaxProp ?? niceCeil(dataMax * 1.08);
  const y = (value: number) => M.top + plotH * (1 - Math.min(value / yMax, 1.05));

  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => yMax * f);
  const xTicks = [0, 1, 2, 3, 4, 5];

  function stepPath(values: number[]): string {
    let d = `M ${x(ENERGY_EDGES[0]).toFixed(1)} ${y(values[0]).toFixed(1)}`;
    for (let k = 0; k < BIN_COUNT; k++) {
      d += ` L ${x(ENERGY_EDGES[k + 1]).toFixed(1)} ${y(values[k]).toFixed(1)}`;
      if (k < BIN_COUNT - 1) d += ` L ${x(ENERGY_EDGES[k + 1]).toFixed(1)} ${y(values[k + 1]).toFixed(1)}`;
    }
    return d;
  }

  const hover = hoverK !== null ? hoverK : null;
  const tooltipLeftPct = hover === null
    ? 50
    : Math.max(15, Math.min(85, (ENERGY_CENTERS[hover] / ENERGY_MAX) * 100));

  return (
    <div ref={wrapRef} className="spec-chart-wrap">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="spec-svg">
        {/* 网格与坐标轴 */}
        {ticks.map((t, i) => (
          <g key={`yt-${i}`}>
            <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="spec-grid-line" />
            <text x={M.left - 7} y={y(t) + 3.5} textAnchor="end" className="spec-axis-text">{formatY(t)}</text>
          </g>
        ))}
        {xTicks.map(t => (
          <g key={`xt-${t}`}>
            <line x1={x(t)} x2={x(t)} y1={M.top + plotH} y2={M.top + plotH + 4} className="spec-axis-line" />
            <text x={x(t)} y={height - 10} textAnchor="middle" className="spec-axis-text">{t.toFixed(0)}</text>
          </g>
        ))}
        <line x1={M.left} x2={M.left} y1={M.top} y2={M.top + plotH} className="spec-axis-line" />
        <line x1={M.left} x2={width - M.right} y1={M.top + plotH} y2={M.top + plotH} className="spec-axis-line" />
        {yLabel && <text x={13} y={M.top + plotH / 2} textAnchor="middle" transform={`rotate(-90 13 ${M.top + plotH / 2})`} className="spec-axis-label">{yLabel}</text>}
        <text x={M.left + plotW / 2} y={height - 3} textAnchor="middle" className="spec-axis-label">能量 E (MeV)</text>

        {/* 误差带 */}
        {bands.map((band, bi) => (
          <g key={`band-${bi}`}>
            {band.low.map((_lo, k) => (
              <rect key={k}
                x={x(ENERGY_EDGES[k]) + 0.5}
                y={y(band.high[k])}
                width={Math.max(1, x(ENERGY_EDGES[k + 1]) - x(ENERGY_EDGES[k]) - 1)}
                height={Math.max(0, y(band.low[k]) - y(band.high[k]))}
                fill={band.color} opacity={0.22} />
            ))}
          </g>
        ))}

        {/* 直方图柱 */}
        {bars && bars.values.map((v, k) => {
          const isSel = selectedBin === k;
          return (
            <rect key={`bar-${k}`}
              x={x(ENERGY_EDGES[k]) + 0.5}
              y={y(v)}
              width={Math.max(1, x(ENERGY_EDGES[k + 1]) - x(ENERGY_EDGES[k]) - 1)}
              height={Math.max(0, M.top + plotH - y(v))}
              fill={bars.color}
              opacity={bars.opacity ?? 0.82}
              stroke={isSel ? '#10251e' : bars.stroke ?? 'none'}
              strokeWidth={isSel ? 1.6 : 0}
              className="spec-bar"
            />
          );
        })}

        {/* ∞ 假峰标记（零响应档） */}
        {infiniteBins.map(ib => {
          const k = ib.k;
          const bx = x(ENERGY_EDGES[k]);
          const bw = x(ENERGY_EDGES[k + 1]) - bx - 1;
          return (
            <g key={`inf-${k}`} className="spec-fake-peak" onClick={() => onPickBin?.(k)} style={{ cursor: onPickBin ? 'pointer' : 'default' }}>
              <rect x={bx + 0.5} y={M.top + 6} width={Math.max(2, bw)} height={plotH - 6} fill="url(#specFakeHatch)" opacity={0.9} />
              <text x={bx + bw / 2} y={M.top + 18} textAnchor="middle" className="spec-fake-text">∞</text>
              <title>{`零响应档 ${ENERGY_EDGES[k].toFixed(2)}–${ENERGY_EDGES[k + 1].toFixed(2)} MeV：观测计数非零但效率为 0`}</title>
            </g>
          );
        })}

        {/* 预测/对照阶梯线 */}
        {series.map((s, i) => (
          <path key={`series-${i}`} d={stepPath(s.values)} fill="none"
            stroke={s.color} strokeWidth={s.width ?? 2}
            strokeDasharray={s.dashed ? '5 3' : undefined}
            strokeLinejoin="round" strokeLinecap="round" />
        ))}

        {/* 逐档悬停/点选热区（位于峰标记下层；峰标记自带命中圆，优先响应） */}
        {onPickBin && ENERGY_EDGES.slice(0, -1).map((e0, k) => (
          <rect key={`hit-${k}`}
            x={x(e0)} y={M.top} width={x(ENERGY_EDGES[k + 1]) - x(e0)} height={plotH}
            fill={hoverK === k ? 'rgba(39,94,78,0.07)' : 'transparent'}
            className="spec-bin-hit"
            onMouseEnter={() => setHoverK(k)}
            onMouseLeave={() => setHoverK(null)}
            onClick={() => onPickBin(k)}
          />
        ))}

        {/* 峰标记（可点选，最上层） */}
        {peaks.map((p, i) => (
          <g key={`peak-${i}-${p.label}`}
            role="button"
            tabIndex={0}
            aria-label={`峰 ${p.label}，点击查看参与计算的事件`}
            className="spec-peak-marker"
            onClick={e => { e.stopPropagation(); p.onPick(); }}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onPick(); } }}>
            <title>{`峰 ${p.label}：点击核查参与计算的事件与漏检依据`}</title>
            <circle cx={x(ENERGY_CENTERS[p.bin])} cy={y(p.value)} r={14} fill="transparent" />
            {p.active && <circle cx={x(ENERGY_CENTERS[p.bin])} cy={y(p.value)} r={10} fill="none" stroke={p.color} strokeWidth={1.6} opacity={0.55} />}
            <path
              d={`M ${x(ENERGY_CENTERS[p.bin])} ${y(p.value) - 7} L ${x(ENERGY_CENTERS[p.bin]) + 7} ${y(p.value)} L ${x(ENERGY_CENTERS[p.bin])} ${y(p.value) + 7} L ${x(ENERGY_CENTERS[p.bin]) - 7} ${y(p.value)} Z`}
              fill={p.hollow ? '#f9fbf8' : p.color}
              stroke={p.color}
              strokeWidth={2}
            />
            <text x={x(ENERGY_CENTERS[p.bin])} y={y(p.value) - 11} textAnchor="middle" className="spec-peak-label" fill={p.color}>{p.label}</text>
          </g>
        ))}

        <defs>
          <pattern id="specFakeHatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="rgba(179,71,122,0.18)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#b3477a" strokeWidth="2" />
          </pattern>
        </defs>
      </svg>

      {hover !== null && (
        <div className="spec-tooltip" style={{ left: `${tooltipLeftPct}%` }}>
          <div className="spec-tooltip-title mono">{ENERGY_EDGES[hover].toFixed(2)}–{ENERGY_EDGES[hover + 1].toFixed(2)} MeV · 档 {hover + 1}</div>
          {bars?.label && <div><i style={{ background: bars.color }} />{bars.label}：<b className="mono">{formatY(bars.values[hover])}</b></div>}
          {series.map((s, i) => (
            <div key={i}><i style={{ background: s.color }} />{s.label}：<b className="mono">{formatY(s.values[hover])}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- 响应矩阵热图 ----------

interface ResponseHeatmapProps {
  response: ResponseData;
  selectedK: number | null;
  onPickColumn: (k: number) => void;
  height?: number;
}

function heatColor(value: number, max: number, dark: string): string {
  const t = Math.sqrt(Math.max(0, Math.min(1, value / max)));
  // 从纸色过渡到条件色
  const paper = [249, 251, 248];
  const hex = dark.replace('#', '');
  const target = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const rgb = paper.map((p, i) => Math.round(p + (target[i] - p) * t));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function ResponseHeatmap({ response, selectedK, onPickColumn, height = 248 }: ResponseHeatmapProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(300);
  const [hover, setHover] = useState<{ j: number; k: number } | null>(null);
  const grid = Math.max(160, Math.min(width - 34, height - 30));
  const cell = grid / BIN_COUNT;
  const left = 30;
  const top = 8;
  const max = Math.max(1e-6, ...response.r.flat());
  const cond = response.condition;

  return (
    <div ref={wrapRef} className="spec-heat-wrap">
      <svg width={width} height={height} role="img" aria-label={`${cond.tag}响应矩阵热图`}>
        <text x={left + grid / 2} y={height - 6} textAnchor="middle" className="spec-axis-label">真实能量档 k（MeV）</text>
        <text x={9} y={top + grid / 2} textAnchor="middle" transform={`rotate(-90 9 ${top + grid / 2})`} className="spec-axis-label">测量档 j</text>
        {[0, 5, 10, 15, 19].map(k => (
          <text key={`hx-${k}`} x={left + (k + 0.5) * cell} y={top + grid + 12} textAnchor="middle" className="spec-axis-text">{ENERGY_CENTERS[k].toFixed(1)}</text>
        ))}
        {[0, 5, 10, 15, 19].map(j => (
          <text key={`hy-${j}`} x={left - 5} y={top + (j + 0.5) * cell + 3} textAnchor="end" className="spec-axis-text">{ENERGY_CENTERS[j].toFixed(1)}</text>
        ))}
        {response.r.map((row, j) =>
          row.map((v, k) => (
            <rect key={`c-${j}-${k}`}
              x={left + k * cell + 0.4}
              y={top + j * cell + 0.4}
              width={cell - 0.8}
              height={cell - 0.8}
              fill={heatColor(v, max, cond.darkColor)}
              className="spec-heat-cell"
              onMouseEnter={() => setHover({ j, k })}
              onMouseLeave={() => setHover(null)}
              onClick={() => onPickColumn(k)}
            />
          )),
        )}
        {selectedK !== null && (
          <rect x={left + selectedK * cell + 0.5} y={top + 0.5} width={cell - 1} height={grid - 1}
            fill="none" stroke="#10251e" strokeWidth={2} pointerEvents="none" />
        )}
        {hover && (
          <rect x={left + hover.k * cell} y={top + hover.j * cell} width={cell} height={cell}
            fill="none" stroke="#10251e" strokeWidth={1.4} pointerEvents="none" />
        )}
      </svg>
      {hover && (
        <div className="spec-tooltip spec-heat-tooltip">
          <span className="mono">R[j={hover.j + 1}, k={hover.k + 1}] = {(response.r[hover.j][hover.k] * 100).toFixed(1)}%</span>
          <small>真实 {ENERGY_CENTERS[hover.k].toFixed(2)} → 测量 {ENERGY_CENTERS[hover.j].toFixed(2)} MeV · 点击核查该档标定事件</small>
        </div>
      )}
      <div className="spec-heat-legend">
        <span>低</span>
        <span className="spec-heat-scale" style={{ background: `linear-gradient(90deg, #f9fbf8, ${cond.color})` }} />
        <span>高</span>
        <span className="mono spec-heat-max">max {(max * 100).toFixed(0)}%</span>
      </div>
    </div>
  );
}
