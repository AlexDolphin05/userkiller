import { useState } from 'react'
import { Server, Loader2, Check, X } from 'lucide-react'
import { clearServerOrigin, getServerOrigin, setServerOrigin } from '../platform'
import './ServerSetup.css'

interface ServerSetupProps {
  /** 首次启动（还没配过地址）时不允许关闭 */
  dismissible: boolean
  onDone: () => void
  onClose?: () => void
}

/**
 * 手机端和鸿蒙端没有本机后端进程，必须先指到一台跑着 backend 的机器。
 * 首次启动强制出现；之后可从顶栏再次进入修改。
 */
function ServerSetup({ dismissible, onDone, onClose }: ServerSetupProps) {
  const [value, setValue] = useState(getServerOrigin())
  const [state, setState] = useState<'idle' | 'checking' | 'error'>('idle')
  const [error, setError] = useState('')

  const connect = async () => {
    setState('checking')
    setError('')
    const result = await setServerOrigin(value)
    if (result.ok) {
      setState('idle')
      onDone()
      return
    }
    setState('error')
    setError(result.error || '连接失败')
  }

  const forget = async () => {
    await clearServerOrigin()
    setValue('')
    setState('idle')
    setError('')
  }

  return (
    <div className="server-setup">
      <div className="server-card">
        {dismissible && (
          <button className="server-close" onClick={onClose} aria-label="关闭">
            <X size={18} strokeWidth={2.5} />
          </button>
        )}

        <div className="server-mark"><Server size={26} strokeWidth={2.5} /></div>
        <h1 className="server-title">连接你的办公助手</h1>
        <p className="server-sub">
          手机上只负责界面，实际干活的后端跑在电脑或服务器上。<br />
          填上那台机器的地址即可。
        </p>

        <label className="server-label" htmlFor="server-input">服务器地址</label>
        <input
          id="server-input"
          className="server-input"
          value={value}
          onChange={(e) => { setValue(e.target.value); setState('idle') }}
          onKeyDown={(e) => { if (e.key === 'Enter') void connect() }}
          placeholder="192.168.1.8:5001"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
        />

        {state === 'error' && <div className="server-error">{error}</div>}

        <button
          className="btn btn-primary server-connect"
          onClick={() => void connect()}
          disabled={state === 'checking' || !value.trim()}
        >
          {state === 'checking'
            ? <><Loader2 size={16} strokeWidth={2.5} className="server-spin" />正在连接…</>
            : <><Check size={16} strokeWidth={2.5} />连接</>}
        </button>

        {getServerOrigin() && (
          <button className="server-forget" onClick={() => void forget()}>清除已保存的地址</button>
        )}

        <div className="server-tips">
          <div className="server-tips-title">怎么找这个地址？</div>
          <ol>
            <li>在电脑上启动后端：<code>npm --prefix backend run dev</code></li>
            <li>查看电脑的局域网 IP（macOS：系统设置 → 网络；Windows：<code>ipconfig</code>）</li>
            <li>手机和电脑连同一个 Wi-Fi，填 <code>那个IP:5001</code></li>
          </ol>
          <p className="server-tips-note">部署到公网时请使用 https 域名，并开启后端鉴权（AUTH_ENABLED=1）。</p>
        </div>
      </div>
    </div>
  )
}

export default ServerSetup
