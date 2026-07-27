import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  /**
   * 相对路径是多端加载的前提：
   *   鸿蒙     以 resource://rawfile/index.html 打开
   *   Electron 生产模式以 file:// 打开
   * 这两种情况下 `/assets/...` 绝对路径都取不到文件；改成 './assets/...' 后，
   * 浏览器与 Capacitor（https://localhost 根目录）同样正常。
   */
  base: './',
  server: {
    port: 3000,
    // 手机连同一 Wi-Fi 即可访问开发机的 Vite，方便真机调试
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true
      }
    }
  },
  preview: {
    port: 3000,
    host: true
  }
})
