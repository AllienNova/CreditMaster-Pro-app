import { redirect } from "next/navigation";

/** This page's controls changed nothing (SF-26). /admin/settings says what does. */
export default function AdminConfigPage(): never {
  redirect("/admin/settings");
}
