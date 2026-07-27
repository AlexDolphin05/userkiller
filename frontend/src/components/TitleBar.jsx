import React from 'react'
import { NotebookPen, Columns3, PanelLeft, PanelRight, Archive, Settings, Server } from 'lucide-react'
import './TitleBar.css'

const PRESETS = [
  { id: 'balanced', Icon: Columns3, label: '三栏 · 均衡' },
  { id: 'chat', Icon: PanelLeft, label: '对话优先' },
  { id: 'focus', Icon: PanelRight, label: '专注对话' },
]

/**
 * 顶栏。
 * compact（手机）时收掉品牌副标题和「模板抽屉」文字，只留图标，腾出宽度给会话名；
 * showPresets 只在桌面三栏形态下有意义；
 * onOpenServerSettings 仅原生端传入（手机/鸿蒙需要改后端地址）。
 */
function TitleBar({
  onOpenTemplates,
  layoutPreset = 'balanced',
  onChangePreset,
  onOpenSettings,
  compact = false,
  showPresets = true,
  onOpenServerSettings,
  sessionName = '',
}) {
  return (
    <div className={`topbar ${compact ? 'topbar--compact' : ''}`}>
      <div className="topbar-brand">
        <div className="brand-mark">
          <NotebookPen size={compact ? 19 : 21} strokeWidth={2.5} />
        </div>
        <div className="brand-text">
          <div className="brand-title">{compact && sessionName ? sessionName : '办公小助手'}</div>
          <div className="brand-sub">{compact && sessionName ? '办公小助手' : '你的桌面办事员'}</div>
        </div>
      </div>

      <div className="topbar-actions">
        {showPresets && (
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
        )}

        <button
          className={`btn topbar-btn ${compact ? 'btn-icon' : ''}`}
          onClick={onOpenTemplates}
          title="模板抽屉 (Ctrl+T)"
          aria-label="模板抽屉"
        >
          <Archive size={16} strokeWidth={2.5} />
          {!compact && <span>模板抽屉</span>}
        </button>

        {onOpenServerSettings && (
          <button
            className="btn btn-icon topbar-btn"
            onClick={onOpenServerSettings}
            title="服务器地址"
            aria-label="服务器地址"
          >
            <Server size={17} strokeWidth={2.5} />
          </button>
        )}

        <button className="btn btn-icon topbar-btn" onClick={onOpenSettings} title="回复详细程度" aria-label="回复详细程度">
          <Settings size={18} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  )
}

export default TitleBar
