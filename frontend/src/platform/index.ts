/** 平台层统一出口 —— 组件从这里 import，不要直接引子模块。 */

export {
  detectPlatform,
  platform,
  isNative,
  isCapacitor,
  isHarmony,
  isElectron,
  isIOS,
  isAndroid,
  hasHardwareBack,
  isTouchPrimary,
  markPlatformOnDocument,
  type PlatformKind,
} from './env'

export {
  bridge,
  blobToBase64,
  mimeForFilename,
  type PlatformBridge,
  type DeliverAction,
  type KeyboardState,
} from './nativeBridge'

export {
  initServerConfig,
  getApiBase,
  getServerOrigin,
  needsServerSetup,
  normalizeServerInput,
  probeServer,
  setServerOrigin,
  clearServerOrigin,
  onApiBaseChange,
  apiUrl,
} from './serverConfig'

export { useBreakpoint, PHONE_MAX, DESKTOP_MIN, type Breakpoint } from './useBreakpoint'
export { useKeyboardInset } from './useKeyboardInset'
export { openSessionFile, saveSessionFile, fetchSessionFile, fileNameOf } from './files'
