import { NextResponse } from "next/server"
import { createSessionToken, findUserById, setSession } from "@/lib/auth"
import { checkCode, clearPending, LOCK_MINUTES, readPending } from "@/lib/twofa"
import { logActivity } from "@/lib/store"
import { roleHome } from "@/lib/role-home"

// Step 2 of sign-in. Only reachable after the password step set the short-lived "pending" cookie.
export async function POST(req: Request) {
  try {
    const id = await readPending()
    if (!id) return NextResponse.json({ error: "Your sign-in expired. Please sign in again.", expired: true }, { status: 401 })
    const { code } = await req.json()
    if (typeof code !== "string" || !code.trim() || code.length > 32) return NextResponse.json({ error: "Enter the 6-digit code from your authenticator app." }, { status: 400 })

    const user = await findUserById(id)
    if (!user || user.status !== "Active" || !user.totpEnabled) { await clearPending(); return NextResponse.json({ error: "Your sign-in expired. Please sign in again.", expired: true }, { status: 401 }) }

    const result = await checkCode(user.id, code, { enabled: true, allowRecovery: true })
    if (!result.ok) {
      const locked = result.reason === "locked" || (result.reason === "invalid" && (result.attemptsLeft ?? 1) <= 0)
      if (locked) {
        await clearPending()
        if (result.reason === "invalid") await logActivity("System", `paused sign-in for ${LOCK_MINUTES} minutes after repeated wrong two-factor codes:`, user.email).catch(() => {})
        return NextResponse.json({ error: `Too many incorrect codes. Try again in ${LOCK_MINUTES} minutes.`, expired: true }, { status: 429 })
      }
      if (result.reason === "not-set-up") { await clearPending(); return NextResponse.json({ error: "Two-factor authentication is not set up for this account. Please sign in again.", expired: true }, { status: 401 }) }
      const left = result.attemptsLeft ?? 0
      return NextResponse.json({ error: `That code is not correct. ${left} ${left === 1 ? "attempt" : "attempts"} left.` }, { status: 401 })
    }

    await clearPending()
    await setSession(createSessionToken({ id: user.id, name: user.name, email: user.email, role: user.role }))
    if (result.usedRecovery) await logActivity(user.name, "signed in using a recovery code", user.email).catch(() => {})
    const redirectTo = roleHome(user.role) // same helper the password step uses, so every role (including Administrator) lands on its own dashboard
    return NextResponse.json({ redirectTo })
  } catch { return NextResponse.json({ error: "Unable to verify the code." }, { status: 500 }) }
}
