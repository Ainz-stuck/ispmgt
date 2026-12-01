import fs from "node:fs";
import path from "node:path";
import { getProjectRef, getSupabaseAccessToken, loadEnvLocal } from "./_env.mjs";

loadEnvLocal();

const PRODUCTION_URL = "https://unispace-chmsu.vercel.app";
const REDIRECT_GLOB = `${PRODUCTION_URL}/**`;

async function supabaseMgmtFetch(token, endpoint, init = {}) {
  const res = await fetch(`https://api.supabase.com/v1${endpoint}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase API ${res.status} on ${endpoint}: ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function main() {
  const token = getSupabaseAccessToken();
  if (!token) {
    console.error(
      "Missing Supabase Management access token. Run `npx --yes supabase login` or set SUPABASE_ACCESS_TOKEN in .env.local."
    );
    process.exit(1);
  }

  const projectRef = getProjectRef(process.env.NEXT_PUBLIC_SUPABASE_URL);

  if (process.argv.includes("--check")) {
    await supabaseMgmtFetch(token, `/projects/${projectRef}/config/auth`);
    console.log(`Verified Supabase Management token for project ${projectRef} (read-only).`);
    return;
  }

  const schemaPath = path.resolve(process.cwd(), "supabase_schema.sql");
  const query = fs.readFileSync(schemaPath, "utf8");

  console.log(`Applying supabase_schema.sql to project ${projectRef}...`);
  await supabaseMgmtFetch(token, `/projects/${projectRef}/database/query`, {
    method: "POST",
    body: JSON.stringify({ query }),
  });
  console.log("Applied supabase_schema.sql and reloaded PostgREST schema cache.");

  if (process.argv.includes("--sync-auth")) {
    const authConfig = await supabaseMgmtFetch(token, `/projects/${projectRef}/config/auth`);
    const existingList = String(authConfig?.uri_allow_list || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existingList.includes(REDIRECT_GLOB)) {
      existingList.push(REDIRECT_GLOB);
    }

    await supabaseMgmtFetch(token, `/projects/${projectRef}/config/auth`, {
      method: "PATCH",
      body: JSON.stringify({
        site_url: PRODUCTION_URL,
        uri_allow_list: existingList.join(","),
      }),
    });
    console.log(`Synced Auth site_url (${PRODUCTION_URL}) and uri_allow_list.`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
