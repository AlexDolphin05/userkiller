import React from 'react'
import { GripVertical, ChevronLeft, FilePlus, X } from 'lucide-react'
import './SessionSidebar.css'

const NOTE_STYLES = [
  { note: 'var(--note-peach)', pin: 'radial-gradient(circle at 35% 30%, #e6c76a, var(--pin-gold))' },
  { note: 'var(--note-sage)', pin: 'radial-gradient(circle at 35% 30%, #9fb07a, var(--pin-sage))' },
  { note: 'var(--note-yellow)', pin: 'radial-gradient(circle at 35% 30%, #e0b45c, var(--pin-gold))' },
  { note: 'var(--note-cream)', pin: 'radial-gradient(circle at 35% 30%, #e79a6a, var(--pin-terra))' },
]

const ACTIVE_STYLE = { note: 'var(--note-cream)', pin: 'radial-gradient(circle at 35% 30%, #e79a6a, var(--pin-terra))' }

/** Stable pseudo-random rotation in [-0.8°, 0.8°] derived from the id. */
function rotationFor(id) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffff
  return (((h % 17) - 8) / 10).toFixed(2)
}

function relativeTime(iso) {
  if (!iso) return ''
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ''
  const days = Math.floor((Date.now() - then.getTime()) / 86400000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`
  if (days < 30) return `${Math.floor(days / 7)} 周前`
  return then.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

function SessionSidebar({ sessions, currentSession, onSelectSession, onDeleteSession, onCreateSession, onCollapse, dragHandleProps }) {
  return (
    <div className="notebook-col">
      <div className="notebook-head">
        <span className="head-grip panel-grip" {...(dragHandleProps || {})}>
          <GripVertical size={14} strokeWidth={2.5} />
        </span>
        <span className="head-title">我的记事本</span>
        <button className="head-collapse" onClick={onCollapse} title="折叠为侧条">
          <ChevronLeft size={17} strokeWidth={2.5} />
        </button>
      </div>

      <button className="new-page-btn" onClick={onCreateSession} title="新建会话">
        <FilePlus size={16} strokeWidth={2.5} />
        新建一页
      </button>

      <div className="notes-scroll">
        {sessions.length === 0 ? (
          <div className="notes-empty">
            <p>还没有记事本</p>
            <p className="hint">点「新建一页」开始办事</p>
          </div>
        ) : (
          sessions.map((session, index) => {
            const isActive = currentSession?.id === session.id
            const style = isActive ? ACTIVE_STYLE : NOTE_STYLES[index % NOTE_STYLES.length]
            return (
              <div
                key={session.id}
                className={`session-note ${isActive ? 'active' : ''}`}
                style={{ background: style.note, transform: `rotate(${rotationFor(session.id)}deg)` }}
                onClick={() => onSelectSession(session)}
                /* 便利贴是 div，补上按钮语义：键盘可达、读屏可念、鸿蒙无障碍也认 */
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
                aria-label={`打开会话：${session.name || '未命名的一页'}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectSession(session) }
                }}
              >
                <span className="note-pin" style={{ background: style.pin }} />
                <button
                  className="note-delete"
                  title="删除这一页"
                  onClick={(e) => { e.stopPropagation(); onDeleteSession(session.id) }}
                >
                  <X size={14} strokeWidth={2.5} />
                </button>
                <div className="note-title">{session.name || '未命名的一页'}</div>
                <div className="note-meta">{relativeTime(session.updated_at || session.created_at)}</div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default SessionSidebar
