import SeniorDashboard from "@/components/senior-dashboard";import{currentUser}from"@/lib/auth";import{redirect}from"next/navigation";import{roleHome}from"@/lib/role-home";
export default async function SeniorDashboardPage(){const user=await currentUser();if(!user)redirect("/");if(user.role!=="Senior officer")redirect(roleHome(user.role));return <SeniorDashboard seniorName={user.name}/>}
