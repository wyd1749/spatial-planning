import { NextResponse } from "next/server"
import { createUser, currentUser, deleteUser, EmailExistsError, findUserByEmail, findUserById, hashPassword, readUsers, renameUser, updateUser, type UserRole } from "@/lib/auth"
import { completeFor, findApprovedFor, isLastManagement, latestPerTarget } from "@/lib/deletion-requests"
import { clearTwoFactor } from "@/lib/twofa"
import { logActivity } from "@/lib/store"

const roles: UserRole[] = ["Senior officer", "Management", "Planning officer", "Administrator"]
const strip = ({ passwordHash, passwordSalt, ...safe }: any) => safe

export async function GET() {
  const actor = await currentUser(); if (!actor || actor.role !== "Senior officer") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const users = (await readUsers()).map(strip)
    let deletionRequests: unknown[] = []
    try { deletionRequests = await latestPerTarget() } catch (e) { console.error("Deletion requests unavailable (has migration-011 been run?):", e) }
    return NextResponse.json({ users, deletionRequests })
  }
  catch { return NextResponse.json({ error: "Could not load users." }, { status: 500 }) }
}

export async function POST(req: Request) {
  const actor = await currentUser(); if (!actor || actor.role !== "Senior officer") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { name, email, role, password } = await req.json()
    if (![name, email, role, password].every(v => typeof v === "string" && v.trim())) return NextResponse.json({ error: "All fields are required." }, { status: 400 })
    if (!roles.includes(role)) return NextResponse.json({ error: "Invalid role." }, { status: 400 })
    if (password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 })
    if (await findUserByEmail(email)) return NextResponse.json({ error: "Email already exists." }, { status: 409 })
    const credential = hashPassword(password)
    const user = await createUser({ name, email, role, passwordSalt: credential.salt, passwordHash: credential.hash })
    await logActivity(actor.name, "created staff account", user.email)
    return NextResponse.json({ user: strip(user) }, { status: 201 })
  } catch (e) {
    if (e instanceof EmailExistsError) return NextResponse.json({ error: "Email already exists." }, { status: 409 })
    return NextResponse.json({ error: "Could not create user." }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const actor = await currentUser(); if (!actor || actor.role !== "Senior officer") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { id, role, status, password, name, resetTwoFactor } = await req.json()
    if (resetTwoFactor !== undefined) {
      // For someone who lost their phone AND their recovery codes. They must set it up again afterwards.
      if (resetTwoFactor !== true) return NextResponse.json({ error: "Invalid request" }, { status: 400 })
      if (id === actor.id) return NextResponse.json({ error: "You cannot reset your own two-factor authentication. Turn it off from your Security page instead." }, { status: 400 })
      const target = await findUserById(id)
      if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 })
      if (!target.totpEnabled) return NextResponse.json({ error: "Two-factor authentication is not turned on for this user." }, { status: 400 })
      await clearTwoFactor(id)
      await logActivity(actor.name, `reset two-factor authentication for ${target.name}`, target.email)
      return NextResponse.json({ user: strip(await findUserById(id)) })
    }
    const patch: { role?: UserRole; status?: "Active" | "Setup pending" | "Locked"; passwordSalt?: string; passwordHash?: string } = {}
    if (role !== undefined) { if (!roles.includes(role)) return NextResponse.json({ error: "Invalid role" }, { status: 400 }); patch.role = role }
    if (status !== undefined) {
      if (!["Active", "Setup pending", "Locked"].includes(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 })
      if (id === actor.id && status !== "Active") return NextResponse.json({ error: "You cannot lock or disable your own account." }, { status: 400 })
      patch.status = status
    }
    if (password !== undefined) {
      if (typeof password !== "string" || password.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 })
      const credential = hashPassword(password)
      patch.passwordSalt = credential.salt; patch.passwordHash = credential.hash
    }
    let newName: string | undefined
    if (name !== undefined) {
      if (typeof name !== "string") return NextResponse.json({ error: "Invalid name" }, { status: 400 })
      newName = name.trim().replace(/\s+/g, " ")
      if (newName.length < 2 || newName.length > 80) return NextResponse.json({ error: "Name must be between 2 and 80 characters." }, { status: 400 })
    }
    const hasPatch = Object.keys(patch).length > 0
    if (!hasPatch && newName === undefined) return NextResponse.json({ error: "Nothing to update." }, { status: 400 })

    // Rename: the staff record AND the officer name on their applications change together (one database transaction).
    let renamed: { oldName: string; applications: number } | null = null
    if (newName !== undefined) {
      const wanted = newName
      const all = await readUsers()
      const target = all.find(u => u.id === id)
      if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 })
      if (target.name === wanted) return NextResponse.json({ error: "That is already this user's name." }, { status: 400 })
      // Applications are matched to officers by name, so two users must never share one.
      if (all.some(u => u.id !== id && u.name.trim().toLowerCase() === wanted.toLowerCase())) return NextResponse.json({ error: "Another user already has that name. Names must be unique because applications are assigned by name." }, { status: 409 })
      renamed = await renameUser(id, wanted)
      if (!renamed) return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const user = hasPatch ? await updateUser(id, patch) : await findUserById(id)
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })
    if (renamed) await logActivity(actor.name, `renamed ${renamed.oldName} to ${user.name}`, user.email)
    if (hasPatch) await logActivity(actor.name, password !== undefined ? "reset the password for" : status === "Locked" ? "locked the account of" : status === "Active" ? "unlocked the account of" : "updated staff account", user.email)
    return NextResponse.json({ user: strip(user), applicationsUpdated: renamed?.applications ?? 0 })
  } catch { return NextResponse.json({ error: "Unable to update account" }, { status: 500 }) }
}

// Deleting is only the FINAL step: it needs an approved request from Management first.
export async function DELETE(req: Request) {
  const actor = await currentUser(); if (!actor || actor.role !== "Senior officer") return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { id } = await req.json()
    if (id === actor.id) return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 })
    const users = await readUsers()
    const target = users.find(u => u.id === id)
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 })
    if (isLastManagement(users, id)) return NextResponse.json({ error: "The last Management account cannot be deleted." }, { status: 400 })
    const approval = await findApprovedFor(id)
    if (!approval) return NextResponse.json({ error: "Deleting an account needs Management's approval first. Send a deletion request." }, { status: 403 })
    if (!(await deleteUser(id))) return NextResponse.json({ error: "User not found" }, { status: 404 })
    await completeFor(id).catch(e => console.error("Could not close the deletion request:", e))
    // The session check in lib/auth.ts re-reads the account on every request, so the deleted user is signed out immediately.
    await logActivity(actor.name, `deleted the account of ${target.name} (approved by ${approval.decidedBy})`, target.email)
    return NextResponse.json({ ok: true })
  } catch { return NextResponse.json({ error: "Unable to delete account" }, { status: 500 }) }
}
