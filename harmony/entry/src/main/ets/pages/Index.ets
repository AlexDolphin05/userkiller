/**
 * 鸿蒙首页 —— 一整块 ArkWeb Web 组件，加载打进 rawfile 的前端产物。
 *
 * 前端产物由 `npm --prefix frontend run harmony:sync` 拷进
 * entry/src/main/resources/rawfile/，所以离线可用；后端地址由用户在应用内填。
 */

import { webview } from '@kit.ArkWeb'
import { common } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'
import { BusinessError } from '@kit.BasicServicesKit'
import { HarmonyBridge } from '../bridge/HarmonyBridge'

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController()
  private context = getContext(this) as common.UIAbilityContext
  private bridge: HarmonyBridge = new HarmonyBridge(this.controller, this.context)
  @State private loadError: string = ''

  aboutToAppear(): void {
    // 软键盘高度变化 → 转成 vp（与 CSS px 同尺度）发给前端，前端写进 --keyboard-inset
    window.getLastWindow(this.context).then((win: window.Window) => {
      win.on('keyboardHeightChange', (height: number) => {
        this.bridge.emit('keyboardHeight', { height: px2vp(height) })
      })
      // 内容延伸到状态栏/导航条下面，避让交给 CSS 的 env(safe-area-inset-*)
      win.setWindowLayoutFullScreen(true)
    }).catch((err: BusinessError) => {
      console.error(`[Index] 监听键盘失败: ${err.code} ${err.message}`)
    })
  }

  /**
   * 返回键：先问前端要不要消费（关抽屉 / 退回对话），前端没消费才真的退出。
   * ArkUI 的 onBackPress 必须同步返回，所以这里采用「先拦下、再看上一次结果」的策略。
   */
  onBackPress(): boolean {
    HarmonyBridge.backConsumed = false
    this.bridge.emit('backPressed', null)
    // 给前端一帧的时间回话；没消费就交还系统（返回桌面）
    setTimeout(() => {
      if (!HarmonyBridge.backConsumed) {
        this.context.moveAbilityToBackground()
      }
    }, 120)
    return true
  }

  build() {
    Stack() {
      Web({ src: $rawfile('index.html'), controller: this.controller })
        .width('100%')
        .height('100%')
        .backgroundColor($r('app.color.desk_wood'))
        .javaScriptAccess(true)
        // localStorage：前端存 auth_token、布局偏好都要用
        .domStorageAccess(true)
        .fileAccess(true)
        .imageAccess(true)
        .zoomAccess(false)
        .horizontalScrollBarAccess(false)
        .verticalScrollBarAccess(false)
        // 页面从 resource://rawfile 加载，后端可能是 http 局域网地址
        .mixedMode(MixedMode.All)
        .darkMode(WebDarkMode.Off)
        .javaScriptProxy({
          object: this.bridge,
          name: 'harmonyBridge',
          methodList: ['call'],
          controller: this.controller,
        })
        .onErrorReceive((event) => {
          // 只关心主文档失败；子资源失败不打扰用户
          if (event?.request?.isMainFrame()) {
            this.loadError = `页面加载失败：${event.error?.getErrorInfo() ?? '未知错误'}`
          }
        })

      if (this.loadError.length > 0) {
        Column({ space: 12 }) {
          Text('打不开界面')
            .fontSize(20)
            .fontColor('#F5EAD8')
          Text(this.loadError)
            .fontSize(14)
            .fontColor('#C0B6A5')
            .textAlign(TextAlign.Center)
          Text('请确认已执行 npm --prefix frontend run harmony:sync')
            .fontSize(12)
            .fontColor('#A19786')
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .padding(24)
        .backgroundColor('#33200F')
      }
    }
    .width('100%')
    .height('100%')
  }
}
