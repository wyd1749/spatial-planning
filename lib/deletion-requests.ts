import "server-only"
import { db } from "./supabase"

export type DeletionStatus = "pending" | "approved" | "rejected" | "completed"
export type DeletionRequest = {
  id: string; targetId: string; targetName: string; targetEmail: string; targetRole: string
  requestedById: string; requestedBy: string; reason: string; status: DeletionStatus
  decidedBy: string | null; decidedAt: string | null; createdAt: string
}
type Row = {
  id: string; target_id: string; target_name: string; target_email: string; target_role: string
  requested_by_id: string; requested_by_name: string; reason: string; status: string
  decided_by_name: string | null; decided_at: string | null; created_at: string
}
const TABLE = "account_deletion_requests"
const COLS = "id,target_id,target_name,target_email,target_role,requested_by_id,requested_by_name,reason,status,decided_by_name,decided_at,created_at"
const toReq = (r: Row): DeletionRequest => ({
  id: r.id, targetId: r.target_id, targetName: r.target_name, targetEmail: r.target_email, targetRole: r.target_role,
  requestedById: r.requested_by_id, requestedBy: r.requested_by_name, reason: r.reason, status: r.status as DeletionStatus,
  decidedBy: r.decided_by_name, decidedAt: r.decided_at, createdAt: r.created_at,
})

export class OpenRequestExistsError extends Error { constructor() { super("This account already has an open deletion request.") } }

/** True when this account is the only Management account left. */
export const isLastManagement = (users: { id: string; role: string }[], targetId: string) => {
  const managers = users.filter(u => u.role === "Management")
  return managers.length <= 1 && managers.some(u => u.id === targetId)
}

export async function listByStatus(statuses: DeletionStatus[]): Promise<DeletionRequest[]> {
  const { data, error } = await db().from(TABLE).select(COLS).in("status", statuses).order("created_at", { ascending: false })
  if (error) throw error
  return (data as Row[]).map(toReq)
}
/** Newest unfinished request for each account, for the Senior officer's Users table. */
export async function latestPerTarget(): Promise<DeletionRequest[]> {
  const seen = new Set<string>()
  const out: DeletionRequest[] = []
  for (const r of await listByStatus(["pending", "approved", "rejected"])) {
    if (!seen.has(r.targetId)) { seen.add(r.targetId); out.push(r) }
  }
  return out
}
export async function getRequest(id: string): Promise<DeletionRequest | null> {
  const { data, error } = await db().from(TABLE).select(COLS).eq("id", id).maybeSingle()
  if (error) throw error
  return data ? toReq(data as Row) : null
}
export async function createRequest(input: { targetId: string; targetName: string; targetEmail: string; targetRole: string; requestedById: string; requestedBy: string; reason: string }): Promise<DeletionRequest> {
  const row = { target_id: input.targetId, target_name: input.targetName, target_email: input.targetEmail, target_role: input.targetRole, requested_by_id: input.requestedById, requested_by_name: input.requestedBy, reason: input.reason }
  const { data, error } = await db().from(TABLE).insert(row).select(COLS).single()
  if (error) { if (error.code === "23505") throw new OpenRequestExistsError(); throw error }
  return toReq(data as Row)
}
/** Only a still-pending request can be decided, so two Management users cannot both act on it. */
export async function decideRequest(id: string, decision: "approved" | "rejected", decidedBy: string): Promise<DeletionRequest | null> {
  const { data, error } = await db().from(TABLE).update({ status: decision, decided_by_name: decidedBy, decided_at: new Date().toISOString() }).eq("id", id).eq("status", "pending").select(COLS).maybeSingle()
  if (error) throw error
  return data ? toReq(data as Row) : null
}
export async function findApprovedFor(targetId: string): Promise<DeletionRequest | null> {
  const { data, error } = await db().from(TABLE).select(COLS).eq("target_id", targetId).eq("status", "approved").maybeSingle()
  if (error) throw error
  return data ? toReq(data as Row) : null
}
export async function completeFor(targetId: string) {
  const { error } = await db().from(TABLE).update({ status: "completed", completed_at: new Date().toISOString() }).eq("target_id", targetId).eq("status", "approved")
  if (error) throw error
}
