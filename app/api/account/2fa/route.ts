import { NextResponse } from "next/server"
import { checkPassword, currentUser, findUserById } from "@/lib/auth"
import { beginSetup, checkCode, clearTwoFactor, enableTotp, generateRecoveryCodes, LOCK_MINUTES, recoveryCodesLeft } from "@/lib/twofa"
import { logActivity } from "@/lib/store"

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const codeError = (r: { reason: string; attemptsLeft?: number }) =>
  r.reason === "locked" || (r.reason === "invalid" && (r.attemptsLeft ?? 1) <= 0) ? bad(`Too many incorrect codes. Try again in ${LOCK_MINUTES} minutes.`, 429)
  : r.reason === "not-set-up" ? bad("Start the setup again.", 409)
  : bad(`That code is not correct. ${r.attemptsLeft ?? 0} ${(r.attemptsLeft ?? 0) === 1 ? "attempt" : "attempts"} left.`)

// Each signed-in person manages their OWN two-factor authentication here.
export async function GET() {
  const actor = await currentUser(); if (!actor) return bad("Unauthorized", 401)
  try {
    const user = await findUserById(actor.id); if (!user) return bad("Unauthorized", 401)
    return NextResponse.json({ enabled: user.totpEnabled, recoveryCodesLeft: user.totpEnabled ? await recoveryCodesLeft(user.id) : 0 })
  } catch { return bad("Could not load your security settings.", 500) }
}

export async function POST(req: Request) {
  const actor = await currentUser(); if (!actor) return bad("Unauthorized", 401)
  try {
    const user = await findUserById(actor.id); if (!user) return bad("Unauthorized", 401)
    const body = await req.json()

    if (body.action === "setup") {
      if (user.totpEnabled) return bad("Two-factor authentication is already on.", 409)
      return NextResponse.json(await beginSetup({ id: user.id, email: user.email }))
    }

    if (body.action === "confirm") {
      if (user.totpEnabled) return bad("Two-factor authentication is already on.", 409)
      if (typeof body.code !== "string" || !body.code.trim()) return bad("Enter the 6-digit code from your app.")
      const r = await checkCode(user.id, body.code, { enabled: false })
      if (!r.ok) return codeError(r)
      const recoveryCodes = await generateRecoveryCodes(user.id) // codes first, so nobody is switched on without them
      await enableTotp(user.id)
      await logActivity(actor.name, "turned on two-factor authentication", actor.email)
      return NextResponse.json({ recoveryCodes })
    }

    if (body.action === "disable") {
      if (!user.totpEnabled) return bad("Two-factor authentication is not on.")
      if (typeof body.password !== "string" || !checkPassword(body.password, user.passwordSalt, user.passwordHash)) return bad("Your password is not correct.")
      if (typeof body.code !== "string" || !body.code.trim()) return bad("Enter a code from your app or a recovery code.")
      const r = await checkCode(user.id, body.code, { enabled: true, allowRecovery: true })
      if (!r.ok) return codeError(r)
      await clearTwoFactor(user.id)
      await logActivity(actor.name, "turned off two-factor authentication", actor.email)
      return NextResponse.json({ ok: true })
    }

    return bad("Unknown action.")
  } catch { return bad("Could not update your security settings.", 500) }
}
