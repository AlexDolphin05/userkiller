/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 打包时注入的后端地址，例如 https://office.example.com（原生端作为默认值） */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
