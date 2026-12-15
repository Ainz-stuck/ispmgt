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
    const resNotifSpoofAttempt = await stu.from("notifications").insert({
      id: `audit-res-spoof-${Date.now()}`,
      user_id: null,
      target_role: "ADMINISTRATOR",
      title: "Spoof Reservation",
      message: "Unauthorized admin alert",
      type: "RESERVATION_SUBMITTED",
      reservation_id: null,
      read: false,
    });
    const logSpoofAttempt = await stu.from("approval_logs").insert({
      id: `audit-log-spoof-${Date.now()}`,
      reservation_id: "fake-res",
      reservation_code: "US-FAKE",
      event_name: "Spoofed Audit Entry",
      facility_name: "Function Hall",
      actor_name: "CHMSU Administrator",
      actor_role: "STUDENT",
      action: "SUBMITTED",
      notes: "Unauthorized log entry",
    });
    const reqResTamperAttempt = await stu.from("requested_resources").insert({
      id: `audit-rr-spoof-${Date.now()}`,
      reservation_id: "fake-res",
      resource_id: null,
      name: "Tampered Item",
      quantity: 1,
    });

    let leadTimeStatus = "SKIPPED (no SUPABASE_SERVICE_ROLE_KEY for guaranteed cleanup)";
    let nonChmsuSignupBlocked = false;
    let deactivatedReadsBlocked = false;
    let facultyPastDateBlocked = false;
    let ephemeralFacultyId = null;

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

      // Check non-@chmsu.edu.ph signup rejection at handle_new_user trigger
      const badSignup = await svc.auth.admin.createUser({
        email: `audit.external.${Date.now()}@gmail.com`,
        password: `UniSpace!${Date.now()}`,
        email_confirm: true,
      });
      nonChmsuSignupBlocked = Boolean(badSignup.error);
      if (badSignup.data?.user?.id) {
        await deleteEphemeralUser(svc, badSignup.data.user.id);
      }

      // Check faculty past-date rejection
      const facTmp = await createEphemeralUser(svc, { role: "FACULTY" });
      ephemeralFacultyId = facTmp.id;
      const fac = createClient(url, anonKey, { auth: { persistSession: false } });
      const facProbeId = `audit-fac-past-${Date.now()}`;
      try {
        const facLogin = await fac.auth.signInWithPassword({
          email: facTmp.email,
          password: facTmp.password,
        });
        if (facLogin.error) throw facLogin.error;
        const { error: facPastErr } = await fac.from("reservations").insert({
          id: facProbeId,
          reservation_code: "US-AUDIT-FAC-PAST",
          facility_id: "avr",
          user_id: facTmp.id,
          event_name: "Past Date Probe",
          purpose: "Security boundary check",
          date: "2020-01-01",
          start_time: "10:00",
          end_time: "11:00",
          expected_attendees: 5,
          status: "PENDING",
          submitted_at: new Date().toISOString(),
        });
        facultyPastDateBlocked = Boolean(facPastErr?.message?.includes("LEAD_TIME_VIOLATION"));
      } finally {
        await svc.from("reservations").delete().eq("id", facProbeId);
        await fac.auth.signOut().catch(() => {});
        await deleteEphemeralUser(svc, ephemeralFacultyId);
      }

      // Check deactivated user cannot read campus schedule or resources with an existing JWT
      if (ephemeralStudentId) {
        await svc.from("profiles").update({ status: "DEACTIVATED" }).eq("id", ephemeralStudentId);
        const deactSched = await stu.rpc("get_facility_schedule");
        const deactRes = await stu.from("resources").select("id");
        deactivatedReadsBlocked =
          (deactSched.data?.length ?? 0) === 0 && (deactRes.data?.length ?? 0) === 0;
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
      student_res_notif_spoof_blocked: Boolean(resNotifSpoofAttempt.error),
      student_log_spoof_blocked: Boolean(logSpoofAttempt.error),
      student_req_res_tamper_blocked: Boolean(reqResTamperAttempt.error),
      non_chmsu_signup_blocked: svc ? nonChmsuSignupBlocked : "SKIPPED",
      faculty_past_date_blocked: svc ? facultyPastDateBlocked : "SKIPPED",
      deactivated_reads_blocked: svc && ephemeralStudentId ? deactivatedReadsBlocked : "SKIPPED",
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
      report.student_res_notif_spoof_blocked &&
      report.student_log_spoof_blocked &&
      report.student_req_res_tamper_blocked &&
      (report.non_chmsu_signup_blocked === true || report.non_chmsu_signup_blocked === "SKIPPED") &&
      (report.faculty_past_date_blocked === true || report.faculty_past_date_blocked === "SKIPPED") &&
      (report.deactivated_reads_blocked === true || report.deactivated_reads_blocked === "SKIPPED") &&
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
