import { AuthForm } from "@/components/auth/forms";

export const metadata = { title: "Log in" };

export default function Page() {
  return <AuthForm mode="login" />;
}
