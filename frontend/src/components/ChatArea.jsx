import React, { useState, useRef, useEffect } from 'react'
import {
  Pencil, Paperclip, ArrowUp, Hand, Footprints, ChevronDown, ChevronUp,
  Star, Check, Flag, Lightbulb, Route, FileSpreadsheet, FilePenLine,
  FileText, File, Download, RotateCcw, HelpCircle, GripVertical,
} from 'lucide-react'
import { isTouchPrimary } from '../platform'
import './ChatArea.css'

const LEVELS = [
  { id: 'result', label: '只看结果' },
  { id: 'summary', label: '看总结' },
  { id: 'full', label: '看全过程' },
]

const STAGES = [
  { key: 'understand', label: '理解目标' },
  { key: 'inspect_files', label: '查看文件' },
  { key: 'analyze_structure', label: '分析结构' },
  { key: 'produce_outputs', label: '生成结果' },
  { key: 'verify_outputs', label: '核对结果' },
  { key: 'complete', label: '完成' },
]

const EXAMPLES = [
  '把这些 Word 合并成一个',
  '从这张表筛出华东区',
  '按模板批量生成通知',
  '汇总各部门人数',
]

function relativeTime(iso) {
  if (!iso) return ''
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ''
  const days = Math.floor((Date.now() - then.getTime()) / 86400000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`
  return then.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

function fileTile(name) {
  const ext = name?.split('.').pop()?.toLowerCase()
  if (['xlsx', 'xls', 'csv'].includes(ext)) return { Icon: FileSpreadsheet, kind: 'sheet' }
  if (['docx', 'doc'].includes(ext)) return { Icon: FilePenLine, kind: 'doc' }
  if (['pdf', 'txt', 'md'].includes(ext)) return { Icon: FileText, kind: 'doc' }
  return { Icon: File, kind: 'other' }
}

/* ── Stage rail: 6-stage progress track ── */
function StageRail({ taskStage }) {
  let current = STAGES.findIndex((s) => s.key === taskStage)
  if (current < 0) current = 0
  return (
    <div className="stage-rail">
      {STAGES.map((stage, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <div key={stage.key} className="stage-cell">
            <div className="stage-line-row">
              <span className={`stage-line ${i === 0 ? 'hidden' : i <= current ? 'done' : ''}`} />
              <span className={`stage-node ${state}`}>
                {state === 'done' && <Check size={14} strokeWidth={3} />}
                {state === 'current' && <span className="stage-pulse" />}
                {state === 'todo' && (i === STAGES.length - 1 ? <Flag size={13} strokeWidth={2.5} /> : i + 1)}
              </span>
              <span className={`stage-line ${i === STAGES.length - 1 ? 'hidden' : i < current ? 'done' : ''}`} />
            </div>
            <span className={`stage-label ${state}`}>{stage.label}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Step feed: activity steps as a list ── */
function StepFeed({ steps }) {
  if (!steps || steps.length === 0) return null
  return (
    <div className="step-feed">
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1
        const running = step.status === 'running'
        return (
          <div key={step.id || i} className={`step-row ${running && isLast ? 'active' : ''}`}>
            <span className="step-status">
              {step.status === 'completed' && <Check size={15} strokeWidth={3} />}
              {step.status === 'error' && <span className="step-dot error" />}
              {running && <span className="step-spin" />}
            </span>
            <span className="step-text">
              {step.icon && <span className="step-emoji">{step.icon}</span>}
              {step.label}
              {step.detail && <span className="step-detail"> · {step.detail}</span>}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Result cards ── */
function ResultCards({ files, onOpen, onDownload }) {
  if (!files || files.length === 0) return null
  const sorted = [...files].sort((a, b) => {
    const aw = /\.docx?$/i.test(a.name), bw = /\.docx?$/i.test(b.name)
    if (aw !== bw) return aw ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN')
  })
  return (
    <div className="result-cards">
      {sorted.map((file, i) => {
        const { Icon, kind } = fileTile(file.name)
        const isWord = /\.docx?$/i.test(file.name)
        const rot = [(-0.8).toFixed(1), '0.6', (-0.4).toFixed(1), '0.7'][i % 4]
        return (
          <div key={file.name} className="result-card" style={{ transform: `rotate(${rot}deg)` }}>
            <div className={`result-tile tile--${kind}`}><Icon size={20} strokeWidth={2.5} /></div>
            <div className="result-name">{file.name}</div>
            {isWord && <span className="tag tag-accent result-tag">可交付 Word</span>}
            <div className="result-actions">
              <button className={`btn btn-primary result-open ${kind === 'sheet' ? 'sheet' : ''}`} onClick={() => onOpen && onOpen(file.name)}>打开</button>
              <button className="result-dl" title="下载" onClick={() => onDownload && onDownload(file.name)}>
                <Download size={15} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ── One assistant message ── */
function AssistantMessage({ message, level, onSetLevel, expanded, onToggleExpand, onSaveAsTemplate, onOpenFile, onDownloadFile, canRevert, onRevert }) {
  const steps = message.activitySteps || []
  const stepCount = steps.length
  const showProcess = level !== 'result' && stepCount > 0
  const processOpen = level === 'full' || expanded

  return (
    <div className="assistant-msg">
      <div className="assistant-avatar"><Pencil size={18} strokeWidth={2.5} /></div>
      <div className="assistant-body">
        <div className="assistant-toprow">
          <span className="assistant-name">小助手</span>
          <div className="detail-toggle">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                className={`detail-opt ${level === l.id ? 'active' : ''}`}
                onClick={() => onSetLevel(l.id)}
              >{l.label}</button>
            ))}
          </div>
          {canRevert && (
            <button
              className="revert-btn assistant-revert"
              title="回撤这条回复 —— 删除这条回复及之后的所有内容，回到上一步"
              aria-label="回撤到这条回复之前"
              onClick={onRevert}
            >
              <RotateCcw size={15} strokeWidth={2.5} />
            </button>
          )}
        </div>

        {level === 'full' && message.reasoning && (
          <div className="thinking-block">
            <div className="thinking-head">
              <Lightbulb size={15} strokeWidth={2.5} />
              <span>琢磨了一下</span>
            </div>
            <div className="thinking-body">{message.reasoning}</div>
          </div>
        )}

        <div className={`assistant-text ${message.success === false ? 'is-error' : ''}`}>{message.content}</div>

        {showProcess && (
          processOpen ? (
            <div className="process-open">
              <div className="process-open-title">办事经过</div>
              <StepFeed steps={steps} />
            </div>
          ) : (
            <button className="process-chip" onClick={onToggleExpand}>
              <Footprints size={16} strokeWidth={2.5} />
              <span className="process-chip-label">办事经过（{stepCount} 步）</span>
              <span className="process-chip-more">展开</span>
              <ChevronDown size={15} strokeWidth={2.5} />
            </button>
          )
        )}

        <ResultCards files={message.generated_files} onOpen={onOpenFile} onDownload={onDownloadFile} />

        {message.success && message.generated_code && (
          <button className="save-template-btn" onClick={() => onSaveAsTemplate && onSaveAsTemplate(message)}>
            <Star size={15} strokeWidth={2.5} />收进模板抽屉
          </button>
        )}
      </div>
    </div>
  )
}

/* ── Live "working" message ── */
function LiveMessage({ message, elapsed, onStop }) {
  return (
    <div className="assistant-msg">
      <div className="assistant-avatar"><Pencil size={18} strokeWidth={2.5} /></div>
      <div className="assistant-body">
        <div className="live-head">
          <span className="live-spin" />
          <span className="live-title">小助手正在办事…</span>
          {elapsed > 0 && <span className="live-elapsed">已用 {elapsed} 秒</span>}
        </div>

        <StageRail taskStage={message.taskStage} />
        <StepFeed steps={message.activitySteps} />

        {message.planNext && (
          <div className="plan-next">
            <Route size={16} strokeWidth={2.5} />
            <span className="plan-next-label">下一步打算</span>
            <span className="plan-next-text">{message.planNext}</span>
          </div>
        )}

        <button className="stop-btn" onClick={onStop}>
          <Hand size={15} strokeWidth={2.5} />先停一下
        </button>
      </div>
    </div>
  )
}

function ChatArea({
  messages,
  currentSession,
  onSendMessage,
  isExecuting,
  onSaveAsTemplate,
  onStopExecution,
  focusedFile,
  onRevertToMessage,
  onOpenGeneratedFile,
  onDownloadGeneratedFile,
  onUploadFile,
  onClearFocus,
  defaultDetailLevel = 'summary',
  dragHandleProps,
}) {
  const touchPrimary = isTouchPrimary()
  const [input, setInput] = useState('')
  const [levels, setLevels] = useState({})
  const [expanded, setExpanded] = useState({})
  const [elapsed, setElapsed] = useState(0)
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const attachRef = useRef(null)
  const startRef = useRef(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = input.trim() ? `${Math.min(Math.max(ta.scrollHeight, 24), 160)}px` : '24px'
  }, [input])

  // elapsed timer while executing
  useEffect(() => {
    if (!isExecuting) { startRef.current = null; setElapsed(0); return }
    startRef.current = startRef.current || Date.now()
    setElapsed(Math.floor((Date.now() - startRef.current) / 1000))
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 1000)
    return () => clearInterval(id)
  }, [isExecuting])

  const handleSend = () => {
    if (input.trim() && !isExecuting) {
      onSendMessage(input, { focusFile: focusedFile || undefined })
      setInput('')
    }
  }

  const handleKeyDown = (e) => {
    // 触摸端软键盘的回车就是换行键，抢它来发送会让人没法打多行；发送交给右侧按钮
    if (touchPrimary) return
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }

  const handleStop = async () => {
    if (!currentSession || !isExecuting) return
    if (!confirm('确定要停止当前任务吗？已完成的步骤会保留。')) return
    if (onStopExecution) await onStopExecution(currentSession.id)
  }

  const handleAttach = (e) => {
    const files = e.target.files
    if (files && files.length > 0 && onUploadFile) Array.from(files).forEach((f) => onUploadFile(f))
    e.target.value = ''
  }

  const levelFor = (key) => levels[key] || defaultDetailLevel
  const setLevel = (key, val) => setLevels((p) => ({ ...p, [key]: val }))
  const toggleExpand = (key) => setExpanded((p) => ({ ...p, [key]: !p[key] }))

  const statusBadge = () => {
    if (isExecuting) return <span className="status-badge working"><span className="sb-dot" />正在办事</span>
    if (currentSession?.status === 'awaiting_clarification') return <span className="status-badge ask"><HelpCircle size={13} strokeWidth={2.5} />需要你补一句</span>
    return <span className="status-badge ready"><span className="sb-dot" />随时待命</span>
  }

  const hasMessages = messages.length > 0

  return (
    <div className="chat-col">
      <div className="chat-header">
        <span className="chat-grip panel-grip" {...(dragHandleProps || {})}>
          <GripVertical size={14} strokeWidth={2.5} />
        </span>
        <div className="chat-header-info">
          <div className="chat-title">{currentSession ? currentSession.name : '办公小助手'}</div>
          <div className="chat-subtitle">{currentSession ? relativeTime(currentSession.updated_at || currentSession.created_at) : '你的桌面办事员'}</div>
        </div>
        {statusBadge()}
      </div>

      <div className="messages-area">
        {!hasMessages ? (
          <div className="welcome">
            <div className="welcome-mark"><Pencil size={30} strokeWidth={2.5} /></div>
            <div className="welcome-title">今天想办点什么？</div>
            <div className="welcome-sub">把要办的事，用大白话写在下面就行 —— 剩下的交给小助手。</div>
            <div className="welcome-examples">
              {EXAMPLES.map((ex, i) => (
                <button key={ex} className={`example-chip c${i % 4}`} onClick={() => { setInput(ex); textareaRef.current?.focus() }}>{ex}</button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message, index) => {
            const key = message.timestamp || `m${index}`
            if (message.role === 'user') {
              return (
                <div key={key} className="user-row">
                  {message.timestamp && !isExecuting && (
                    <button
                      className="revert-btn"
                      title="回撤这一步 —— 删除这条消息及之后的所有对话和成果，回到发送前"
                      aria-label="回撤到这条消息之前"
                      onClick={() => onRevertToMessage && onRevertToMessage(message.timestamp)}
                    >
                      <RotateCcw size={15} strokeWidth={2.5} />
                    </button>
                  )}
                  <div className="user-note">
                    <span className="user-tape" />
                    <div className="user-text">{message.content}</div>
                  </div>
                </div>
              )
            }
            if (message.loading) {
              return <LiveMessage key={key} message={message} elapsed={elapsed} onStop={handleStop} />
            }
            return (
              <AssistantMessage
                key={key}
                message={message}
                level={levelFor(key)}
                onSetLevel={(v) => setLevel(key, v)}
                expanded={!!expanded[key]}
                onToggleExpand={() => toggleExpand(key)}
                onSaveAsTemplate={onSaveAsTemplate}
                onOpenFile={onOpenGeneratedFile}
                onDownloadFile={onDownloadGeneratedFile}
                canRevert={!!message.timestamp && !isExecuting}
                onRevert={() => message.timestamp && onRevertToMessage && onRevertToMessage(message.timestamp)}
              />
            )
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="composer-wrap">
        {focusedFile && (
          <div className="focus-banner">
            <span>聚焦材料：<b>{focusedFile}</b></span>
            <button className="focus-clear" onClick={() => onClearFocus && onClearFocus()}>×</button>
          </div>
        )}
        <div className="composer">
          <button className="composer-attach" title="放入材料" onClick={() => attachRef.current?.click()}>
            <Paperclip size={19} strokeWidth={2.5} />
          </button>
          <input ref={attachRef} type="file" multiple hidden onChange={handleAttach} />
          <textarea
            ref={textareaRef}
            className="composer-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            enterKeyHint={touchPrimary ? 'enter' : undefined}
            placeholder={touchPrimary ? '用大白话说说你要办的事…' : '用大白话说说你要办的事…（Shift+Enter 换行）'}
          />
          {isExecuting ? (
            <button className="composer-send stop" onClick={handleStop} title="先停一下">
              <Hand size={19} strokeWidth={2.5} />
            </button>
          ) : (
            <button className="composer-send" onClick={handleSend} disabled={!input.trim()} title="发送 (Enter)">
              <ArrowUp size={19} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default ChatArea
