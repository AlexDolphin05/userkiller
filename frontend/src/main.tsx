import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { bridge, initServerConfig, markPlatformOnDocument } from './platform'
import './index.css'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Failed to find the root element')

/**
 * 启动顺序对多端很重要：先把平台标记写到 <html>（CSS 要用），再解析后端地址
 * （手机/鸿蒙端存在系统偏好里，是异步的），最后渲染 —— 避免首屏用错的 baseURL 发请求。
 */
async function bootstrap() {
  markPlatformOnDocument()
  try {
    await initServerConfig()
  } catch (error) {
    console.error('读取服务器配置失败:', error)
  }

  ReactDOM.createRoot(rootElement!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )

  // 隐藏原生启动图、设置状态栏（浏览器端为空操作）
  void bridge().ready().catch(() => {})
}

void bootstrap()
