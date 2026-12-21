"use client"

import { useEffect, useState, type FormEvent } from "react"
import { Check, UserCheck, X } from "lucide-react"
import { useLiveTick } from "@/lib/live"
import { CardHead } from "@/components/portal"
import { Pager, usePaged } from "@/components/pagination"

export type Chosen = {
  id: string; reference: string; type: string; stand: string; registeredBy: string | null; received: string
  selectedOfficerId: string; selectedOfficer: string | null; selectedBy: string | null; selectedAt: string | null
  currentOfficer: string | null; reassignReason: string | null
}
// Button groups in table cells: keep each button on one line at its full width (the .pt-ra class is for small icon buttons and squeezes text buttons).
const ACT: React.CSSProperties = { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, flexWrap: "nowrap" }
const when = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "")

/** Administrator: the Director's choices waiting to be assigned. New applications and reassignments both appear here. */
export function AssignList({ onNotice }: { onNotice?: (m: string) => void }) {
  const tick = useLiveTick()
  const [chosen, setChosen] = useState<Chosen[]>([])
  const [busy, setBusy] = useState(false)
  const [backFor, setBackFor] = useState<Chosen | null>(null)
  const [reason, setReason] = useState("")
  const say = (m: string) => onNotice?.(m)
  const paged = usePaged(chosen) // 8 per page; stays put as live updates add or remove rows

  const load = () => fetch("/api/assignments").then(r => r.ok ? r.json() : Promise.reject()).then(d => setChosen(d.chosen || [])).catch(() => say("Could not load the assignments."))
  useEffect(() => { load() }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send(body: Record<string, unknown>, ok: string) {
    setBusy(true)
    try {
      const res = await fetch("/api/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { say(out.error || "That didn’t work."); return false }
      say(ok); await load(); return true
    } finally { setBusy(false) }
  }
  async function sendBack(e: FormEvent) {
    e.preventDefault()
    if (backFor && await send({ action: "send_back", applicationId: backFor.id, reason }, `${backFor.reference} sent back to the Director.`)) { setBackFor(null); setReason("") }
  }

  return (
    <section className="pt-card">
      <CardHead icon={UserCheck} title="Ready to assign" count={`${chosen.length}`} sub="Assign the officer the Director chose, or send it back with a reason." />
      <div className="pt-tw">
        <table className="pt-table" style={{ minWidth: 680 }}>
          <thead><tr><th>Reference</th><th>Type</th><th>Property</th><th>Director’s choice</th><th style={{ textAlign: "right", paddingRight: 18 }}>Actions</th></tr></thead>
          <tbody>
            {paged.rows.map(a => (
              <tr key={a.id}>
                <td><strong>{a.reference}</strong>{a.currentOfficer && <span className="pt-pill amber" style={{ marginLeft: 8 }}>Reassignment</span>}</td>
                <td>{a.type}</td><td>{a.stand}</td>
                <td>{a.selectedOfficer ?? <span className="pt-pill red">Not available</span>}
                  <span className="pt-t2">{a.currentOfficer ? `Moving from ${a.currentOfficer}${a.reassignReason ? ` · ${a.reassignReason}` : ""}` : `Chosen by ${a.selectedBy ?? "the Director"}`}{a.selectedAt ? ` · ${when(a.selectedAt)}` : ""}</span></td>
                <td><div style={ACT}>
                  <button className="pt-btn pri sm" disabled={busy || !a.selectedOfficer} onClick={() => confirm(`Assign ${a.reference} to ${a.selectedOfficer}? It will appear on their dashboard${a.currentOfficer ? ` and leave ${a.currentOfficer}’s` : ""}.`) && send({ action: "assign", applicationId: a.id }, `${a.reference} assigned to ${a.selectedOfficer}.`)}><Check size={16} />Assign</button>
                  <button className="pt-btn sm" disabled={busy} onClick={() => { setBackFor(a); setReason("") }}>Send back</button>
                </div></td>
              </tr>
            ))}
            {chosen.length === 0 && <tr><td colSpan={5} className="pt-empty">Nothing to assign right now. The Director’s choices appear here.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager paged={paged} noun="to assign" />
      {backFor && (
        <div role="dialog" aria-modal="true" aria-label="Send back to the Director" onClick={() => setBackFor(null)} style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", background: "rgba(15,30,60,.45)", padding: 16 }}>
          <form className="pt-card" onClick={e => e.stopPropagation()} onSubmit={sendBack} style={{ width: "min(440px,100%)" }}>
            <CardHead icon={UserCheck} title="Send back to the Director" sub={`${backFor.reference} · chosen: ${backFor.selectedOfficer ?? "—"}`} right={<button type="button" className="pt-sq" aria-label="Close" onClick={() => setBackFor(null)}><X size={18} /></button>} />
            <div className="pt-form">
              <label className="pt-field">Reason<textarea className="pt-in" rows={3} autoFocus required minLength={5} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. This officer is on leave this month" /></label>
              <button className="pt-btn pri" type="submit" disabled={busy || reason.trim().length < 5}>{busy ? "Sending…" : "Send back"}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
export default AssignList
