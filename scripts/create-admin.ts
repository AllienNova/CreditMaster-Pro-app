/**
 * Create Admin User Script
 *
 * Run with the project's settings in the environment, for example:
 *   doppler run -- npx tsx scripts/create-admin.ts
 * It needs ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME too; keep the password in
 * Doppler, not on the command line.
 *
 * Creates the user, or finds the existing one, then sets profiles.role to
 * admin: the only role the app trusts (src/lib/auth/resolve-role.ts). An
 * existing user's password is left unchanged, so one who never confirmed the
 * address is refused: anyone can sign up with it and hold that password. Exits non-zero if any step fails.
 */

import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";

/**
 * Every setting comes from the environment, with no default. This script used
 * to carry the project's service-role key and an admin password as fallbacks.
 * Both are in the history of a public repository and stay compromised until
 * they are rotated.
 */
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}; nothing was created.`);
    process.exit(1);
  }
  return value;
}

const SUPABASE_URL = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
const ADMIN_EMAIL = requireEnv("ADMIN_EMAIL");
const ADMIN_PASSWORD = requireEnv("ADMIN_PASSWORD");
const ADMIN_NAME = requireEnv("ADMIN_NAME");

/**
 * The admin API has no lookup by email, so page through every user. Stops at
 * the first empty page: auth-js parses only the first digit of the next page
 * number from the Link header, so its `nextPage` is wrong from page 10 on.
 */
async function findUserByEmail(
  supabase: SupabaseClient,
  email: string,
): Promise<User | null> {
  const wanted = email.toLowerCase();
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page });
    if (error) throw new Error(`Failed to list users: ${error.message}`);
    if (data.users.length === 0) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (match) return match;
  }
}

async function findOrCreateUser(supabase: SupabaseClient): Promise<string> {
  console.log(`Checking if user ${ADMIN_EMAIL} exists...`);
  const existing = await findUserByEmail(supabase, ADMIN_EMAIL);
  if (existing) {
    if (!existing.email_confirmed_at) {
      throw new Error(
        `${ADMIN_EMAIL} was signed up but never confirmed, so whoever did it may not own the address. Remove that user, then run this again.`,
      );
    }
    console.log("User already exists; their password is left unchanged.");
    const { error } = await supabase.auth.admin.updateUserById(existing.id, {
      user_metadata: { ...existing.user_metadata, full_name: ADMIN_NAME },
    });
    if (error) throw new Error(`Failed to update the user: ${error.message}`);
    return existing.id;
  }

  console.log(`Creating new admin user: ${ADMIN_EMAIL}...`);
  const { data, error } = await supabase.auth.admin.createUser({
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: ADMIN_NAME },
  });
  if (error) throw new Error(`Failed to create the user: ${error.message}`);
  return data.user.id;
}

async function makeAdmin(supabase: SupabaseClient, userId: string) {
  // handle_new_user normally created the row with the user; created_at is
  // left to the database so an existing profile keeps its own.
  const { error } = await supabase.from("profiles").upsert(
    {
      id: userId,
      full_name: ADMIN_NAME,
      role: "admin",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error) {
    throw new Error(`Failed to give the profile the admin role: ${error.message}`);
  }
}

async function createAdminUser() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const userId = await findOrCreateUser(supabase);
  await makeAdmin(supabase, userId);
  console.log(`✅ ${ADMIN_EMAIL} (${userId}) is an admin.`);
}

createAdminUser().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
