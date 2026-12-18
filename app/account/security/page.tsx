import { redirect } from "next/navigation"
import { currentUser } from "@/lib/auth"
import SecurityPanel from "@/components/security-panel"

export const dynamic = "force-dynamic"

export default async function SecurityPage() {
  const user = await currentUser()
  if (!user) redirect("/logout") // change to your sign-in page if /logout does not lead there
  return <SecurityPanel role={user.role} name={user.name} />
}
