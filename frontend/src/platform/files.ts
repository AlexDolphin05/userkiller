/**
 * 文件的「打开 / 保存」在各端语义完全不同，统一收在这里：
 *   electron 前后端同机 → 让后端用系统默认程序打开（原有行为）
 *   browser  取回字节 → 能预览的新标签打开，其余走浏览器下载
 *   native   取回字节 → 写入应用沙箱 → 交给系统分享/打开面板（Word、Excel、文件App）
 *
 * 注意：远程后端时绝不能再调后端的 /open 接口 —— 那会在服务器那台机器上弹窗，
 * 手机端什么也看不到。
 */

import { apiClient } from '../utils/apiClient'
import { isElectron } from './env'
import { blobToBase64, bridge, mimeForFilename, type DeliverAction } from './nativeBridge'

/** `output/报表.xlsx` → 逐段编码，避免中文/空格文件名拼出非法 URL */
function encodeRelPath(relPath: string): string {
  return relPath.split('/').map(encodeURIComponent).join('/')
}

export function fileNameOf(relPath: string): string {
  return relPath.split('/').pop() || relPath
}

export async function fetchSessionFile(sessionId: string, relPath: string): Promise<Blob> {
  return apiClient.getBlob(`/sessions/${sessionId}/files/${encodeRelPath(relPath)}`)
}

async function deliver(sessionId: string, relPath: string, action: DeliverAction): Promise<void> {
  const name = fileNameOf(relPath)
  const mimeType = mimeForFilename(name)

  if (isElectron && action === 'open') {
    // 同机：交给后端 shell.openPath，能直接调起 Word / Excel
    const result = await apiClient.post<{ success: boolean; file_path?: string }>(
      `/sessions/${sessionId}/open/${encodeRelPath(relPath)}`
    )
    if (result?.success && result.file_path) {
      await bridge().deliverFile({ name, base64: '', mimeType, action, localPath: result.file_path })
      return
    }
  }

  const blob = await fetchSessionFile(sessionId, relPath)
  const base64 = await blobToBase64(blob)
  await bridge().deliverFile({ name, base64, mimeType, action })
}

/** 打开文件：原生端弹系统面板（可选 Word/Excel/预览），浏览器端预览或下载 */
export async function openSessionFile(sessionId: string, relPath: string): Promise<void> {
  await deliver(sessionId, relPath, 'open')
}

/** 保存/下载文件到用户可见的位置 */
export async function saveSessionFile(sessionId: string, relPath: string): Promise<void> {
  await deliver(sessionId, relPath, 'save')
}
