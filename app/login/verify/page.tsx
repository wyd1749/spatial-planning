import { redirect } from "next/navigation"
import { readPending } from "@/lib/twofa"
import TwoFactorVerify from "@/components/two-factor-verify"

export const dynamic = "force-dynamic"

// Only people who just passed the password step (and so hold the short-lived "pending" cookie) can see this page.
export default async function VerifyPage() {
  if (!(await readPending())) redirect("/logout") // change to your sign-in page if /logout does not lead there
  return <TwoFactorVerify />
}
