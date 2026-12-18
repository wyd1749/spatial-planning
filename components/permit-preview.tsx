"use client"

import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Download, Printer, ShieldCheck, X } from "lucide-react"

type App = { id?: string; reference: string; applicant: string; type: string; stand: string; officer: string; received: string; status: string; [k: string]: any }

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—")

/**
 * Management / Director only: every application whose permit has been approved and issued,
 * with Print and Export (CSV). The issue date comes from each application's workflow record.
 */
export default function PermitPreview({ apps, printedBy, onClose }: { apps: App[]; printedBy: string; onClose: () => void }) {
  const approved = useMemo(() => apps.filter(a => a.status === "Approved" && a.id), [apps])
  const key = approved.map(a => a.id).join("|")
  const [issued, setIssued] = useState<Record<string, string | null>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let stop = false
    setLoading(true)
    Promise.all(approved.map(a =>
      fetch(`/api/applications/${a.id}/workflow`).then(r => (r.ok ? r.json() : null)).then(d => [a.id as string, (d?.flags?.permitIssuedAt as string) || null] as const).catch(() => [a.id as string, null] as const)
    )).then(pairs => { if (!stop) { setIssued(Object.fromEntries(pairs)); setLoading(false) } })
    return () => { stop = true }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKey)
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev }
  }, [onClose])

  const rows = useMemo(() => [...approved].sort((a, b) => {
    const x = issued[a.id as string], y = issued[b.id as string]
    return (y ? Date.parse(y) : 0) - (x ? Date.parse(x) : 0) // newest permit first, unknown dates last
  }), [approved, issued])

  function exportCSV() {
    const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`
    const head = ["No.", "Reference", "Applicant", "Property", "Application type", "Officer", "Received", "Permit issued"]
    const body = rows.map((a, i) => [i + 1, a.reference, a.applicant, a.stand, a.type, a.officer, a.received, fmt(issued[a.id as string])])
    const csv = "\uFEFF" + [head, ...body].map(r => r.map(esc).join(",")).join("\n") // BOM so Excel reads it correctly
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a"); link.href = url; link.download = `permits-issued-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url)
  }

  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })

  return createPortal(
    <div className="pp-root" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <style>{`
        .pp-root{position:fixed;inset:0;z-index:200;display:grid;place-items:center;background:rgba(15,30,60,.5);padding:16px}
        .pp-dialog{background:#fff;border-radius:16px;width:min(1040px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(10,30,70,.35);color:#0f2a5c;font-family:inherit}
        .pp-head{display:flex;align-items:center;gap:14px;padding:18px 22px;border-bottom:1px solid #dbe7f5;flex-wrap:wrap}
        .pp-ic{width:42px;height:42px;border-radius:12px;background:#e8f1fd;color:#1478e8;display:grid;place-items:center}
        .pp-head h2{margin:0;font-size:18px}.pp-head p{margin:2px 0 0;font-size:13px;color:#5b6f94}
        .pp-act{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
        .pp-btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 14px;border-radius:10px;border:1px solid #cfe0f5;background:#fff;color:#0f2a5c;font-weight:600;font-size:14px;cursor:pointer}
        .pp-btn:hover{background:#f3f8ff}.pp-btn.pri{background:#1478e8;border-color:#1478e8;color:#fff}.pp-btn.pri:hover{background:#0f67cc}
        .pp-btn:disabled{opacity:.5;cursor:not-allowed}
        .pp-body{overflow:auto;padding:0 22px 22px}
        .pp-print-head{display:none}
        .pp-table{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:16px}
        .pp-table th{background:#f0f6ff;text-align:left;padding:10px 12px;font-size:12.5px;color:#34518a;border-bottom:1px solid #cfe0f5;white-space:nowrap}
        .pp-table td{padding:10px 12px;border-bottom:1px solid #e6eef9;vertical-align:top}
        .pp-ref{font-weight:700;color:#1478e8;white-space:nowrap}
        .pp-empty{padding:36px 12px;text-align:center;color:#6b7b9c}
        .pp-foot{display:none}
        @media print{
          @page{size:A4 landscape;margin:14mm}
          body > *:not(.pp-root){display:none !important}
          .pp-root{position:static !important;background:none !important;padding:0 !important;display:block !important}
          .pp-dialog{box-shadow:none !important;border-radius:0 !important;max-height:none !important;width:100% !important;overflow:visible !important}
          .pp-head,.pp-noprint{display:none !important}
          .pp-body{overflow:visible !important;padding:0 !important}
          .pp-print-head{display:flex !important;align-items:center;gap:16px;border-bottom:2px solid #0f2a5c;padding-bottom:10px}
          .pp-print-head img{height:64px}
          .pp-print-head h1{margin:0;font-size:20px}.pp-print-head p{margin:2px 0 0;font-size:12px;color:#334}
          .pp-table th{background:#eee !important;color:#000 !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
          .pp-table tr{break-inside:avoid}
          .pp-ref{color:#000 !important}
          .pp-foot{display:block !important;margin-top:14px;font-size:11px;color:#444}
        }
      `}</style>
      <div className="pp-dialog" role="dialog" aria-modal="true" aria-label="Permit preview">
        <header className="pp-head">
          <span className="pp-ic"><ShieldCheck size={22} /></span>
          <div><h2>Permit preview</h2><p>{loading ? "Loading permits…" : `${rows.length} ${rows.length === 1 ? "permit" : "permits"} approved and issued`}</p></div>
          <div className="pp-act">
            <button className="pp-btn" disabled={rows.length === 0} onClick={() => window.print()}><Printer size={17} />Print</button>
            <button className="pp-btn pri" disabled={rows.length === 0} onClick={exportCSV}><Download size={17} />Export CSV</button>
            <button className="pp-btn" aria-label="Close permit preview" onClick={onClose}><X size={18} /></button>
          </div>
        </header>
        <div className="pp-body">
          <div className="pp-print-head">
            <img src="/portal-logo.png" alt="" />
            <div><h1>Register of permits issued</h1><p>Spatial Planning Department · City of Mutare · {today}</p></div>
          </div>
          <table className="pp-table">
            <thead><tr><th>No.</th><th>Reference</th><th>Applicant</th><th>Property</th><th>Type</th><th>Officer</th><th>Received</th><th>Permit issued</th></tr></thead>
            <tbody>
              {rows.map((a, i) => (
                <tr key={a.id}>
                  <td>{i + 1}</td><td className="pp-ref">{a.reference}</td><td>{a.applicant}</td><td>{a.stand}</td><td>{a.type}</td><td>{a.officer}</td><td>{a.received}</td><td>{fmt(issued[a.id as string])}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={8} className="pp-empty">{loading ? "Loading…" : "No permits have been approved and issued yet."}</td></tr>}
            </tbody>
          </table>
          <p className="pp-foot">Printed {today} by {printedBy}. {rows.length} {rows.length === 1 ? "permit" : "permits"} listed.</p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
