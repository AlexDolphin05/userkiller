import React from 'react'
import { NotebookPen, Columns3, PanelLeft, PanelRight, Archive, Settings } from 'lucide-react'
import './TitleBar.css'

const PRESETS = [
  { id: 'balanced', Icon: Columns3, label: '三栏 · 均衡' },
  { id: 'chat', Icon: PanelLeft, label: '对话优先' },
  { id: 'focus', Icon: PanelRight, label: '专注对话' },
]

function TitleBar({ onOpenTemplates, layoutPreset = 'balanced', onChangePreset, onOpenSettings }) {
  return (
    <div className="topbar">
      <div className="topbar-brand">
        <div className="brand-mark">
          <NotebookPen size={21} strokeWidth={2.5} />
        </div>
        <div className="brand-text">
          <div className="brand-title">办公小助手</div>
          <div className="brand-sub">你的桌面办事员</div>
        </div>
      </div>

      <div className="topbar-actions">
        <div className="preset-switcher" role="tablist" aria-label="布局预设">
          {PRESETS.map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={layoutPreset === id}
              className={`preset-pill ${layoutPreset === id ? 'active' : ''}`}
              title={label}
              onClick={() => onChangePreset && onChangePreset(id)}
            >
              <Icon size={16} strokeWidth={2.5} />
            </button>
          ))}
        </div>

        <button className="btn topbar-btn" onClick={onOpenTemplates} title="模板抽屉 (Ctrl+T)">
          <Archive size={16} strokeWidth={2.5} />
          <span>模板抽屉</span>
        </button>
        <button className="btn btn-icon topbar-btn" onClick={onOpenSettings} title="设置">
          <Settings size={18} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  )
}

export default TitleBar
