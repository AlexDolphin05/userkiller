/**
 * 运行环境探测 —— 同一份前端代码要跑在五种壳里：
 *   web      浏览器（Vite dev / 静态托管）
 *   electron 桌面壳（本机后端）
 *   ios      Capacitor + WKWebView
 *   android  Capacitor + Android WebView
 *   harmony  鸿蒙 ArkTS 壳（ArkWeb Web 组件 + javaScriptProxy）
 * 上层只依赖这里导出的语义标记，不要在组件里再判断 UA。
 */

export type PlatformKind = 'web' | 'electron' | 'ios' | 'android' | 'harmony'

export interface HarmonyBridgeRaw {
  /** ArkTS 侧注册的入口：接收 JSON 字符串，结果通过 window.__harmonyResolve 回传 */
  call(payload: string): void
}

declare global {
  interface Window {
    electronAPI?: {
      getAppPath(): Promise<string>
      openFile(filePath: string): Promise<{ success: boolean; error?: string }>
      minimizeWindow(): Promise<void>
      maximizeWindow(): Promise<void>
      closeWindow(): Promise<void>
    }
    Capacitor?: {
      getPlatform(): string
      isNativePlatform?: boolean
    }
    /** 鸿蒙壳注入 */
    harmonyBridge?: HarmonyBridgeRaw
    __harmonyResolve?: (id: string, ok: boolean, payload?: string) => void
    __harmonyEvent?: (name: string, payload?: string) => void
  }
}

function harmonyByUserAgent(): boolean {
  const ua = navigator.userAgent || ''
  return /OpenHarmony|HarmonyOS|ArkWeb/i.test(ua)
}

export function detectPlatform(): PlatformKind {
  if (typeof window === 'undefined') return 'web'

  // 鸿蒙优先：壳注入的对象最可靠，UA 兜底（部分 ArkWeb 版本 UA 被改写）
  if (window.harmonyBridge || harmonyByUserAgent()) return 'harmony'

  const capPlatform = window.Capacitor?.getPlatform?.()
  if (capPlatform === 'ios') return 'ios'
  if (capPlatform === 'android') return 'android'

  if (window.electronAPI) return 'electron'
  return 'web'
}

export const platform: PlatformKind = detectPlatform()

/** 运行在移动端原生壳里（iOS / Android / 鸿蒙）——需要走桥接而非浏览器 API */
export const isNative = platform === 'ios' || platform === 'android' || platform === 'harmony'
export const isCapacitor = platform === 'ios' || platform === 'android'
export const isHarmony = platform === 'harmony'
export const isElectron = platform === 'electron'
export const isIOS = platform === 'ios'
export const isAndroid = platform === 'android'

/** 有物理返回键的平台（Android / 鸿蒙）——返回键要关抽屉而不是退出应用 */
export const hasHardwareBack = platform === 'android' || platform === 'harmony'

/** 触摸为主的设备：没有 hover 能力。用于关掉悬停才出现的操作、放大点击区域。 */
export function isTouchPrimary(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches
}

/** 把平台写到 <html data-platform> 上，CSS 里可按平台微调（刘海、返回键、滚动条）。 */
export function markPlatformOnDocument(): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.platform = platform
  root.dataset.shell = isNative ? 'native' : isElectron ? 'electron' : 'browser'
  if (isTouchPrimary()) root.dataset.pointer = 'coarse'
}
