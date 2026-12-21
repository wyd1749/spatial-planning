"use client"

import { useEffect, useState } from "react"
import { Download, X } from "lucide-react"

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const KEY = "sp_install_dismissed"
const read = () => { try { return localStorage.getItem(KEY) === "1" } catch { return false } }
const remember = () => { try { localStorage.setItem(KEY, "1") } catch {} }

/** Registers the service worker (production only) and offers an "Install app" button where the browser allows it. */
export default function PwaRegister() {
  const [evt, setEvt] = useState<InstallEvent | null>(null)
  const [ios, setIos] = useState(false)
  const [hidden, setHidden] = useState(true)

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {})
    }
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true
    if (standalone || read()) return
    setHidden(false)
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent) }
    const onInstalled = () => { setEvt(null); setIos(false); setHidden(true) }
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    // iPhone / iPad Safari has no install prompt: show the manual steps instead.
    const ua = navigator.userAgent
    setIos(/iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua))
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled) }
  }, [])

  if (hidden || (!evt && !ios)) return null
  const dismiss = () => { remember(); setHidden(true) }
  async function install() {
    if (!evt) return
    await evt.prompt()
    await evt.userChoice.catch(() => null)
    setEvt(null); setHidden(true)
  }

  return (
    <div className="pwa-pill" role="region" aria-label="Install the app">
      <style>{`
        .pwa-pill{position:fixed;right:16px;bottom:16px;z-index:90;display:flex;align-items:center;gap:10px;max-width:min(360px,calc(100vw - 32px));padding:10px 12px 10px 14px;border-radius:16px;background:#fff;color:#0f2a5c;border:1px solid #dbe7f5;box-shadow:0 12px 32px rgba(15,42,92,.22);font-size:14px;line-height:1.35}
        .pwa-pill button{font:inherit;cursor:pointer;border:0}
        .pwa-pill .go{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:10px;background:#1478e8;color:#fff;font-weight:700;white-space:nowrap}
        .pwa-pill .x{display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:transparent;color:#44598a}
        @media print{.pwa-pill{display:none}}
      `}</style>
      {evt
        ? <><span>Install Spatial Planning on this device</span><button className="go" onClick={install}><Download size={16} />Install</button></>
        : <span>To install: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.</span>}
      <button className="x" aria-label="Dismiss" onClick={dismiss}><X size={16} /></button>
    </div>
  )
}
