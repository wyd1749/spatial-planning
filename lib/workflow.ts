// Shared by the browser and the server: the application workflow from the department's process notes.
export type Owner = "Planning officer" | "Management"
export type StageDef = { label: string; owner: Owner; hint: string; color: string }

/** Circulation and Advertising run in parallel as ONE stage. Both start together and both must finish (1 month) before the next stage. */
export const CIRC_ADVERT = "Circulation & Advertising"

export const WORKFLOW: StageDef[] = [
  { label: "Application received", owner: "Planning officer", hint: "Application registered by the planning officer.", color: "#1d6fe0" },
  { label: "Requirements check", owner: "Planning officer", hint: "Check the application against the requirements (LPA).", color: "#3cb55e" },
  { label: "Acknowledgement", owner: "Planning officer", hint: "Acknowledge the applicant within 2 weeks and report to the Director.", color: "#14b8a6" },
  { label: CIRC_ADVERT, owner: "Planning officer", hint: "Circulate to internal and external bodies and advertise (if required), side by side, within 1 month.", color: "#f59a3d" },
  { label: "Management review", owner: "Management", hint: "Management reviews the planning officer's report.", color: "#4a5fd8" },
  { label: "Committee", owner: "Management", hint: "Report to the Public Works and Townlands committee.", color: "#7a45c9" },
  { label: "Council resolution", owner: "Management", hint: "Full Council resolution.", color: "#9db4d8" },
  { label: "Permit issuance", owner: "Management", hint: "Officer prepares the permit; Management approves it.", color: "#1e9a3f" },
]

// Stage names used before the workflow update
export const STAGE_ALIASES: Record<string, string> = { Consultation: CIRC_ADVERT, Circulation: CIRC_ADVERT, Advertising: CIRC_ADVERT, "Decision issued": "Permit issuance", "Council decision": "Council resolution" }
export const normStage = (s: string) => STAGE_ALIASES[s] ?? s

export const MGMT_STAGES = ["Management review", "Committee", "Council resolution", "Permit issuance"]
export const FINAL_STATUSES = ["Approved", "Rejected", "Closed", "Cancelled"]
export const CIRCULATION_STATUSES = ["Pending", "Replied", "No objection", "Objection"]

/** Months allowed from the date received: Subdivision 4, everything else 3 (Special consent, Consolidation, New development, ...). */
export const timeframeMonths = (type: string) => (type === "Subdivision" ? 4 : 3)

/** Bodies the application is circulated to. Officers can add or remove bodies on each application. */
export function defaultCirculation(type: string): { body: string; kind: "Internal" | "External" }[] {
  const internal = ["Health Department", "Engineering", "Fire Section"].map(body => ({ body, kind: "Internal" as const }))
  const external =
    type === "Subdivision" ? ["ZESA", "TelOne", "NRZ"] :
    type === "Special consent" ? ["Ministry of Education", "Ministry of Health"] : []
  return [...internal, ...external.map(body => ({ body, kind: "External" as const }))]
}
