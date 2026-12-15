import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const idx = line.indexOf("=");
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

export function getProjectRef(supabaseUrl) {
  const match = supabaseUrl?.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  if (!match) {
    throw new Error("Could not extract Supabase project ref from NEXT_PUBLIC_SUPABASE_URL.");
  }
  return match[1];
}

export function getSupabaseAccessToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) {
    return process.env.SUPABASE_ACCESS_TOKEN.trim();
  }
  const tokenFile = path.join(os.homedir(), ".supabase", "access-token");
  if (fs.existsSync(tokenFile)) {
    const token = fs.readFileSync(tokenFile, "utf8").trim();
    if (token) return token;
  }
  return null;
}

export async function createEphemeralUser(svc, { role, department = "College of Computer Studies" }) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `audit.${role.toLowerCase()}.${suffix}@chmsu.edu.ph`;
  const password = `UniSpace!${suffix}`;
  const { data, error } = await svc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      name: `Audit ${role}`,
      first_name: "Audit",
      last_name: role,
      role: role === "FACULTY" ? "FACULTY" : "STUDENT",
      department,
      student_or_employee_id: `AUDIT-${suffix.slice(-6)}`,
    },
  });
  if (error || !data.user) {
    throw error || new Error("Failed to create temporary verification user.");
  }
  if (role === "ADMINISTRATOR" || role === "FACULTY") {
    const { error: promoErr } = await svc
      .from("profiles")
      .update({ role })
      .eq("id", data.user.id);
    if (promoErr) throw promoErr;
  }
  return { id: data.user.id, email, password };
}

export async function deleteEphemeralUser(svc, userId) {
  if (!userId) return;
  try {
    await svc.auth.admin.deleteUser(userId);
  } catch {
    // Ignore cleanup errors for already-removed test accounts.
  }
}
