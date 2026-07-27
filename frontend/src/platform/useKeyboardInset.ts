/**
 * 软键盘避让 —— 手机上键盘弹起会盖住输入框。
 *
 * 写两个 CSS 钩子：
 *   --keyboard-inset  输入区要额外抬起的距离；**系统已压缩 WebView 时为 0**
 *                     （Android adjustResize 就属于这种，重复补会把界面挤成一条）
 *   [data-keyboard]   键盘开没开，用来把底部导航收起来
 *
 * 三端的信号来源见 platform/nativeBridge.ts：iOS/Android 走 Capacitor Keyboard +
 * visualViewport 实测，鸿蒙走 ArkTS keyboardHeightChange，浏览器只用 visualViewport。
 */

import { useEffect } from 'react'
import { bridge } from './nativeBridge'

export function useKeyboardInset(enabled: boolean): void {
  useEffect(() => {
    const root = document.documentElement
    if (!enabled) {
      root.style.setProperty('--keyboard-inset', '0px')
      return
    }

    const off = bridge().onKeyboardResize(({ inset, open }) => {
      root.style.setProperty('--keyboard-inset', `${inset}px`)
      root.dataset.keyboard = open ? 'open' : 'closed'
    })

    return () => {
      off()
      root.style.setProperty('--keyboard-inset', '0px')
      delete root.dataset.keyboard
    }
  }, [enabled])
}
