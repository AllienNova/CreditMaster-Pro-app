import { redirect } from "next/navigation";

/** The answers live on /help; old links and bookmarks still arrive here. */
export default function RetiredHelpPage() {
  redirect("/help");
}
