import { redirect } from "next/navigation"
import { currentUser } from "@/lib/auth"
import AssignmentsClient from "@/components/assignments-client"

export const dynamic = "force-dynamic"

export default async function AssignmentsPage() {
  const user = await currentUser()
  if (!user) redirect("/")
  if (user.role !== "Management" && user.role !== "Administrator") redirect("/")
  return <AssignmentsClient role={user.role} name={user.name} />
}
