"use client"

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { ArrowRight, ChevronDown, Download, FileSpreadsheet, FilePlus2, Mail, KeyRound, LockKeyhole, LockKeyholeOpen, Pencil, Plus, Search, ShieldCheck, ShieldOff, SlidersHorizontal, Trash2, Users, X } from "lucide-react"
import { useLiveTick } from "@/lib/live"
import ReportPreview, { tally, withColors, type RPCell } from "@/components/report-preview"
import { Pager, usePaged } from "@/components/pagination"
import { CardHead, PortalShell, firstName, initials, useGreeting, type StatItem } from "@/components/portal"

type StaffRole = "Senior officer" | "Management" | "Planning officer" | "Administrator"
type StaffMember = { id: number | string; name: string; email: string; role: StaffRole; status: "Active" | "Setup pending" | "Locked"; totpEnabled?: boolean }

type DeletionRequest = { id: string; targetId: string; status: "pending" | "approved" | "rejected"; reason: string; requestedBy: string; decidedBy: string | null }

// A rejection is a one-time notice: it shows until the page is refreshed, then it clears.
const SEEN_KEY = "seen-deletion-rejections"
const readSeen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") } catch { return [] } }
const writeSeen = (ids: string[]) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-200))) } catch {} }

/** Small modal used by the password, rename and deletion-request boxes. */
function Dialog({ label, onClose, onSubmit, children }: { label: string; onClose: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", background: "rgba(15,30,60,.45)", padding: 16 }}>
      <form className="pt-card" onClick={e => e.stopPropagation()} onSubmit={onSubmit} style={{ width: "min(420px,100%)" }}>{children}</form>
    </div>
  )
}

const roleDescriptions: Record<StaffRole, string> = {
  "Senior officer": "Create staff accounts and assign roles",
  Management: "Review applications and team workload",
  "Planning officer": "Work on assigned applications and consultations",
  Administrator: "Register new applications and assign them to officers",
}
const AVATARS = ["#5b7aa8", "#1e9a3f", "#f08a14", "#7a45c9"]

export default function SeniorDashboard({ seniorName }: { seniorName: string }) {
  const greeting = useGreeting()
  const tick = useLiveTick()
  const [staff, setStaff] = useState<StaffMember[]>([])
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<StaffRole>("Planning officer")
  const [query, setQuery] = useState("")
  const [roleFilter, setRoleFilter] = useState("all")
  const [notice, setNotice] = useState("")
  const [showForm, setShowForm] = useState(true)
  const [preview, setPreview] = useState(false)
  const [resetFor, setResetFor] = useState<StaffMember | null>(null)
  const [newPw, setNewPw] = useState("")
  const [busy, setBusy] = useState(false)
  const [requests, setRequests] = useState<DeletionRequest[]>([])
  const [renameFor, setRenameFor] = useState<StaffMember | null>(null)
  const [newName, setNewName] = useState("")
  const [deleteFor, setDeleteFor] = useState<StaffMember | null>(null)
  const [reason, setReason] = useState("")

  useEffect(() => {
    fetch("/api/admin/users").then(r => r.ok ? r.json() : Promise.reject()).then(data => { setStaff(data.users.map((u: any) => ({ ...u, status: u.status || "Active" }))); 
      const incoming: DeletionRequest[] = data.deletionRequests || []
      const seen = readSeen()
      setRequests(current => {
        const shownNow = new Set(current.filter(r => r.status === "rejected").map(r => r.id))
        return incoming.filter(r => r.status !== "rejected" || shownNow.has(r.id) || !seen.includes(r.id))
      })
      writeSeen([...seen, ...incoming.filter(r => r.status === "rejected").map(r => r.id)])
    })
      .catch(() => setNotice("Could not load saved users. Ensure you are signed in as Senior Officer."))
  }, [tick])

  const requestOf = (id: number | string) => requests.find(r => String(r.targetId) === String(id))
  const filtered = useMemo(() => staff.filter(m => `${m.name} ${m.email} ${m.role}`.toLowerCase().includes(query.toLowerCase()) && (roleFilter === "all" || m.role === roleFilter)), [staff, query, roleFilter])
  const paged = usePaged(filtered, `${query}|${roleFilter}`) // 8 users per page

  const sheet = (() => {
    const columns = ["Name", "Email", "Role", "Status"]
    const cells: RPCell[][] = staff.map(u => [u.name, u.email, u.role, u.status])
    return { columns, cells, summaries: [
      { title: "By role", kind: "stack" as const, items: withColors(tally(staff.map(u => u.role))) },
      { title: "By account status", kind: "stack" as const, items: withColors(tally(staff.map(u => u.status))) },
    ] }
  })()
  function exportUsersCSV() {
    const csv = ["name,email,role,status", ...staff.map(u => `"${u.name}","${u.email}","${u.role}","${u.status}"`)].join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a"); a.href = url; a.download = "spatial-planning-users.csv"; a.click(); URL.revokeObjectURL(url)
  }

  async function addStaffMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, role, password }) })
      const result = await response.json()
      if (!response.ok) { setNotice(result.error || "Unable to create user."); return }
      setStaff(current => [...current, { ...result.user, status: "Active" }])
      setNotice(`${name.trim()} was created successfully with ${role} access.`)
      setName(""); setEmail(""); setPassword("")
    } catch { setNotice("Unable to connect to the account service.") }
  }

  async function changeRole(id: number | string, nextRole: StaffRole) {
    const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, role: nextRole }) })
    const result = await response.json()
    if (!response.ok) { setNotice(result.error || "Role update failed."); return }
    setStaff(current => current.map(m => m.id === id ? { ...m, role: nextRole } : m))
    setNotice("Role saved to the accounts JSON file.")
  }

  async function toggleLock(member: StaffMember) {
    const next = member.status === "Locked" ? "Active" : "Locked"
    if (next === "Locked" && !confirm(`Lock ${member.name}'s account? They will be signed out and unable to sign in until you unlock it.`)) return
    const res = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: member.id, status: next }) })
    const out = await res.json()
    if (!res.ok) { setNotice(out.error || "Could not update the account."); return }
    setStaff(current => current.map(m => m.id === member.id ? { ...m, status: next } : m))
    setNotice(next === "Locked" ? `${member.name}'s account is now locked.` : `${member.name}'s account is unlocked.`)
  }

  async function resetPassword(event: FormEvent) {
    event.preventDefault()
    if (!resetFor) return
    setBusy(true)
    try {
      const res = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: resetFor.id, password: newPw }) })
      const out = await res.json()
      if (!res.ok) { setNotice(out.error || "Could not change the password."); return }
      setNotice(`Password changed for ${resetFor.name}. Share it with them privately.`)
      setResetFor(null); setNewPw("")
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  async function renameMember(event: FormEvent) {
    event.preventDefault()
    if (!renameFor) return
    setBusy(true)
    try {
      const res = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: renameFor.id, name: newName }) })
      const out = await res.json()
      if (!res.ok) { setNotice(out.error || "Could not rename the user."); return }
      const n: number = out.applicationsUpdated ?? 0
      setStaff(current => current.map(m => m.id === renameFor.id ? { ...m, name: out.user.name } : m))
      setNotice(`Renamed ${renameFor.name} to ${out.user.name}.${n ? ` ${n} ${n === 1 ? "application now shows" : "applications now show"} the new name.` : ""}`)
      setRenameFor(null)
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  async function requestDeletion(event: FormEvent) {
    event.preventDefault()
    if (!deleteFor) return
    setBusy(true)
    try {
      const res = await fetch("/api/admin/deletion-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: deleteFor.id, reason }) })
      const out = await res.json()
      if (!res.ok) { setNotice(out.error || "Could not send the deletion request."); return }
      setRequests(current => [out.request, ...current.filter(r => String(r.targetId) !== String(deleteFor.id))])
      setNotice(`Deletion request for ${deleteFor.name} sent to Management for approval.`)
      setDeleteFor(null); setReason("")
    } catch { setNotice("Unable to connect to the account service.") } finally { setBusy(false) }
  }

  async function finishDelete(member: StaffMember) {
    if (!confirm(`Permanently delete ${member.name}'s account? This cannot be undone and they will be signed out immediately.`)) return
    try {
      const res = await fetch("/api/admin/users", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: member.id }) })
      const out = await res.json()
      if (!res.ok) { setNotice(out.error || "Could not delete the account."); return }
      setStaff(current => current.filter(m => m.id !== member.id))
      setRequests(current => current.filter(r => String(r.targetId) !== String(member.id)))
      setNotice(`${member.name}'s account was deleted.`)
    } catch { setNotice("Unable to connect to the account service.") }
  }

  async function resetTwoFactor(member: StaffMember) {
    if (!confirm(`Reset two-factor authentication for ${member.name}? Use this only if they lost their phone and recovery codes. They will sign in with just their password until they set it up again.`)) return
    try {
      const res = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: member.id, resetTwoFactor: true }) })
      const out = await res.json()
      if (!res.ok) { setNotice(out.error || "Could not reset two-factor authentication."); return }
      setStaff(current => current.map(m => m.id === member.id ? { ...m, totpEnabled: false } : m))
      setNotice(`Two-factor authentication was reset for ${member.name}. Ask them to set it up again.`)
    } catch { setNotice("Unable to connect to the account service.") }
  }

  const stats: StatItem[] = [
    { key: "users", label: "Department Users", value: staff.length, tone: "blue", icon: Users },
    { key: "active", label: "Active Accounts", value: staff.filter(m => m.status === "Active").length, tone: "green", icon: ShieldCheck },
    { key: "pending", label: "Setup Pending", value: staff.filter(m => m.status === "Setup pending").length, tone: "orange", icon: Mail },
    { key: "roles", label: "Roles Available", value: 4, tone: "purple", icon: SlidersHorizontal },
  ]

  return (
    <PortalShell role="Senior officer" name={seniorName} notice={notice} onDismiss={() => setNotice("")}
      eyebrow="DEPARTMENT ADMINISTRATION" title={`${greeting}, ${firstName(seniorName)}.`} subtitle="Manage department access and keep the right people in the right workspace."
      actions={<button className="pt-btn pri" onClick={() => { setShowForm(true); document.getElementById("new-staff-form")?.scrollIntoView({ behavior: "smooth", block: "center" }) }}><Plus size={18} />Add a user</button>}
      stats={stats}>
      <div className="pt-grid2" style={{ alignItems: "start" }}>
        <section className="pt-card">
          <CardHead icon={Users} title="Department Users" count={`${staff.length} ${staff.length === 1 ? "user" : "users"}`} sub="Review staff accounts and assign their workspace roles"
            right={<div className="pt-acts"><button className="pt-btn sm" disabled={staff.length === 0} onClick={() => setPreview(true)}><FileSpreadsheet size={16} />Preview</button><button className="pt-btn sm" onClick={exportUsersCSV}><Download size={16} />Export</button></div>} />
          <div className="pt-tools">
            <label className="pt-search"><Search size={18} /><input aria-label="Search users" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, email or role" /></label>
            <label className="pt-sel"><SlidersHorizontal size={16} /><select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} aria-label="Filter by role"><option value="all">All roles</option><option>Senior officer</option><option>Management</option><option>Planning officer</option><option>Administrator</option></select><ChevronDown size={15} /></label>
          </div>
          <div className="pt-tw">
            <table className="pt-table" style={{ minWidth: 620 }}>
              <thead><tr><th>User</th><th>Role</th><th>Account status</th><th style={{ textAlign: "right", paddingRight: 18 }}>Actions</th></tr></thead>
              <tbody>
                {paged.rows.map((m, i) => {
                  const req = requestOf(m.id)
                  const isSelf = m.name === seniorName
                  return (
                  <tr key={m.id}>
                    <td><div className="pt-ucell"><span className="pt-avatar" style={{ background: AVATARS[(paged.from - 1 + i) % 4] }}>{initials(m.name)}</span><span><strong>{m.name}</strong><span className="pt-t2">{m.email}</span></span></div></td>
                    <td><label className="sr-only" htmlFor={`role-${m.id}`}>Role for {m.name}</label><select id={`role-${m.id}`} className="pt-in" style={{ minHeight: 38, width: 170 }} value={m.role} onChange={e => changeRole(m.id, e.target.value as StaffRole)}><option>Senior officer</option><option>Management</option><option>Planning officer</option><option>Administrator</option></select></td>
                    <td><div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                      <span className={`pt-pill ${m.status === "Active" ? "green" : "amber"}`} style={m.status === "Locked" ? { background: "#fee2e2", color: "#b91c1c" } : undefined}>{m.status}</span>
                      {m.totpEnabled && <span className="pt-pill green" title="Two-factor authentication is on">2FA on</span>}
                      {req?.status === "pending" && <span className="pt-pill amber" title={`Requested by ${req.requestedBy}: ${req.reason}`}>Deletion pending approval</span>}
                      {req?.status === "approved" && <span className="pt-pill" style={{ background: "#dbeafe", color: "#1d4ed8" }} title={`Approved by ${req.decidedBy}`}>Approved, delete now</span>}
                      {req?.status === "rejected" && <span className="pt-pill" style={{ background: "#f1f5f9", color: "#475569" }} title={`Rejected by ${req.decidedBy}. You can send a new request.`}>Rejected</span>}
                    </div></td>
                    <td><div className="pt-ra">
                      <button aria-label={`Edit name of ${m.name}`} title="Edit name" onClick={() => { setRenameFor(m); setNewName(m.name) }}><Pencil size={17} /></button>
                      {m.totpEnabled && !isSelf && <button aria-label={`Reset two-factor authentication for ${m.name}`} title="Reset two-factor authentication" onClick={() => resetTwoFactor(m)}><ShieldOff size={17} /></button>}
                      <button aria-label={`Change password for ${m.name}`} title="Change password" onClick={() => { setResetFor(m); setNewPw("") }}><KeyRound size={17} /></button>
                      <button aria-label={m.status === "Locked" ? `Unlock ${m.name}` : `Lock ${m.name}`} title={m.status === "Locked" ? "Unlock account" : "Lock account"} disabled={m.role === "Senior officer" && m.name === seniorName} onClick={() => toggleLock(m)}>{m.status === "Locked" ? <LockKeyholeOpen size={17} /> : <LockKeyhole size={17} />}</button>
                      <button
                        aria-label={req?.status === "approved" ? `Delete ${m.name}` : `Request deletion of ${m.name}`}
                        title={isSelf ? "You cannot delete your own account" : req?.status === "pending" ? "Waiting for Management to approve" : req?.status === "approved" ? "Approved: delete this account now" : "Request deletion (needs Management approval)"}
                        disabled={isSelf || req?.status === "pending"}
                        style={req?.status === "approved" ? { color: "#b91c1c" } : undefined}
                        onClick={() => req?.status === "approved" ? finishDelete(m) : (setDeleteFor(m), setReason(""))}><Trash2 size={17} /></button>
                    </div></td>
                  </tr>
                  )
                })}
                {filtered.length === 0 && <tr><td colSpan={4} className="pt-empty">No users match that search.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pager paged={paged} noun="users" />
        </section>

        <section className="pt-card" id="new-staff-form">
          <CardHead icon={FilePlus2} title="Create a user" sub="Create a staff login with a role and password"
            right={<button className="pt-sq" aria-label={showForm ? "Collapse create-user form" : "Expand create-user form"} onClick={() => setShowForm(o => !o)}>{showForm ? <X size={18} /> : <Plus size={18} />}</button>} />
          {showForm && (
            <form className="pt-form" onSubmit={addStaffMember}>
              <label className="pt-field">Full name<input className="pt-in" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Rudo Ncube" required /></label>
              <label className="pt-field">Department email<input className="pt-in" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@department.gov" required /></label>
              <label className="pt-field">Initial password<input className="pt-in" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" required /></label>
              <label className="pt-field">Assign role<select className="pt-in" value={role} onChange={e => setRole(e.target.value as StaffRole)}><option>Planning officer</option><option>Management</option><option>Senior officer</option><option>Administrator</option></select></label>
              <div className="pt-note info"><ShieldCheck size={17} /><span>{roleDescriptions[role]}</span></div>
              <button className="pt-btn pri" type="submit">Create account <ArrowRight size={17} /></button>
            </form>
          )}
        </section>
      </div>
    {preview && <ReportPreview filename="spatial-planning-users.csv" columns={sheet.columns} rows={sheet.cells} summaries={sheet.summaries} onClose={() => setPreview(false)} />}
    {resetFor && (
      <Dialog label="Change password" onClose={() => setResetFor(null)} onSubmit={resetPassword}>
        <CardHead icon={KeyRound} title="Change password" sub={`${resetFor.name} · ${resetFor.email}`} right={<button type="button" className="pt-sq" aria-label="Close" onClick={() => setResetFor(null)}><X size={18} /></button>} />
        <div className="pt-form">
          <label className="pt-field">New password<input className="pt-in" type="text" autoFocus autoComplete="off" minLength={8} required value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="At least 8 characters" /></label>
          <button className="pt-btn pri" type="submit" disabled={busy || newPw.length < 8}>{busy ? "Saving…" : "Save new password"}</button>
        </div>
      </Dialog>
    )}
    {renameFor && (
      <Dialog label="Edit name" onClose={() => setRenameFor(null)} onSubmit={renameMember}>
        <CardHead icon={Pencil} title="Edit name" sub={`${renameFor.name} · ${renameFor.email}`} right={<button type="button" className="pt-sq" aria-label="Close" onClick={() => setRenameFor(null)}><X size={18} /></button>} />
        <div className="pt-form">
          <label className="pt-field">Full name<input className="pt-in" autoFocus autoComplete="off" required minLength={2} maxLength={80} value={newName} onChange={e => setNewName(e.target.value)} /></label>
          <div className="pt-note info"><ShieldCheck size={17} /><span>The name also changes on every application assigned to this officer.</span></div>
          <button className="pt-btn pri" type="submit" disabled={busy || newName.trim().length < 2 || newName.trim() === renameFor.name}>{busy ? "Saving…" : "Save name"}</button>
        </div>
      </Dialog>
    )}
    {deleteFor && (
      <Dialog label="Request account deletion" onClose={() => setDeleteFor(null)} onSubmit={requestDeletion}>
        <CardHead icon={Trash2} title="Request account deletion" sub={`${deleteFor.name} · ${deleteFor.email}`} right={<button type="button" className="pt-sq" aria-label="Close" onClick={() => setDeleteFor(null)}><X size={18} /></button>} />
        <div className="pt-form">
          <div className="pt-note info"><ShieldCheck size={17} /><span>The account stays active until Management approves. You then press Delete to finish.</span></div>
          <label className="pt-field">Reason for deletion<textarea className="pt-in" rows={3} autoFocus required minLength={5} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Officer has left the department" /></label>
          <button className="pt-btn pri" type="submit" disabled={busy || reason.trim().length < 5}>{busy ? "Sending…" : "Send request to Management"}</button>
        </div>
      </Dialog>
    )}
    </PortalShell>
  )
}
