/**
 * 鸿蒙原生桥 —— 与 frontend/src/platform/nativeBridge.ts 的契约一一对应。
 *
 * 协议（只有一个入口方法，便于 javaScriptProxy 注册）：
 *   web  → 原生：harmonyBridge.call('{"id":"h1","method":"getItem","args":{...}}')
 *   原生 → web ：window.__harmonyResolve(id, ok, JSON.stringify(result))
 *   原生事件   ：window.__harmonyEvent(name, JSON.stringify(payload))
 *
 * 新增能力时：这里加一个 case，前端 nativeBridge.ts 加一个方法，其它端不用动。
 */

import { webview } from '@kit.ArkWeb'
import { preferences } from '@kit.ArkData'
import { fileIo as fs, fileUri, picker } from '@kit.CoreFileKit'
import { util } from '@kit.ArkTS'
import { common, Want, wantConstant } from '@kit.AbilityKit'
import { BusinessError } from '@kit.BasicServicesKit'

const PREF_STORE = 'office_assistant_prefs'
const TAG = '[HarmonyBridge]'

interface CallEnvelope {
  id: string
  method: string
  args: Record<string, string>
}

export class HarmonyBridge {
  private controller: webview.WebviewController
  private context: common.UIAbilityContext
  private store: preferences.Preferences | null = null

  constructor(controller: webview.WebviewController, context: common.UIAbilityContext) {
    this.controller = controller
    this.context = context
  }

  /* ────────────── javaScriptProxy 暴露的唯一方法 ────────────── */

  call(payload: string): void {
    let envelope: CallEnvelope
    try {
      envelope = JSON.parse(payload) as CallEnvelope
    } catch (err) {
      console.error(`${TAG} 无法解析调用: ${payload}`)
      return
    }
    // 真正的实现都是异步的，这里 fire-and-forget，结果通过 resolve/reject 回传
    this.dispatch(envelope)
  }

  private async dispatch(envelope: CallEnvelope): Promise<void> {
    const args: Record<string, string> = envelope.args ?? {}
    try {
      switch (envelope.method) {
        case 'getItem':
          this.resolve(envelope.id, await this.getItem(args.key))
          break
        case 'setItem':
          await this.setItem(args.key, args.value)
          this.resolve(envelope.id, null)
          break
        case 'removeItem':
          await this.removeItem(args.key)
          this.resolve(envelope.id, null)
          break
        case 'deliverFile':
          this.resolve(envelope.id, await this.deliverFile(args))
          break
        case 'ready':
          this.resolve(envelope.id, null)
          break
        case 'backPressedResult':
          // 前端已处理返回键时告知原生（Index.ets 读这个标记决定要不要退出）
          HarmonyBridge.backConsumed = args.consumed === 'true'
          this.resolve(envelope.id, null)
          break
        default:
          this.reject(envelope.id, `未实现的方法：${envelope.method}`)
      }
    } catch (err) {
      const error = err as BusinessError
      console.error(`${TAG} ${envelope.method} 失败: ${error.code} ${error.message}`)
      this.reject(envelope.id, error.message ?? '原生调用失败')
    }
  }

  /** 前端上一次是否消费掉了返回键，由 Index.ets 的 onBackPress 读取 */
  static backConsumed: boolean = false

  /* ────────────── 键值存储：系统偏好 ────────────── */

  private async getStore(): Promise<preferences.Preferences> {
    if (this.store === null) {
      this.store = await preferences.getPreferences(this.context, PREF_STORE)
    }
    return this.store
  }

  private async getItem(key: string): Promise<string | null> {
    const store = await this.getStore()
    const value = await store.get(key, '')
    const text = `${value}`
    return text.length > 0 ? text : null
  }

  private async setItem(key: string, value: string): Promise<void> {
    const store = await this.getStore()
    await store.put(key, value)
    await store.flush()
  }

  private async removeItem(key: string): Promise<void> {
    const store = await this.getStore()
    await store.delete(key)
    await store.flush()
  }

  /* ────────────── 文件落地：打开 / 另存 ────────────── */

  private async deliverFile(args: Record<string, string>): Promise<Record<string, string>> {
    const name = this.safeName(args.name)
    const bytes = new util.Base64Helper().decodeSync(args.base64)

    if (args.action === 'save') {
      // 「保存」交给系统文件选择器，用户自己挑目录（无需存储权限）
      const savePicker = new picker.DocumentViewPicker(this.context)
      const options = new picker.DocumentSaveOptions()
      options.newFileNames = [name]
      const targets = await savePicker.save(options)
      if (targets.length === 0) {
        return { uri: '' } // 用户取消
      }
      const target = fs.openSync(targets[0], fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC)
      try {
        fs.writeSync(target.fd, bytes.buffer as ArrayBuffer)
      } finally {
        fs.closeSync(target)
      }
      return { uri: targets[0] }
    }

    // 「打开」先写进应用沙箱，再用 viewData 让系统挑应用（WPS / 文档查看器等）
    const dir = `${this.context.cacheDir}/outbox`
    if (!fs.accessSync(dir)) {
      fs.mkdirSync(dir, true)
    }
    const path = `${dir}/${name}`
    const file = fs.openSync(path, fs.OpenMode.READ_WRITE | fs.OpenMode.CREATE | fs.OpenMode.TRUNC)
    try {
      fs.writeSync(file.fd, bytes.buffer as ArrayBuffer)
    } finally {
      fs.closeSync(file)
    }

    const uri = fileUri.getUriFromPath(path)
    const want: Want = {
      action: 'ohos.want.action.viewData',
      uri: uri,
      type: args.mimeType,
      // 把读权限一起授给目标应用，否则对方打不开沙箱里的文件
      flags: wantConstant.Flags.FLAG_AUTH_READ_URI_PERMISSION,
    }
    await this.context.startAbility(want)
    return { uri: uri }
  }

  /** 去掉路径分隔符等危险字符，避免写出沙箱 */
  private safeName(raw: string): string {
    const name = (raw ?? '').replace(/[\/\\:*?"<>|]/g, '_').trim()
    return name.length > 0 ? name : `output_${Date.now()}`
  }

  /* ────────────── 回传给 web ────────────── */

  private resolve(id: string, result: Object | null): void {
    const payload = JSON.stringify(result === null ? '' : result)
    this.runJs(`window.__harmonyResolve && window.__harmonyResolve(${JSON.stringify(id)}, true, ${JSON.stringify(payload)})`)
  }

  private reject(id: string, message: string): void {
    this.runJs(`window.__harmonyResolve && window.__harmonyResolve(${JSON.stringify(id)}, false, ${JSON.stringify(JSON.stringify(message))})`)
  }

  /** 原生主动通知 web（返回键、键盘高度） */
  emit(name: string, payload: Object | null): void {
    const body = JSON.stringify(payload === null ? '' : payload)
    this.runJs(`window.__harmonyEvent && window.__harmonyEvent(${JSON.stringify(name)}, ${JSON.stringify(body)})`)
  }

  private runJs(script: string): void {
    try {
      this.controller.runJavaScript(script)
    } catch (err) {
      const error = err as BusinessError
      console.error(`${TAG} runJavaScript 失败: ${error.code} ${error.message}`)
    }
  }
}
