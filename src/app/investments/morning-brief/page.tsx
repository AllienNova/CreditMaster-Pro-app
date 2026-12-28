import { redirect } from "next/navigation";

/** The tool lives on /ai-tools; old links and bookmarks still arrive here. */
export default function MovedToolPage() {
  redirect("/ai-tools?tool=morning_brief");
}
