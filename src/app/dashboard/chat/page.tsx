import { redirect } from "next/navigation";

/**
 * /dashboard/chat sent requests its API refuses, so it never answered anyone.
 * It duplicated /chat, which keeps the conversation; old links land there.
 */
export default function DashboardChatRedirect(): never {
  redirect("/chat");
}
