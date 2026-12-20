import AdministratorDashboard from "@/components/administrator-dashboard"
import { currentUser } from "@/lib/auth"
import { redirect } from "next/navigation"
import { roleHome } from "@/lib/role-home"

export const dynamic = "force-dynamic"

export default async function AdministratorDashboardPage() {
  const user = await currentUser()
  if (!user) redirect("/")
  if (user.role !== "Administrator") redirect(roleHome(user.role))
  return <AdministratorDashboard name={user.name} />
}
