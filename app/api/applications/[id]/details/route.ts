import { NextResponse } from "next/server"
import { currentUser } from "@/lib/auth"
import { db } from "@/lib/supabase"
import { canAccess, getApplication, logActivity, type AppRecord } from "@/lib/store"
import { FINAL_STATUSES } from "@/lib/workflow"

export const dynamic = "force-dynamic"

const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
type User = { id: string; role: string; name: string }

// The assigned planning officer completes and edits the applicant details. Management can read them. Nobody else can.
const isUnassigned = (a: AppRecord) => a.allocationStatus !== "Assigned" && (!a.officer || a.officer === "Unassigned")
const canView = (u: User, a: AppRecord) => u.role === "Management" || (u.role === "Planning officer" && canAccess(u, a))
const canEdit = (u: User, a: AppRecord) => u.role === "Planning officer" && canAccess(u, a) && !isUnassigned(a) && !FINAL_STATUSES.includes(a.status)

/**
 * The ID number is typed as letters and digits ONLY (no dashes, spaces or symbols). The system then adds the standard
 * layout itself, so separators can never be doubled. A Zimbabwe national ID such as 63123456A42 is stored as
 * "63-123456 A 42". Passports and other document numbers are stored as typed (uppercase). Empty is fine.
 */
function normaliseIdNumber(v: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, value: "" }
  if (typeof v !== "string") return { ok: false, error: "Enter a valid ID number, or leave it empty." }
  const raw = v.trim()
  if (!raw) return { ok: true, value: "" }
  if (/[^A-Za-z0-9]/.test(raw)) return { ok: false, error: "The ID number can only contain letters and digits. Do not type dashes or spaces." }
  const t = raw.toUpperCase()
  const zw = /^(\d{2})(\d{5,8})([A-Z])(\d{2})$/.exec(t)
  if (zw) return { ok: true, value: `${zw[1]}-${zw[2]} ${zw[3]} ${zw[4]}` }
  if (/^[A-Z0-9]{5,20}$/.test(t) && /\d/.test(t)) return { ok: true, value: t }
  return { ok: false, error: "Enter a valid ID number using letters and digits only (for example 63123456A42), or leave it empty." }
}

async function payload(user: User, app: AppRecord) {
  const x = await db().from("applications").select("applicant_id_number,details_completed_at,details_completed_by").eq("id", app.id).single()
  if (x.error) throw x.error
  return {
    details: {
      applicant: app.detailsIncomplete ? "" : app.applicant, idNumber: x.data.applicant_id_number ?? "", email: app.email ?? "", phone: app.phone ?? "", notes: app.description ?? "",
      completed: !app.detailsIncomplete, completedAt: x.data.details_completed_at ?? null, completedBy: x.data.details_completed_by ?? null,
    },
    canEdit: canEdit(user, app),
  }
}
const hint = (err: any) => `Could not save: ${err?.message || "unknown error"}. If this mentions a missing column, run migration-013.`

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser(); if (!user) return fail("Unauthorized", 401)
  try {
    const app = await getApplication((await ctx.params).id)
    if (!app) return fail("Application not found", 404)
    if (!canView(user, app)) return fail("Forbidden", 403)
    return NextResponse.json(await payload(user, app))
  } catch (err: any) { console.error("details load failed:", err?.message || err); return fail(hint(err), 500) }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser(); if (!user) return fail("Unauthorized", 401)
  try {
    const app = await getApplication((await ctx.params).id)
    if (!app) return fail("Application not found", 404)
    if (!canView(user, app)) return fail("Forbidden", 403)
    if (!canEdit(user, app)) return fail("Only the officer this application is assigned to can complete or edit the applicant details, and not once it is closed.", 403)

    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const applicant = String(body.applicant ?? "").trim().replace(/\s+/g, " ")
    if (applicant.length < 2 || applicant.length > 120) return fail("Enter the applicant’s full name (2 to 120 characters).")
    const email = String(body.email ?? "").trim()
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return fail("Enter a valid email address, or leave it empty.")
    const phone = String(body.phone ?? "").trim()
    if (phone && !/^[0-9+()\-\s]{7,20}$/.test(phone)) return fail("Enter a valid phone number, or leave it empty.")
    const notes = String(body.notes ?? "").trim()
    if (notes.length > 2000) return fail("Keep the notes under 2000 characters.")
    const id = normaliseIdNumber(body.idNumber)
    if (!id.ok) return fail(id.error)

    const wasIncomplete = app.detailsIncomplete
    const row: Record<string, unknown> = { applicant, email, phone, description: notes, applicant_id_number: id.value || null }
    if (wasIncomplete) { row.details_completed_at = new Date().toISOString(); row.details_completed_by = user.name } // only the first time
    const { error } = await db().from("applications").update(row).eq("id", app.id)
    if (error) throw error
    await logActivity(user.name, wasIncomplete ? "completed the applicant details for" : "updated the applicant details for", app.reference)

    const fresh = await getApplication(app.id)
    return NextResponse.json(await payload(user, fresh ?? app))
  } catch (err: any) { console.error("details save failed:", err?.message || err); return fail(hint(err), 500) }
}
