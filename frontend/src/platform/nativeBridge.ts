/**
 * 原生桥接层 —— 一份契约，四种实现（web / electron / capacitor / harmony）。
 *
 * 组件只调用 `bridge()` 拿到的这套接口；哪个平台该用什么原生能力在这里收敛。
 * 新增平台时只要补一个实现，UI 代码不用改。
 *
 * 鸿蒙侧协议（ArkTS 注册的 javaScriptProxy 名为 harmonyBridge）：
 *   web → 原生：harmonyBridge.call(JSON.stringify({ id, method, args }))
 *   原生 → web：window.__harmonyResolve(id, ok, JSON.stringify(result))
 *   原生事件：window.__harmonyEvent(name, JSON.stringify(payload))
 */

import { isCapacitor, isElectron, isHarmony, platform, type PlatformKind } from './env'

export type DeliverAction = 'open' | 'save'

export interface DeliverFileInput {
  /** 文件名，含扩展名 —— 系统据此选择打开方式 */
  name: string
  /** 文件内容（base64，不带 data: 前缀） */
  base64: string
  mimeType: string
  action: DeliverAction
  /** 仅 electron：后端返回的本机绝对路径，可直接交给系统打开 */
  localPath?: string
}

/**
 * 软键盘状态。
 * inset：输入区需要额外抬起的像素 —— **只有当 WebView 自己没被系统压缩时才 > 0**。
 *        Android 的 adjustResize 已经把视口压小了，这时再加 padding 会把界面挤成一条。
 * open ：键盘是否弹出（与 inset 无关，用来收起底部导航）。
 */
export interface KeyboardState {
  inset: number
  open: boolean
}

export interface PlatformBridge {
  kind: PlatformKind
  /** 键值存储：原生用系统偏好，浏览器用 localStorage */
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  /** 把文件交给系统：打开预览 / 保存到本地。返回落地位置（浏览器端为空串） */
  deliverFile(input: DeliverFileInput): Promise<{ uri: string }>
  /** 物理返回键。handler 返回 true 表示已消费，不再退出应用 */
  onBackPressed(handler: () => boolean): () => void
  /** 软键盘状态变化 */
  onKeyboardResize(handler: (state: KeyboardState) => void): () => void
  /** 壳启动收尾：隐藏启动图、设置状态栏配色 */
  ready(): Promise<void>
}

/* ────────────────────────── 公共工具 ────────────────────────── */

const MIME_BY_EXT: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  zip: 'application/zip',
}

export function mimeForFilename(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/**
 * 通用软键盘测量：visualViewport 相对布局视口的收缩量就是需要补的距离。
 *
 * 这个量天然把两种系统行为都算对了：
 *   Android（adjustResize）WebView 已被压小 → innerHeight 也变小 → 收缩量≈0 → 不重复补
 *   iOS（resize: 'none'）  WebView 不变     → 只有 visualViewport 变小 → 收缩量=键盘高度
 */
function measureViewportInset(): number {
  const vv = window.visualViewport
  if (!vv) return 0
  const inset = window.innerHeight - vv.height - vv.offsetTop
  // 小于 80px 的抖动（工具条、地址栏）不当作键盘
  return inset > 80 ? Math.round(inset) : 0
}

function visualViewportKeyboard(handler: (state: KeyboardState) => void): () => void {
  const vv = window.visualViewport
  if (!vv) return () => {}
  const onResize = () => {
    const inset = measureViewportInset()
    handler({ inset, open: inset > 0 })
  }
  vv.addEventListener('resize', onResize)
  vv.addEventListener('scroll', onResize)
  onResize()
  return () => {
    vv.removeEventListener('resize', onResize)
    vv.removeEventListener('scroll', onResize)
  }
}

/* ────────────────────────── web / electron ────────────────────────── */

function localStorageBridge(kind: PlatformKind): PlatformBridge {
  return {
    kind,
    async getItem(key) {
      try { return localStorage.getItem(key) } catch { return null }
    },
    async setItem(key, value) {
      try { localStorage.setItem(key, value) } catch { /* 隐私模式下忽略 */ }
    },
    async removeItem(key) {
      try { localStorage.removeItem(key) } catch { /* 同上 */ }
    },
    async deliverFile(input) {
      // Electron：后端和前端同机，直接让系统按默认程序打开
      if (kind === 'electron' && input.action === 'open' && input.localPath && window.electronAPI?.openFile) {
        await window.electronAPI.openFile(input.localPath)
        return { uri: input.localPath }
      }
      const bytes = Uint8Array.from(atob(input.base64), (c) => c.charCodeAt(0))
      const blob = new Blob([bytes], { type: input.mimeType })
      const url = URL.createObjectURL(blob)
      if (input.action === 'open') {
        // 浏览器能内联预览的（pdf/图片/文本）新开标签，其余退化为下载
        const inlineable = /^(application\/pdf|image\/|text\/)/.test(input.mimeType)
        if (inlineable) {
          window.open(url, '_blank', 'noopener')
          setTimeout(() => URL.revokeObjectURL(url), 60_000)
          return { uri: '' }
        }
      }
      const link = document.createElement('a')
      link.href = url
      link.download = input.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      return { uri: '' }
    },
    onBackPressed() { return () => {} },
    onKeyboardResize(handler) { return visualViewportKeyboard(handler) },
    async ready() { /* 无需处理 */ },
  }
}

/* ────────────────────────── Capacitor（iOS / Android） ────────────────────────── */

function capacitorBridge(kind: PlatformKind): PlatformBridge {
  return {
    kind,
    async getItem(key) {
      const { Preferences } = await import('@capacitor/preferences')
      const { value } = await Preferences.get({ key })
      return value ?? null
    },
    async setItem(key, value) {
      const { Preferences } = await import('@capacitor/preferences')
      await Preferences.set({ key, value })
    },
    async removeItem(key) {
      const { Preferences } = await import('@capacitor/preferences')
      await Preferences.remove({ key })
    },
    async deliverFile(input) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem')
      const { Share } = await import('@capacitor/share')
      // 写进应用缓存目录：不需要任何存储权限，随后交给系统分享面板，
      // 用户可选择「用 Excel 打开」「存储到文件」等，iOS / Android 行为一致。
      const safeName = input.name.replace(/[/\\:*?"<>|]/g, '_')
      const { uri } = await Filesystem.writeFile({
        path: `outbox/${safeName}`,
        data: input.base64,
        directory: Directory.Cache,
        recursive: true,
      })
      await Share.share({
        title: safeName,
        url: uri,
        dialogTitle: input.action === 'open' ? `打开 ${safeName}` : `保存 ${safeName}`,
      })
      return { uri }
    },
    onBackPressed(handler) {
      let remove: (() => void) | null = null
      let disposed = false
      void (async () => {
        const { App } = await import('@capacitor/app')
        const sub = await App.addListener('backButton', () => {
          const consumed = handler()
          if (!consumed) void App.minimizeApp()
        })
        if (disposed) { void sub.remove(); return }
        remove = () => { void sub.remove() }
      })()
      return () => { disposed = true; remove?.() }
    },
    onKeyboardResize(handler) {
      // 插件事件只用来判断「键盘开没开」（收底部导航要用）；
      // 需要补多少像素一律由 visualViewport 现测 —— 插件给的是键盘物理高度，
      // 在 Android 已经压缩视口的情况下照它补会把界面挤扁。
      const offViewport = visualViewportKeyboard(handler)
      let removeShow: (() => void) | null = null
      let removeHide: (() => void) | null = null
      let disposed = false
      void (async () => {
        const { Keyboard } = await import('@capacitor/keyboard')
        const show = await Keyboard.addListener('keyboardDidShow', () => handler({ inset: measureViewportInset(), open: true }))
        const hide = await Keyboard.addListener('keyboardDidHide', () => handler({ inset: 0, open: false }))
        if (disposed) { void show.remove(); void hide.remove(); return }
        removeShow = () => { void show.remove() }
        removeHide = () => { void hide.remove() }
      })()
      return () => { disposed = true; offViewport(); removeShow?.(); removeHide?.() }
    },
    async ready() {
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar')
        await StatusBar.setStyle({ style: Style.Light })
        if (kind === 'android') await StatusBar.setBackgroundColor({ color: '#33200f' })
      } catch { /* 部分设备无状态栏能力 */ }
      try {
        const { SplashScreen } = await import('@capacitor/splash-screen')
        await SplashScreen.hide()
      } catch { /* 忽略 */ }
    },
  }
}

/* ────────────────────────── 鸿蒙（ArkTS + ArkWeb） ────────────────────────── */

interface PendingCall {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
}

function harmonyBridgeImpl(): PlatformBridge {
  const pending = new Map<string, PendingCall>()
  const eventHandlers = new Map<string, Set<(payload: unknown) => void>>()
  let seq = 0

  window.__harmonyResolve = (id, ok, payload) => {
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    let parsed: unknown
    try { parsed = payload ? JSON.parse(payload) : undefined } catch { parsed = payload }
    if (ok) entry.resolve(parsed)
    else entry.reject(new Error(typeof parsed === 'string' ? parsed : '鸿蒙原生调用失败'))
  }

  window.__harmonyEvent = (name, payload) => {
    const handlers = eventHandlers.get(name)
    if (!handlers) return
    let parsed: unknown
    try { parsed = payload ? JSON.parse(payload) : undefined } catch { parsed = payload }
    handlers.forEach((fn) => fn(parsed))
  }

  function call<T>(method: string, args?: Record<string, unknown>): Promise<T> {
    const raw = window.harmonyBridge
    if (!raw) return Promise.reject(new Error('鸿蒙桥未注入'))
    const id = `h${++seq}`
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      try {
        raw.call(JSON.stringify({ id, method, args: args || {} }))
      } catch (err) {
        pending.delete(id)
        reject(err instanceof Error ? err : new Error(String(err)))
      }
      // 原生无响应时不要永久挂住 UI
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error(`鸿蒙调用超时：${method}`))
      }, 20_000)
    })
  }

  function on(name: string, handler: (payload: unknown) => void): () => void {
    const set = eventHandlers.get(name) || new Set()
    set.add(handler)
    eventHandlers.set(name, set)
    return () => { set.delete(handler) }
  }

  return {
    kind: 'harmony',
    async getItem(key) {
      const value = await call<string | null>('getItem', { key })
      return value ?? null
    },
    async setItem(key, value) { await call<void>('setItem', { key, value }) },
    async removeItem(key) { await call<void>('removeItem', { key }) },
    async deliverFile(input) {
      return call<{ uri: string }>('deliverFile', {
        name: input.name,
        base64: input.base64,
        mimeType: input.mimeType,
        action: input.action,
      })
    },
    onBackPressed(handler) {
      // ArkTS 侧 onBackPress 会先问 web：window.__harmonyEvent('backPressed')
      return on('backPressed', () => {
        const consumed = handler()
        // 传字符串而不是布尔：ArkTS 侧参数统一按 Record<string, string> 解析
        void call<void>('backPressedResult', { consumed: consumed ? 'true' : 'false' }).catch(() => {})
      })
    },
    onKeyboardResize(handler) {
      const offNative = on('keyboardHeight', (payload) => {
        const raw = typeof payload === 'number' ? payload : Number((payload as { height?: number })?.height ?? 0)
        const nativeHeight = Number.isFinite(raw) ? Math.round(raw) : 0
        // ArkWeb 若自己压缩了视口，measureViewportInset() 会是 0，就别再补；
        // 若没压缩（视口没变），才用原生给的键盘高度兜底。
        const measured = measureViewportInset()
        handler({ inset: measured > 0 ? measured : nativeHeight, open: nativeHeight > 0 })
      })
      const offViewport = visualViewportKeyboard(handler)
      return () => { offNative(); offViewport() }
    },
    async ready() { await call<void>('ready').catch(() => {}) },
  }
}

/* ────────────────────────── 出口 ────────────────────────── */

let instance: PlatformBridge | null = null

export function bridge(): PlatformBridge {
  if (instance) return instance
  if (isHarmony) instance = harmonyBridgeImpl()
  else if (isCapacitor) instance = capacitorBridge(platform)
  else instance = localStorageBridge(isElectron ? 'electron' : 'web')
  return instance
}
