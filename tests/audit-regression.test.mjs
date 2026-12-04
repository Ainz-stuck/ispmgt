import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDepartmentOptions,
  canAccessTab,
  getCampusDateYMD,
  getMinReservationDate,
  getRoleQueuePriority,
  hasPermission,
  isInstitutionalRegistrationEmail,
  validateReservationLeadTime,
} from "../lib/rbac.ts";
import {
  checkTimeConflict,
  collectPagedRows,
  computeLeadDays,
  escapeCsvCell,
  getErrorMessage,
  getPeakVenue,
  getUpcomingFacilitySlots,
  MAX_FACILITY_IMAGE_BYTES,
  resolveProfileLoadOutcome,
  resolveInitialTheme,
  safeFacilityImageSrc,
  sanitizeWholeNumberInput,
  slotOverlapsHour,
  throwMappedRpcError,
  validateFacilityImageUrl,
  validateReturnProofDataUrl,
} from "../lib/utils.ts";

test("escapeCsvCell neutralizes spreadsheet formula injection triggers", () => {
  assert.equal(escapeCsvCell("=CMD()"), "\"'=CMD()\"");
  assert.equal(escapeCsvCell("+1+1"), "\"'+1+1\"");
  assert.equal(escapeCsvCell("-1+1"), "\"'-1+1\"");
  assert.equal(escapeCsvCell("@SUM(A1)"), "\"'@SUM(A1)\"");
  assert.equal(escapeCsvCell("\t=1"), "\"'\t=1\"");
  assert.equal(escapeCsvCell("\r=1"), "\"'\r=1\"");
  assert.equal(escapeCsvCell('Hello "World"'), '"Hello ""World"""');
});

test("slotOverlapsHour compares minutes accurately across partial-hour spans", () => {
  assert.equal(slotOverlapsHour("16:30", "17:30", 16), true);
  assert.equal(slotOverlapsHour("16:30", "17:30", 17), true);
  assert.equal(slotOverlapsHour("16:30", "17:30", 18), false);
  assert.equal(slotOverlapsHour("09:00", "11:00", 11), false);
  assert.equal(slotOverlapsHour("09:00", "11:00", 10), true);
});

test("validateFacilityImageUrl accepts safe paths/https/raster data URIs and rejects unsafe ones", () => {
  assert.equal(validateFacilityImageUrl("/images/facilities/gym.jpg").valid, true);
  assert.equal(validateFacilityImageUrl("https://cdn.example.edu/hall.jpg").valid, true);

  // Traversal, insecure scheme, javascript URI, SVG XSS, and oversized data URIs must fail
  assert.equal(validateFacilityImageUrl("/images/../secret").valid, false);
  assert.equal(validateFacilityImageUrl("http://example.com/a.jpg").valid, false);
  assert.equal(validateFacilityImageUrl("javascript:alert(1)").valid, false);
  assert.equal(
    validateFacilityImageUrl("data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=").valid,
    false
  );

  const oversizedBase64 = "A".repeat(Math.ceil(((MAX_FACILITY_IMAGE_BYTES + 16) * 4) / 3));
  assert.equal(validateFacilityImageUrl(`data:image/png;base64,${oversizedBase64}`).valid, false);

  assert.equal(safeFacilityImageSrc("javascript:alert(1)"), "/images/campus_hero.jpg");
  assert.equal(safeFacilityImageSrc("/images/facilities/avr.jpg"), "/images/facilities/avr.jpg");
});

test("checkTimeConflict detects overlaps while allowing adjacent slots, self-edits, and inactive bookings", () => {
  const activeSlot = {
    id: "res-1",
    facilityId: "avr",
    date: "2026-12-01",
    startTime: "09:00",
    endTime: "11:00",
    status: "APPROVED",
  };

  assert.equal(checkTimeConflict(activeSlot, "avr", "2026-12-01", "10:00", "12:00"), true);
  assert.equal(checkTimeConflict(activeSlot, "avr", "2026-12-01", "11:00", "13:00"), false);
  assert.equal(checkTimeConflict(activeSlot, "avr", "2026-12-01", "10:00", "12:00", "res-1"), false);
  assert.equal(checkTimeConflict(activeSlot, "gym", "2026-12-01", "10:00", "12:00"), false);
  assert.equal(
    checkTimeConflict({ ...activeSlot, status: "CANCELLED" }, "avr", "2026-12-01", "10:00", "12:00"),
    false
  );
  assert.equal(
    checkTimeConflict({ ...activeSlot, status: "REJECTED" }, "avr", "2026-12-01", "10:00", "12:00"),
    false
  );
  assert.equal(
    checkTimeConflict({ ...activeSlot, status: "COMPLETED" }, "avr", "2026-12-01", "10:00", "12:00"),
    false
  );
});

test("getPeakVenue returns None for empty months and selects the highest-usage venue otherwise", () => {
  assert.equal(getPeakVenue({}), "None");
  assert.equal(getPeakVenue({ "Function Hall": 0 }), "None");
  assert.equal(getPeakVenue({ AVR: 120, "Function Hall": 240 }), "Function Hall");
});

test("rbac permissions, email validation, and student lead-time rules behave as specified", () => {
  assert.equal(hasPermission("STUDENT", "RESERVATION_CREATE"), true);
  assert.equal(hasPermission("STUDENT", "RESERVATION_APPROVE"), false);
  assert.equal(hasPermission("FACULTY", "RESERVATION_BYPASS_LEAD_TIME"), true);
  assert.equal(hasPermission("ADMINISTRATOR", "RESERVATION_CREATE"), false);
  assert.equal(hasPermission("ADMINISTRATOR", "RESERVATION_BYPASS_LEAD_TIME"), false);
  assert.equal(hasPermission("ADMINISTRATOR", "RESERVATION_APPROVE"), true);
  assert.equal(hasPermission("ADMINISTRATOR", "USERS_MANAGE"), true);

  assert.equal(canAccessTab("STUDENT", "users"), false);
  assert.equal(canAccessTab("FACULTY", "reports"), false);
  assert.equal(canAccessTab("ADMINISTRATOR", "reservations"), true);
  assert.equal(canAccessTab("ADMINISTRATOR", "audit-logs"), true);

  assert.equal(isInstitutionalRegistrationEmail("student@chmsu.edu.ph"), true);
  assert.equal(isInstitutionalRegistrationEmail("user@gmail.com"), false);
  assert.equal(isInstitutionalRegistrationEmail("@chmsu.edu.ph"), false);

  const base = new Date(2026, 10, 10); // Nov 10, 2026
  assert.equal(getMinReservationDate("STUDENT", base), "2026-11-13");
  assert.equal(getMinReservationDate("FACULTY", base), "2026-11-10");
  assert.equal(validateReservationLeadTime("STUDENT", "2026-11-12", base).valid, false);
  assert.equal(validateReservationLeadTime("STUDENT", "2026-11-13", base).valid, true);
  assert.equal(validateReservationLeadTime("FACULTY", "2026-11-10", base).valid, true);
  assert.equal(validateReservationLeadTime("FACULTY", "2026-11-09", base).valid, false);

  assert.ok(getRoleQueuePriority("FACULTY") < getRoleQueuePriority("ADMINISTRATOR"));
  assert.ok(getRoleQueuePriority("ADMINISTRATOR") < getRoleQueuePriority("STUDENT"));

  assert.equal(getErrorMessage(new Error("boom"), "fallback"), "boom");
  assert.equal(getErrorMessage({ message: "Postgrest fail" }, "fallback"), "Postgrest fail");
  assert.equal(getErrorMessage({ message: "" }, "fallback"), "fallback");
  assert.equal(getErrorMessage(null, "fallback"), "fallback");
});

test("getUpcomingFacilitySlots excludes past, cancelled, rejected, and other-venue bookings", () => {
  const slots = [
    { id: "past", facilityId: "avr", date: "2026-11-27", startTime: "09:00", status: "APPROVED" },
    { id: "cancelled", facilityId: "avr", date: "2026-11-29", startTime: "09:00", status: "CANCELLED" },
    { id: "rejected", facilityId: "avr", date: "2026-11-29", startTime: "10:00", status: "REJECTED" },
    { id: "completed", facilityId: "avr", date: "2026-11-29", startTime: "11:00", status: "COMPLETED" },
    { id: "other", facilityId: "gym", date: "2026-11-29", startTime: "09:00", status: "APPROVED" },
    { id: "later", facilityId: "avr", date: "2026-12-01", startTime: "13:00", status: "PENDING" },
    { id: "today-pm", facilityId: "avr", date: "2026-11-28", startTime: "14:00", status: "APPROVED" },
    { id: "today-am", facilityId: "avr", date: "2026-11-28", startTime: "08:00", status: "APPROVED" },
  ];

  const upcoming = getUpcomingFacilitySlots(slots, "avr", "2026-11-28");
  assert.deepEqual(
    upcoming.map((s) => s.id),
    ["today-am", "today-pm", "later"]
  );
});

test("computeLeadDays parses bare submittedAt timestamps as UTC consistently", () => {
  const bareUtc = computeLeadDays("2026-11-28", "2026-11-25 14:32");
  const explicitUtc = computeLeadDays("2026-11-28", "2026-11-25T14:32:00Z");
  assert.ok(bareUtc !== null && explicitUtc !== null);
  assert.equal(bareUtc, explicitUtc);
  // 2026-11-28T00:00:00+08:00 == 2026-11-27T16:00:00Z (exactly 1.0 day after 2026-11-26T16:00:00Z)
  assert.equal(computeLeadDays("2026-11-28", "2026-11-26T16:00:00Z"), 1);
  assert.equal(computeLeadDays("", "2026-11-25 14:32"), null);
});

test("getCampusDateYMD uses Asia/Manila date across UTC day rollovers", () => {
  // 2026-11-28T20:00:00Z is already 2026-11-29 04:00 in Asia/Manila (UTC+8).
  assert.equal(getCampusDateYMD(new Date("2026-11-28T20:00:00Z")), "2026-11-29");
  assert.equal(getCampusDateYMD(new Date("2026-11-28T15:59:59Z")), "2026-11-28");
});

test("collectPagedRows continues across pages even when server caps rows below pageSize", async () => {
  const dataset = Array.from({ length: 1200 }, (_, i) => i + 1);
  const calls = [];
  const rows = await collectPagedRows(async (from, to) => {
    calls.push([from, to]);
    const cap = Math.min(to, from + 499);
    return { data: dataset.slice(from, cap + 1), count: dataset.length };
  }, 1000);

  assert.equal(rows.length, 1200);
  assert.deepEqual(calls, [
    [0, 999],
    [500, 1499],
    [1000, 1999],
  ]);
  assert.deepEqual(await collectPagedRows(async () => ({ data: [], count: 0 })), []);
});

test("resolveProfileLoadOutcome preserves tokens on network error and signs out on missing or deactivated profiles", () => {
  const errOutcome = resolveProfileLoadOutcome({
    error: new Error("timeout"),
    hasLoadedProfile: true,
  });
  assert.equal(errOutcome.action, "KEEP_TOKEN");
  assert.equal(errOutcome.clearAuth, false);

  const coldErr = resolveProfileLoadOutcome({
    error: new Error("timeout"),
    hasLoadedProfile: false,
  });
  assert.equal(coldErr.action, "KEEP_TOKEN");
  assert.equal(coldErr.clearAuth, true);

  assert.equal(
    resolveProfileLoadOutcome({ profile: null, hasLoadedProfile: true }).action,
    "SIGN_OUT"
  );
  assert.equal(
    resolveProfileLoadOutcome({ profile: { status: "DEACTIVATED" }, hasLoadedProfile: true }).action,
    "SIGN_OUT"
  );
  assert.equal(
    resolveProfileLoadOutcome({ profile: { status: "ACTIVE" }, hasLoadedProfile: false }).action,
    "AUTHENTICATE"
  );
});

test("throwMappedRpcError translates schema cache, domain prefixes, and fallback errors", () => {
  assert.throws(
    () => throwMappedRpcError({ code: "PGRST202", message: "missing" }),
    /Run supabase_schema\.sql/
  );
  assert.throws(
    () => throwMappedRpcError({ message: "LEAD_TIME_VIOLATION: 3 days required." }),
    { message: "3 days required." }
  );
  assert.throws(
    () => throwMappedRpcError({ message: "VALIDATION_ERROR: Invalid time range." }),
    { message: "Invalid time range." }
  );
  assert.throws(
    () => throwMappedRpcError({ message: "FORBIDDEN: Not allowed." }),
    { message: "Not allowed." }
  );
  assert.throws(
    () =>
      throwMappedRpcError(
        { message: "FORBIDDEN: denied" },
        { forbiddenMessage: "Only admins may approve." }
      ),
    { message: "Only admins may approve." }
  );
  assert.throws(
    () =>
      throwMappedRpcError(
        { message: "SCHEDULE_CONFLICT: overlap" },
        { conflictMessage: "Facility already booked." }
      ),
    { message: "Facility already booked." }
  );
  const raw = { code: "42501", message: "permission denied" };
  assert.throws(() => throwMappedRpcError(raw), (err) => err === raw);
});

test("sanitizeWholeNumberInput allows clearing zero and strips leading zeros when typing", () => {
  assert.equal(sanitizeWholeNumberInput(""), "");
  assert.equal(sanitizeWholeNumberInput("0"), "0");
  assert.equal(sanitizeWholeNumberInput("000"), "0");
  assert.equal(sanitizeWholeNumberInput("05"), "5");
  assert.equal(sanitizeWholeNumberInput("50"), "50");
  assert.equal(sanitizeWholeNumberInput("12a3e-"), "123");
});

test("resolveInitialTheme honors saved preference and falls back to OS preference", () => {
  assert.equal(resolveInitialTheme("light", true), "light");
  assert.equal(resolveInitialTheme("dark", false), "dark");
  assert.equal(resolveInitialTheme(null, true), "dark");
  assert.equal(resolveInitialTheme(null, false), "light");
  assert.equal(resolveInitialTheme("invalid", true), "dark");
});

test("buildDepartmentOptions groups CHMSU programs cleanly and preserves legacy values", () => {
  const defaultOpts = buildDepartmentOptions();
  const groups = new Set(defaultOpts.map((o) => o.group).filter(Boolean));
  assert.equal(groups.size, 9);
  assert.ok(defaultOpts.every((o) => !o.group || o.label !== o.group));
  assert.ok(defaultOpts.some((o) => o.value === "Bachelor of Science in Information Systems"));
  assert.ok(
    defaultOpts.some(
      (o) =>
        o.value ===
        "Bachelor of Industrial Technology (BIT) — Major in HVAC/R Technology"
    )
  );
  assert.ok(defaultOpts.some((o) => o.value === "Doctor of Philosophy (PhD) in Technology Management"));

  const withLegacy = buildDepartmentOptions("Central Library Learning Resources");
  assert.ok(
    withLegacy.some(
      (o) => o.value === "Central Library Learning Resources" && o.group === "Current Profile"
    )
  );
  const withKnown = buildDepartmentOptions("College of Computer Studies (CCS)");
  assert.equal(
    withKnown.filter((o) => o.value === "College of Computer Studies (CCS)").length,
    1
  );
  assert.equal(hasPermission("STUDENT", "BORROW_CREATE"), true);
  assert.equal(hasPermission("STUDENT", "BORROW_MANAGE"), false);
  assert.equal(hasPermission("FACULTY", "BORROW_CREATE"), true);
  assert.equal(hasPermission("ADMINISTRATOR", "BORROW_MANAGE"), true);
});

test("validateReturnProofDataUrl enforces bounded raster data URLs only", () => {
  const validPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  assert.equal(validateReturnProofDataUrl(validPng).valid, true);
  assert.equal(validateReturnProofDataUrl("/images/campus_hero.jpg").valid, false);
  assert.equal(validateReturnProofDataUrl("https://example.com/photo.jpg").valid, false);
  assert.equal(
    validateReturnProofDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").valid,
    false
  );
  assert.equal(validateReturnProofDataUrl("").valid, false);
});
