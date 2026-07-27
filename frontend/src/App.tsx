import { useState, useEffect, useRef } from 'react'
import { GripVertical, NotebookPen, FolderOpen, MessagesSquare } from 'lucide-react'
import TitleBar from './components/TitleBar'
import SessionSidebar from './components/SessionSidebar'
import WorkspacePanel from './components/WorkspacePanel'
import ChatArea from './components/ChatArea'
import TemplateLibrary from './components/TemplateLibrary'
import ToastContainer from './components/ToastContainer'
import ServerSetup from './components/ServerSetup'
import api, { subscribeToSessionStatus } from './utils/api'
import { showToast } from './utils/toast'
import {
  bridge,
  hasHardwareBack,
  isNative,
  needsServerSetup,
  useBreakpoint,
  useKeyboardInset,
} from './platform'
import type { Session, ChatMessage, FileInfo, ActivityStep, ExecutionStatusResponse } from './types'
import './App.css'

type LayoutPreset = 'balanced' | 'chat' | 'focus'
type DetailLevel = 'result' | 'summary' | 'full'
type PanelId = 'notebook' | 'folder' | 'chat'

const DETAIL_LABELS: Record<DetailLevel, string> = { result: '只看结果', summary: '看总结', full: '看全过程' }
const PANEL_LABELS: Record<PanelId, string> = { notebook: '我的记事本', folder: '文件夹', chat: '对话' }
const DEFAULT_ORDER: PanelId[] = ['notebook', 'folder', 'chat']
/** 执行过程的中间产物，不算「成果」，不进文件夹角标 */
const HIDDEN_OUTPUT_FILES = [
  'task-plan.md', 'final-report.md', 'document-structure-summary.json',
  'template-field-mapping.json', 'template-fill-report.json',
]
/** 手机底部导航：三个面板轮流占满屏幕 */
const PHONE_TABS: Array<{ id: PanelId; label: string; Icon: typeof NotebookPen }> = [
  { id: 'notebook', label: '记事本', Icon: NotebookPen },
  { id: 'folder', label: '文件夹', Icon: FolderOpen },
  { id: 'chat', label: '对话', Icon: MessagesSquare },
]
/** Each preset defines both the column order and which sides are collapsed. */
const PRESET_ORDER: Record<LayoutPreset, PanelId[]> = {
  balanced: ['notebook', 'folder', 'chat'],
  chat: ['notebook', 'chat', 'folder'],
  focus: ['notebook', 'chat', 'folder'],
}

function isPanelOrder(value: unknown): value is PanelId[] {
  return Array.isArray(value)
    && value.length === DEFAULT_ORDER.length
    && DEFAULT_ORDER.every(id => value.includes(id))
}

interface SessionDataCache {
  workspaceFiles: FileInfo[]
  outputFiles: FileInfo[]
  messages: ChatMessage[]
}

interface SendMessageOptions {
  focusFile?: string
}

function App() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [currentSession, setCurrentSession] = useState<Session | null>(null)
  const [workspaceFiles, setWorkspaceFiles] = useState<FileInfo[]>([])
  const [outputFiles, setOutputFiles] = useState<FileInfo[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const sessionDataCache = useRef<Map<string, SessionDataCache>>(new Map())
  const [focusedFile, setFocusedFile] = useState('')
  const [showTemplateLibrary, setShowTemplateLibrary] = useState(false)
  const [templateMode, setTemplateMode] = useState<'modal' | 'sidebar'>('modal')
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>('balanced')
  const [collapsed, setCollapsed] = useState<{ notebook: boolean; folder: boolean }>({ notebook: false, folder: false })
  const [panelOrder, setPanelOrder] = useState<PanelId[]>(DEFAULT_ORDER)
  const [dragPanel, setDragPanel] = useState<PanelId | null>(null)
  const [dropPanel, setDropPanel] = useState<PanelId | null>(null)
  const [defaultDetailLevel, setDefaultDetailLevel] = useState<DetailLevel>('summary')
  const sseCleanupRef = useRef<Record<string, () => void>>({})

  /* ── 多端形态 ── */
  const breakpoint = useBreakpoint()
  const isPhone = breakpoint === 'phone'
  const isTablet = breakpoint === 'tablet'
  /** 手机上一次只显示一个面板，由底部导航切换 */
  const [activePanel, setActivePanel] = useState<PanelId>('chat')
  /** 有刚办完、还没看过的成果 —— 底部导航据此显示一个小点 */
  const [hasNewOutputs, setHasNewOutputs] = useState(false)
  const [showServerSetup, setShowServerSetup] = useState(() => needsServerSetup())
  const serverConfigured = !needsServerSetup()

  // 软键盘高度写进 CSS 变量，输入区据此抬起（桌面端不需要）
  useKeyboardInset(isPhone || isTablet || isNative)

  // 一进文件夹就算看过了；非手机形态文件夹一直在眼前，也不该留提示
  useEffect(() => {
    if (!hasNewOutputs) return
    if (!isPhone || activePanel === 'folder') setHasNewOutputs(false)
  }, [hasNewOutputs, isPhone, activePanel])

  useEffect(() => {
    if (serverConfigured) loadSessions()
  }, [serverConfigured])

  /* 平板：三栏塞不下，默认留「文件夹 + 对话」，记事本收成侧条随时点开 */
  const appliedTabletDefault = useRef(false)
  useEffect(() => {
    if (!isTablet || appliedTabletDefault.current) return
    appliedTabletDefault.current = true
    setCollapsed({ notebook: true, folder: false })
  }, [isTablet])

  /* 桌面：还原用户自己的折叠偏好（focus 预设才两边都收） */
  useEffect(() => {
    if (breakpoint !== 'desktop') return
    appliedTabletDefault.current = false
    setCollapsed(layoutPreset === 'focus' ? { notebook: true, folder: true } : { notebook: false, folder: false })
  }, [breakpoint, layoutPreset])

  const previousSessionIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (currentSession) {
      const isSameSession = previousSessionIdRef.current === currentSession.id
      previousSessionIdRef.current = currentSession.id

      const cached = sessionDataCache.current.get(currentSession.id)
      if (cached) {
        setWorkspaceFiles(cached.workspaceFiles || [])
        setOutputFiles(cached.outputFiles || [])
        setMessages(cached.messages || [])
      }
      
      // Only fetch from server when switching to a different session
      // When just updating the same session (e.g., name change), use cached data
      if (!isSameSession) {
        void loadSessionData(currentSession.id)
      }
    }
  }, [currentSession])
  
  useEffect(() => {
    return () => {
      Object.values(sseCleanupRef.current).forEach(cleanup => cleanup())
    }
  }, [])
  
  useEffect(() => {
    const savedMode = localStorage.getItem('templateMode')
    if (savedMode === 'sidebar') {
      setTemplateMode('sidebar')
      setShowTemplateLibrary(true)
    }
    const savedPreset = localStorage.getItem('layoutPreset') as LayoutPreset | null
    if (savedPreset === 'balanced' || savedPreset === 'chat' || savedPreset === 'focus') {
      setLayoutPreset(savedPreset)
      if (savedPreset === 'focus') setCollapsed({ notebook: true, folder: true })
    }
    const savedDetail = localStorage.getItem('defaultDetailLevel') as DetailLevel | null
    if (savedDetail === 'result' || savedDetail === 'summary' || savedDetail === 'full') {
      setDefaultDetailLevel(savedDetail)
    }
    try {
      const savedOrder = JSON.parse(localStorage.getItem('panelOrder') || 'null')
      if (isPanelOrder(savedOrder)) setPanelOrder(savedOrder)
    } catch {
      /* ignore malformed stored order */
    }
  }, [])

  const changePreset = (preset: LayoutPreset) => {
    setLayoutPreset(preset)
    localStorage.setItem('layoutPreset', preset)
    setCollapsed(preset === 'focus' ? { notebook: true, folder: true } : { notebook: false, folder: false })
    setPanelOrder(PRESET_ORDER[preset])
    localStorage.setItem('panelOrder', JSON.stringify(PRESET_ORDER[preset]))
  }

  /* ── Panel reordering: drag a column's grip onto another column to swap them ── */
  const panelDragProps = (id: PanelId) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      const col = (e.currentTarget as HTMLElement).closest('.col')
      if (col) e.dataTransfer.setDragImage(col, 60, 40)
      e.dataTransfer.effectAllowed = 'move'
      // Marks the payload as a panel move so file drop zones can ignore it.
      e.dataTransfer.setData('application/x-panel', id)
      setDragPanel(id)
    },
    onDragEnd: () => { setDragPanel(null); setDropPanel(null) },
    title: `拖动「${PANEL_LABELS[id]}」与其他栏交换位置`,
  })

  const swapPanels = (a: PanelId, b: PanelId) => {
    setPanelOrder(prev => {
      const next = [...prev]
      const ia = next.indexOf(a)
      const ib = next.indexOf(b)
      if (ia < 0 || ib < 0) return prev
      next[ia] = b
      next[ib] = a
      localStorage.setItem('panelOrder', JSON.stringify(next))
      return next
    })
    showToast('info', `已把「${PANEL_LABELS[a]}」和「${PANEL_LABELS[b]}」换位`)
  }

  const panelDropProps = (id: PanelId) => ({
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!dragPanel || dragPanel === id) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (dropPanel !== id) setDropPanel(id)
    },
    onDragLeave: (e: React.DragEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node)) return
      setDropPanel(prev => (prev === id ? null : prev))
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (!dragPanel || dragPanel === id) return
      e.preventDefault()
      swapPanels(dragPanel, id)
      setDragPanel(null)
      setDropPanel(null)
    },
  })

  const collapseCol = (col: 'notebook' | 'folder') => {
    // 手机上没有侧条形态，折叠手柄的语义变成「回到对话」
    if (isPhone) { setActivePanel('chat'); return }
    setCollapsed(prev => ({ ...prev, [col]: true }))
  }

  const expandCol = (col: 'notebook' | 'folder') => {
    setCollapsed(prev => ({ ...prev, [col]: false }))
    setLayoutPreset(prev => {
      if (prev === 'focus') { localStorage.setItem('layoutPreset', 'balanced'); return 'balanced' }
      return prev
    })
  }

  const cycleDetailDefault = () => {
    const order: DetailLevel[] = ['result', 'summary', 'full']
    const next = order[(order.indexOf(defaultDetailLevel) + 1) % order.length]
    setDefaultDetailLevel(next)
    localStorage.setItem('defaultDetailLevel', next)
    showToast('info', `回复详细程度默认：${DETAIL_LABELS[next]}`)
  }

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 't') {
        e.preventDefault()
        if (templateMode === 'modal') {
          setShowTemplateLibrary(prev => !prev)
        }
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [templateMode])

  /* ── 物理返回键（Android / 鸿蒙）：先关抽屉，再退回对话，最后才让系统处理 ── */
  const backHandlerRef = useRef<() => boolean>(() => false)
  backHandlerRef.current = () => {
    if (showTemplateLibrary) { setShowTemplateLibrary(false); return true }
    if (showServerSetup && serverConfigured) { setShowServerSetup(false); return true }
    if (isPhone && activePanel !== 'chat') { setActivePanel('chat'); return true }
    return false
  }

  useEffect(() => {
    if (!hasHardwareBack) return
    return bridge().onBackPressed(() => backHandlerRef.current())
  }, [])

  const loadSessions = async () => {
    try {
      const sessions = await api.session.list()
      setSessions(sessions)
    } catch (error) {
      console.error('加载会话失败:', error)
    }
  }

  const loadSessionData = async (sessionId: string) => {
    try {
      const [fileData, serverMessages] = await Promise.all([
        api.session.getFiles(sessionId),
        api.session.getMessages(sessionId),
      ])
      
      const nextData: SessionDataCache = {
        workspaceFiles: fileData.workspace || [],
        outputFiles: fileData.output || [],
        messages: serverMessages || [],
      }
      sessionDataCache.current.set(sessionId, nextData)
      if (currentSession?.id === sessionId) {
        setWorkspaceFiles(nextData.workspaceFiles)
        setOutputFiles(nextData.outputFiles)
        setMessages(nextData.messages)
      }
    } catch (error) {
      console.error('加载会话数据失败:', error)
    }
  }

  const loadSessionFiles = async (sessionId: string) => {
    try {
      const data = await api.session.getFiles(sessionId)
      const output = data.output || []
      const workspace = data.workspace || []
      setWorkspaceFiles(workspace)
      setOutputFiles(output)
      const cached = sessionDataCache.current.get(sessionId) || {
        workspaceFiles: [],
        outputFiles: [],
        messages: [],
      }
      sessionDataCache.current.set(sessionId, { ...cached, workspaceFiles: workspace, outputFiles: output })
    } catch (error) {
      console.error('加载文件失败:', error)
    }
  }

  const handleCreateSession = async () => {
    try {
      const data = await api.session.create('')
      const newSession: Session = {
        id: data.session_id,
        name: data.session_name,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        status: 'idle',
        workspace_path: data.workspace_path,
        output_path: data.output_path
      }
      setSessions(prev => [...prev, newSession])
      setCurrentSession(newSession)
      setMessages([])
      setWorkspaceFiles([])
      setOutputFiles([])
      if (isPhone) setActivePanel('chat')
    } catch (error: any) {
      console.error('创建会话失败:', error)
      showToast('error', '创建会话失败: ' + (error?.message || '未知错误'))
    }
  }

  const handleDeleteSession = async (sessionId: string) => {
    if (!window.confirm('确定删除该会话吗？此操作不可撤销。')) return
    try {
      await api.session.delete(sessionId)
      setSessions(prev => prev.filter(s => s.id !== sessionId))
      if (currentSession?.id === sessionId) {
        setCurrentSession(null)
        setWorkspaceFiles([])
        setOutputFiles([])
        setMessages([])
      }
      showToast('success', '会话已删除')
    } catch (error: any) {
      console.error('删除会话失败:', error)
      showToast('error', '删除会话失败: ' + (error?.message || '未知错误'))
    }
  }

  const handleSelectSession = (session: Session) => {
    setCurrentSession(session)
    setFocusedFile('')
    // 换会话时旧会话的成果早就存在了，不算「新」
    setHasNewOutputs(false)
    // 手机上选完会话直接进对话，省一次点击
    if (isPhone) setActivePanel('chat')
  }

  const handleUploadFile = async (file: File) => {
    if (!currentSession) return
    try {
      await api.session.uploadFile(currentSession.id, file)
      await loadSessionFiles(currentSession.id)
      showToast('success', `已上传 ${file.name}`)
    } catch (error: any) {
      console.error('上传文件失败:', error)
      showToast('error', '上传文件失败: ' + (error?.message || '未知错误'))
    }
  }

  const handleDeleteFile = async (filepath: string) => {
    if (!currentSession) return
    try {
      await api.session.deleteFile(currentSession.id, filepath)
      await loadSessionFiles(currentSession.id)
    } catch (error) {
      console.error('删除文件失败:', error)
    }
  }

  const handleSendMessage = async (userInput: string, options: SendMessageOptions = {}) => {
    if (!currentSession) {
      try {
        const data = await api.session.create('')
        const newSession: Session = {
          id: data.session_id,
          name: data.session_name,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: 'idle',
          workspace_path: data.workspace_path,
          output_path: data.output_path
        }
        setSessions(prev => [...prev, newSession])
        setCurrentSession(newSession)
        setMessages([])
        setWorkspaceFiles([])
        setOutputFiles([])
        await sendMessageToSession(newSession.id, userInput, options)
      } catch (error) {
        console.error('创建会话失败:', error)
        showToast('error', '创建会话失败，请重试')
      }
      return
    }
    await sendMessageToSession(currentSession.id, userInput, options)
  }

  const handleStopExecution = async (sessionId: string) => {
    try {
      await api.session.stop(sessionId)

      if (sseCleanupRef.current[sessionId]) {
        sseCleanupRef.current[sessionId]()
        delete sseCleanupRef.current[sessionId]
      }

      setMessages(prev => {
        const filtered = prev.filter(m => !m.loading)
        return [
          ...filtered,
          {
            role: 'assistant',
            content: '任务已被用户停止',
            timestamp: new Date().toISOString(),
            success: false,
          },
        ]
      })

      await loadSessionFiles(sessionId)
      showToast('info', '任务已停止')
    } catch (error) {
      console.error('停止任务失败:', error)
      showToast('error', '停止任务失败')
    }
  }

  const handleRevertToMessage = async (messageTimestamp: string) => {
    if (!currentSession) return

    const confirmRevert = window.confirm('确定要回退到此消息之前的状态吗？这将删除该消息及之后的所有对话和执行记录。')
    if (!confirmRevert) return

    try {
      const result = await api.session.revert(currentSession.id, messageTimestamp)
      setMessages(result.messages)
      await loadSessionFiles(currentSession.id)
      await loadSessions()
      showToast('success', '已回退到指定位置')
    } catch (error: any) {
      console.error('回退失败:', error)
      showToast('error', error?.response?.data?.error || '回退失败，请重试')
    }
  }

  const handleSaveAsTemplate = async (message: ChatMessage) => {
    if (!currentSession) return

    const templateName = prompt('请输入模板名称:', currentSession.name)
    if (!templateName) return

    try {
      const result = await api.session.saveAsTemplate(currentSession.id, {
        task_description: templateName,
        code: message.generated_code || '',
        file_info: workspaceFiles.map(f => ({
          name: f.name,
          size: f.size,
          type: f.name.split('.').pop() || 'unknown',
        })),
        output_files: outputFiles.map(f => ({
          name: f.name,
          size: f.size,
        })),
      })

      showToast('success', `模板「${result.template_name}」已保存成功`)
    } catch (error: any) {
      console.error('保存模板失败:', error)
      showToast('error', `保存模板失败: ${error?.message || '未知错误'}`)
    }
  }

  const handleOpenGeneratedFile = async (filename: string) => {
    if (!currentSession) return

    try {
      await api.session.openFile(currentSession.id, `output/${filename}`)
    } catch (error: any) {
      console.error('打开文件失败:', error)
      showToast('error', `打开文件失败: ${error?.message || '未知错误'}`)
    }
  }

  const handleDownloadGeneratedFile = async (filename: string) => {
    if (!currentSession) return

    try {
      await api.session.downloadFile(currentSession.id, `output/${filename}`)
      showToast('success', `已下载 ${filename}`)
    } catch (error: any) {
      console.error('下载文件失败:', error)
      showToast('error', `下载文件失败: ${error?.message || '未知错误'}`)
    }
  }

  const isExecuting = messages.some(m => m.loading)

  const sendMessageToSession = async (sessionId: string, userInput: string, options: SendMessageOptions = {}) => {
    if (!userInput.trim()) return

    const userMessage: ChatMessage = {
      role: 'user',
      content: userInput,
      timestamp: new Date().toISOString(),
    }
    setMessages(prev => [...prev, userMessage])

    try {
      await api.session.addMessage(sessionId, userMessage)
    } catch (error) {
      console.error('保存用户消息失败:', error)
    }

    const loadingMessage: ChatMessage = {
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      loading: true,
      stageLabel: '正在理解你的目标',
      taskStage: 'understand',
      activitySteps: [],
    }
    setMessages(prev => [...prev, loadingMessage])

    try {
      await api.session.execute(sessionId, {
        user_input: userInput,
        focus_file: options.focusFile,
      })
      startSSEStream(sessionId)
    } catch (error: any) {
      console.error('启动任务失败:', error)
      setMessages(prev => {
        const filtered = prev.filter(m => !m.loading)
        return [...filtered, {
          role: 'assistant' as const,
          content: `启动任务失败: ${error.message || '未知错误'}`,
          timestamp: new Date().toISOString(),
          success: false,
        }]
      })
    }
  }

  const startSSEStream = (sessionId: string) => {
    if (sseCleanupRef.current[sessionId]) {
      sseCleanupRef.current[sessionId]()
    }

    const cleanup = subscribeToSessionStatus(
      sessionId,
      async (payload) => {
        if (payload.status === 'executing' && payload.progress) {
          const activitySteps = buildActivitySteps(payload.progress)
          const taskStage = payload.progress.task_stage
          const planNext = extractPlanNext(payload.progress)
          setMessages(prev => {
            const lastIdx = prev.length - 1
            const lastMsg = prev[lastIdx]
            if (!lastMsg?.loading) return prev
            const merged = mergeActivitySteps(lastMsg.activitySteps || [], activitySteps)
            const unchanged = merged === lastMsg.activitySteps
              && lastMsg.stageLabel === payload.progress!.task_stage_label
              && lastMsg.taskStage === taskStage
              && lastMsg.planNext === planNext
            if (unchanged) return prev
            return [...prev.slice(0, lastIdx), { ...lastMsg, stageLabel: payload.progress!.task_stage_label, taskStage, activitySteps: merged, planNext }]
          })
        } else if (payload.status === 'completed' || payload.status === 'error' || payload.status === 'stopped') {
          if (sseCleanupRef.current[sessionId]) {
            sseCleanupRef.current[sessionId]()
            delete sseCleanupRef.current[sessionId]
          }

          const fileData = await api.session.getFiles(sessionId)
          const generatedFiles = (fileData.output || [])
            .filter(f => !HIDDEN_OUTPUT_FILES.includes(f.name))
            .map(f => ({ name: f.name, size: f.size, path: `output/${f.name}` }))
          const summaryMessage = generateCompletionSummary(payload, generatedFiles)

          const completedSteps = buildActivitySteps({
            workflow_steps: (payload.result?.workflow_steps || []) as NonNullable<ExecutionStatusResponse['progress']>['workflow_steps'],
            logs: (payload.result?.logs || []) as NonNullable<ExecutionStatusResponse['progress']>['logs'],
          } as NonNullable<ExecutionStatusResponse['progress']>).map(s => ({
            ...s,
            status: (s.status === 'error' ? 'error' : 'completed') as ActivityStep['status'],
          }))

          const finalMessage: ChatMessage = {
            role: 'assistant',
            content: summaryMessage,
            timestamp: new Date().toISOString(),
            success: payload.status === 'completed',
            workflow_steps: payload.result?.workflow_steps,
            logs: payload.result?.logs,
            generated_code: payload.result?.generatedCode,
            generated_files: generatedFiles.length > 0 ? generatedFiles : undefined,
            activitySteps: completedSteps,
            taskStage: payload.status === 'completed' ? 'complete' : undefined,
          }

          setMessages(prev => {
            const filtered = prev.filter(m => !m.loading)
            return [...filtered, finalMessage]
          })

          // 真的产出了东西才提示；用户已经在文件夹页就不用提示
          if (generatedFiles.length > 0) setHasNewOutputs(true)

          // Update cache with the final message so loadSessionData doesn't wipe it
          const cachedData = sessionDataCache.current.get(sessionId) || { workspaceFiles: [], outputFiles: [], messages: [] }
          const updatedMessages = [...cachedData.messages.filter(m => !m.loading), finalMessage]
          sessionDataCache.current.set(sessionId, { ...cachedData, messages: updatedMessages })

          await loadSessionFiles(sessionId)
          await loadSessions()

          if (payload.result?.session_name_updated && currentSession?.id === sessionId) {
            const sessions = await api.session.list()
            const updatedSession = sessions.find(s => s.id === sessionId)
            if (updatedSession) {
              setCurrentSession(updatedSession)
              setSessions(sessions)
            }
          }
        }
      },
      () => {
        delete sseCleanupRef.current[sessionId]
        console.warn('SSE connection error, task may have completed')
      }
    )

    sseCleanupRef.current[sessionId] = cleanup
  }

  const mergeActivitySteps = (existing: ActivityStep[], incoming: ActivityStep[]): ActivityStep[] => {
    const map = new Map(existing.map(s => [s.id, s]))
    let changed = false
    for (const step of incoming) {
      const prev = map.get(step.id)
      if (prev) {
        if (prev.status !== step.status || (step.detail && step.detail !== prev.detail)) {
          map.set(step.id, { ...prev, status: step.status, detail: step.detail || prev.detail })
          changed = true
        }
      } else {
        map.set(step.id, step)
        changed = true
      }
    }
    return changed ? Array.from(map.values()) : existing
  }

  const buildActivitySteps = (progress: NonNullable<ExecutionStatusResponse['progress']>): ActivityStep[] => {
    const raw: import('./types').ActivityStep[] = []
    const seen = new Set<string>()

    for (const ws of progress.workflow_steps || []) {
      const wsId = `ws-${ws.module}`
      if (seen.has(wsId)) continue
      seen.add(wsId)
      const parsed = parseWorkflowStep(ws)
      if (!parsed) continue
      raw.push({
        id: wsId, type: parsed.type, icon: parsed.icon,
        label: parsed.label, detail: parsed.detail,
        status: ws.status === 'completed' ? 'completed' : ws.status === 'error' ? 'error' : 'running',
        timestamp: new Date().toISOString(),
      })
    }

    for (const log of progress.logs || []) {
      const logId = `log-${log.timestamp}-${log.step}`
      if (seen.has(logId)) continue
      seen.add(logId)
      const parsed = parseLogEntry(log)
      if (parsed) {
        raw.push({
          id: logId, type: parsed.type, icon: parsed.icon,
          label: parsed.label, detail: parsed.detail,
          status: log.status === 'error' ? 'error' : 'completed',
          timestamp: log.timestamp,
        })
      }
    }

    return collapseConsecutiveReads(raw)
  }

  /** Merge consecutive file_read steps into one summary step */
  const collapseConsecutiveReads = (steps: ActivityStep[]): ActivityStep[] => {
    const result: import('./types').ActivityStep[] = []
    let readGroup: import('./types').ActivityStep[] = []

    const flushReads = () => {
      if (readGroup.length <= 1) {
        result.push(...readGroup)
      } else {
        const names = readGroup.map(s => {
          const m = s.label.match(/[：:](.+)$/)
          return m ? m[1].trim() : ''
        }).filter(Boolean)
        const allDone = readGroup.every(s => s.status === 'completed')
        result.push({
          id: readGroup[0].id,
          type: 'file_read',
          icon: '📖',
          label: `读取并分析了 ${readGroup.length} 个文件`,
          detail: names.length ? names.join('、') : undefined,
          status: allDone ? 'completed' : 'running',
          timestamp: readGroup[0].timestamp,
        })
      }
      readGroup = []
    }

    for (const step of steps) {
      if (step.type === 'file_read') {
        readGroup.push(step)
      } else {
        flushReads()
        result.push(step)
      }
    }
    flushReads()
    return result
  }

  const trimResult = (text: string): string => {
    const cleaned = text.replace(/^已\s*/, '')
    return cleaned.length > 120 ? cleaned.slice(0, 117) + '...' : cleaned
  }

  const parseWorkflowStep = (ws: import('./types').WorkflowStep & { module_label?: string }): { type: import('./types').ActivityStep['type']; icon: string; label: string; detail?: string } | null => {
    const output = ws.output || ''

    if (/^Decision\s+\d+/i.test(ws.module)) return null

    // Skip error steps from timeline
    if (ws.status === 'error') return null

    if (/^Agent Loop\s+\d+/i.test(ws.module)) {
      const toolMatch = output.match(/动作[：:]\s*(\S+)/)
      const resultMatch = output.match(/结果[：:]\s*(.+)$/m)
      const toolName = toolMatch?.[1] || ''
      const result = resultMatch?.[1]?.trim() || ''
      const fileMatch = output.match(/target["\s:]+([^"\n,}]+)/i)
      const fileName = fileMatch?.[1]?.trim() || ''
      const detail = result ? trimResult(result) : undefined

      if (toolName === 'end_turn') return null

      if (['read_file', 'read_multiple_files'].includes(toolName))
        return { type: 'file_read', icon: '📖', label: `读取文件：${fileName || '...'}`, detail }
      if (['inspect_file', 'inspect_word_structure', 'inspect_word_tables', 'preview_spreadsheet'].includes(toolName))
        return { type: 'file_read', icon: '🔎', label: `分析文件：${fileName || '...'}`, detail }
      if (['observe_workspace', 'list_workspace_tree'].includes(toolName))
        return { type: 'file_read', icon: '📂', label: '扫描工作区文件', detail }
      if (['write_file', 'write_markdown_report', 'write_json_result', 'write_word_patches'].includes(toolName))
        return { type: 'file_write', icon: '✍️', label: `写入文件：${fileName || '...'}`, detail }
      if (toolName === 'execute_python')
        return { type: 'tool', icon: '🐍', label: 'Python 脚本处理', detail }
      if (toolName === 'summarize_forwarding_spreadsheet')
        return { type: 'file_write', icon: '📊', label: '生成 Excel 汇总', detail }
      if (toolName === 'convert_doc_to_docx')
        return { type: 'file_write', icon: '🔄', label: '转换 Word 格式', detail }
      if (toolName === 'copy_workspace_file_to_output')
        return { type: 'file_write', icon: '📋', label: '复制文件到输出区', detail }
      if (toolName === 'generate_document_vote_summary')
        return { type: 'file_write', icon: '📊', label: '统计投票结果', detail }
      if (['inspect_word_template_slots', 'extract_word_field_values'].includes(toolName))
        return { type: 'file_read', icon: '🔍', label: `分析文档字段：${fileName || '...'}`, detail }
      if (toolName === 'match_word_fields_to_template')
        return { type: 'tool', icon: '🔗', label: '匹配字段到模板', detail }
      if (['list_mcp_tools', 'call_mcp_tool'].includes(toolName))
        return { type: 'tool', icon: '⚙️', label: toolName === 'list_mcp_tools' ? '查看工具列表' : '执行工具', detail }
      
      return null
    }
    return null
  }

  const parseLogEntry = (log: import('./types').ExecutionLog & { step_label?: string }): { type: import('./types').ActivityStep['type']; icon: string; label: string; detail?: string } | null => {
    const content = log.content || ''
    if (content.includes('已匹配技能')) return { type: 'skill_match', icon: '🎯', label: content }
    if (content.includes('触发用户澄清') || content.includes('等待补充信息')) return { type: 'clarification', icon: '❓', label: content }
    if (log.step === 'agent-loop' && content.includes('停止请求')) return { type: 'stage', icon: '🛑', label: '收到停止请求' }
    return null
  }

  /** Pull a short "next step" hint from the most recent agent-decision log. */
  const extractPlanNext = (progress: NonNullable<ExecutionStatusResponse['progress']>): string | undefined => {
    const logs = progress.logs || []
    for (let i = logs.length - 1; i >= 0; i--) {
      const log = logs[i]
      const content = log.content || ''
      if (log.step === 'agent-decision' || content.includes('下一步') || content.includes('决定')) {
        const cleaned = content.replace(/^决定[:：]?\s*/, '').replace(/^下一步[:：]?\s*/, '').trim()
        if (cleaned) return cleaned.length > 60 ? cleaned.slice(0, 57) + '...' : cleaned
      }
    }
    return undefined
  }

  const generateCompletionSummary = (status: import('./types').ExecutionStatusResponse, generatedFiles: Array<{name: string; size: number; path: string}>): string => {
    if (status.status === 'error') {
      return `❌ 任务执行失败\n\n${status.error || '未知错误，请查看执行日志了解详情。'}`
    }

    if (status.status === 'stopped') {
      const hasOutput = generatedFiles.length > 0
      return hasOutput
        ? `⏸️ 任务已停止\n\n已生成 ${generatedFiles.length} 个文件，你可以查看已完成的部分结果。`
        : `⏸️ 任务已停止\n\n尚未生成任何输出文件。`
    }

    const aiMessage = status.result?.message?.trim()
    const fileCount = generatedFiles.length

    if (fileCount === 0) {
      return aiMessage || '✅ 任务已完成'
    }

    const parts: string[] = []

    if (aiMessage) {
      parts.push(aiMessage)
    } else {
      parts.push('✅ 任务已完成')
    }

    const wordFiles = generatedFiles.filter(f => /\.docx?$/i.test(f.name))
    const excelFiles = generatedFiles.filter(f => /\.xlsx?$/i.test(f.name))
    const otherFiles = generatedFiles.filter(f => !/\.(docx?|xlsx?)$/i.test(f.name))

    parts.push('')

    if (wordFiles.length > 0) {
      parts.push(`📝 Word 文档（${wordFiles.length} 个）：${wordFiles.map(f => f.name).join('、')}`)
    }
    if (excelFiles.length > 0) {
      parts.push(`📊 Excel 文件（${excelFiles.length} 个）：${excelFiles.map(f => f.name).join('、')}`)
    }
    if (otherFiles.length > 0) {
      parts.push(`📄 其他文件（${otherFiles.length} 个）：${otherFiles.map(f => f.name).join('、')}`)
    }

    parts.push('点击下方文件卡片可打开或下载。')

    return parts.join('\n')
  }

  /** 面板内容与形态无关，只有外壳（列/单屏）不同 —— 三档布局共用这一份 */
  const renderPanelBody = (id: PanelId) => {
    if (id === 'notebook') {
      return (
        <SessionSidebar
          sessions={sessions}
          currentSession={currentSession}
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
          onCreateSession={handleCreateSession}
          onCollapse={() => collapseCol('notebook')}
          dragHandleProps={panelDragProps('notebook')}
        />
      )
    }
    if (id === 'folder') {
      return (
        <WorkspacePanel
          workspaceFiles={workspaceFiles}
          outputFiles={outputFiles}
          onUploadFile={handleUploadFile}
          onDeleteFile={handleDeleteFile}
          currentSession={currentSession}
          focusedFile={focusedFile}
          onFocusFile={setFocusedFile}
          onCollapse={() => collapseCol('folder')}
          dragHandleProps={panelDragProps('folder')}
        />
      )
    }
    return (
      <ChatArea
        messages={messages}
        currentSession={currentSession}
        onSendMessage={handleSendMessage}
        isExecuting={isExecuting}
        onSaveAsTemplate={handleSaveAsTemplate}
        onStopExecution={handleStopExecution}
        focusedFile={focusedFile}
        onRevertToMessage={handleRevertToMessage}
        onOpenGeneratedFile={handleOpenGeneratedFile}
        onDownloadGeneratedFile={handleDownloadGeneratedFile}
        onUploadFile={handleUploadFile}
        onClearFocus={() => setFocusedFile('')}
        defaultDetailLevel={defaultDetailLevel}
        dragHandleProps={panelDragProps('chat')}
      />
    )
  }

  /**
   * 底部导航的提示点。
   *
   * 只提示「刚办完、你还没看过的成果」——会话数、文件数这类常量不是消息，
   * 常驻角标只会让人一直觉得有事没处理。看过文件夹即消失，换会话也重置。
   */
  const showNewOutputHint = isPhone && hasNewOutputs && activePanel !== 'folder'

  return (
    <div className="app on-wood" data-layout={breakpoint}>
      <TitleBar
        onOpenTemplates={() => setShowTemplateLibrary(true)}
        layoutPreset={layoutPreset}
        onChangePreset={changePreset}
        onOpenSettings={cycleDetailDefault}
        compact={isPhone}
        showPresets={breakpoint === 'desktop'}
        onOpenServerSettings={isNative ? () => setShowServerSetup(true) : undefined}
        sessionName={isPhone && currentSession ? currentSession.name : ''}
      />

      {isPhone ? (
        /* 手机：一次一个面板，底部导航切换 */
        <div className="desk desk--single">
          <div className={`col col--${activePanel} col--single`}>
            {renderPanelBody(activePanel)}
          </div>
        </div>
      ) : (
        <div className="desk" data-preset={layoutPreset}>
          {panelOrder.map(id => {
            const cls = [
              'col',
              `col--${id}`,
              dragPanel === id ? 'col--dragging' : '',
              dropPanel === id ? 'col--drop' : '',
            ].filter(Boolean).join(' ')

            if (id !== 'chat' && collapsed[id]) {
              return (
                <div
                  key={id}
                  className={`${cls} col--collapsed`}
                  onClick={() => expandCol(id)}
                  title={`展开${PANEL_LABELS[id]}`}
                  {...panelDropProps(id)}
                >
                  <span className="rail-grip" {...panelDragProps(id)}>
                    <GripVertical size={14} strokeWidth={2.5} />
                  </span>
                  <span className="rail-label">{PANEL_LABELS[id]}</span>
                </div>
              )
            }

            return (
              <div key={id} className={cls} {...panelDropProps(id)}>
                {renderPanelBody(id)}
              </div>
            )
          })}
        </div>
      )}

      {isPhone && (
        <nav className="tabbar" role="tablist" aria-label="主导航">
          {PHONE_TABS.map(({ id, label, Icon }) => {
            const hasNewHint = id === 'folder' && showNewOutputHint
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activePanel === id}
                className={`tabbar-item ${activePanel === id ? 'active' : ''}`}
                aria-label={hasNewHint ? `${PANEL_LABELS[id]}（有新成果）` : PANEL_LABELS[id]}
                onClick={() => setActivePanel(id)}
              >
                <span className="tabbar-icon">
                  <Icon size={22} strokeWidth={2.5} />
                  {hasNewHint && <span className="tabbar-dot" />}
                  {id === 'chat' && isExecuting && <span className="tabbar-working" />}
                </span>
                <span className="tabbar-label">{label}</span>
              </button>
            )
          })}
        </nav>
      )}

      {showTemplateLibrary && (
        <TemplateLibrary
          mode="modal"
          onClose={() => setShowTemplateLibrary(false)}
          onUseTemplate={() => {}}
          onToggleMode={() => {}}
          currentSession={currentSession}
        />
      )}

      {showServerSetup && (
        <ServerSetup
          dismissible={serverConfigured}
          onDone={() => { setShowServerSetup(false); void loadSessions() }}
          onClose={() => setShowServerSetup(false)}
        />
      )}

      <ToastContainer />
    </div>
  )
}

export default App
