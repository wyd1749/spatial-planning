import { NextResponse } from "next/server"
import { currentUser } from "@/lib/auth"
import { db } from "@/lib/supabase"
import { addNote, canAccess, listApplications, logActivity } from "@/lib/store"
import { FINAL_STATUSES, normStage } from "@/lib/workflow"

export const dynamic = "force-dynamic"
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
const SENT_BACK = "Sent back to the Director"
const REASSIGN = "Reassignment requested"
const isAssignedTo = (name?: string | null) => !!name && name !== "Unassigned"
const afterColon = (t: string) => String(t).replace(/^[^:]*:\s*/, "")
const latestNote = (notes: any[] | null | undefined, prefix: string) =>
  (notes ?? []).filter(n => String(n.text).startsWith(prefix)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]

type Officer = { id: string; name: string }
async function activeOfficers(): Promise<Officer[]> {
  const { data, error } = await db().from("staff_users").select("id,name").eq("role", "Planning officer").eq("status", "Active").order("name", { ascending: true })
  if (error) throw error
  return (data ?? []) as Officer[]
}

// Director (Management): the queue, every officer's workload, and the choices waiting for the Administrator.
// Administrator: only the Director's choices waiting to be assigned.
export async function GET() {
  const user = await currentUser()
  if (!user || (user.role !== "Management" && user.role !== "Administrator")) return fail("Unauthorized", 401)
  try {
    const pend = await db().from("applications")
      .select("id,reference,type,stand,officer,registered_by,received,allocation_status,selected_officer_id,selected_by,selected_at,created_at,case_notes(text,created_at)")
      .in("allocation_status", ["Unallocated", "Officer selected"]).order("created_at", { ascending: true })
    if (pend.error) throw pend.error
    const rows = (pend.data ?? []) as any[]
    const officers = await activeOfficers()
    const nameOf = (id: string | null) => officers.find(o => o.id === id)?.name ?? null

    // "Officer selected" covers both a brand-new application and a reassignment (the application already has an officer).
    const chosen = rows.filter(r => r.allocation_status === "Officer selected").map(r => {
      const re = isAssignedTo(r.officer) ? latestNote(r.case_notes, REASSIGN) : null
      return {
        id: r.id, reference: r.reference, type: r.type, stand: r.stand, registeredBy: r.registered_by, received: r.received,
        selectedOfficerId: r.selected_officer_id, selectedOfficer: nameOf(r.selected_officer_id), selectedBy: r.selected_by, selectedAt: r.selected_at,
        currentOfficer: isAssignedTo(r.officer) ? r.officer : null, reassignReason: re ? afterColon(re.text) : null,
      }
    })
    const waitingRows = rows.filter(r => r.allocation_status === "Unallocated")
    if (user.role === "Administrator") return NextResponse.json({ chosen, waitingForDirector: waitingRows.length })

    const waiting = waitingRows.map(r => {
      const back = latestNote(r.case_notes, SENT_BACK)
      return { id: r.id, reference: r.reference, type: r.type, stand: r.stand, registeredBy: r.registered_by, received: r.received, sentBack: back ? afterColon(back.text) : null }
    })

    // Workload: every open application with an officer (a pending reassignment still counts for the current officer).
    const pendingTo = new Map(chosen.filter(c => c.currentOfficer).map(c => [c.id, c.selectedOfficer]))
    const apps = await listApplications({ forUser: user, limit: 1000 })
    const open = apps.filter(a => isAssignedTo(a.officer) && !FINAL_STATUSES.includes(a.status))
    const workload = officers.map(o => {
      const mine = open.filter(a => canAccess({ role: "Planning officer", name: o.name }, a)).map(a => {
        const due = Date.parse(a.due || "")
        // If the Administrator sent a reassignment back, show why, until the Director acts again.
        const notes = (a.notes ?? []).map(n => ({ text: n.text, created_at: n.createdAt }))
        const last = notes.filter(n => [REASSIGN, SENT_BACK, "Reassigned from", "Reassignment cancelled"].some(p => n.text.startsWith(p))).sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))[0]
        const sentBack = last && last.text.startsWith(SENT_BACK) && notes.some(n => n.text.startsWith(REASSIGN)) ? afterColon(last.text) : null
        return { id: a.id, reference: a.reference, type: a.type, stand: a.stand, stage: normStage(a.stage), status: a.status, due: a.due, overdue: !Number.isNaN(due) && Date.now() > due + 86400000, reassigningTo: pendingTo.get(a.id) ?? null, sentBack }
      })
      return { id: o.id, name: o.name, open: mine.length, overdue: mine.filter(m => m.overdue).length, apps: mine }
    })
    return NextResponse.json({ officers: workload, waiting, chosen })
  } catch (e: any) {
    console.error("assignments load failed:", e?.message || e)
    return fail("Could not load assignments. If this mentions a missing column, run migration-013.", 500)
  }
}

export async function POST(req: Request) {
  const user = await currentUser()
  if (!user || (user.role !== "Management" && user.role !== "Administrator")) return fail("Unauthorized", 401)
  try {
    const b = await req.json().catch(() => ({})) as Record<string, any>
    if (typeof b.applicationId !== "string") return fail("Missing application.")
    const found = await db().from("applications").select("id,reference,status,officer,allocation_status,selected_officer_id").eq("id", b.applicationId).maybeSingle()
    if (found.error) throw found.error
    const app = found.data as any
    if (!app) return fail("Application not found", 404)
    const clearSel = { selected_officer_id: null, selected_by: null, selected_at: null }
    const hasOfficer = isAssignedTo(app.officer)

    if (b.action === "select") { // Director picks (or changes) the officer for a new application, or for a pending reassignment
      if (user.role !== "Management") return fail("Only the Director chooses the officer.", 403)
      if (!["Unallocated", "Officer selected"].includes(app.allocation_status)) return fail("This application is already assigned.", 409)
      const officer = (await activeOfficers()).find(o => o.id === b.officerId)
      if (!officer) return fail("Choose an active planning officer.")
      if (hasOfficer && officer.name.trim().toLowerCase() === String(app.officer).trim().toLowerCase()) return fail("That officer already has this application. Choose someone else.")
      const upd = await db().from("applications").update({ selected_officer_id: officer.id, selected_by: user.name, selected_at: new Date().toISOString(), allocation_status: "Officer selected" })
        .eq("id", app.id).in("allocation_status", ["Unallocated", "Officer selected"]).select("id")
      if (upd.error) throw upd.error
      if (!upd.data?.length) return fail("This application was just assigned. Refresh the page.", 409)
      await logActivity(user.name, `chose ${officer.name} to work on`, app.reference)

    } else if (b.action === "reassign") { // Director moves an already-assigned, still-open application to another officer
      if (user.role !== "Management") return fail("Only the Director can reassign an application.", 403)
      if (app.allocation_status !== "Assigned" || !hasOfficer) return fail("Only an application that is already with an officer can be reassigned.", 409)
      if (FINAL_STATUSES.includes(app.status)) return fail("This application is finished and can’t be reassigned.", 409)
      const reason = String(b.reason ?? "").trim()
      if (reason.length < 5) return fail("Give a reason for the reassignment, for example that the officer is on leave.")
      const officer = (await activeOfficers()).find(o => o.id === b.officerId)
      if (!officer) return fail("Choose an active planning officer.")
      if (officer.name.trim().toLowerCase() === String(app.officer).trim().toLowerCase()) return fail("That officer already has this application. Choose someone else.")
      const upd = await db().from("applications").update({ selected_officer_id: officer.id, selected_by: user.name, selected_at: new Date().toISOString(), allocation_status: "Officer selected" })
        .eq("id", app.id).eq("allocation_status", "Assigned").select("id")
      if (upd.error) throw upd.error
      if (!upd.data?.length) return fail("This application was just changed. Refresh the page.", 409)
      await addNote(app.id, `${REASSIGN}: ${reason}`, user.name)
      await logActivity(user.name, `asked to move the application from ${app.officer} to ${officer.name}:`, app.reference)

    } else if (b.action === "cancel_reassign") { // Director changes their mind before the Administrator acts
      if (user.role !== "Management") return fail("Only the Director can cancel a reassignment.", 403)
      if (app.allocation_status !== "Officer selected" || !hasOfficer) return fail("There is no reassignment waiting for this application.", 409)
      const upd = await db().from("applications").update({ allocation_status: "Assigned", ...clearSel }).eq("id", app.id).eq("allocation_status", "Officer selected").select("id")
      if (upd.error) throw upd.error
      if (!upd.data?.length) return fail("This application was already changed. Refresh the page.", 409)
      await addNote(app.id, `Reassignment cancelled by ${user.name}. The application stays with ${app.officer}.`, user.name)
      await logActivity(user.name, "cancelled the reassignment of", app.reference)

    } else if (b.action === "assign") { // Administrator assigns the officer the Director chose, and nobody else
      if (user.role !== "Administrator") return fail("Only the Administrator assigns applications.", 403)
      if (app.allocation_status !== "Officer selected" || !app.selected_officer_id) return fail("The Director has not chosen an officer for this application.", 409)
      const officer = (await activeOfficers()).find(o => o.id === app.selected_officer_id)
      if (!officer) return fail("The officer the Director chose is not available any more. Send it back to the Director.", 409)
      const upd = await db().from("applications").update({ officer: officer.name, allocation_status: "Assigned", assigned_by: user.name, assigned_at: new Date().toISOString() })
        .eq("id", app.id).eq("allocation_status", "Officer selected").select("id")
      if (upd.error) throw upd.error
      if (!upd.data?.length) return fail("This application was already assigned or changed. Refresh the page.", 409)
      if (hasOfficer) {
        await addNote(app.id, `Reassigned from ${app.officer} to ${officer.name} by ${user.name}.`, user.name)
        await logActivity(user.name, `reassigned the application from ${app.officer} to ${officer.name}:`, app.reference)
      } else await logActivity(user.name, `assigned the application to ${officer.name}:`, app.reference)

    } else if (b.action === "send_back") { // Administrator returns the Director's choice with a reason
      if (user.role !== "Administrator") return fail("Only the Administrator can send a choice back.", 403)
      const reason = String(b.reason ?? "").trim()
      if (reason.length < 5) return fail("Give a reason for sending it back to the Director.")
      if (app.allocation_status !== "Officer selected") return fail("This application is not waiting for assignment.", 409)
      // A new application goes back to the Director's queue; a reassignment goes back to the officer who still has it.
      const upd = await db().from("applications").update({ allocation_status: hasOfficer ? "Assigned" : "Unallocated", ...clearSel }).eq("id", app.id).eq("allocation_status", "Officer selected").select("id")
      if (upd.error) throw upd.error
      if (!upd.data?.length) return fail("This application was already changed. Refresh the page.", 409)
      await addNote(app.id, `${SENT_BACK} by ${user.name}: ${reason}`, user.name)
      await logActivity(user.name, "sent the officer choice back to the Director for", app.reference)
    } else return fail("Unknown action.")
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    console.error("assignment action failed:", e?.message || e)
    return fail("Could not save. If this mentions a missing column, run migration-013.", 500)
  }
}
