import { redirect } from "next/navigation";

/**
 * This page showed sample files when the read failed and pretended to upload.
 * /documents is the working library.
 */
export default function DashboardDocumentsPage(): never {
  redirect("/documents");
}
