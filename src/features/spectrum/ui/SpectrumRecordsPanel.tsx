import { BookOpenCheck, Download, FolderUp, Save, Play, Trash2, Fingerprint } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SpectrumRecord } from '../model/types';
import { downloadSpectrumRecord } from '../lib/exchange';

export interface ReplayStatus {
  recordId: string;
  match: boolean;
  stored: string;
  recomputed: string;
  message: string;
}

interface Props {
  records: SpectrumRecord[];
  status: string;
  replay: ReplayStatus | null;
  save: (title: string) => void;
  open: (record: SpectrumRecord) => void;
  read: (file: File) => void;
  remove: (id: string) => void;
}

export function SpectrumRecordsPanel({ records, status, replay, save, open, read, remove }: Props) {
  const [title, setTitle] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  return (
    <section className="spec-panel spec-records" aria-label="能谱反演记录">
      <div className="spec-panel-head">
        <h2><BookOpenCheck size={16} /> 可重演记录</h2>
        <button className="icon" aria-label="导入能谱记录" title="导入记录 JSON" onClick={() => picker.current?.click()}>
          <FolderUp size={15} />
        </button>
        <input hidden type="file" accept=".json,application/json" ref={picker} onChange={e => {
          const file = e.target.files?.[0];
          if (file) read(file);
          e.target.value = '';
        }} />
      </div>

      <form className="spec-save-form" onSubmit={e => { e.preventDefault(); save(title.trim()); setTitle(''); }}>
        <input aria-label="记录名称" placeholder="记录名称，如：双响应歧义复核" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} />
        <button className="icon" type="submit" aria-label="保存当前工作区" title="保存当前种子、参数与误差界"><Save size={15} /></button>
      </form>

      {replay && (
        <div className={`spec-replay ${replay.match ? 'is-match' : 'is-mismatch'}`} role="status">
          <Fingerprint size={14} />
          <div>
            <b>{replay.match ? '误差界重演一致' : '误差界指纹不一致'}</b>
            <span className="mono">记录 {replay.stored} · 重算 {replay.recomputed}</span>
            <span>{replay.message}</span>
          </div>
        </div>
      )}

      {records.length ? (
        <ul className="spec-record-list">
          {records.map(record => (
            <li key={record.id}>
              <button className="spec-record-open" title="恢复该记录并按相同种子重演误差界" onClick={() => open(record)}>
                <Play size={13} />
                <span>
                  <strong>{record.title}</strong>
                  <small className="mono">
                    种子 {record.settings.seed} · 每档 {record.settings.calibPerBin} 样本 · B={record.settings.bootstrapCount}
                    {record.bounds ? ` · 界 ${record.bounds.fingerprint.slice(0, 6)}` : ' · 未存误差界'}
                  </small>
                </span>
              </button>
              <button className="icon" aria-label={`下载 ${record.title}`} title="下载 JSON" onClick={() => downloadSpectrumRecord(record)}>
                <Download size={14} />
              </button>
              <button className="icon spec-danger" aria-label={`删除 ${record.title}`} title="删除记录" onClick={() => remove(record.id)}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="spec-empty-hint">暂无记录。保存后会写入种子、标定样本数、bootstrap 次数与误差界指纹；重新打开即可逐位重演同一误差界，也可导出 JSON 归档。</p>
      )}
      <p role="status" className="spec-record-status">{status}</p>
    </section>
  );
}
