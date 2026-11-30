import type { NavTab, UserRole } from "../types";

export type Permission =
  | "FACILITY_BROWSE"
  | "FACILITY_MANAGE"
  | "RESOURCE_BROWSE"
  | "RESOURCE_MANAGE"
  | "BORROW_CREATE"
  | "BORROW_MANAGE"
  | "RESERVATION_CREATE"
  | "RESERVATION_VIEW_ALL"
  | "RESERVATION_APPROVE"
  | "RESERVATION_BYPASS_LEAD_TIME"
  | "RESERVATION_PRIORITY_QUEUE"
  | "REPORTS_VIEW"
  | "USERS_MANAGE"
  | "AUDIT_LOGS_VIEW";

export const CHMSU_EMAIL_DOMAIN = "@chmsu.edu.ph";
export const STUDENT_MIN_LEAD_DAYS = 3;

export const ROLE_LABELS: Record<UserRole, string> = {
  STUDENT: "Student",
  FACULTY: "Faculty & Staff",
  ADMINISTRATOR: "Facility Administrator",
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  STUDENT: "Student",
  FACULTY: "Faculty & Staff",
  ADMINISTRATOR: "Administrator",
};

export const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  STUDENT: new Set<Permission>([
    "FACILITY_BROWSE",
    "RESOURCE_BROWSE",
    "BORROW_CREATE",
    "RESERVATION_CREATE",
  ]),
  FACULTY: new Set<Permission>([
    "FACILITY_BROWSE",
    "RESOURCE_BROWSE",
    "BORROW_CREATE",
    "RESERVATION_CREATE",
    "RESERVATION_BYPASS_LEAD_TIME",
    "RESERVATION_PRIORITY_QUEUE",
  ]),
  ADMINISTRATOR: new Set<Permission>([
    "FACILITY_BROWSE",
    "FACILITY_MANAGE",
    "RESOURCE_BROWSE",
    "RESOURCE_MANAGE",
    "BORROW_CREATE",
    "BORROW_MANAGE",
    "RESERVATION_VIEW_ALL",
    "RESERVATION_APPROVE",
    "REPORTS_VIEW",
    "USERS_MANAGE",
    "AUDIT_LOGS_VIEW",
  ]),
};

export const TAB_PERMISSIONS: Record<NavTab, Permission | null> = {
  dashboard: null,
  facilities: "FACILITY_BROWSE",
  calendar: "FACILITY_BROWSE",
  reservations: "RESERVATION_CREATE",
  resources: "RESOURCE_BROWSE",
  notifications: null,
  reports: "REPORTS_VIEW",
  users: "USERS_MANAGE",
  profile: null,
  "audit-logs": "AUDIT_LOGS_VIEW",
};

export const VALID_TABS: readonly NavTab[] = [
  "dashboard",
  "facilities",
  "calendar",
  "reservations",
  "resources",
  "notifications",
  "reports",
  "users",
  "profile",
  "audit-logs",
];

export function hasPermission(role: UserRole | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function canAccessTab(role: UserRole | undefined, tab: NavTab): boolean {
  if (!role) return false;
  if (tab === "reservations") {
    return hasPermission(role, "RESERVATION_CREATE") || hasPermission(role, "RESERVATION_VIEW_ALL");
  }
  const required = TAB_PERMISSIONS[tab];
  if (!required) return true;
  return hasPermission(role, required);
}

export function isValidNavTab(value: string | null): value is NavTab {
  return value !== null && (VALID_TABS as readonly string[]).includes(value);
}

export function isInstitutionalRegistrationEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIdx = normalized.indexOf("@");
  if (atIdx <= 0) return false;
  return normalized.endsWith(CHMSU_EMAIL_DOMAIN) && normalized.length > CHMSU_EMAIL_DOMAIN.length + 1;
}

export function getCampusDateYMD(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function getMinReservationDate(role: UserRole | undefined, baseDate?: Date): string {
  const [y, m, day] = baseDate
    ? [baseDate.getFullYear(), baseDate.getMonth() + 1, baseDate.getDate()]
    : getCampusDateYMD().split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  if (!hasPermission(role, "RESERVATION_BYPASS_LEAD_TIME")) {
    d.setUTCDate(d.getUTCDate() + STUDENT_MIN_LEAD_DAYS);
  }
  return d.toISOString().slice(0, 10);
}

export function validateReservationLeadTime(
  role: UserRole | undefined,
  dateStr: string,
  baseDate?: Date
): { valid: boolean; minDate: string; message?: string } {
  const minDate = getMinReservationDate(role, baseDate);
  if (!dateStr) {
    return { valid: false, minDate, message: "Please select a reservation date." };
  }
  if (dateStr < minDate) {
    if (!hasPermission(role, "RESERVATION_BYPASS_LEAD_TIME")) {
      return {
        valid: false,
        minDate,
        message: `Student reservations require at least ${STUDENT_MIN_LEAD_DAYS} days advance notice (earliest allowed: ${minDate}).`,
      };
    }
    return {
      valid: false,
      minDate,
      message: `Reservation date cannot be in the past (earliest allowed: ${minDate}).`,
    };
  }
  return { valid: true, minDate };
}

export function getRoleQueuePriority(role: UserRole): number {
  switch (role) {
    case "FACULTY":
      return 0;
    case "ADMINISTRATOR":
      return 1;
    case "STUDENT":
    default:
      return 2;
  }
}

const CHMSU_DEPARTMENT_GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    "Colleges (General / Faculty & Staff)",
    [
      "College of Arts and Sciences (CAS)",
      "College of Business Management and Accountancy (CBMA)",
      "College of Computer Studies (CCS)",
      "College of Education (COED)",
      "College of Engineering (COE)",
      "College of Industrial Technology (CIT)",
    ],
  ],
  [
    "College of Arts and Sciences (CAS)",
    [
      "Bachelor of Arts in English Language",
      "Bachelor of Arts in Social Science",
      "Bachelor of Public Administration",
      "Bachelor of Science in Applied Mathematics",
      "Bachelor of Science in Psychology",
    ],
  ],
  [
    "College of Business Management and Accountancy (CBMA)",
    ["Bachelor of Science in Hospitality Management"],
  ],
  [
    "College of Computer Studies (CCS)",
    ["Bachelor of Science in Information Systems"],
  ],
  [
    "College of Education (COED)",
    [
      "Bachelor of Early Childhood Education (BECEd)",
      "Bachelor of Elementary Education (BEEd)",
      "Bachelor of Physical Education (BPEd)",
      "Bachelor of Special Needs Education (BSNEd)",
      "Bachelor of Secondary Education (BSEd) — Major in English",
      "Bachelor of Secondary Education (BSEd) — Major in Filipino",
      "Bachelor of Secondary Education (BSEd) — Major in Mathematics",
      "Bachelor of Secondary Education (BSEd) — Major in Science",
      "Bachelor of Technology and Livelihood Education (BTLEd) — Major in Home Economics",
      "Bachelor of Technology and Livelihood Education (BTLEd) — Major in Industrial Arts",
    ],
  ],
  [
    "College of Engineering (COE)",
    ["Bachelor of Science in Civil Engineering"],
  ],
  [
    "College of Industrial Technology (CIT)",
    [
      "Bachelor of Industrial Technology (BIT) — Major in Apparel and Fashion Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Architectural Drafting Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Automotive Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Culinary Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Electrical Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Electronics Technology",
      "Bachelor of Industrial Technology (BIT) — Major in HVAC/R Technology",
      "Bachelor of Industrial Technology (BIT) — Major in Mechanical Technology",
    ],
  ],
  [
    "Graduate / Advanced — Master's Degrees",
    [
      "Master in Public Administration (MPA) — Human Resource Management",
      "Master in Public Administration (MPA) — Urban Planning",
      "Master of Arts in Education (MAEd) — Educational Management",
      "Master of Arts in Education (MAEd) — English",
      "Master of Arts in Education (MAEd) — General Science",
      "Master of Arts in Education (MAEd) — Mathematics",
      "Master of Arts in Education (MAEd) — Physical Education",
      "Master of Arts in Education (MAEd) — Technology and Livelihood Education",
      "Master in Technology Management (MTM)",
    ],
  ],
  [
    "Graduate / Advanced — Doctorate Degrees",
    [
      "Doctor in Public Administration (DPA)",
      "Doctor of Education (EdD) in Educational Management",
      "Doctor of Philosophy (PhD) in Technology Management",
    ],
  ],
];

export const CHMSU_DEPARTMENT_OPTIONS = CHMSU_DEPARTMENT_GROUPS.flatMap(([group, items]) =>
  items.map((item) => ({ value: item, label: item, group }))
);

export function buildDepartmentOptions(currentValue?: string) {
  const base = [
    { value: "", label: "Select Your Department / College" },
    ...CHMSU_DEPARTMENT_OPTIONS,
  ];
  const trimmed = currentValue?.trim();
  if (trimmed && !CHMSU_DEPARTMENT_OPTIONS.some((opt) => opt.value === trimmed)) {
    base.push({ value: trimmed, label: `${trimmed} (Legacy)`, group: "Current Profile" });
  }
  return base;
}
