import React, { useRef, useState } from 'react'
import {
  GripVertical, Inbox, Plus, PackageCheck, Download, Trash2,
  FileSpreadsheet, FilePenLine, FileText, FileImage, File,
} from 'lucide-react'
import api from '../utils/api'
import { isTouchPrimary } from '../platform'
import { showToast } from '../utils/toast'
import './WorkspacePanel.css'

const HIDDEN_OUTPUT_FILES = [
  'task-plan.md', 'final-report.md', 'document-structure-summary.json',
  'template-field-mapping.json', 'template-fill-report.json',
]

const ALLOWED_EXT = ['.xlsx', '.xls', '.csv', '.docx', '.doc', '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.txt']

/** True only for real file drags — lets panel-reorder drags pass through to the column. */
function isFileDrag(e) {
  return Array.from(e.dataTransfer?.types || []).includes('Files')
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
}

/** Returns { Icon, kind } where kind maps to an accent tint. */
function fileVisual(filename) {
  const ext = filename?.split('.').pop()?.toLowerCase()
  if (['xlsx', 'xls', 'csv'].includes(ext)) return { Icon: FileSpreadsheet, kind: 'sheet' }
  if (['docx', 'doc'].includes(ext)) return { Icon: FilePenLine, kind: 'doc' }
  if (['pdf', 'txt', 'md'].includes(ext)) return { Icon: FileText, kind: 'doc' }
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return { Icon: FileImage, kind: 'image' }
  return { Icon: File, kind: 'other' }
}

function FileCard({ file, kind, focused, onClick, onDoubleClick, onDownload, onDelete, result }) {
  const { Icon, kind: visualKind } = fileVisual(file.name)
  return (
    <div
      className={`file-card ${result ? 'result' : ''} ${focused ? 'focused' : ''}`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={result ? '点击下载' : '单击聚焦 · 双击打开'}
      /* 文件卡也是 div：补按钮语义，键盘/读屏/鸿蒙无障碍都能用 */
      role="button"
      tabIndex={0}
      aria-label={`${file.name}${result ? '（成果，点击打开）' : '（材料，点击聚焦）'}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick && onClick() }
      }}
    >
      <div className={`file-tile tile--${visualKind}`}>
        <Icon size={18} strokeWidth={2.5} />
      </div>
      <div className="file-meta">
        <div className="file-name">{file.name}</div>
        <div className="file-size">{formatFileSize(file.size)}</div>
      </div>
      {result ? (
        <button className="file-act" title="下载" onClick={(e) => { e.stopPropagation(); onDownload && onDownload() }}>
          <Download size={16} strokeWidth={2.5} />
        </button>
      ) : (
        <div className="file-hover-acts">
          <button className="file-act" title="下载" onClick={(e) => { e.stopPropagation(); onDownload && onDownload() }}>
            <Download size={14} strokeWidth={2.5} />
          </button>
          <button className="file-act danger" title="删除" onClick={(e) => { e.stopPropagation(); onDelete && onDelete() }}>
            <Trash2 size={14} strokeWidth={2.5} />
          </button>
        </div>
      )}
    </div>
  )
}

function WorkspacePanel({
  workspaceFiles,
  outputFiles,
  onUploadFile,
  onDeleteFile,
  currentSession,
  focusedFile,
  onFocusFile,
  onCollapse,
  dragHandleProps,
}) {
  const fileInputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const touchPrimary = isTouchPrimary()

  const materials = workspaceFiles || []
  const visibleOutputs = (outputFiles || []).filter((f) => !HIDDEN_OUTPUT_FILES.includes(f.name))

  const handleFileChange = (e) => {
    const files = e.target.files
    if (files && files.length > 0) Array.from(files).forEach((f) => onUploadFile && onUploadFile(f))
    e.target.value = ''
  }

  // 打开/保存都交给平台层：桌面调系统程序，手机与鸿蒙写沙箱后弹系统面板
  const openFile = async (filename, isOutput) => {
    if (!currentSession) return
    const type = isOutput ? 'output' : 'workspace'
    try {
      await api.session.openFile(currentSession.id, `${type}/${filename}`)
    } catch (error) {
      console.error('打开文件失败:', error)
      showToast('error', `打开文件失败：${error?.message || '未知错误'}`)
    }
  }

  const downloadFile = async (filename, isOutput) => {
    if (!currentSession) return
    const type = isOutput ? 'output' : 'workspace'
    try {
      await api.session.downloadFile(currentSession.id, `${type}/${filename}`)
    } catch (error) {
      console.error('保存文件失败:', error)
      showToast('error', `保存文件失败：${error?.message || '未知错误'}`)
    }
  }

  const handleDrop = (e) => {
    if (!isFileDrag(e)) return
    e.preventDefault(); e.stopPropagation(); setIsDragging(false)
    const files = e.dataTransfer.files
    if (!files || files.length === 0) return
    const invalid = []
    Array.from(files).forEach((file) => {
      const ext = '.' + file.name.split('.').pop().toLowerCase()
      if (ALLOWED_EXT.includes(ext)) onUploadFile && onUploadFile(file)
      else invalid.push(file.name)
    })
    if (invalid.length) alert(`以下文件类型不支持，已跳过：\n${invalid.join('\n')}`)
  }

  return (
    <div className="folder-col">
      <button className="folder-handle" onClick={onCollapse} title="折叠为侧条">
        <span className="handle-bar" />
      </button>
      <div className="folder-title-row">
        <span className="folder-grip panel-grip" {...(dragHandleProps || {})}>
          <GripVertical size={14} strokeWidth={2.5} />
        </span>
        <span className="folder-title">文件夹</span>
      </div>

      {!currentSession ? (
        <div className="folder-empty">
          <Inbox size={34} strokeWidth={2} />
          <p>先在左边「新建一页」</p>
        </div>
      ) : (
        <div className="folder-scroll">
          {/* 收到的材料 */}
          <div className="folder-section-head">
            <Inbox size={15} strokeWidth={2.5} className="sec-ic peach" />
            <span className="sec-label">收到的材料</span>
            <button className="put-in-btn" onClick={() => fileInputRef.current?.click()} title="上传文件">
              <Plus size={13} strokeWidth={2.75} />放入
            </button>
            <input ref={fileInputRef} type="file" multiple hidden onChange={handleFileChange} />
          </div>

          <div
            className={`drop-zone ${isDragging ? 'dragging' : ''}`}
            onDragEnter={(e) => { if (!isFileDrag(e)) return; e.preventDefault(); e.stopPropagation(); setIsDragging(true) }}
            onDragLeave={(e) => { if (!isFileDrag(e)) return; e.preventDefault(); e.stopPropagation(); if (e.currentTarget === e.target) setIsDragging(false) }}
            onDragOver={(e) => { if (!isFileDrag(e)) return; e.preventDefault(); e.stopPropagation() }}
            onDrop={handleDrop}
          >
            {materials.length === 0 ? (
              <div className="zone-empty">
                {isDragging
                  ? '松开鼠标放入材料'
                  : touchPrimary
                    ? '点右上角「放入」选择文件'
                    : '拖文件到这里，或点「放入」'}
              </div>
            ) : (
              materials.map((file) => (
                <FileCard
                  key={file.name}
                  file={file}
                  focused={focusedFile === file.name}
                  onClick={() => onFocusFile && onFocusFile(file.name)}
                  onDoubleClick={() => openFile(file.name, false)}
                  onDownload={() => downloadFile(file.name, false)}
                  onDelete={() => { if (confirm('确定删除这个文件吗？')) onDeleteFile && onDeleteFile(`workspace/${file.name}`) }}
                />
              ))
            )}
          </div>

          {/* 办好的成果 */}
          <div className="folder-section-head results">
            <PackageCheck size={15} strokeWidth={2.5} className="sec-ic sage" />
            <span className="sec-label">办好的成果</span>
            {visibleOutputs.length > 0 && <span className="results-count">{visibleOutputs.length}</span>}
          </div>

          {visibleOutputs.length === 0 ? (
            <div className="zone-empty muted">办完事，成果会出现在这里</div>
          ) : (
            visibleOutputs.map((file) => (
              <FileCard
                key={file.name}
                file={file}
                result
                onClick={() => openFile(file.name, true)}
                onDownload={() => downloadFile(file.name, true)}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default WorkspacePanel
