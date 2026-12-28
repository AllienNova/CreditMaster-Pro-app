import { redirect } from "next/navigation";

/** Flags cannot be edited in the app. /admin/settings says where they live. */
export default function AdminFeaturesPage(): never {
  redirect("/admin/settings");
}
