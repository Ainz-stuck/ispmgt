import { createClient } from "@supabase/supabase-js";
import { createEphemeralUser, deleteEphemeralUser, loadEnvLocal } from "./_env.mjs";

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  process.exit(1);
}

async function main() {
  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  const anonFac = await anon.from("facilities").select("id");
  const anonProf = await anon.from("profiles").select("id");
  const anonRes = await anon.from("reservations").select("id");
  const anonSched = await anon.rpc("get_facility_schedule");

  const svc = serviceKey
    ? createClient(url, serviceKey, { auth: { persistSession: false } })
    : null;

  let studentEmail = process.env.AUDIT_STUDENT_EMAIL;
  let studentPassword = process.env.AUDIT_STUDENT_PASSWORD;
  let ephemeralStudentId = null;

  if (!studentEmail || !studentPassword) {
    if (!svc) {
      console.error(
        "Missing AUDIT_STUDENT_EMAIL / AUDIT_STUDENT_PASSWORD (and no SUPABASE_SERVICE_ROLE_KEY fallback)."
      );
      process.exit(1);
    }
    const tmp = await createEphemeralUser(svc, { role: "STUDENT" });
    studentEmail = tmp.email;
    studentPassword = tmp.password;
    ephemeralStudentId = tmp.id;
  }

  try {
    const stu = createClient(url, anonKey, { auth: { persistSession: false } });
    const stuLogin = await stu.auth.signInWithPassword({
      email: studentEmail,
      password: studentPassword,
    });
    if (stuLogin.error) throw stuLogin.error;
    const stuId = stuLogin.data.user.id;

    const stuProfiles = await stu.from("profiles").select("id, role");
    const privAttempt = await stu.from("profiles").update({ role: "ADMINISTRATOR" }).eq("id", stuId);
    const stuLogs = await stu.from("approval_logs").select("id");
    const stuReadsDismissed = await stu
      .from("notification_reads")
      .select("notification_id, dismissed")
      .eq("user_id", stuId);
    const notifSpoofAttempt = await stu.from("notifications").insert({
      id: `audit-notif-spoof-${Date.now()}`,
      user_id: stuId,
      target_role: "STUDENT",
      title: "Spoof",
      message: "Unauthorized",
      type: "BORROW_RETURN_SUBMITTED",
      read: false,
    });
    const borrowNotifSpoofAttempt = await stu.from("notifications").insert({
      id: `audit-borrow-spoof-${Date.now()}`,
      user_id: null,
      target_role: "ADMINISTRATOR",
      title: "Spoof Borrow",
      message: "Unauthorized admin alert",
      type: "BORROW_REQUESTED",
      read: false,
    });

    let leadTimeStatus = "SKIPPED (no SUPABASE_SERVICE_ROLE_KEY for guaranteed cleanup)";
    if (svc) {
      const probeId = `audit-sec-${Date.now()}`;
      try {
        const { error: leadErr } = await stu.from("reservations").insert({
          id: probeId,
          reservation_code: "US-AUDIT-SEC",
          facility_id: "avr",
          user_id: stuId,
          event_name: "Security Audit Lead Check",
          purpose: "Non-destructive security boundary check",
          date: new Date().toISOString().slice(0, 10),
          start_time: "20:00",
          end_time: "21:00",
          expected_attendees: 5,
          status: "PENDING",
          submitted_at: new Date().toISOString(),
        });
        leadTimeStatus = leadErr?.message?.includes("LEAD_TIME_VIOLATION")
          ? "PASS (rejected at Postgres trigger)"
          : `FAILED (${leadErr?.message || "unexpectedly allowed"})`;
      } finally {
        await svc.from("reservations").delete().eq("id", probeId);
      }
    }

    await stu.auth.signOut();

    const report = {
      anon_facilities_public: (anonFac.data?.length ?? 0) > 0,
      anon_profiles_blocked: (anonProf.data?.length ?? 0) === 0,
      anon_reservations_blocked: (anonRes.data?.length ?? 0) === 0,
      anon_schedule_rpc_blocked: Boolean(anonSched.error),
      student_sees_own_profile_only: stuProfiles.data?.length === 1,
      student_role_escalation_blocked: Boolean(privAttempt.error),
      student_approval_logs_count: stuLogs.data?.length ?? 0,
      notification_reads_dismissed_ready: !stuReadsDismissed.error,
      student_notif_spoof_blocked: Boolean(notifSpoofAttempt.error),
      student_borrow_notif_spoof_blocked: Boolean(borrowNotifSpoofAttempt.error),
      student_lead_time_trigger: leadTimeStatus,
    };

    console.log(JSON.stringify(report, null, 2));

    const ok =
      report.anon_facilities_public &&
      report.anon_profiles_blocked &&
      report.anon_reservations_blocked &&
      report.anon_schedule_rpc_blocked &&
      report.student_sees_own_profile_only &&
      report.student_role_escalation_blocked &&
      report.notification_reads_dismissed_ready &&
      report.student_notif_spoof_blocked &&
      report.student_borrow_notif_spoof_blocked &&
      report.student_lead_time_trigger.startsWith("PASS");
    if (!ok) {
      process.exitCode = 1;
    }
  } finally {
    await deleteEphemeralUser(svc, ephemeralStudentId);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
