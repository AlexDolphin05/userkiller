import type { CapacitorConfig } from '@capacitor/cli'

/**
 * iOS / Android 壳配置。
 *
 * 前端产物（frontend/dist）被打进 App 包里本地加载，后端地址由用户在
 * 「服务器地址」页填写（platform/serverConfig.ts），所以这里不配 server.url。
 * 真机热更新调试用：npm run cap:live:ios / npm run cap:live:android
 */
const config: CapacitorConfig = {
  appId: 'com.aioffice.automation',
  appName: '办公小助手',
  webDir: 'dist',

  // WebView 里的静态资源用 https 方案加载，避免混合内容与 localStorage 隔离问题
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },

  ios: {
    // 内容延伸到安全区，由 CSS 的 env(safe-area-inset-*) 负责避让刘海
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: false,
  },

  android: {
    // 局域网后端常是 http://192.168.x.x:5001，Android 9+ 默认禁明文，
    // 这里放开、并由 network_security_config.xml 限制只允许私网地址
    allowMixedContent: true,
  },

  plugins: {
    SplashScreen: {
      launchAutoHide: false, // 由 main.tsx 在首屏就绪后 hide()，避免白屏闪一下
      backgroundColor: '#33200f',
      androidScaleType: 'CENTER_CROP',
    },
    Keyboard: {
      // 压缩 WebView 而不是整页上推：配合 --keyboard-inset 让输入框贴着键盘
      resize: 'none',
      resizeOnFullScreen: true,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#33200f',
      overlaysWebView: false,
    },
  },
}

export default config
