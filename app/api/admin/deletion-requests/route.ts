import { NextResponse } from "next/server"
import { currentUser, readUsers } from "@/lib/auth"
import { createRequest, decideRequest, getRequest, isLastManagement, listByStatus, OpenRequestExistsError } from "@/lib/deletion-requests"
import { logActivity } from "@/lib/store"

// Management is the Director-level role: it approves or rejects. Senior officers only ask.

export async function GET() {
  const actor = await currentUser()
  if (!actor || (actor.role !== "Management" && actor.role !== "Senior officer")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try { return NextResponse.json({ requests: await listByStatus(["pending"]) }) }
  catch (e) { console.error("Deletion requests unavailable (has migration-011 been run?):", e); return NextResponse.json({ error: "Could not load deletion requests." }, { status: 500 }) }
}

// Senior officer: ask for an account to be deleted.
export async function POST(req: Request) {
  const actor = await currentUser(); if (!actor || actor.role !== "Senior officer") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { userId, reason } = await req.json()
    if (typeof userId !== "string" || !userId) return NextResponse.json({ error: "Choose a user." }, { status: 400 })
    const why = typeof reason === "string" ? reason.trim() : ""
    if (why.length < 5) return NextResponse.json({ error: "Give a reason of at least 5 characters." }, { status: 400 })
    if (why.length > 500) return NextResponse.json({ error: "Keep the reason under 500 characters." }, { status: 400 })
    if (userId === actor.id) return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 })
    const users = await readUsers()
    const target = users.find(u => u.id === userId)
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 })
    if (isLastManagement(users, userId)) return NextResponse.json({ error: "The last Management account cannot be deleted." }, { status: 400 })
    const request = await createRequest({ targetId: target.id, targetName: target.name, targetEmail: target.email, targetRole: target.role, requestedById: actor.id, requestedBy: actor.name, reason: why })
    await logActivity(actor.name, `requested deletion of ${target.name}'s account (reason: ${why.slice(0, 200)})`, target.email)
    return NextResponse.json({ request }, { status: 201 })
  } catch (e) {
    if (e instanceof OpenRequestExistsError) return NextResponse.json({ error: e.message }, { status: 409 })
    return NextResponse.json({ error: "Could not send the deletion request." }, { status: 500 })
  }
}

// Management: approve or reject a pending request.
export async function PATCH(req: Request) {
  const actor = await currentUser(); if (!actor || actor.role !== "Management") return NextResponse.json({ error: "Only Management can decide deletion requests." }, { status: 401 })
  try {
    const { id, decision } = await req.json()
    if (typeof id !== "string" || !["approve", "reject"].includes(decision)) return NextResponse.json({ error: "Invalid request." }, { status: 400 })
    const existing = await getRequest(id)
    if (!existing) return NextResponse.json({ error: "Request not found" }, { status: 404 })
    if (existing.status !== "pending") return NextResponse.json({ error: "This request has already been decided." }, { status: 409 })
    if (existing.targetId === actor.id) return NextResponse.json({ error: "You cannot decide a request to delete your own account." }, { status: 400 })
    const approve = decision === "approve"
    const updated = await decideRequest(id, approve ? "approved" : "rejected", actor.name)
    if (!updated) return NextResponse.json({ error: "This request has already been decided." }, { status: 409 })
    await logActivity(actor.name, approve ? `approved the deletion of ${existing.targetName}'s account, requested by ${existing.requestedBy}` : `rejected the deletion request for ${existing.targetName}'s account, requested by ${existing.requestedBy}`, existing.targetEmail)
    return NextResponse.json({ request: updated })
  } catch { return NextResponse.json({ error: "Could not record the decision." }, { status: 500 }) }
}
