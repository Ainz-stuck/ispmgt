export function getInitials(name?: string | null): string {
  if (!name) return "US";
  const cleaned = name
    .replace(/^(dr\.?|prof\.?|engr\.?)\s+/i, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "US";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const MAX_FACILITY_IMAGE_BYTES = 1_048_576; // 1 MB
export const ALLOWED_FACILITY_IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export function validateFacilityImageUrl(value: string): {
  valid: boolean;
  sanitized?: string;
  error?: string;
} {
  const trimmed = (value || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Facility image path or URL is required." };
  }

  if (trimmed.startsWith("/images/")) {
    if (trimmed.includes("..") || trimmed.includes("\\")) {
      return { valid: false, error: "Local image path must not contain traversal segments." };
    }
    return { valid: true, sanitized: trimmed };
  }

  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" && parsed.hostname) {
        return { valid: true, sanitized: parsed.toString() };
      }
    } catch {
      return { valid: false, error: "Invalid https:// facility image URL." };
    }
  }

  if (/^data:/i.test(trimmed)) {
    const match = trimmed.match(
      /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i
    );
    if (!match) {
      return {
        valid: false,
        error: "Only base64 PNG, JPEG, or WebP images are permitted (SVG data URIs are blocked).",
      };
    }
    const base64 = match[2];
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    const byteLength = Math.floor((base64.length * 3) / 4) - padding;
    if (byteLength > MAX_FACILITY_IMAGE_BYTES) {
      return {
        valid: false,
        error: "Uploaded image exceeds the 1 MB size limit.",
      };
    }
    return { valid: true, sanitized: trimmed };
  }

  return {
    valid: false,
    error: "Use a relative /images/... path, an https:// URL, or a base64 PNG/JPEG/WebP image.",
  };
}

export function validateReturnProofDataUrl(value: string): {
  valid: boolean;
  sanitized?: string;
  error?: string;
} {
  if (!/^data:image\//i.test((value || "").trim())) {
    return {
      valid: false,
      error: "Return proof must be an uploaded PNG, JPEG, or WebP photo.",
    };
  }
  return validateFacilityImageUrl(value);
}

export async function compressImageFileToDataUrl(file: File): Promise<{
  valid: boolean;
  sanitized?: string;
  error?: string;
}> {
  if (!ALLOWED_FACILITY_IMAGE_MIME.has(file.type)) {
    return { valid: false, error: "Unsupported image type. Upload a PNG, JPEG, or WebP photo." };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Read failed"));
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.readAsDataURL(file);
  }).catch(() => "");

  if (!rawDataUrl) {
    return { valid: false, error: "Could not read selected image file." };
  }

  const directCheck = validateReturnProofDataUrl(rawDataUrl);
  if (directCheck.valid) return directCheck;

  // Downscale larger phone/camera photos into a bounded <= 1 MB JPEG data URL
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = rawDataUrl;
  });
  if (!img) return { valid: false, error: "Uploaded photo could not be processed." };

  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return { valid: false, error: "Browser canvas is unavailable for image resize." };
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.8, 0.6, 0.45]) {
    const compressed = validateReturnProofDataUrl(canvas.toDataURL("image/jpeg", quality));
    if (compressed.valid) return compressed;
  }
  return { valid: false, error: "Photo exceeds 1 MB even after compression. Choose a smaller image." };
}

export function safeFacilityImageSrc(value?: string | null): string {
  const check = validateFacilityImageUrl(value || "");
  return check.valid && check.sanitized ? check.sanitized : "/images/campus_hero.jpg";
}

export function escapeCsvCell(val: unknown): string {
  const raw = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function slotOverlapsHour(startTime: string, endTime: string, hourInt: number): boolean {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  const startMins = (Number.isFinite(sh) ? sh : 0) * 60 + (Number.isFinite(sm) ? sm : 0);
  const endMins = (Number.isFinite(eh) ? eh : 0) * 60 + (Number.isFinite(em) ? em : 0);
  const slotStart = hourInt * 60;
  const slotEnd = (hourInt + 1) * 60;
  return startMins < slotEnd && endMins > slotStart;
}

export function checkTimeConflict(
  existing: {
    date: string;
    startTime: string;
    endTime: string;
    status: string;
    facilityId: string;
    id: string;
  },
  facilityId: string,
  date: string,
  startTime: string,
  endTime: string,
  excludeReservationId?: string
): boolean {
  if (existing.id === excludeReservationId) return false;
  if (existing.facilityId !== facilityId) return false;
  if (existing.date !== date) return false;
  if (existing.status === "REJECTED" || existing.status === "CANCELLED" || existing.status === "COMPLETED") return false;

  const toMinutes = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };

  return toMinutes(startTime) < toMinutes(existing.endTime) && toMinutes(endTime) > toMinutes(existing.startTime);
}

export function getPeakVenue(venueUsage: Record<string, number>): string {
  let peakVenue = "None";
  let peakMinutes = 0;
  for (const [venue, mins] of Object.entries(venueUsage)) {
    if (mins > peakMinutes) {
      peakMinutes = mins;
      peakVenue = venue;
    }
  }
  return peakVenue;
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string" &&
    (err as { message: string }).message
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function getUpcomingFacilitySlots<
  T extends { facilityId: string; date: string; startTime: string; status: string },
>(
  slots: T[],
  facilityId: string,
  todayYMD: string = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
): T[] {
  return slots
    .filter(
      (r) =>
        r.facilityId === facilityId &&
        r.status !== "CANCELLED" &&
        r.status !== "REJECTED" &&
        r.status !== "COMPLETED" &&
        r.date >= todayYMD
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

export function computeLeadDays(eventDate: string, submittedAt: string): number | null {
  if (!eventDate || !submittedAt) return null;
  // Anchor eventDate to campus midnight (Asia/Manila UTC+8) regardless of browser timezone.
  const eventMs = new Date(`${eventDate}T00:00:00+08:00`).getTime();
  // Bare "YYYY-MM-DD HH:MM" strings come from Postgres UTC TIMESTAMPTZ slices.
  const normalizedSubmitted =
    submittedAt.includes("T") || submittedAt.endsWith("Z")
      ? submittedAt
      : `${submittedAt.replace(" ", "T")}Z`;
  const createdMs = new Date(normalizedSubmitted).getTime();
  if (!Number.isFinite(eventMs) || !Number.isFinite(createdMs)) return null;
  return Math.max(0, (eventMs - createdMs) / 86_400_000);
}

export async function collectPagedRows<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; count: number | null }>,
  pageSize: number = 1000
): Promise<T[]> {
  const allRows: T[] = [];
  for (let from = 0; ; ) {
    const { data, count } = await fetchPage(from, from + pageSize - 1);
    const rows = data || [];
    allRows.push(...rows);
    from += rows.length;
    if (rows.length === 0 || (count !== null ? allRows.length >= count : rows.length < pageSize)) {
      break;
    }
  }
  return allRows;
}

export function resolveProfileLoadOutcome<T extends { status: string }>(params: {
  profile?: T | null;
  error?: unknown;
  hasLoadedProfile: boolean;
}):
  | { action: "AUTHENTICATE"; profile: T }
  | { action: "SIGN_OUT"; notice: string }
  | { action: "KEEP_TOKEN"; clearAuth: boolean; notice: string } {
  if (params.error !== undefined) {
    return {
      action: "KEEP_TOKEN",
      clearAuth: !params.hasLoadedProfile,
      notice: "Temporary network error verifying your profile. Please refresh the page to retry.",
    };
  }
  if (!params.profile) {
    return {
      action: "SIGN_OUT",
      notice: "Unable to load your account profile. Please sign in again.",
    };
  }
  if (params.profile.status === "DEACTIVATED") {
    return {
      action: "SIGN_OUT",
      notice: "Account suspended. Please contact the Facility Administrator.",
    };
  }
  return { action: "AUTHENTICATE", profile: params.profile };
}

export function throwMappedRpcError(
  err: { code?: string; message?: string },
  options?: { forbiddenMessage?: string; conflictMessage?: string }
): never {
  if (err.code === "PGRST202") {
    throw new Error(
      "Database functions are out of date. Run supabase_schema.sql in the Supabase SQL Editor."
    );
  }
  for (const prefix of ["LEAD_TIME_VIOLATION", "VALIDATION_ERROR", "FORBIDDEN"] as const) {
    if (err.message?.includes(prefix)) {
      if (prefix === "FORBIDDEN" && options?.forbiddenMessage) {
        throw new Error(options.forbiddenMessage);
      }
      throw new Error(err.message.replace(new RegExp(`^.*${prefix}:\\s*`, "i"), ""));
    }
  }
  if (options?.conflictMessage && err.message?.includes("SCHEDULE_CONFLICT")) {
    throw new Error(options.conflictMessage);
  }
  throw err;
}

/** Strips non-digits and leading zeros while preserving `"0"` or `""` while typing. */
export function sanitizeWholeNumberInput(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

export const THEME_STORAGE_KEY = "unispace-theme";
export type AppTheme = "light" | "dark";

export function resolveInitialTheme(stored: string | null, prefersDark: boolean): AppTheme {
  if (stored === "light" || stored === "dark") return stored;
  return prefersDark ? "dark" : "light";
}
