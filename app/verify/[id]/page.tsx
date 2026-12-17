import type { Metadata } from "next"
import { db } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Verify permit", robots: { index: false, follow: false } }

const fmt = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "Not recorded")

export default async function VerifyPermit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Public page: select ONLY the fields printed on the permit. Never email, phone, notes or documents.
  const { data } = await db().from("applications").select("reference, applicant, type, stand, status, permit_issued_at").eq("id", id).maybeSingle()
  const valid = data?.status === "Approved"

  return (
    <main className="vp">
      <style>{`
        .vp { min-height: 100vh; margin: 0; padding: 32px 16px; background: #eef1f6; color: #0f2a5c; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; display: flex; justify-content: center; align-items: flex-start; }
        .vp-card { width: 100%; max-width: 520px; background: #fff; border-radius: 6px; border-top: 8px solid var(--c); box-shadow: 0 1px 3px rgba(15,42,92,.15); padding: 28px 24px; }
        .vp-org { margin: 0 0 20px; font-size: 14px; color: #44598a; }
        .vp-status { margin: 0 0 4px; font-size: 28px; font-weight: 700; color: var(--c); line-height: 1.2; }
        .vp-sub { margin: 0 0 24px; font-size: 15px; color: #44598a; line-height: 1.5; }
        .vp dl { margin: 0; }
        .vp dt { font-size: 13px; color: #44598a; margin-top: 14px; }
        .vp dd { margin: 2px 0 0; font-size: 17px; font-weight: 600; }
        .vp-foot { margin: 28px 0 0; font-size: 13px; color: #44598a; line-height: 1.5; border-top: 1px solid #dde3ee; padding-top: 14px; }
      `}</style>
      <section className="vp-card" style={{ ["--c" as any]: valid ? "#1e9a3f" : "#c01f26" }}>
        <p className="vp-org">Spatial Planning Department</p>
        {!data ? (
          <>
            <h1 className="vp-status">Permit not found</h1>
            <p className="vp-sub">This code does not match any application on record. Do not accept this permit until the department confirms it.</p>
          </>
        ) : (
          <>
            <h1 className="vp-status">{valid ? "Valid permit" : "Not an issued permit"}</h1>
            <p className="vp-sub">{valid ? "This permit was approved and issued by the department." : `This application is currently marked "${data.status}". It has not been approved as a permit.`}</p>
            <dl>
              <dt>Permit number</dt><dd>{data.reference}</dd>
              {valid && <><dt>Date issued</dt><dd>{fmt(data.permit_issued_at)}</dd></>}
              <dt>Applicant</dt><dd>{data.applicant}</dd>
              <dt>Type of application</dt><dd>{data.type}</dd>
              <dt>Property / stand</dt><dd>{data.stand}</dd>
            </dl>
          </>
        )}
        <p className="vp-foot">Compare these details with the printed permit. If anything differs, contact the department.</p>
      </section>
    </main>
  )
}
