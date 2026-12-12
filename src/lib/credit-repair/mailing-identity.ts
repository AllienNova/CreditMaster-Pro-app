/**
 * The name and address a letter is sent from: the user's own profile, as they
 * saved it in Settings → Profile.
 *
 * That page saves the whole mailing address as one multi-line field
 * (`profiles.address`), and `/api/profile` accepts no city, state or zip, so
 * those columns have no writer and are not read. The email address is never a
 * stand-in for the name: a letter signed with one is what this replaced.
 */

import { getServiceRoleClient } from "@/lib/supabase/service-role";

export interface MailingIdentity {
  fullName: string;
  address: string;
}

/** Profile columns a letter cannot be sent without, named as in `profiles`. */
export type MailingIdentityField = "full_name" | "address";

export type MailingIdentityResult =
  | { complete: true; identity: MailingIdentity }
  | { complete: false; missing: MailingIdentityField[] };

interface ProfileMailingRow {
  full_name: string | null;
  address: string | null;
}

export async function loadMailingIdentity(
  userId: string,
): Promise<MailingIdentityResult> {
  const { data, error } = await getServiceRoleClient()
    // idor-audit: pk-owner-checked — profiles.id is the caller's auth user id, passed in by the route from withAuth
    .from("profiles")
    .select("full_name, address")
    .eq("id", userId)
    .maybeSingle<ProfileMailingRow>();
  if (error) {
    throw new Error(`Failed to read the profile: ${error.message}`);
  }

  const fullName = data?.full_name?.trim() ?? "";
  const address = data?.address?.trim() ?? "";
  const missing: MailingIdentityField[] = [];
  if (!fullName) missing.push("full_name");
  if (!address) missing.push("address");
  return missing.length > 0
    ? { complete: false, missing }
    : { complete: true, identity: { fullName, address } };
}
