export type UserRole = "STUDENT" | "FACULTY" | "ADMINISTRATOR";

export interface User {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  email: string;
  contactNumber?: string;
  department: string;
  role: UserRole;
  studentOrEmployeeId: string;
  avatarUrl?: string;
  status: "ACTIVE" | "DEACTIVATED";
  createdAt?: string;
}

// Open string matching public.facilities(id) TEXT so DB-added venues work without a rebuild.
export type FacilityId = string;

export type FacilityStatus = "AVAILABLE" | "MAINTENANCE" | "BOOKED";

export interface Facility {
  id: FacilityId;
  name: string;
  code: string;
  description: string;
  location: string;
  building: string;
  floor: string;
  capacity: number;
  status: FacilityStatus;
  image: string;
  availableResources: string[];
  features: string[];
  operatingHours: string;
  contactPerson: string;
  contactEmail: string;
  guidelines: string[];
}

export type ResourceCategory = "AV_EQUIPMENT" | "AUDIO" | "FURNITURE" | "DISPLAY";
export type ResourceCondition = "EXCELLENT" | "GOOD" | "FAIR" | "UNDER_REPAIR";

export interface ResourceItem {
  id: string;
  name: string;
  category: ResourceCategory;
  facilityScope: FacilityId | "CAMPUS_WIDE";
  totalQuantity: number;
  availableQuantity: number;
  condition: ResourceCondition;
  unit: string;
}

export type ReservationStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "COMPLETED";

export type BorrowerType = "STUDENT" | "FACULTY" | "STAFF";
export type BorrowStatus = "PENDING" | "BORROWED" | "RETURN_PENDING" | "RETURNED" | "REJECTED";

export interface EquipmentBorrowRecord {
  id: string;
  borrowCode: string;
  userId?: string;
  borrowerName: string;
  borrowerType: BorrowerType;
  borrowerIdNumber: string;
  department: string;
  resourceId?: string;
  resourceName: string;
  quantity: number;
  purpose: string;
  borrowDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: BorrowStatus;
  approvedBy?: string;
  borrowedAt?: string;
  returnedAt?: string;
  notes?: string;
  hasReturnProof: boolean;
  returnProofImage?: string;
  returnSubmittedAt?: string;
  returnNotes?: string;
  reservationId?: string;
  reservationCode?: string;
  eventName?: string;
  createdAt: string;
}

export interface RequestedResource {
  resourceId: string;
  name: string;
  quantity: number;
}

export interface Reservation {
  id: string;
  reservationCode: string;
  facilityId: FacilityId;
  facilityName: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  userEmail: string;
  department: string;
  eventName: string;
  purpose: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  expectedAttendees: number;
  resources: RequestedResource[];
  status: ReservationStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  adminNotes?: string;
}

export interface ApprovalLog {
  id: string;
  reservationId: string;
  reservationCode: string;
  eventName: string;
  facilityName: string;
  actorName: string;
  actorRole: UserRole;
  action:
    | "SUBMITTED"
    | "APPROVED"
    | "REJECTED"
    | "COMPLETED"
    | "RESERVATION_UPDATED"
    | "RESERVATION_DELETED"
    | "STATUS_OVERRIDE"
    | "MAINTENANCE_TOGGLE"
    | "RESOURCE_CREATED"
    | "RESOURCE_DELETED"
    | "USER_STATUS_CHANGE"
    | "USER_ROLE_CHANGE"
    | "FACILITY_DETAILS_UPDATE";
  timestamp: string;
  notes: string;
}

export type NotificationType =
  | "RESERVATION_SUBMITTED"
  | "RESERVATION_APPROVED"
  | "RESERVATION_REJECTED"
  | "BORROW_REQUESTED"
  | "BORROW_RETURN_SUBMITTED"
  | "SCHEDULE_REMINDER"
  | "FACILITY_UPDATE"
  | "ACCOUNT_SECURITY";

export interface SystemNotification {
  id: string;
  userId: string;
  targetRole?: UserRole | "ALL";
  title: string;
  message: string;
  type: NotificationType;
  timestamp: string;
  read: boolean;
  reservationId?: string;
}

export interface FacilityScheduleEntry {
  id: string;
  facilityId: FacilityId;
  facilityName: string;
  eventName: string;
  userName: string;
  userRole: UserRole;
  department?: string;
  date: string;
  startTime: string;
  endTime: string;
  status: ReservationStatus;
  isOwner?: boolean;
}

export type AuthView = "landing" | "login" | "register" | "forgot-password" | "terms" | "app";

export type NavTab =
  | "dashboard"
  | "facilities"
  | "calendar"
  | "reservations"
  | "resources"
  | "reports"
  | "notifications"
  | "audit-logs"
  | "profile"
  | "users";
