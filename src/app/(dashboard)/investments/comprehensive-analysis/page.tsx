import { redirect } from "next/navigation";

/** Its signals had invented inputs. Old links go to stock research. */
export default function WithdrawnAnalysisPage() {
  redirect("/investments/research");
}
