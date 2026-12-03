import { Atom, BarChart3 } from 'lucide-react';

export type WorkspaceId = 'chamber' | 'spectrum';

interface Props {
  value: WorkspaceId;
  onChange: (workspace: WorkspaceId) => void;
}

export function WorkspaceSwitch({ value, onChange }: Props) {
  return (
    <div className="workspace-switch" role="tablist" aria-label="实验工作区切换">
      <button type="button" role="tab" aria-selected={value === 'chamber'}
        data-testid="workspace-switch-chamber"
        className={value === 'chamber' ? 'is-active' : ''}
        onClick={() => onChange('chamber')}>
        <Atom size={14} /> 云室轨迹
      </button>
      <button type="button" role="tab" aria-selected={value === 'spectrum'}
        data-testid="workspace-switch-spectrum"
        className={value === 'spectrum' ? 'is-active' : ''}
        onClick={() => onChange('spectrum')}>
        <BarChart3 size={14} /> 能谱反演
      </button>
    </div>
  );
}
