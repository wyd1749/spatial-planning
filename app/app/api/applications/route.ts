import { NextResponse } from "next/server"
import { currentUser } from "@/lib/auth"
import { createApplication, DuplicateReferenceError, InvalidDateError, InvalidNumberError, listApplications, logActivity, type AppRecord } from "@/lib/store"
import { timeframeMonths } from "@/lib/workflow"

const allowedTypes = ["Subdivision", "Special consent", "Consolidation", "New development", "Other"]
// Administrators don't enter a due date; it starts from the type (4 months Subdivision, 3 otherwise) and the officer can change it later.
const dueFor = (type: string) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + timeframeMonths(type)); return d.toISOString().slice(0, 10) }
// Administrators only get the basic register: no contact details, notes, documents or decisions.
const basic = (a: AppRecord): AppRecord => ({ ...a, email: "", phone: "", description: "", decision: undefined, notes: [], consultationResponses: [], documents: [] })

export async function GET(req: Request) {
  const user = await currentUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const url = new URL(req.url)
    const status = url.searchParams.get("status")
    const q = (url.searchParams.get("q") || "").toLowerCase()
    let apps = await listApplications({ forUser: user, status: status || undefined, q })
    if (user.role === "Administrator") apps = apps.map(basic)
    return NextResponse.json({ applications: apps, total: apps.length })
  } catch { return NextResponse.json({ error: "Could not load applications." }, { status: 500 }) }
}

export async function POST(req: Request) {
  const user = await currentUser(); if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (user.role === "Senior officer") return NextResponse.json({ error: "Senior officer account is not used for application registration." }, { status: 403 })
  if (user.role === "Planning officer") return NextResponse.json({ error: "Planning officers can’t register applications. The Administrator registers them and assigns them to you." }, { status: 403 })
  try {
    const b = await req.json()
    let app: AppRecord
    if (user.role === "Administrator") {
      // Short registration: only the type, the property and the REG number. The officer completes the rest after assignment.
      if (![b.type, b.stand].every((v: any) => typeof v === "string" && v.trim())) return NextResponse.json({ error: "Application type and property details are required." }, { status: 400 })
      if (!allowedTypes.includes(b.type)) return NextResponse.json({ error: "Invalid application type." }, { status: 400 })
      app = await createApplication({ number: b.number, type: b.type, stand: b.stand, officer: "Unassigned", due: dueFor(b.type), registeredBy: user.name, allocation: "Unallocated" })
    } else {
      if (![b.applicant, b.type, b.stand].every((v: any) => typeof v === "string" && v.trim())) return NextResponse.json({ error: "Applicant, application type and property details are required." }, { status: 400 })
      if (!allowedTypes.includes(b.type)) return NextResponse.json({ error: "Invalid application type." }, { status: 400 })
      app = await createApplication({
        number: b.number, applicant: b.applicant, type: b.type, stand: b.stand, email: b.email, phone: b.phone, due: b.due, description: b.description,
        officer: b.officer || "Unassigned", registeredBy: user.name, allocation: "Assigned",
      })
    }
    await logActivity(user.name, "registered a new application", app.reference)
    return NextResponse.json({ application: user.role === "Administrator" ? basic(app) : app }, { status: 201 })
  } catch (e) {
    if (e instanceof InvalidDateError) return NextResponse.json({ error: "Invalid due date." }, { status: 400 })
    if (e instanceof InvalidNumberError) return NextResponse.json({ error: "Enter the registration number using digits only (up to 10), e.g. 120." }, { status: 400 })
    if (e instanceof DuplicateReferenceError) return NextResponse.json({ error: "This registration number is already used. Enter a different one." }, { status: 409 })
    return NextResponse.json({ error: "Failed to save application." }, { status: 500 })
  }
}
