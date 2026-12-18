"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Copy, Download, ShieldCheck, ShieldOff, Smartphone } from "lucide-react"
import { CardHead, PortalShell, type Role } from "@/components/portal"

type Status = { enabled: boolean; recoveryCodesLeft: number }
type Setup = { qr: string; secret: string }

export default function SecurityPanel({ role, name }: { role: Role; name: string }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [turningOff, setTurningOff] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")

  useEffect(() => {
    fetch("/api/account/2fa").then(r => r.ok ? r.json() : Promise.reject()).then(setStatus).catch(() => setNotice("Could not load your security settings."))
  }, [])

  async function call(body: object) {
    const res = await fetch("/api/account/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    return { ok: res.ok, out: await res.json().catch(() => ({})) }
  }

  async function startSetup() {
    setBusy(true)
    try {
      const { ok, out } = await call({ action: "setup" })
      if (!ok) { setNotice(out.error || "Could not start the setup."); return }
      setSetup(out); setCode("")
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const { ok, out } = await call({ action: "confirm", code })
      if (!ok) { setNotice(out.error || "Could not confirm the code."); setCode(""); return }
      setCodes(out.recoveryCodes); setSetup(null); setCode("")
      setStatus({ enabled: true, recoveryCodesLeft: out.recoveryCodes.length })
      setNotice("Two-factor authentication is now on.")
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  async function turnOff(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const { ok, out } = await call({ action: "disable", password, code })
      if (!ok) { setNotice(out.error || "Could not turn off two-factor authentication."); setCode(""); return }
      setStatus({ enabled: false, recoveryCodesLeft: 0 }); setTurningOff(false); setPassword(""); setCode("")
      setNotice("Two-factor authentication is now off.")
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  const copyCodes = () => navigator.clipboard.writeText((codes || []).join("\n")).then(() => setNotice("Recovery codes copied.")).catch(() => setNotice("Could not copy. Select the codes and copy them by hand."))
  function downloadCodes() {
    const text = `Spatial Planning recovery codes for ${name}\nEach code works once. Keep this file somewhere safe and private.\n\n${(codes || []).join("\n")}\n`
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }))
    const a = document.createElement("a"); a.href = url; a.download = "spatial-planning-recovery-codes.txt"; a.click(); URL.revokeObjectURL(url)
  }

  return (
    <PortalShell role={role} name={name} eyebrow="MY ACCOUNT" title="Security" subtitle="Keep your account safe even if your password is stolen." notice={notice} onDismiss={() => setNotice("")}>
      <div style={{ display: "grid", gap: 20, maxWidth: 680 }}>
        {codes ? (
          <section className="pt-card">
            <CardHead icon={ShieldCheck} title="Save your recovery codes" sub="Use one of these if you lose your phone. Each works once." />
            <div className="pt-form">
              <div role="note" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: 17, padding: 14, background: "#f3f7fd", borderRadius: 10 }}>
                {codes.map(c => <span key={c}>{c}</span>)}
              </div>
              <div className="pt-note info"><ShieldCheck size={17} /><span>These codes are shown only now. We cannot show them again.</span></div>
              <div className="pt-acts">
                <button className="pt-btn" type="button" onClick={copyCodes}><Copy size={16} />Copy</button>
                <button className="pt-btn" type="button" onClick={downloadCodes}><Download size={16} />Download</button>
              </div>
              <button className="pt-btn pri" type="button" onClick={() => setCodes(null)}>I have saved my codes</button>
            </div>
          </section>
        ) : status?.enabled ? (
          <section className="pt-card">
            <CardHead icon={ShieldCheck} title="Two-factor authentication" sub="A code from your phone is needed every time you sign in." right={<span className="pt-pill green">On</span>} />
            <div className="pt-form">
              <p style={{ margin: 0 }}>{status.recoveryCodesLeft} recovery {status.recoveryCodesLeft === 1 ? "code" : "codes"} left.{status.recoveryCodesLeft <= 2 && " Turn two-factor off and on again to get a fresh set."}</p>
              {!turningOff ? (
                <button className="pt-btn" type="button" onClick={() => { setTurningOff(true); setCode(""); setPassword("") }}><ShieldOff size={17} />Turn off</button>
              ) : (
                <form className="pt-form" onSubmit={turnOff}>
                  <label className="pt-field">Your password<input className="pt-in" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
                  <label className="pt-field">Code from your app (or a recovery code)<input className="pt-in" autoComplete="one-time-code" required value={code} onChange={e => setCode(e.target.value)} /></label>
                  <div className="pt-acts">
                    <button className="pt-btn pri" type="submit" disabled={busy || !password || code.trim().length < 6}>{busy ? "Checking…" : "Turn off two-factor"}</button>
                    <button className="pt-btn" type="button" onClick={() => setTurningOff(false)}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          </section>
        ) : setup ? (
          <section className="pt-card">
            <CardHead icon={Smartphone} title="Set up your authenticator app" sub="Works with Google Authenticator, Microsoft Authenticator, Authy and similar apps." />
            <form className="pt-form" onSubmit={confirm}>
              <p style={{ margin: 0 }}>1. Open your authenticator app and scan this code.</p>
              <img src={setup.qr} alt="QR code to add this account to your authenticator app" width={240} height={240} style={{ background: "#fff", borderRadius: 8, border: "1px solid #dbe5f4", justifySelf: "start" }} />
              <p style={{ margin: 0 }}>Cannot scan? Type this key into the app instead:</p>
              <code style={{ padding: "8px 10px", background: "#f3f7fd", borderRadius: 8, wordBreak: "break-all", userSelect: "all" }}>{setup.secret}</code>
              <label className="pt-field">2. Enter the 6-digit code the app shows<input className="pt-in" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} required value={code} onChange={e => setCode(e.target.value)} placeholder="123456" /></label>
              <div className="pt-acts">
                <button className="pt-btn pri" type="submit" disabled={busy || code.replace(/\s/g, "").length !== 6}>{busy ? "Checking…" : "Confirm and turn on"}</button>
                <button className="pt-btn" type="button" onClick={() => { setSetup(null); setCode("") }}>Cancel</button>
              </div>
            </form>
          </section>
        ) : (
          <section className="pt-card">
            <CardHead icon={ShieldCheck} title="Two-factor authentication" sub="Add a second step to signing in." right={<span className="pt-pill amber">Off</span>} />
            <div className="pt-form">
              <p style={{ margin: 0 }}>With two-factor on, someone who steals your email and password still cannot sign in, because they also need the code from your phone.</p>
              <button className="pt-btn pri" type="button" disabled={busy || !status} onClick={startSetup}><Smartphone size={17} />Turn on two-factor authentication</button>
            </div>
          </section>
        )}
      </div>
    </PortalShell>
  )
}
