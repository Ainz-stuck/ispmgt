import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { createEphemeralUser, deleteEphemeralUser, loadEnvLocal } from "./_env.mjs";

loadEnvLocal();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !anonKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment or .env.local."
  );
  process.exit(1);
}

const svc = serviceKey
  ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
  : null;

function findOpenFutureDate(scheduleSlots, facilityId) {
  for (let offset = 60; offset < 120; offset++) {
    const d = new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const busy = scheduleSlots.some(
      (s) =>
        s.facility_id === facilityId &&
        s.date === d &&
        ["PENDING", "APPROVED", "COMPLETED"].includes(s.status) &&
        s.start_time < "22:00" &&
        s.end_time > "20:00"
    );
    if (!busy) return d;
  }
  throw new Error("Could not find an unoccupied future verification date.");
}

async function testIntegration() {
  console.log("=== Testing Supabase Client & RPC Integration ===");

  let studentEmail = process.env.TEST_STUDENT_EMAIL;
  let studentPassword = process.env.TEST_STUDENT_PASSWORD;
  let adminEmail = process.env.TEST_ADMIN_EMAIL;
  let adminPassword = process.env.TEST_ADMIN_PASSWORD;

  const createdIds = { reservations: [], logs: [], notifications: [], borrowers: [] };
  const ephemeralUsers = [];

  if (!studentEmail || !studentPassword || !adminEmail || !adminPassword) {
    if (!svc) {
      console.error(
        "Missing TEST_STUDENT_* / TEST_ADMIN_* credentials (and no SUPABASE_SERVICE_ROLE_KEY fallback)."
      );
      process.exit(1);
    }
    const stuTmp = await createEphemeralUser(svc, { role: "STUDENT" });
    const admTmp = await createEphemeralUser(svc, { role: "ADMINISTRATOR" });
    studentEmail = stuTmp.email;
    studentPassword = stuTmp.password;
    adminEmail = admTmp.email;
    adminPassword = admTmp.password;
    ephemeralUsers.push(stuTmp.id, admTmp.id);
  }

  const studentClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const adminClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });

  try {
    console.log(`1. Signing in as Student (${studentEmail})...`);
    const { data: authData, error: authError } = await studentClient.auth.signInWithPassword({
      email: studentEmail,
      password: studentPassword,
    });
    if (authError) throw new Error(`Auth failed: ${authError.message}`);
    console.log(`✓ Signed in as student ${authData.user.id}`);

    const { data: profile, error: profError } = await studentClient
      .from("profiles")
      .select("*")
      .eq("id", authData.user.id)
      .single();
    if (profError) throw new Error(`Profile query failed: ${profError.message}`);
    console.log(`✓ Profile loaded: ${profile.name} (${profile.role})`);

    const { data: facilities, error: facError } = await studentClient
      .from("facilities")
      .select("id, name, code, capacity, status");
    if (facError || !facilities?.length) {
      throw new Error(`Facilities query failed: ${facError?.message || "no facilities found"}`);
    }
    const targetFacility = facilities.find((f) => f.status === "AVAILABLE") || facilities[0];
    console.log(`✓ Loaded ${facilities.length} facilities (using ${targetFacility.id})`);

    const { data: scheduleRows, error: schedError } = await studentClient.rpc("get_facility_schedule");
    if (schedError) throw new Error(`Schedule RPC failed: ${schedError.message}`);
    const testDate = findOpenFutureDate(scheduleRows || [], targetFacility.id);

    const runTag = `${Date.now()}`;
    const res1Id = `int-res1-${runTag}`;
    const res2Id = `int-res2-${runTag}`;
    const logIds = [
      `int-log-s1-${runTag}`,
      `int-log-a1-${runTag}`,
      `int-log-s2-${runTag}`,
      `int-log-r2-${runTag}`,
      `int-log-d1-${runTag}`,
      `int-log-d2-${runTag}`,
      `int-log-c1-${runTag}`,
    ];
    const notifIds = [
      `int-nu1-${runTag}`,
      `int-na1-${runTag}`,
      `int-na-ok1-${runTag}`,
      `int-nu2-${runTag}`,
      `int-na2-${runTag}`,
      `int-na-rej2-${runTag}`,
    ];
    createdIds.reservations.push(res1Id, res2Id);
    createdIds.logs.push(...logIds);
    createdIds.notifications.push(...notifIds);

    const { data: availResList } = await studentClient
      .from("resources")
      .select("id, name, available_quantity, condition")
      .neq("condition", "UNDER_REPAIR")
      .gt("available_quantity", 0)
      .limit(1);
    const borrowItem = availResList?.[0];

    console.log(`2. Creating reservation via create_reservation_tx (${targetFacility.id} on ${testDate})...`);
    const submittedAt = new Date().toISOString();
    const { error: createErr } = await studentClient.rpc("create_reservation_tx", {
      p_id: res1Id,
      p_reservation_code: `US-INT-1-${runTag.slice(-4)}`,
      p_facility_id: targetFacility.id,
      p_event_name: "Integration Verification Event 1",
      p_purpose: "Automated end-to-end transaction verification",
      p_date: testDate,
      p_start_time: "20:00",
      p_end_time: "21:00",
      p_expected_attendees: 10,
      p_submitted_at: submittedAt,
      p_facility_name: targetFacility.name,
      p_resources: borrowItem
        ? [{ id: `int-req-${runTag}`, resource_id: borrowItem.id, name: borrowItem.name, quantity: 1 }]
        : [],
      p_log_id: logIds[0],
      p_user_notif_id: notifIds[0],
      p_admin_notif_id: notifIds[1],
    });
    if (createErr) throw new Error(`create_reservation_tx failed: ${createErr.message}`);
    console.log("✓ create_reservation_tx committed reservation 1");

    let peerCreds = null;
    if (svc) {
      const peerTmp = await createEphemeralUser(svc, { role: "STUDENT" });
      peerCreds = { email: peerTmp.email, password: peerTmp.password };
      ephemeralUsers.push(peerTmp.id);
      const peerClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
      try {
        const { data: peerAuth, error: peerAuthErr } = await peerClient.auth.signInWithPassword({
          email: peerTmp.email,
          password: peerTmp.password,
        });
        if (peerAuthErr) throw peerAuthErr;

        const { data: peerSched, error: peerSchedErr } = await peerClient.rpc("get_facility_schedule");
        if (peerSchedErr) throw peerSchedErr;
        const sharedSlot = (peerSched || []).find((s) => s.id === res1Id);
        assert.ok(sharedSlot, "Another student must see reservation 1 in get_facility_schedule()");
        assert.equal(sharedSlot.is_owner, false);
        assert.equal(sharedSlot.event_name, "Integration Verification Event 1");
        assert.equal(sharedSlot.user_name, profile.name);
        assert.equal(sharedSlot.department, profile.department);
        console.log("✓ Second student sees full event title, requester name, and department on shared schedule");

        await peerClient.realtime.setAuth(peerAuth.session.access_token);
        let resolveBc;
        let rejectBc;
        const bcReceived = new Promise((res, rej) => {
          resolveBc = res;
          rejectBc = rej;
        });
        const bcChannel = peerClient
          .channel("campus-schedule")
          .on("broadcast", { event: "schedule_changed" }, () => resolveBc());
        await new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error("Schedule broadcast subscribe timed out")), 10_000);
          bcChannel.subscribe((status, err) => {
            if (status === "SUBSCRIBED") {
              clearTimeout(t);
              res();
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              clearTimeout(t);
              rej(new Error(`Schedule broadcast subscribe failed: ${status} ${err?.message ?? ""}`));
            }
          });
        });

        try {
          const { error: bcCreateErr } = await studentClient.rpc("create_reservation_tx", {
            p_id: res2Id,
            p_reservation_code: `US-INT-2-${runTag.slice(-4)}`,
            p_facility_id: targetFacility.id,
            p_event_name: "Integration Verification Event 2",
            p_purpose: "Automated schedule broadcast & rejection check",
            p_date: testDate,
            p_start_time: "21:00",
            p_end_time: "22:00",
            p_expected_attendees: 8,
            p_submitted_at: submittedAt,
            p_facility_name: targetFacility.name,
            p_resources: [],
            p_log_id: logIds[2],
            p_user_notif_id: notifIds[3],
            p_admin_notif_id: notifIds[4],
          });
          if (bcCreateErr) throw new Error(`create_reservation_tx (slot 2) failed: ${bcCreateErr.message}`);

          const bcTimer = setTimeout(
            () => rejectBc(new Error("schedule_changed broadcast timed out (10s)")),
            10_000
          );
          try {
            await bcReceived;
          } finally {
            clearTimeout(bcTimer);
          }
          console.log("✓ Second student received live schedule_changed broadcast (<10s)");
        } finally {
          await peerClient.removeChannel(bcChannel).catch(() => {});
          await peerClient.realtime.disconnect().catch(() => {});
        }
      } finally {
        await peerClient.auth.signOut().catch(() => {});
      }
    }

    console.log("3. Verifying conflict guard on overlapping slot...");
    createdIds.reservations.push(`int-overlap-${runTag}`);
    createdIds.logs.push(`int-log-ov-${runTag}`);
    createdIds.notifications.push(`int-nu-ov-${runTag}`, `int-na-ov-${runTag}`);
    const { error: conflictErr } = await studentClient.rpc("create_reservation_tx", {
      p_id: `int-overlap-${runTag}`,
      p_reservation_code: `US-INT-OV-${runTag.slice(-4)}`,
      p_facility_id: targetFacility.id,
      p_event_name: "Overlapping Test Event",
      p_purpose: "Should trigger SCHEDULE_CONFLICT",
      p_date: testDate,
      p_start_time: "20:00",
      p_end_time: "21:00",
      p_expected_attendees: 5,
      p_submitted_at: submittedAt,
      p_facility_name: targetFacility.name,
      p_resources: [],
      p_log_id: `int-log-ov-${runTag}`,
      p_user_notif_id: `int-nu-ov-${runTag}`,
      p_admin_notif_id: `int-na-ov-${runTag}`,
    });
    assert.ok(
      conflictErr?.message?.includes("SCHEDULE_CONFLICT"),
      `Expected SCHEDULE_CONFLICT, got: ${conflictErr?.message || "success"}`
    );
    console.log("✓ Overlap trigger rejected duplicate slot with SCHEDULE_CONFLICT");

    const raceIds = [`int-race-a-${runTag}`, `int-race-b-${runTag}`];
    createdIds.reservations.push(...raceIds);
    createdIds.logs.push(`int-log-ra-${runTag}`, `int-log-rb-${runTag}`);
    createdIds.notifications.push(
      `int-nu-ra-${runTag}`,
      `int-na-ra-${runTag}`,
      `int-nu-rb-${runTag}`,
      `int-na-rb-${runTag}`
    );
    const raceResults = await Promise.all(
      raceIds.map((raceId, idx) => {
        const tag = idx === 0 ? "ra" : "rb";
        return studentClient.rpc("create_reservation_tx", {
          p_id: raceId,
          p_reservation_code: `US-INT-R${idx}-${runTag.slice(-4)}`,
          p_facility_id: targetFacility.id,
          p_event_name: `Concurrent Race Test ${idx + 1}`,
          p_purpose: "Verify advisory lock serializes simultaneous bookings",
          p_date: testDate,
          p_start_time: "18:00",
          p_end_time: "19:00",
          p_expected_attendees: 5,
          p_submitted_at: submittedAt,
          p_facility_name: targetFacility.name,
          p_resources: [],
          p_log_id: `int-log-${tag}-${runTag}`,
          p_user_notif_id: `int-nu-${tag}-${runTag}`,
          p_admin_notif_id: `int-na-${tag}-${runTag}`,
        });
      })
    );
    const raceSuccesses = raceResults.filter((r) => !r.error);
    const raceConflicts = raceResults.filter((r) => r.error?.message?.includes("SCHEDULE_CONFLICT"));
    assert.equal(raceSuccesses.length, 1, `Expected 1 concurrent booking to win, got ${raceSuccesses.length}`);
    assert.equal(raceConflicts.length, 1, `Expected 1 concurrent booking to fail with SCHEDULE_CONFLICT, got ${raceConflicts.length}`);
    const winnerId = raceIds[raceResults.findIndex((r) => !r.error)];
    const { error: raceDelErr } = await studentClient.rpc("delete_reservation_tx", {
      p_reservation_id: winnerId,
      p_log_id: null,
    });
    if (raceDelErr) throw new Error(`Cleanup of concurrent test reservation failed: ${raceDelErr.message}`);
    console.log("✓ Concurrent double-booking race blocked by advisory lock (1 won, 1 SCHEDULE_CONFLICT)");

    console.log(`4. Signing in as Admin (${adminEmail}) and approving reservation 1...`);
    const { error: adminAuthErr } = await adminClient.auth.signInWithPassword({
      email: adminEmail,
      password: adminPassword,
    });
    if (adminAuthErr) throw new Error(`Admin auth failed: ${adminAuthErr.message}`);

    await studentClient.realtime.setAuth(authData.session.access_token);
    let resolveRt;
    let rejectRt;
    const rtReceived = new Promise((res, rej) => {
      resolveRt = res;
      rejectRt = rej;
    });
    const rtChannel = studentClient
      .channel(`int-rt-${runTag}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "reservations" },
        (payload) => {
          if (payload.new?.id === res1Id && payload.new?.status === "APPROVED") {
            resolveRt(payload.new);
          }
        }
      );
    await new Promise((res, rej) => {
      const subTimer = setTimeout(() => rej(new Error("Realtime subscribe timed out")), 10_000);
      rtChannel.subscribe((status, err) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(subTimer);
          res();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(subTimer);
          rej(new Error(`Realtime subscribe failed: ${status} ${err?.message ?? ""}`));
        }
      });
    });

    try {
      const { error: approveErr } = await adminClient.rpc("approve_reservation_tx", {
        p_reservation_id: res1Id,
        p_reviewed_at: new Date().toISOString(),
        p_admin_notes: "Integration verification approved",
        p_log_id: logIds[1],
        p_notif_id: notifIds[2],
      });
      if (approveErr) throw new Error(`approve_reservation_tx failed: ${approveErr.message}`);

      const rtTimer = setTimeout(
        () => rejectRt(new Error("Realtime UPDATE for APPROVED reservation timed out (10s)")),
        10_000
      );
      try {
        await rtReceived;
      } finally {
        clearTimeout(rtTimer);
      }
      console.log("✓ Student received live Realtime UPDATE (APPROVED) without refresh");
    } finally {
      await studentClient.removeChannel(rtChannel).catch(() => {});
      await studentClient.realtime.disconnect().catch(() => {});
    }

    const { data: approvedRow } = await adminClient
      .from("reservations")
      .select("status")
      .eq("id", res1Id)
      .single();
    assert.equal(approvedRow?.status, "APPROVED");
    console.log("✓ approve_reservation_tx transitioned status to APPROVED");

    // Verify cancelling an already-approved booking affects 0 rows (prevents silent UI lie)
    const { data: staleCancelRows, error: staleCancelErr } = await studentClient
      .from("reservations")
      .update({ status: "CANCELLED" })
      .eq("id", res1Id)
      .select("id");
    assert.equal(staleCancelErr, null);
    assert.equal(staleCancelRows?.length ?? 0, 0);
    console.log("✓ Stale cancel on APPROVED reservation returned 0 rows (caught by select guard)");

    if (borrowItem) {
      const { data: deductedRes } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(deductedRes?.available_quantity, borrowItem.available_quantity - 1);

      const { data: linkedRows, error: linkedErr } = await adminClient
        .from("equipment_borrowers")
        .select("id, borrow_code, status, quantity, reservation_id, reservation_code, event_name")
        .eq("reservation_id", res1Id)
        .eq("resource_id", borrowItem.id);
      if (linkedErr) throw new Error(`linked equipment_borrowers query failed: ${linkedErr.message}`);
      assert.equal(linkedRows?.length, 1, "approve_reservation_tx must create a linked Borrowed Items row");
      assert.equal(linkedRows[0].status, "BORROWED");
      assert.equal(linkedRows[0].quantity, 1);
      assert.ok(linkedRows[0].reservation_code, "linked row must preserve reservation_code");
      assert.ok(linkedRows[0].event_name, "linked row must preserve event_name");
      createdIds.borrowers.push(linkedRows[0].id);

      const { data: stuBorrows, error: stuBorrowsErr } = await studentClient.rpc("get_equipment_borrowers");
      if (stuBorrowsErr) throw new Error(`student get_equipment_borrowers failed: ${stuBorrowsErr.message}`);
      assert.ok(
        (stuBorrows || []).some((row) => row.id === linkedRows[0].id && row.reservation_code === linkedRows[0].reservation_code),
        "student get_equipment_borrowers must include reservation-linked borrowed row"
      );
    }

    const { error: completeErr } = await adminClient.rpc("complete_reservation_tx", {
      p_reservation_id: res1Id,
      p_completed_at: new Date().toISOString(),
      p_log_id: logIds[6],
    });
    if (completeErr) throw new Error(`complete_reservation_tx failed: ${completeErr.message}`);
    const { data: completedRow } = await adminClient
      .from("reservations")
      .select("status")
      .eq("id", res1Id)
      .single();
    assert.equal(completedRow?.status, "COMPLETED");
    if (borrowItem && createdIds.borrowers[0]) {
      const linkedBorrowId = createdIds.borrowers[0];
      const { data: afterCompleteRes } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(
        afterCompleteRes?.available_quantity,
        borrowItem.available_quantity - 1,
        "complete_reservation_tx must not double-restore stock tracked in equipment_borrowers"
      );

      const sampleResPhoto =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
      const { error: resProofErr } = await studentClient.rpc("submit_equipment_return_proof_tx", {
        p_borrow_id: linkedBorrowId,
        p_return_proof_image: sampleResPhoto,
        p_return_notes: "Reservation equipment returned with photo proof",
      });
      if (resProofErr) throw new Error(`submit_equipment_return_proof_tx (reservation link) failed: ${resProofErr.message}`);

      const { data: retNotifs } = await adminClient
        .from("notifications")
        .select("id, type, target_role, read")
        .eq("type", "BORROW_RETURN_SUBMITTED")
        .eq("target_role", "ADMINISTRATOR")
        .eq("read", false)
        .ilike("message", `%${borrowItem.name}%`);
      assert.ok((retNotifs?.length ?? 0) >= 1, "BORROW_RETURN_SUBMITTED admin notification expected");
      createdIds.notifications.push(...retNotifs.map((n) => n.id));

      const { error: resReturnErr } = await adminClient.rpc("return_equipment_borrow_tx", {
        p_borrow_id: linkedBorrowId,
        p_notes: "Verified return for reservation equipment",
      });
      if (resReturnErr) throw new Error(`return_equipment_borrow_tx (reservation link) failed: ${resReturnErr.message}`);

      const { data: restoredRes } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(restoredRes?.available_quantity, borrowItem.available_quantity);
    }
    console.log("✓ complete_reservation_tx transitioned status to COMPLETED and linked equipment restored ONCE on photo return");

    const { error: stuDelCompletedErr } = await studentClient.rpc("delete_reservation_tx", {
      p_reservation_id: res1Id,
      p_log_id: null,
    });
    assert.ok(stuDelCompletedErr, "Student must not be able to delete COMPLETED reservation");
    console.log("✓ Student delete on COMPLETED reservation blocked by RLS");

    console.log("5. Rejecting reservation 2 via reject_reservation_tx...");
    if (!svc) {
      const { error: create2Err } = await studentClient.rpc("create_reservation_tx", {
        p_id: res2Id,
        p_reservation_code: `US-INT-2-${runTag.slice(-4)}`,
        p_facility_id: targetFacility.id,
        p_event_name: "Integration Verification Event 2",
        p_purpose: "Automated rejection path check",
        p_date: testDate,
        p_start_time: "21:00",
        p_end_time: "22:00",
        p_expected_attendees: 8,
        p_submitted_at: submittedAt,
        p_facility_name: targetFacility.name,
        p_resources: [],
        p_log_id: logIds[2],
        p_user_notif_id: notifIds[3],
        p_admin_notif_id: notifIds[4],
      });
      if (create2Err) throw new Error(`create_reservation_tx (slot 2) failed: ${create2Err.message}`);
    }

    const { error: rejectErr } = await adminClient.rpc("reject_reservation_tx", {
      p_reservation_id: res2Id,
      p_reviewed_at: new Date().toISOString(),
      p_rejection_reason: "Integration test rejection check",
      p_log_id: logIds[3],
      p_notif_id: notifIds[5],
    });
    if (rejectErr) throw new Error(`reject_reservation_tx failed: ${rejectErr.message}`);

    const { data: rejectedRow } = await adminClient
      .from("reservations")
      .select("status")
      .eq("id", res2Id)
      .single();
    assert.equal(rejectedRow?.status, "REJECTED");
    const { data: rejLinkedBorrows } = await adminClient
      .from("equipment_borrowers")
      .select("id")
      .eq("reservation_id", res2Id);
    assert.equal(rejLinkedBorrows?.length ?? 0, 0, "Rejected reservations must never create Borrowed Items rows");
    console.log("✓ reject_reservation_tx transitioned status to REJECTED (no Borrowed Items created)");

    console.log("6. Deleting both test reservations via delete_reservation_tx...");
    for (const [idx, id] of [res1Id, res2Id].entries()) {
      const { error: delErr } = await adminClient.rpc("delete_reservation_tx", {
        p_reservation_id: id,
        p_log_id: logIds[4 + idx],
      });
      if (delErr) throw new Error(`delete_reservation_tx failed on ${id}: ${delErr.message}`);
    }
    const { data: remainingRows } = await adminClient
      .from("reservations")
      .select("id")
      .in("id", [res1Id, res2Id]);
    assert.equal(remainingRows?.length ?? 0, 0);
    console.log("✓ delete_reservation_tx removed both test reservations");

    if (borrowItem) {
      const res3Id = `int-res-3-${runTag}`;
      const res3LogCreate = `int-log-3c-${runTag}`;
      const res3LogApprove = `int-log-3a-${runTag}`;
      const res3LogDelete = `int-log-3d-${runTag}`;
      const res3Notifs = [`int-nu-3-${runTag}`, `int-na-3-${runTag}`, `int-nap-3-${runTag}`];
      createdIds.reservations.push(res3Id);
      createdIds.logs.push(res3LogCreate, res3LogApprove, res3LogDelete);
      createdIds.notifications.push(...res3Notifs);

      const { error: create3Err } = await studentClient.rpc("create_reservation_tx", {
        p_id: res3Id,
        p_reservation_code: `US-INT-3-${runTag.slice(-4)}`,
        p_facility_id: targetFacility.id,
        p_event_name: "Integration Approved Delete Stock Check",
        p_purpose: "Verify APPROVED delete restores stock and removes unreturned linked loans",
        p_date: testDate,
        p_start_time: "18:00",
        p_end_time: "19:00",
        p_expected_attendees: 10,
        p_submitted_at: submittedAt,
        p_facility_name: targetFacility.name,
        p_resources: [{ id: `int-req-3-${runTag}`, resource_id: borrowItem.id, name: borrowItem.name, quantity: 1 }],
        p_log_id: res3LogCreate,
        p_user_notif_id: res3Notifs[0],
        p_admin_notif_id: res3Notifs[1],
      });
      if (create3Err) throw new Error(`create_reservation_tx (slot 3) failed: ${create3Err.message}`);

      const { error: approve3Err } = await adminClient.rpc("approve_reservation_tx", {
        p_reservation_id: res3Id,
        p_reviewed_at: new Date().toISOString(),
        p_admin_notes: "Approved for delete stock check",
        p_log_id: res3LogApprove,
        p_notif_id: res3Notifs[2],
      });
      if (approve3Err) throw new Error(`approve_reservation_tx (slot 3) failed: ${approve3Err.message}`);

      const { data: linked3 } = await adminClient
        .from("equipment_borrowers")
        .select("id")
        .eq("reservation_id", res3Id);
      assert.equal(linked3?.length, 1, "APPROVED reservation 3 must have 1 linked borrow row");
      const linked3Id = linked3[0].id;
      createdIds.borrowers.push(linked3Id);

      const { error: activeDelErr } = await adminClient.rpc("delete_equipment_borrow_tx", {
        p_borrow_id: linked3Id,
      });
      assert.ok(
        activeDelErr?.message?.includes("VALIDATION_ERROR"),
        `delete_equipment_borrow_tx must block deleting active loan on APPROVED reservation, got: ${activeDelErr?.message || "success"}`
      );

      const { error: del3Err } = await adminClient.rpc("delete_reservation_tx", {
        p_reservation_id: res3Id,
        p_log_id: res3LogDelete,
      });
      if (del3Err) throw new Error(`delete_reservation_tx (slot 3) failed: ${del3Err.message}`);

      const { data: afterDel3Res } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(afterDel3Res?.available_quantity, borrowItem.available_quantity);

      const { data: leftover3 } = await adminClient
        .from("equipment_borrowers")
        .select("id")
        .eq("id", linked3Id);
      assert.equal(leftover3?.length ?? 0, 0, "Unreturned linked borrow row must be deleted with APPROVED reservation");
      createdIds.borrowers = createdIds.borrowers.filter((id) => id !== linked3Id);
      console.log("✓ delete_reservation_tx on APPROVED reservation restored stock once and cleaned up unreturned loan");
    }

    console.log("7. Verifying public.equipment_borrowers RPC lifecycle...");
    if (borrowItem) {
      const borrowId = `int-eb-${runTag}`;
      const rejectBorrowId = `int-eb-rej-${runTag}`;
      createdIds.borrowers.push(borrowId, rejectBorrowId);
      const { error: ebCreateErr } = await studentClient.rpc("create_equipment_borrow_tx", {
        p_id: borrowId,
        p_borrow_code: `EB-INT-${runTag.slice(-4)}`,
        p_borrower_name: "Integration Student",
        p_borrower_type: "STUDENT",
        p_borrower_id_number: "INT-001",
        p_department: "College of Computer Studies (CCS)",
        p_resource_id: borrowItem.id,
        p_quantity: 1,
        p_purpose: "Automated equipment borrow test",
        p_borrow_date: testDate,
        p_due_date: testDate,
        p_notes: "",
      });
      if (ebCreateErr) throw new Error(`create_equipment_borrow_tx failed: ${ebCreateErr.message}`);

      const { data: borrowReqNotifs } = await adminClient
        .from("notifications")
        .select("id, type, target_role, read")
        .eq("type", "BORROW_REQUESTED")
        .eq("target_role", "ADMINISTRATOR")
        .eq("read", false)
        .ilike("message", `%${borrowItem.name}%`);
      assert.ok((borrowReqNotifs?.length ?? 0) >= 1, "BORROW_REQUESTED admin notification expected");
      createdIds.notifications.push(...borrowReqNotifs.map((n) => n.id));

      const { error: ebApproveErr } = await adminClient.rpc("approve_equipment_borrow_tx", {
        p_borrow_id: borrowId,
        p_notes: "Approved in integration test",
      });
      if (ebApproveErr) throw new Error(`approve_equipment_borrow_tx failed: ${ebApproveErr.message}`);

      const { data: afterBorrowRes } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(afterBorrowRes?.available_quantity, borrowItem.available_quantity - 1);

      const sampleReturnPhoto =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
      const { error: ebMissingProofErr } = await adminClient.rpc("return_equipment_borrow_tx", {
        p_borrow_id: borrowId,
        p_notes: "Should fail without photo proof",
      });
      if (!ebMissingProofErr) {
        throw new Error("return_equipment_borrow_tx should reject return when photo proof is missing.");
      }

      if (peerCreds) {
        const peerClient2 = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
        await peerClient2.auth.signInWithPassword(peerCreds);
        const { error: crossUserProofErr } = await peerClient2.rpc("submit_equipment_return_proof_tx", {
          p_borrow_id: borrowId,
          p_return_proof_image: sampleReturnPhoto,
          p_return_notes: "Unauthorized tamper attempt",
        });
        await peerClient2.auth.signOut().catch(() => {});
        assert.ok(
          crossUserProofErr?.message?.includes("FORBIDDEN"),
          `Expected FORBIDDEN on cross-user return proof, got: ${crossUserProofErr?.message || "success"}`
        );
      }

      const { error: ebProofErr } = await studentClient.rpc("submit_equipment_return_proof_tx", {
        p_borrow_id: borrowId,
        p_return_proof_image: sampleReturnPhoto,
        p_return_notes: "Returned clean in integration test",
      });
      if (ebProofErr) throw new Error(`submit_equipment_return_proof_tx failed: ${ebProofErr.message}`);

      const { data: borrowRetNotifs } = await adminClient
        .from("notifications")
        .select("id, type, target_role, read")
        .eq("type", "BORROW_RETURN_SUBMITTED")
        .eq("target_role", "ADMINISTRATOR")
        .eq("read", false)
        .ilike("message", `%EB-INT-${runTag.slice(-4)}%`);
      assert.ok((borrowRetNotifs?.length ?? 0) >= 1, "BORROW_RETURN_SUBMITTED admin notification expected");
      createdIds.notifications.push(...borrowRetNotifs.map((n) => n.id));

      const { data: pendingProofRow } = await adminClient
        .from("equipment_borrowers")
        .select("status, return_proof_image")
        .eq("id", borrowId)
        .single();
      assert.equal(pendingProofRow?.status, "RETURN_PENDING");
      assert.equal(pendingProofRow?.return_proof_image, sampleReturnPhoto);

      const { error: ebRejectProofErr } = await adminClient.rpc("reject_equipment_return_proof_tx", {
        p_borrow_id: borrowId,
        p_notes: "Blurry photo test",
      });
      if (ebRejectProofErr) {
        throw new Error(`reject_equipment_return_proof_tx failed: ${ebRejectProofErr.message}`);
      }
      const { data: afterRejectProofRow } = await adminClient
        .from("equipment_borrowers")
        .select("status, return_proof_image")
        .eq("id", borrowId)
        .single();
      assert.equal(afterRejectProofRow?.status, "BORROWED");
      assert.equal(afterRejectProofRow?.return_proof_image, null);

      const { error: ebReProofErr } = await studentClient.rpc("submit_equipment_return_proof_tx", {
        p_borrow_id: borrowId,
        p_return_proof_image: sampleReturnPhoto,
        p_return_notes: "Clear photo resubmitted",
      });
      if (ebReProofErr) throw new Error(`submit_equipment_return_proof_tx (resubmit) failed: ${ebReProofErr.message}`);

      const { error: ebReturnErr } = await adminClient.rpc("return_equipment_borrow_tx", {
        p_borrow_id: borrowId,
        p_notes: "Returned in integration test",
      });
      if (ebReturnErr) throw new Error(`return_equipment_borrow_tx failed: ${ebReturnErr.message}`);

      const { data: afterReturnRes } = await adminClient
        .from("resources")
        .select("available_quantity")
        .eq("id", borrowItem.id)
        .single();
      assert.equal(afterReturnRes?.available_quantity, borrowItem.available_quantity);

      const { error: ebDelErr } = await adminClient.rpc("delete_equipment_borrow_tx", {
        p_borrow_id: borrowId,
      });
      if (ebDelErr) throw new Error(`delete_equipment_borrow_tx failed: ${ebDelErr.message}`);

      const { error: ebRejCreateErr } = await studentClient.rpc("create_equipment_borrow_tx", {
        p_id: rejectBorrowId,
        p_borrow_code: `EB-REJ-${runTag.slice(-4)}`,
        p_borrower_name: "Integration Student",
        p_borrower_type: "STUDENT",
        p_borrower_id_number: "INT-001",
        p_department: "College of Computer Studies (CCS)",
        p_resource_id: borrowItem.id,
        p_quantity: 1,
        p_purpose: "Automated equipment rejection test",
        p_borrow_date: testDate,
        p_due_date: testDate,
        p_notes: "",
      });
      if (ebRejCreateErr) throw new Error(`create_equipment_borrow_tx (reject) failed: ${ebRejCreateErr.message}`);

      const { error: ebRejErr } = await adminClient.rpc("reject_equipment_borrow_tx", {
        p_borrow_id: rejectBorrowId,
        p_notes: "Rejected in integration test",
      });
      if (ebRejErr) throw new Error(`reject_equipment_borrow_tx failed: ${ebRejErr.message}`);

      const { data: rejBorrowRow } = await adminClient
        .from("equipment_borrowers")
        .select("status")
        .eq("id", rejectBorrowId)
        .single();
      assert.equal(rejBorrowRow?.status, "REJECTED");

      const { error: ebRejDelErr } = await adminClient.rpc("delete_equipment_borrow_tx", {
        p_borrow_id: rejectBorrowId,
      });
      if (ebRejDelErr) throw new Error(`delete_equipment_borrow_tx (reject) failed: ${ebRejDelErr.message}`);

      createdIds.borrowers = createdIds.borrowers.filter(
        (id) => id !== borrowId && id !== rejectBorrowId
      );
      console.log("✓ public.equipment_borrowers approve/return + reject + admin notifications passed");
    }

    console.log("\n>>> ALL SUPABASE INTEGRATION & RPC TESTS PASSED PERFECTLY! <<<");
  } finally {
    for (const borrowId of createdIds.borrowers) {
      try {
        await adminClient.rpc("delete_equipment_borrow_tx", { p_borrow_id: borrowId });
      } catch {}
    }
    if (createdIds.notifications.length) {
      try {
        await adminClient.from("notifications").delete().in("id", createdIds.notifications);
      } catch {}
    }
    await studentClient.auth.signOut().catch(() => {});
    await adminClient.auth.signOut().catch(() => {});
    if (svc) {
      if (createdIds.notifications.length) {
        await svc.from("notifications").delete().in("id", createdIds.notifications);
      }
      if (createdIds.logs.length) {
        await svc.from("approval_logs").delete().in("id", createdIds.logs);
      }
      if (createdIds.reservations.length) {
        await svc.from("reservations").delete().in("id", createdIds.reservations);
      }
      for (const uid of ephemeralUsers) {
        await deleteEphemeralUser(svc, uid);
      }
    }
  }
}

testIntegration().catch((e) => {
  console.error("Test failed:", e);
  process.exit(1);
});
