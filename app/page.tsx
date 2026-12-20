import SignInScreen from "@/components/sign-in-screen";import{currentUser}from"@/lib/auth";import{redirect}from"next/navigation";import{roleHome}from"@/lib/role-home";
export default async function Page(){const user=await currentUser();if(user)redirect(roleHome(user.role));return <SignInScreen/>}
