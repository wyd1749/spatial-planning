import "server-only"
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import * as OTPAuth from "otpauth"
import QRCode from "qrcode"
import { db } from "./supabase"

// Set TWOFA_ENCRYPTION_KEY once and never change it: it protects every user's authenticator secret.
// (Falls back to SESSION_SECRET if it is not set.)
const RAW = process.env.TWOFA_ENCRYPTION_KEY || process.env.SESSION_SECRET || (process.env.NODE_ENV !== "production" ? "dev-only-change-this-secret" : "")
if (!RAW) throw new Error("Set TWOFA_ENCRYPTION_KEY (or SESSION_SECRET) in your environment before running in production.")
const ENC_KEY = createHash("sha256").update(`2fa-secret-encryption:${RAW}`).digest()
const MAC_KEY = createHash("sha256").update(`2fa-recovery-and-pending:${RAW}`).digest()

const ISSUER = "Spatial Planning (City of Mutare)"
const PERIOD = 30
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I, easy to read out
export const MAX_CODE_ATTEMPTS = 5
export const LOCK_MINUTES = 15

function encrypt(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", ENC_KEY, iv)
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64")
}
function decrypt(blob: string) {
  const raw = Buffer.from(blob, "base64")
  const d = createDecipheriv("aes-256-gcm", ENC_KEY, raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")
}
const totpFor = (secret: string, label: string) => new OTPAuth.TOTP({ issuer: ISSUER, label, algorithm: "SHA1", digits: 6, period: PERIOD, secret: OTPAuth.Secret.fromBase32(secret) })
const macHex = (v: string) => createHmac("sha256", MAC_KEY).update(v).digest("hex")

type TotpState = { secretEnc: string | null; enabled: boolean; lastStep: number | null }
async function getState(id: string): Promise<TotpState | null> {
  const { data, error } = await db().from("staff_users").select("totp_secret_enc,totp_enabled,totp_last_step").eq("id", id).maybeSingle()
  if (error) throw error
  return data ? { secretEnc: data.totp_secret_enc ?? null, enabled: !!data.totp_enabled, lastStep: data.totp_last_step == null ? null : Number(data.totp_last_step) } : null
}
async function resetAttempts(id: string) {
  const { error } = await db().from("staff_users").update({ totp_failed_attempts: 0, totp_locked_until: null }).eq("id", id)
  if (error) throw error
}

// ---------- setup / enable / disable ----------
/** Creates a NEW secret (not active yet) and the QR code to scan. Two-factor only switches on after the first code is confirmed. */
export async function beginSetup(user: { id: string; email: string }) {
  const secret = new OTPAuth.Secret({ size: 20 }).base32
  const { error } = await db().from("staff_users").update({ totp_secret_enc: encrypt(secret), totp_enabled: false, totp_last_step: null }).eq("id", user.id)
  if (error) throw error
  const qr = await QRCode.toDataURL(totpFor(secret, user.email).toString(), { margin: 1, width: 240 })
  return { secret, qr }
}
export async function enableTotp(id: string) {
  const { error } = await db().from("staff_users").update({ totp_enabled: true, totp_enabled_at: new Date().toISOString() }).eq("id", id)
  if (error) throw error
}
/** Turns two-factor off completely: secret, recovery codes and counters are all removed. */
export async function clearTwoFactor(id: string) {
  const { error } = await db().from("staff_users").update({ totp_secret_enc: null, totp_enabled: false, totp_enabled_at: null, totp_last_step: null, totp_failed_attempts: 0, totp_locked_until: null }).eq("id", id)
  if (error) throw error
  const del = await db().from("staff_recovery_codes").delete().eq("user_id", id)
  if (del.error) throw del.error
}

// ---------- recovery codes ----------
/** Replaces any old codes with 8 new single-use ones. They are shown ONCE; only keyed hashes are stored. */
export async function generateRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: 8 }, () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""))
  const del = await db().from("staff_recovery_codes").delete().eq("user_id", userId)
  if (del.error) throw del.error
  const ins = await db().from("staff_recovery_codes").insert(codes.map(c => ({ user_id: userId, code_hash: macHex(c) })))
  if (ins.error) throw ins.error
  return codes.map(c => `${c.slice(0, 5)}-${c.slice(5)}`)
}
export async function recoveryCodesLeft(userId: string): Promise<number> {
  const { count, error } = await db().from("staff_recovery_codes").select("id", { count: "exact", head: true }).eq("user_id", userId).is("used_at", null)
  if (error) throw error
  return count ?? 0
}

// ---------- checking a code ----------
export type CodeResult =
  | { ok: true; usedRecovery: boolean }
  | { ok: false; reason: "locked" | "invalid" | "not-set-up"; attemptsLeft?: number; lockedUntil?: string | null }

/**
 * Checks a 6-digit app code (or, if allowed, a recovery code). Every call counts as an attempt
 * BEFORE it is checked; 5 wrong tries pause the account for 15 minutes. An app code can only be used once.
 * `enabled` is the state the account must be in: false while confirming a new setup, true when signing in or turning off.
 */
export async function checkCode(userId: string, input: string, opts: { enabled: boolean; allowRecovery?: boolean }): Promise<CodeResult> {
  const gate = await db().rpc("totp_begin_attempt", { p_id: userId, p_max: MAX_CODE_ATTEMPTS, p_lock_minutes: LOCK_MINUTES })
  if (gate.error) throw gate.error
  const g = gate.data as { allowed?: boolean; locked_until?: string | null; attempts?: number } | null
  if (!g || !g.allowed) return { ok: false, reason: "locked", lockedUntil: g?.locked_until ?? null }
  const attemptsLeft = Math.max(0, MAX_CODE_ATTEMPTS - (g.attempts ?? MAX_CODE_ATTEMPTS))
  const fail = (): CodeResult => ({ ok: false, reason: "invalid", attemptsLeft })

  const state = await getState(userId)
  if (!state || !state.secretEnc || state.enabled !== opts.enabled) return { ok: false, reason: "not-set-up" }

  const cleaned = input.trim()
  const digits = cleaned.replace(/\s/g, "")
  if (/^\d{6}$/.test(digits)) {
    const delta = totpFor(decrypt(state.secretEnc), "user").validate({ token: digits, window: 1 })
    if (delta === null) return fail()
    const step = Math.floor(Date.now() / 1000 / PERIOD) + delta
    // Claim this 30-second step; if it was already used (or an older one is replayed) the update matches nothing.
    const claim = await db().from("staff_users").update({ totp_last_step: step }).eq("id", userId).or(`totp_last_step.is.null,totp_last_step.lt.${step}`).select("id")
    if (claim.error) throw claim.error
    if (!claim.data?.length) return fail()
    await resetAttempts(userId)
    return { ok: true, usedRecovery: false }
  }
  if (opts.allowRecovery) {
    const norm = cleaned.toUpperCase().replace(/[^A-Z0-9]/g, "")
    if (norm.length === 10) {
      const hit = await db().from("staff_recovery_codes").update({ used_at: new Date().toISOString() }).eq("user_id", userId).eq("code_hash", macHex(norm)).is("used_at", null).select("id")
      if (hit.error) throw hit.error
      if (hit.data?.length) { await resetAttempts(userId); return { ok: true, usedRecovery: true } }
    }
  }
  return fail()
}

// ---------- "password OK, code still needed" cookie (5 minutes) ----------
const PENDING = "spatial_2fa_pending"
const signPending = (v: string) => createHmac("sha256", MAC_KEY).update(`pending:${v}`).digest("hex")
export async function setPending(userId: string) {
  const payload = Buffer.from(JSON.stringify({ id: userId, exp: Date.now() + 5 * 60 * 1000 })).toString("base64url")
  const jar = await cookies()
  jar.set(PENDING, `${payload}.${signPending(payload)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 300 })
}
export async function readPending(): Promise<string | null> {
  const token = (await cookies()).get(PENDING)?.value
  if (!token) return null
  try {
    const [payload, sig] = token.split(".")
    if (!payload || !sig) return null
    const expected = Buffer.from(signPending(payload)); const given = Buffer.from(sig)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
    const data = JSON.parse(Buffer.from(payload, "base64url").toString())
    return typeof data.id === "string" && data.exp > Date.now() ? data.id : null
  } catch { return null }
}
export async function clearPending() { (await cookies()).delete(PENDING) }
