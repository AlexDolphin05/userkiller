/**
 * 断点 —— 三档形态，是「多端适配」在布局上的唯一开关。
 *   phone   单栏 + 底部导航（手机竖屏、小窗）
 *   tablet  双栏：对话 + 一个侧栏（平板、折叠屏展开、小窗口桌面）
 *   desktop 原三栏木桌布局（可拖拽换位、可折叠为侧条）
 * 判断只看视口尺寸，不看 UA：桌面缩窗口也应该得到手机布局。
 */

import { useEffect, useState } from 'react'

export type Breakpoint = 'phone' | 'tablet' | 'desktop'

export const PHONE_MAX = 767
export const DESKTOP_MIN = 1180

function measure(): Breakpoint {
  if (typeof window === 'undefined') return 'desktop'
  const width = window.innerWidth
  const height = window.innerHeight
  if (width >= DESKTOP_MIN) return 'desktop'
  // 横屏手机：宽度够但高度很矮，三栏塞不下，仍按手机处理
  if (width > PHONE_MAX && height >= 520) return 'tablet'
  return 'phone'
}

export function useBreakpoint(): Breakpoint {
  const [breakpoint, setBreakpoint] = useState<Breakpoint>(measure)

  useEffect(() => {
    let frame = 0
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setBreakpoint(measure()))
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])

  return breakpoint
}
