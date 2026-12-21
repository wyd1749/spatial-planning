"use client"

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import { CircleCheck, Clock3, FilePlus2, FolderOpen, Hourglass, Save, Search } from "lucide-react"
import { useLiveTick } from "@/lib/live"
import { CardHead, PortalShell, firstName, useGreeting, type StatItem } from "@/components/portal"
import { AssignList } from "@/components/assign-list"
import { Pager, usePaged } from "@/components/pagination"

const TYPES = ["Subdivision", "Special consent", "Consolidation", "New development", "Other"]
// Same prefix the server builds: SP/<year>/<first 3 letters of the type>/ - then REG- and the number typed here.
const prefixFor = (t: string) => `SP/${new Date().getFullYear().toString().slice(-2)}/${t.slice(0, 3).toUpperCase()}/`

type Row = { id: string; reference: string; type: string; stand: string; received: string; officer: string; allocationStatus?: string }

const STATUS_CLASS: Record<string, string> = { Unallocated: "amber", "Officer selected": "blue", Assigned: "green" }
const statusOf = (a: Row) => a.allocationStatus || "Assigned"

export default function AdministratorDashboard({ name }: { name: string }) {
  const greeting = useGreeting()
  const tick = useLiveTick()
  const [apps, setApps] = useState<Row[]>([])
  const [form, setForm] = useState({ number: "", type: "Subdivision", stand: "" })
  const [msg, setMsg] = useState("")
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState("")

  const load = useCallback(() => {
    fetch("/api/applications").then(r => r.ok ? r.json() : Promise.reject()).then(d => setApps(d.applications || [])).catch(() => setMsg("Could not load the applications register."))
  }, [])
  useEffect(() => { load() }, [load, tick])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg("Saving…")
    try {
      const res = await fetch("/api/applications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg(d.error || "Failed to save the application."); return }
      setMsg(`Registered ${d.application.reference}. It is now waiting for the Director to choose an officer.`)
      setForm(f => ({ ...f, number: "", stand: "" }))
      load()
    } catch { setMsg("Could not reach the server. Try again.") } finally { setBusy(false) }
  }

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase()
    return apps.filter(a => !s || `${a.reference} ${a.type} ${a.stand} ${a.officer}`.toLowerCase().includes(s))
  }, [apps, search])

  const paged = usePaged(rows, search) // 8 per page; a new search goes back to page 1

  const count = (s: string) => apps.filter(a => statusOf(a) === s).length
  const stats: StatItem[] = [
    { key: "all", label: "Applications registered", value: apps.length, tone: "blue", icon: FolderOpen },
    { key: "un", label: "Waiting for the Director", value: count("Unallocated"), tone: "orange", icon: Hourglass },
    { key: "sel", label: "Officer chosen", value: count("Officer selected"), tone: "purple", icon: Clock3 },
    { key: "asg", label: "Assigned to officers", value: count("Assigned"), tone: "green", icon: CircleCheck },
  ]

  return (
    <PortalShell role="Administrator" name={name} notice={msg} onDismiss={() => setMsg("")} stats={stats}
      eyebrow="ADMINISTRATION" title={`${greeting}, ${firstName(name)}.`}
      subtitle="Register new applications. The Director then chooses the planning officer for each one.">
      <form className="pt-card" onSubmit={submit} style={{ maxWidth: 900 }}>
        <CardHead icon={FilePlus2} title="Register application" sub="Only the application type, the property and the REG number are needed. The officer completes the rest." />
        <div className="pt-form two">
          <label className="pt-field full">Registration number *
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{prefixFor(form.type)}REG-</span>
              <input className="pt-in" required inputMode="numeric" maxLength={10} placeholder="120" value={form.number}
                onChange={e => setForm(f => ({ ...f, number: e.target.value.replace(/\D/g, "") }))} />
            </div>
            <small style={{ opacity: 0.7 }}>Type the number only. The reference will be {prefixFor(form.type)}REG-{form.number || "120"}</small>
          </label>
          <label className="pt-field">Application type *
            <select className="pt-in" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="pt-field">Property / stand details *
            <input className="pt-in" required value={form.stand} onChange={e => setForm(f => ({ ...f, stand: e.target.value }))} />
          </label>
          <div className="full"><button type="submit" className="pt-btn pri" disabled={busy}><Save size={18} />Register application</button></div>
        </div>
      </form>

      <AssignList onNotice={setMsg} />

      <section className="pt-card">
        <CardHead icon={FolderOpen} title="Registered applications" count={`${rows.length} records`} sub="Newest first. Assigned applications are now with their officers." />
        <div className="pt-tools">
          <label className="pt-search"><Search size={18} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search reference, type, property or officer…" aria-label="Search applications" /></label>
        </div>
        <div className="pt-tw">
          <table className="pt-table" style={{ minWidth: 720 }}>
            <thead><tr><th>Reference</th><th>Type</th><th>Property / stand</th><th>Registered</th><th>Status</th><th>Officer</th></tr></thead>
            <tbody>
              {paged.rows.map(a => (
                <tr key={a.id}>
                  <td><strong>{a.reference}</strong></td><td>{a.type}</td><td>{a.stand}</td><td>{a.received}</td>
                  <td><span className={`pt-pill ${STATUS_CLASS[statusOf(a)] || "grey"}`}>{statusOf(a)}</span></td>
                  <td>{a.officer === "Unassigned" ? "—" : a.officer}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="pt-empty">{apps.length === 0 ? "No applications registered yet." : "No applications match your search."}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager paged={paged} noun="applications" />
      </section>
    </PortalShell>
  )
}
