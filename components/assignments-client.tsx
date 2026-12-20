"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import { CircleAlert, Clock3, FileText, Hourglass, Repeat, UserCheck, Users, X } from "lucide-react"
import { useLiveTick } from "@/lib/live"
import { CardHead, PortalShell, type Role, type StatItem } from "@/components/portal"
import { AssignList, type Chosen } from "@/components/assign-list"

type Pending = { id: string; reference: string; type: string; stand: string; registeredBy: string | null; received: string; sentBack?: string | null }
type AppLoad = { id: string; reference: string; type: string; stand: string; stage: string; status: string; due: string; overdue: boolean; reassigningTo: string | null; sentBack: string | null }
type OfficerLoad = { id: string; name: string; open: number; overdue: number; apps: AppLoad[] }

// Button groups in table cells: keep each button on one line at its full width (the .pt-ra class is for small icon buttons and squeezes text buttons).
const ACT: React.CSSProperties = { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, flexWrap: "nowrap" }
const when = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "")

export default function AssignmentsClient({ role, name }: { role: string; name: string }) {
  const director = role === "Management"
  const tick = useLiveTick()
  const [data, setData] = useState<{ officers?: OfficerLoad[]; waiting?: Pending[]; chosen: Chosen[]; waitingForDirector?: number } | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [moveFor, setMoveFor] = useState<{ app: AppLoad; from: string } | null>(null)
  const [moveTo, setMoveTo] = useState("")
  const [moveReason, setMoveReason] = useState("")

  const load = () => fetch("/api/assignments").then(r => r.ok ? r.json() : Promise.reject()).then(setData).catch(() => setNotice("Could not load assignments."))
  useEffect(() => { load() }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send(body: Record<string, unknown>, ok: string) {
    setBusy(true)
    try {
      const res = await fetch("/api/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { setNotice(out.error || "That didn’t work."); return false }
      setNotice(ok); await load(); return true
    } finally { setBusy(false) }
  }
  const officers = data?.officers ?? []
  const waiting = data?.waiting ?? []
  const chosen = data?.chosen ?? []
  const label = (o: OfficerLoad) => `${o.name} · ${o.open} open${o.overdue ? `, ${o.overdue} overdue` : ""}`
  const choose = (a: { id: string; reference: string }) => {
    const o = officers.find(x => x.id === pick[a.id])
    if (o) send({ action: "select", applicationId: a.id, officerId: o.id }, `${o.name} chosen for ${a.reference}. The Administrator can now assign it.`)
  }
  async function reassign(e: FormEvent) {
    e.preventDefault()
    if (!moveFor) return
    const o = officers.find(x => x.id === moveTo)
    if (o && await send({ action: "reassign", applicationId: moveFor.app.id, officerId: o.id, reason: moveReason }, `${moveFor.app.reference} will move to ${o.name} once the Administrator assigns it.`)) { setMoveFor(null); setMoveTo(""); setMoveReason("") }
  }

  const openTotal = officers.reduce((n, o) => n + o.open, 0)
  const stats: StatItem[] = director
    ? [
        { key: "wait", label: "Waiting for your choice", value: waiting.length, tone: "orange", icon: Hourglass },
        { key: "chosen", label: "Awaiting Administrator", value: chosen.length, tone: "blue", icon: UserCheck },
        { key: "off", label: "Planning officers", value: officers.length, tone: "purple", icon: Users },
        { key: "open", label: "Open applications", value: openTotal, tone: "green", icon: FileText },
      ]
    : [
        { key: "chosen", label: "Ready to assign", value: chosen.length, tone: "blue", icon: UserCheck },
        { key: "dir", label: "Waiting for the Director", value: data?.waitingForDirector ?? 0, tone: "orange", icon: Hourglass },
      ]

  // The Administrator's page is just the assign list.
  if (!director) return (
    <PortalShell role={role as Role} name={name} notice={notice} onDismiss={() => setNotice("")} eyebrow="ASSIGNMENTS" title="Assignments" subtitle="Assign each application to the officer the Director chose." stats={stats}>
      <AssignList onNotice={setNotice} />
    </PortalShell>
  )

  return (
    <PortalShell role={role as Role} name={name} notice={notice} onDismiss={() => setNotice("")} eyebrow="ALLOCATION" title="Assignments"
      subtitle="Choose the planning officer for each new application, move work when someone is away, and see how busy everyone is." stats={stats}>
      <div className="pt-stack">
        <section className="pt-card">
          <CardHead icon={Hourglass} title="Waiting for your choice" count={`${waiting.length}`} sub="New applications registered by the Administrator. Pick the officer from the list; their current workload is shown." />
          <div className="pt-tw">
            <table className="pt-table" style={{ minWidth: 700 }}>
              <thead><tr><th>Reference</th><th>Type</th><th>Property</th><th>Registered by</th><th style={{ textAlign: "right", paddingRight: 18 }}>Choose officer</th></tr></thead>
              <tbody>
                {waiting.map(a => (
                  <tr key={a.id}>
                    <td><strong>{a.reference}</strong>{a.sentBack && <span className="pt-t2" style={{ color: "#b02a1e" }}><CircleAlert size={13} style={{ verticalAlign: "-2px" }} /> Sent back: {a.sentBack}</span>}</td>
                    <td>{a.type}</td><td>{a.stand}</td><td>{a.registeredBy ?? "—"}<span className="pt-t2">{when(a.received)}</span></td>
                    <td><div style={ACT}>
                      <select className="pt-in" style={{ minHeight: 38, width: 230 }} aria-label={`Officer for ${a.reference}`} value={pick[a.id] ?? ""} onChange={e => setPick(p => ({ ...p, [a.id]: e.target.value }))}>
                        <option value="">Select an officer…</option>
                        {officers.map(o => <option key={o.id} value={o.id}>{label(o)}</option>)}
                      </select>
                      <button className="pt-btn pri sm" disabled={busy || !pick[a.id]} onClick={() => choose(a)}>Choose officer</button>
                    </div></td>
                  </tr>
                ))}
                {waiting.length === 0 && <tr><td colSpan={5} className="pt-empty">Nothing is waiting. New applications from the Administrator appear here.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pt-card">
          <CardHead icon={UserCheck} title="Chosen, waiting for the Administrator" count={`${chosen.length}`} sub="You can change the officer until the Administrator assigns the application." />
          <div className="pt-tw">
            <table className="pt-table" style={{ minWidth: 680 }}>
              <thead><tr><th>Reference</th><th>Type</th><th>Property</th><th>Chosen officer</th><th style={{ textAlign: "right", paddingRight: 18 }}>Change</th></tr></thead>
              <tbody>
                {chosen.map(a => (
                  <tr key={a.id}>
                    <td><strong>{a.reference}</strong>{a.currentOfficer && <span className="pt-pill amber" style={{ marginLeft: 8 }}>Reassignment</span>}</td>
                    <td>{a.type}</td><td>{a.stand}</td>
                    <td>{a.selectedOfficer ?? <span className="pt-pill red">Not available</span>}<span className="pt-t2">{a.currentOfficer ? `Moving from ${a.currentOfficer}` : ""}{a.selectedAt ? `${a.currentOfficer ? " · " : ""}${when(a.selectedAt)}` : ""}</span></td>
                    <td><div style={ACT}>
                      <select className="pt-in" style={{ minHeight: 38, width: 210 }} aria-label={`Officer for ${a.reference}`} value={pick[a.id] ?? ""} onChange={e => setPick(p => ({ ...p, [a.id]: e.target.value }))}>
                        <option value="">Pick another officer…</option>
                        {officers.filter(o => o.id !== a.selectedOfficerId && o.name !== a.currentOfficer).map(o => <option key={o.id} value={o.id}>{label(o)}</option>)}
                      </select>
                      <button className="pt-btn sm" disabled={busy || !pick[a.id]} onClick={() => choose(a)}>Change</button>
                      {a.currentOfficer && <button className="pt-btn sm" style={{ color: "#c01f26" }} disabled={busy} onClick={() => confirm(`Cancel the move? ${a.reference} stays with ${a.currentOfficer}.`) && send({ action: "cancel_reassign", applicationId: a.id }, `Reassignment of ${a.reference} cancelled.`)}>Cancel move</button>}
                    </div></td>
                  </tr>
                ))}
                {chosen.length === 0 && <tr><td colSpan={5} className="pt-empty">No choices are waiting for the Administrator.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pt-card">
          <CardHead icon={Users} title="Officer workload" count={`${officers.length} officers`} sub="Open applications for each planning officer and the workflow stage each one is at. Use Reassign when an officer is away." />
          <div className="pt-stack">
            {officers.map(o => (
              <div key={o.id} style={{ border: "1px solid #dbe7f5", borderRadius: 14, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                  <strong>{o.name}</strong>
                  <span className="pt-acts"><span className="pt-pill blue"><Clock3 size={15} />{o.open} open</span>{o.overdue > 0 && <span className="pt-pill red"><CircleAlert size={15} />{o.overdue} overdue</span>}</span>
                </div>
                {o.apps.length > 0 ? (
                  <div className="pt-tw">
                    <table className="pt-table" style={{ minWidth: 640 }}>
                      <thead><tr><th>Reference</th><th>Type</th><th>Current stage</th><th>Due</th><th style={{ textAlign: "right", paddingRight: 18 }}>Move</th></tr></thead>
                      <tbody>{o.apps.map(a => (
                        <tr key={a.id}>
                          <td><Link href={`/applications/${a.id}`} className="pt-ref">{a.reference}</Link>{a.sentBack && <span className="pt-t2" style={{ color: "#b02a1e" }}>Administrator sent the move back: {a.sentBack}</span>}</td>
                          <td>{a.type}</td>
                          <td><span className="pt-pill blue">{a.stage}</span></td>
                          <td>{a.due || "—"}{a.overdue && <span className="pt-pill red" style={{ marginLeft: 8 }}>Overdue</span>}</td>
                          <td><div style={ACT}>{a.reassigningTo
                            ? <span className="pt-pill amber">Moving to {a.reassigningTo}</span>
                            : <button className="pt-btn sm" disabled={busy} onClick={() => { setMoveFor({ app: a, from: o.name }); setMoveTo(""); setMoveReason("") }}><Repeat size={15} />Reassign</button>}</div></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <small>No open applications. Free to take new work.</small>}
              </div>
            ))}
            {officers.length === 0 && <small>No active planning officers yet. The Senior officer creates them in User management.</small>}
          </div>
        </section>
      </div>

      {moveFor && (
        <div role="dialog" aria-modal="true" aria-label="Reassign application" onClick={() => setMoveFor(null)} style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", background: "rgba(15,30,60,.45)", padding: 16 }}>
          <form className="pt-card" onClick={e => e.stopPropagation()} onSubmit={reassign} style={{ width: "min(460px,100%)" }}>
            <CardHead icon={Repeat} title="Reassign application" sub={`${moveFor.app.reference} · now with ${moveFor.from} · at ${moveFor.app.stage}`} right={<button type="button" className="pt-sq" aria-label="Close" onClick={() => setMoveFor(null)}><X size={18} /></button>} />
            <div className="pt-form">
              <label className="pt-field">New officer
                <select className="pt-in" required value={moveTo} onChange={e => setMoveTo(e.target.value)}>
                  <option value="">Select an officer…</option>
                  {officers.filter(o => o.name !== moveFor.from).map(o => <option key={o.id} value={o.id}>{label(o)}</option>)}
                </select>
              </label>
              <label className="pt-field">Reason<textarea className="pt-in" rows={3} required minLength={5} value={moveReason} onChange={e => setMoveReason(e.target.value)} placeholder="e.g. Officer is on leave until January" /></label>
              <div className="pt-note info"><UserCheck size={17} /><span>It stays with {moveFor.from} until the Administrator assigns it to the new officer. The work done so far stays on the application.</span></div>
              <button className="pt-btn pri" type="submit" disabled={busy || !moveTo || moveReason.trim().length < 5}>{busy ? "Sending…" : "Send for assignment"}</button>
            </div>
          </form>
        </div>
      )}
    </PortalShell>
  )
}
