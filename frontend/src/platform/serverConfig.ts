/**
 * 后端地址解析 —— 多端适配里最关键的一环。
 *
 * 桌面/浏览器端后端就在本机（Vite 代理或 Electron 拉起的进程），用相对路径即可；
 * 手机和鸿蒙设备上没有本机 Node 进程，必须指向一台可达的后端主机，
 * 所以原生壳首次启动要先填服务器地址，之后存在系统偏好里。
 */

import { bridge } from './nativeBridge'
import { isElectron, isNative } from './env'

const STORAGE_KEY = 'server_base_url'

/** 打包时可注入默认地址：VITE_API_BASE_URL=https://office.example.com */
const BUILD_TIME_DEFAULT = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || ''

/** Electron 生产模式加载的是 file:// 页面，相对路径解析不出后端，必须写绝对地址 */
const ELECTRON_DEFAULT = 'http://127.0.0.1:5001'

type Listener = (apiBase: string) => void

let serverOrigin = ''       // 形如 http://192.168.1.20:5001（web 端为空，表示同源）
let initialized = false
const listeners = new Set<Listener>()

/** 把用户输入整理成 origin：补协议、去尾斜杠、去掉误填的 /api */
export function normalizeServerInput(input: string): string {
  let value = (input || '').trim()
  if (!value) return ''
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`
  value = value.replace(/\/+$/, '')
  value = value.replace(/\/api(\/v1)?$/i, '')
  return value
}

function computeApiBase(): string {
  if (serverOrigin) return `${serverOrigin}/api`
  return '/api'
}

/** 当前请求前缀：同源时是 '/api'，否则是 'http://host:port/api'。每次请求都读，改地址无需重启。 */
export function getApiBase(): string {
  return computeApiBase()
}

/** 当前后端 origin（同源部署时为空串） */
export function getServerOrigin(): string {
  return serverOrigin
}

/** 原生壳还没配置过后端地址 —— 需要先展示设置页 */
export function needsServerSetup(): boolean {
  return isNative && !serverOrigin
}

/** 把 /api/... 或 output/x.docx 这类相对路径拼成完整 URL（下载、SSE 用） */
export function apiUrl(pathname: string): string {
  const suffix = pathname.startsWith('/') ? pathname : `/${pathname}`
  const base = getApiBase()
  if (base.startsWith('http')) return `${base}${suffix}`
  // 同源：EventSource / fetch 都接受相对地址，但拼成绝对地址更利于调试
  if (typeof window !== 'undefined') return `${window.location.origin}${base}${suffix}`
  return `${base}${suffix}`
}

export async function initServerConfig(): Promise<void> {
  if (initialized) return
  initialized = true

  if (isElectron) {
    const stored = await bridge().getItem(STORAGE_KEY)
    serverOrigin = normalizeServerInput(stored || BUILD_TIME_DEFAULT || ELECTRON_DEFAULT)
    return
  }

  if (isNative) {
    const stored = await bridge().getItem(STORAGE_KEY)
    serverOrigin = normalizeServerInput(stored || BUILD_TIME_DEFAULT)
    return
  }

  // 浏览器：默认同源（Vite dev 走 /api 代理）；显式配置了就用配置
  serverOrigin = normalizeServerInput(BUILD_TIME_DEFAULT)
}

/** 探活：地址是否指向一个可用后端 */
export async function probeServer(origin: string): Promise<{ ok: boolean; error?: string }> {
  const normalized = normalizeServerInput(origin)
  const target = normalized ? `${normalized}/api/health` : '/api/health'
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const response = await fetch(target, { signal: controller.signal })
    clearTimeout(timer)
    if (!response.ok) return { ok: false, error: `服务器返回 ${response.status}` }
    const data = await response.json().catch(() => null)
    if (data && data.success === false) return { ok: false, error: '后端未就绪' }
    return { ok: true }
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError'
      ? '连接超时，请检查地址和网络'
      : '连不上这个地址，请确认后端已启动且在同一网络'
    return { ok: false, error: message }
  }
}

/** 保存后端地址（先探活，通了才落盘） */
export async function setServerOrigin(input: string): Promise<{ ok: boolean; error?: string }> {
  const normalized = normalizeServerInput(input)
  if (!normalized) return { ok: false, error: '请输入服务器地址' }

  const probe = await probeServer(normalized)
  if (!probe.ok) return probe

  serverOrigin = normalized
  await bridge().setItem(STORAGE_KEY, normalized)
  listeners.forEach((fn) => fn(computeApiBase()))
  return { ok: true }
}

export async function clearServerOrigin(): Promise<void> {
  serverOrigin = ''
  await bridge().removeItem(STORAGE_KEY)
  listeners.forEach((fn) => fn(computeApiBase()))
}

export function onApiBaseChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
