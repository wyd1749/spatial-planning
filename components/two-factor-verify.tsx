"use client"

import { useState, type FormEvent } from "react"

const BLUE = "#0a4fb8"

export default function TwoFactorVerify() {
  const [code, setCode] = useState("")
  const [recovery, setRecovery] = useState(false)
  const [error, setError] = useState("")
  const [expired, setExpired] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError("")
    try {
      const res = await fetch("/api/auth/2fa/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { setError(out.error || "Could not verify the code."); setCode(""); if (out.expired) setExpired(true); return }
      window.location.href = out.redirectTo || "/"
    } catch { setError("Unable to reach the server. Check your connection and try again.") } finally { setBusy(false) }
  }

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#eef4fc", padding: 16, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" }}>
      <form onSubmit={submit} style={{ width: "min(420px,100%)", background: "#fff", borderRadius: 14, padding: 28, boxShadow: "0 10px 30px rgba(15,30,60,.12)", display: "grid", gap: 16 }}>
        <div style={{ textAlign: "center" }}>
          <img src="/portal-logo.png" alt="City of Mutare Spatial Planning Department" style={{ display: "block", margin: "0 auto 12px", height: 72, width: "auto", maxWidth: "100%" }} />
          <h1 style={{ margin: 0, fontSize: 22, color: "#10213f" }}>Two-step verification</h1>
          <p style={{ margin: "8px 0 0", color: "#52617d", fontSize: 15, lineHeight: 1.5 }}>
            {recovery ? "Enter one of your recovery codes. Each code works only once." : "Open your authenticator app and enter the 6-digit code for Spatial Planning."}
          </p>
        </div>

        <label style={{ display: "grid", gap: 6, fontSize: 14, fontWeight: 600, color: "#10213f" }}>
          {recovery ? "Recovery code" : "6-digit code"}
          <input
            key={recovery ? "rec" : "otp"}
            value={code} onChange={e => setCode(e.target.value)} autoFocus required disabled={expired}
            inputMode={recovery ? "text" : "numeric"} autoComplete="one-time-code" maxLength={recovery ? 16 : 7}
            placeholder={recovery ? "XXXXX-XXXXX" : "123456"} aria-describedby="tf-error"
            style={{ padding: "12px 14px", fontSize: 22, letterSpacing: recovery ? 2 : 6, textAlign: "center", border: "1px solid #b9c7df", borderRadius: 10, fontFamily: "ui-monospace, Menlo, Consolas, monospace" }}
          />
        </label>

        <div id="tf-error" role="alert" aria-live="polite" style={{ minHeight: 20, color: "#b91c1c", fontSize: 14 }}>{error}</div>

        <button type="submit" disabled={busy || expired || code.trim().length < 6}
          style={{ padding: "12px 16px", border: 0, borderRadius: 10, background: BLUE, color: "#fff", fontSize: 16, fontWeight: 600, cursor: busy || expired ? "default" : "pointer", opacity: busy || expired || code.trim().length < 6 ? 0.6 : 1 }}>
          {busy ? "Checking…" : "Verify and sign in"}
        </button>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
          <button type="button" onClick={() => { setRecovery(r => !r); setCode(""); setError("") }} style={{ background: "none", border: 0, padding: 0, color: BLUE, cursor: "pointer", font: "inherit" }}>
            {recovery ? "Use my authenticator app" : "Use a recovery code"}
          </button>
          <a href="/logout" style={{ color: "#52617d" }}>{expired ? "Back to sign in" : "Cancel"}</a>
        </div>
      </form>
    </main>
  )
}
