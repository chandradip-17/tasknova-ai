import { AuthForm } from "@/components/auth/forms";

export const metadata = { title: "Create an account" };

export default function Page() {
  return <AuthForm mode="signup" />;
}
