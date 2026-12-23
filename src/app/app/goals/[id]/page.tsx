import { GoalPage } from "@/components/app/pages/goals";

export const metadata = { title: "Goal" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GoalPage id={(await params).id} />;
}
