/**
 * Being added to someone else's card. States possible effects only: the page
 * it replaced promised point gains and suggested buying access to an account.
 */

import AuthorizedUserChecklist from "@/components/credit-builder/AuthorizedUserChecklist";
import { CheckList } from "@/components/credit/CheckList";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Authorized user | Fynvita" };

const HOW_IT_WORKS = [
  "Someone you trust adds you to their credit card account.",
  "If the issuer reports it, the account can appear on your credit report.",
  "A well-kept account may help your credit. Late payments or a high balance on it may hurt.",
  "The account holder owes the bill, even for what you spend.",
];

const ASKING = [
  "Say why you are asking, and that you do not need to hold the card.",
  "Offer to agree a spending limit in writing, even if it is zero.",
  "Agree on when you will be removed.",
  "Check your credit reports afterwards to see whether the account appears.",
];

export default function AuthorizedUserPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Become an authorized user"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        What to check before someone adds you to their card.
      </PageHeader>
      <div className="space-y-6">
        <CheckList title="How it works" items={HOW_IT_WORKS} />
        <AuthorizedUserChecklist />
        <CheckList title="How to ask" items={ASKING} />
        <CheckList
          title="Be careful with paid offers"
          items={[
            "Some companies sell access to a stranger's card account. It costs money, lenders may discount it, and you share personal details with people you do not know.",
          ]}
        />
      </div>
    </div>
  );
}
