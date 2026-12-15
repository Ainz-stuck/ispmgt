"use client";

import React, { createContext, useContext, useState, useMemo, useEffect, useCallback } from "react";
import {
  User,
  UserRole,
  Facility,
  FacilityId,
  FacilityStatus,
  FacilityScheduleEntry,
  ResourceItem,
  BorrowerType,
  EquipmentBorrowRecord,
  Reservation,
  ApprovalLog,
  SystemNotification,
  AuthView,
  NavTab,
} from "../types";
import { useAuth, RegisterPayload } from "./AuthContext";
import { supabase } from "../lib/supabase";
import * as db from "../lib/supabase-data";
import {
  canAccessTab,
  hasPermission,
  isValidNavTab,
  validateReservationLeadTime,
} from "../lib/rbac";
import { getErrorMessage } from "../lib/utils";

export type { NavTab };

const DEFAULT_GUEST: User = {
  id: "guest",
  name: "Guest User",
  email: "guest@chmsu.edu.ph",
  department: "University Campus",
  role: "STUDENT",
  studentOrEmployeeId: "2026-00000",
  status: "ACTIVE",
};

export interface ActionResult {
  success: boolean;
  error?: string;
}

interface AppContextType {
  // Authentication & Users
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  authView: AuthView;
  setAuthView: (view: AuthView) => void;
  currentUser: User;
  allUsers: User[];
  login: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string; role?: UserRole }>;
  register: (payload: RegisterPayload) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateUserProfile: (data: Partial<User>) => Promise<ActionResult>;
  toggleUserStatus: (userId: string) => Promise<ActionResult>;
  updateUserRole: (userId: string, role: UserRole) => Promise<ActionResult>;

  // Facilities
  facilities: Facility[];
  updateFacilityStatus: (
    facilityId: FacilityId,
    status: FacilityStatus
  ) => Promise<ActionResult>;
  updateFacilityDetails: (
    facilityId: FacilityId,
    data: Partial<Facility>
  ) => Promise<ActionResult>;

  // Resources
  resources: ResourceItem[];
  createResource: (data: Omit<ResourceItem, "id">) => Promise<ActionResult>;
  updateResource: (
    resourceId: string,
    data: Partial<Omit<ResourceItem, "id">>
  ) => Promise<ActionResult>;
  deleteResource: (resourceId: string) => Promise<ActionResult>;

  // Equipment Borrowers (equipment_store.borrowers)
  equipmentBorrowers: EquipmentBorrowRecord[];
  createEquipmentBorrow: (input: {
    borrowerName: string;
    borrowerType: BorrowerType;
    borrowerIdNumber: string;
    department: string;
    resourceId: string;
    quantity: number;
    purpose: string;
    borrowDate: string;
    dueDate: string;
    notes?: string;
  }) => Promise<ActionResult>;
  approveEquipmentBorrow: (borrowId: string, notes?: string) => Promise<ActionResult>;
  submitEquipmentReturnProof: (
    borrowId: string,
    returnProofImage: string,
    returnNotes?: string
  ) => Promise<ActionResult>;
  fetchEquipmentReturnProof: (
    borrowId?: string,
    onlyPending?: boolean
  ) => Promise<Record<string, string>>;
  returnEquipmentBorrow: (
    borrowId: string,
    notes?: string,
    returnProofImage?: string
  ) => Promise<ActionResult>;
  rejectEquipmentReturnProof: (borrowId: string, notes?: string) => Promise<ActionResult>;
  rejectEquipmentBorrow: (borrowId: string, notes?: string) => Promise<ActionResult>;
  deleteEquipmentBorrow: (borrowId: string) => Promise<ActionResult>;

  // Reservations & Campus Schedule
  reservations: Reservation[];
  scheduleSlots: FacilityScheduleEntry[];
  createReservation: (
    data: Omit<
      Reservation,
      | "id"
      | "reservationCode"
      | "status"
      | "submittedAt"
      | "userId"
      | "userName"
      | "userRole"
      | "userEmail"
      | "department"
    >
  ) => Promise<{
    success: boolean;
    conflict?: FacilityScheduleEntry;
    reservationCode?: string;
    error?: string;
  }>;
  updateReservation: (
    reservationId: string,
    data: Omit<
      Reservation,
      | "id"
      | "reservationCode"
      | "status"
      | "submittedAt"
      | "userId"
      | "userName"
      | "userRole"
      | "userEmail"
      | "department"
    >
  ) => Promise<{
    success: boolean;
    conflict?: FacilityScheduleEntry;
    reservationCode?: string;
    error?: string;
  }>;
  deleteReservation: (reservationId: string) => Promise<ActionResult>;
  approveReservation: (reservationId: string, notes?: string) => Promise<ActionResult>;
  rejectReservation: (reservationId: string, reason: string) => Promise<ActionResult>;
  completeReservation: (reservationId: string) => Promise<ActionResult>;
  cancelReservation: (reservationId: string) => Promise<ActionResult>;

  // Logs & Notifications
  approvalLogs: ApprovalLog[];
  notifications: SystemNotification[];
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<ActionResult>;
  clearReadNotifications: () => Promise<ActionResult>;
  unreadNotificationsCount: number;

  // Navigation & Modals
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  resourcesSection: "inventory" | "borrowed";
  setResourcesSection: (section: "inventory" | "borrowed") => void;
  openResourcesTab: (section?: "inventory" | "borrowed") => void;
  selectedFacilityId: FacilityId | null;
  setSelectedFacilityId: (id: FacilityId | null) => void;
  isBookingModalOpen: boolean;
  editingReservation: Reservation | null;
  preselectedFacilityId: FacilityId | null;
  preselectedDate: string | null;
  preselectedTime: string | null;
  openBookingModal: (facilityId?: FacilityId, date?: string, time?: string) => void;
  openEditBookingModal: (reservation: Reservation) => void;
  closeBookingModal: () => void;
  selectedReservationForReview: Reservation | null;
  setSelectedReservationForReview: (res: Reservation | null) => void;

  // Helpers
  dataError: string | null;
  clearDataError: () => void;
  checkConflict: (
    facilityId: FacilityId,
    date: string,
    startTime: string,
    endTime: string,
    excludeReservationId?: string
  ) => FacilityScheduleEntry | null;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();

  // Core Data States
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [equipmentBorrowers, setEquipmentBorrowers] = useState<EquipmentBorrowRecord[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [scheduleSlots, setScheduleSlots] = useState<FacilityScheduleEntry[]>([]);
  const [approvalLogs, setApprovalLogs] = useState<ApprovalLog[]>([]);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const clearDataError = useCallback(() => setDataError(null), []);

  // UI State with URL ?tab= synchronization
  const [activeTab, setActiveTabState] = useState<NavTab>(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (isValidNavTab(param)) return param;
    }
    return "dashboard";
  });
  const [selectedFacilityId, setSelectedFacilityId] = useState<FacilityId | null>(null);
  const [resourcesSection, setResourcesSection] = useState<"inventory" | "borrowed">("inventory");
  const [isBookingModalOpen, setIsBookingModalOpen] = useState<boolean>(false);
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [preselectedFacilityId, setPreselectedFacilityId] = useState<FacilityId | null>(null);
  const [preselectedDate, setPreselectedDate] = useState<string | null>(null);
  const [preselectedTime, setPreselectedTime] = useState<string | null>(null);
  const [selectedReservationForReview, setSelectedReservationForReview] =
    useState<Reservation | null>(null);

  const currentUser: User = auth.currentUser || DEFAULT_GUEST;

  const setActiveTab = useCallback(
    (tab: NavTab) => {
      const targetTab: NavTab = canAccessTab(currentUser.role, tab) ? tab : "dashboard";
      setActiveTabState(targetTab);
      if (typeof window === "undefined" || !auth.isAuthenticated) return;

      const url = new URL(window.location.href);
      url.searchParams.delete("auth");
      if (targetTab === "dashboard") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", targetTab);
      }
      const nextUrl = `${url.pathname}${url.search}${window.location.hash}`;
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== nextUrl) {
        window.history.pushState(null, "", nextUrl);
      }
    },
    [currentUser.role, auth.isAuthenticated]
  );

  const openResourcesTab = useCallback(
    (section: "inventory" | "borrowed" = "inventory") => {
      setResourcesSection(section);
      setActiveTab("resources");
    },
    [setActiveTab]
  );

  // Enforce RBAC on activeTab when user authenticates or changes role
  useEffect(() => {
    if (typeof window === "undefined" || !auth.isAuthenticated || !auth.currentUser) return;

    const url = new URL(window.location.href);
    const param = url.searchParams.get("tab");
    const role = auth.currentUser.role;
    const resolvedTab: NavTab =
      isValidNavTab(param) && canAccessTab(role, param)
        ? param
        : "dashboard";

    setActiveTabState((prev) =>
      prev === resolvedTab
        ? prev
        : isValidNavTab(param) && canAccessTab(role, param)
        ? param
        : canAccessTab(role, prev)
        ? prev
        : "dashboard"
    );

    const effectiveTab =
      isValidNavTab(param) && canAccessTab(role, param) ? param : "dashboard";
    if (effectiveTab === "dashboard") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", effectiveTab);
    }
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${window.location.hash}`);
  }, [auth.isAuthenticated, auth.currentUser]);

  // Sync browser Back/Forward navigation independently of activeTab updates
  useEffect(() => {
    if (typeof window === "undefined" || !auth.isAuthenticated || !auth.currentUser) return;
    const userRole = auth.currentUser.role;

    const handlePopState = () => {
      const nextParam = new URLSearchParams(window.location.search).get("tab");
      if (isValidNavTab(nextParam) && canAccessTab(userRole, nextParam)) {
        setActiveTabState(nextParam);
      } else {
        setActiveTabState("dashboard");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [auth.isAuthenticated, auth.currentUser]);

  // Fetch all data from Supabase (re-runs only on auth identity/role changes)
  const authUserId = auth.currentUser?.id;
  const authUserRole = auth.currentUser?.role;
  const loadAppData = useCallback(async () => {
    setDataError(null);
    try {
      const facs = await db.fetchFacilities();
      setFacilities(facs);

      if (auth.isAuthenticated && authUserId && authUserRole) {
        const canManageUsers = hasPermission(authUserRole, "USERS_MANAGE");
        const canViewLogs = hasPermission(authUserRole, "AUDIT_LOGS_VIEW");
        const [resrcs, borrowers, users, rsvps, slots, logs, notifs] = await Promise.all([
          db.fetchResources(),
          db.fetchEquipmentBorrowers(),
          canManageUsers ? db.fetchAllUsers() : Promise.resolve([]),
          db.fetchReservations(),
          db.fetchFacilitySchedule(),
          canViewLogs ? db.fetchApprovalLogs() : Promise.resolve([]),
          db.fetchNotifications(authUserId, authUserRole),
        ]);
        setResources(resrcs);
        setEquipmentBorrowers(borrowers);
        setAllUsers(users);
        setReservations(rsvps);
        setScheduleSlots(slots);
        setApprovalLogs(logs);
        setNotifications(notifs);
      } else {
        setResources([]);
        setEquipmentBorrowers([]);
        setAllUsers([]);
        setReservations([]);
        setScheduleSlots([]);
        setApprovalLogs([]);
        setNotifications([]);
      }
    } catch (err) {
      console.error("Error loading app data from Supabase:", err);
      setDataError(getErrorMessage(err, "Failed to load campus data from database. Please refresh."));
    }
  }, [auth.isAuthenticated, authUserId, authUserRole]);

  useEffect(() => {
    loadAppData();
  }, [loadAppData]);

  // Live sync: refetch affected slices when a subscribed table changes.
  const refreshUserRef = React.useRef(auth.refreshCurrentUser);
  const syncErrorActiveRef = React.useRef(false);
  useEffect(() => {
    refreshUserRef.current = auth.refreshCurrentUser;
  }, [auth.refreshCurrentUser]);

  useEffect(() => {
    if (!auth.isAuthenticated || !authUserId || !authUserRole) return;

    const canManageUsers = hasPermission(authUserRole, "USERS_MANAGE");
    const canViewLogs = hasPermission(authUserRole, "AUDIT_LOGS_VIEW");
    let active = true;
    let inFlight = false;
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = async () => {
      if (inFlight || pending.size === 0) return;
      inFlight = true;
      clearTimeout(timer);
      const tables = new Set(pending);
      pending.clear();
      try {
        if (tables.has("facilities")) {
          const facs = await db.fetchFacilities();
          if (!active) return;
          setFacilities(facs);
        }
        if (tables.has("profiles")) {
          if (canManageUsers) {
            const users = await db.fetchAllUsers();
            if (!active) return;
            setAllUsers(users);
          }
          await refreshUserRef.current();
          if (!active) return;
        }
        if (tables.has("reservations")) {
          const [rsvps, slots] = await Promise.all([db.fetchReservations(), db.fetchFacilitySchedule()]);
          if (!active) return;
          setReservations(rsvps);
          setScheduleSlots(slots);
        } else if (tables.has("schedule")) {
          const slots = await db.fetchFacilitySchedule();
          if (!active) return;
          setScheduleSlots(slots);
        }
        if (tables.has("equipment_borrowers") || tables.has("resources")) {
          const [resrcs, borrowers] = await Promise.all([db.fetchResources(), db.fetchEquipmentBorrowers()]);
          if (!active) return;
          setResources(resrcs);
          setEquipmentBorrowers(borrowers);
        }
        if (tables.has("notifications") || tables.has("notification_reads")) {
          const notifs = await db.fetchNotifications(authUserId, authUserRole);
          if (!active) return;
          setNotifications(notifs);
        }
        if (canViewLogs && tables.has("approval_logs")) {
          const logs = await db.fetchApprovalLogs();
          if (!active) return;
          setApprovalLogs(logs);
        }
        if (syncErrorActiveRef.current) {
          syncErrorActiveRef.current = false;
          setDataError(null);
        }
      } catch (err) {
        console.error("Realtime refresh failed:", err);
        if (active) {
          syncErrorActiveRef.current = true;
          setDataError(
            getErrorMessage(err, "Live sync failed to refresh campus data. Please reload if counts look stale.")
          );
        }
      } finally {
        inFlight = false;
        if (active && pending.size > 0) flush();
      }
    };

    const queue = (table: string) => {
      pending.add(table);
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    };

    const tables = ["reservations", "equipment_borrowers", "notifications", "notification_reads", "resources", "facilities", "profiles"];
    if (canViewLogs) tables.push("approval_logs");
    const channel = supabase.channel(`app-sync-${authUserId}`);
    for (const table of tables) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => queue(table));
    }
    channel.subscribe();

    // Shared calendar broadcast wakes all clients <1s when any user reserves, updates, or cancels.
    const scheduleChannel = supabase
      .channel("campus-schedule")
      .on("broadcast", { event: "schedule_changed" }, () => queue("schedule"))
      .subscribe();

    // Backup poll + refocus in case a WebSocket message is missed while offline.
    const refreshSchedule = () => queue("schedule");
    const onVisible = () => document.visibilityState === "visible" && refreshSchedule();
    const interval = setInterval(refreshSchedule, 60_000);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
      supabase.removeChannel(scheduleChannel);
    };
  }, [auth.isAuthenticated, authUserId, authUserRole]);

  // Auth wrappers
  const login = async (email: string, pass: string) => {
    const res = await auth.login(email, pass);
    if (res.success) {
      const param =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("tab")
          : null;
      if (isValidNavTab(param) && res.role && canAccessTab(res.role, param)) {
        setActiveTabState(param);
      } else {
        setActiveTab("dashboard");
      }
    }
    return res;
  };

  const register = async (payload: RegisterPayload) => {
    const res = await auth.register(payload);
    if (res.success) {
      setActiveTab("dashboard");
    }
    return res;
  };

  const resetPassword = async (email: string) => {
    return auth.resetPassword(email);
  };

  const changePassword = async (currentPass: string, newPass: string) => {
    return auth.changePassword(currentPass, newPass);
  };

  const logout = async () => {
    await auth.logout();
    setActiveTabState("dashboard");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  const updateUserProfile = async (data: Partial<User>): Promise<ActionResult> => {
    if (!currentUser.id || currentUser.id === "guest") {
      return { success: false, error: "Not authenticated." };
    }
    try {
      await db.updateUserProfile(currentUser.id, data);
      auth.setCurrentUser((prev) => (prev ? { ...prev, ...data } : prev));
      setAllUsers((prev) =>
        prev.map((u) => (u.id === currentUser.id ? { ...u, ...data } : u))
      );
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to update profile.") };
    }
  };

  const toggleUserStatus = async (userId: string): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "USERS_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    const target = allUsers.find((u) => u.id === userId);
    if (!target) return { success: false, error: "User not found." };
    if (userId === currentUser.id) {
      return { success: false, error: "Administrators cannot deactivate their own account." };
    }

    try {
      const { nextStatus, log: newLog } = await db.toggleUserStatus(
        userId,
        target.status,
        target,
        currentUser
      );

      setAllUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u))
      );
      setApprovalLogs((l) => [newLog, ...l]);
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to toggle user status.") };
    }
  };

  const updateUserRole = async (userId: string, role: UserRole): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "USERS_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    if (userId === currentUser.id) {
      return { success: false, error: "Administrators cannot change or demote their own role." };
    }
    const target = allUsers.find((u) => u.id === userId);
    if (!target) return { success: false, error: "User not found." };
    if (target.role === role) return { success: true };

    try {
      const { log: newLog } = await db.updateUserRole(userId, role, target, currentUser);

      setAllUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role } : u))
      );
      setApprovalLogs((l) => [newLog, ...l]);
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to update user role.") };
    }
  };

  // Facility Controls
  const updateFacilityStatus = async (
    facilityId: FacilityId,
    status: FacilityStatus
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "FACILITY_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    const facility = facilities.find((f) => f.id === facilityId);
    try {
      const newLog = await db.updateFacilityStatus(facilityId, status, facility, currentUser);
      setFacilities((prev) =>
        prev.map((f) => (f.id === facilityId ? { ...f, status } : f))
      );
      setApprovalLogs((prev) => [newLog, ...prev]);
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to update facility status.") };
    }
  };

  const updateFacilityDetails = async (
    facilityId: FacilityId,
    data: Partial<Facility>
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "FACILITY_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    const facility = facilities.find((f) => f.id === facilityId);
    try {
      const { log: newLog, notification: newNotif } = await db.updateFacilityDetails(
        facilityId,
        data,
        facility,
        currentUser
      );
      setFacilities((prev) =>
        prev.map((f) => (f.id === facilityId ? { ...f, ...data } : f))
      );
      setApprovalLogs((prev) => [newLog, ...prev]);
      setNotifications((prev) => [newNotif, ...prev]);

      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to update facility details.") };
    }
  };

  // Resource Controls (Full CRUD)
  const createResource = async (
    data: Omit<ResourceItem, "id">
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESOURCE_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    try {
      const { resource: created, log: newLog } = await db.createResource(data, currentUser);
      setResources((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      setApprovalLogs((prev) => [newLog, ...prev]);

      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to add equipment item.") };
    }
  };

  const updateResource = async (
    resourceId: string,
    data: Partial<Omit<ResourceItem, "id">>
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESOURCE_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    try {
      await db.updateResource(resourceId, data);
      setResources((prev) =>
        prev
          .map((r) => {
            if (r.id !== resourceId) return r;
            const nextTotal =
              data.totalQuantity !== undefined ? data.totalQuantity : r.totalQuantity;
            const nextAvailable =
              data.availableQuantity !== undefined
                ? Math.min(data.availableQuantity, nextTotal)
                : Math.min(r.availableQuantity, nextTotal);
            return {
              ...r,
              ...data,
              totalQuantity: nextTotal,
              availableQuantity: nextAvailable,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to update equipment details.") };
    }
  };

  const deleteResource = async (resourceId: string): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESOURCE_MANAGE")) {
      return { success: false, error: "Forbidden: Administrator privileges required." };
    }
    const target = resources.find((r) => r.id === resourceId);
    try {
      const newLog = await db.deleteResource(resourceId, target, currentUser);
      setResources((prev) => prev.filter((r) => r.id !== resourceId));
      if (newLog) {
        setApprovalLogs((prev) => [newLog, ...prev]);
      }

      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to delete equipment item.") };
    }
  };

  const refreshEquipmentBorrowState = async () => {
    const [nextResources, nextBorrowers] = await Promise.all([
      db.fetchResources(),
      db.fetchEquipmentBorrowers(),
    ]);
    setResources(nextResources);
    setEquipmentBorrowers(nextBorrowers);
  };

  const runBorrowAction = async (
    action: () => Promise<unknown>,
    fallbackError: string
  ): Promise<ActionResult> => {
    try {
      await action();
      await refreshEquipmentBorrowState();
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, fallbackError) };
    }
  };

  const createEquipmentBorrow: AppContextType["createEquipmentBorrow"] = (input) => {
    if (!hasPermission(currentUser.role, "BORROW_CREATE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Authentication required." });
    }
    return runBorrowAction(
      () => db.createEquipmentBorrowRecord(input),
      "Failed to submit equipment borrow record."
    );
  };

  const approveEquipmentBorrow = (borrowId: string, notes?: string) => {
    if (!hasPermission(currentUser.role, "BORROW_MANAGE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Administrator privileges required." });
    }
    return runBorrowAction(
      () => db.approveEquipmentBorrowRecord(borrowId, notes),
      "Failed to approve equipment borrow request."
    );
  };

  const submitEquipmentReturnProof = (
    borrowId: string,
    returnProofImage: string,
    returnNotes?: string
  ) => {
    if (!hasPermission(currentUser.role, "BORROW_CREATE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Authentication required." });
    }
    return runBorrowAction(
      () => db.submitEquipmentReturnProof(borrowId, returnProofImage, returnNotes),
      "Failed to submit equipment return proof."
    );
  };

  const fetchEquipmentReturnProof = useCallback(
    async (borrowId?: string, onlyPending?: boolean): Promise<Record<string, string>> => {
      if (!hasPermission(currentUser.role, "BORROW_CREATE")) return {};
      return db.fetchEquipmentReturnProofs(borrowId, onlyPending);
    },
    [currentUser.role]
  );

  const returnEquipmentBorrow = (
    borrowId: string,
    notes?: string,
    returnProofImage?: string
  ) => {
    if (!hasPermission(currentUser.role, "BORROW_MANAGE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Administrator privileges required." });
    }
    return runBorrowAction(
      () => db.returnEquipmentBorrowRecord(borrowId, notes, returnProofImage),
      "Failed to mark equipment as returned."
    );
  };

  const rejectEquipmentReturnProof = (borrowId: string, notes?: string) => {
    if (!hasPermission(currentUser.role, "BORROW_MANAGE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Administrator privileges required." });
    }
    return runBorrowAction(
      () => db.rejectEquipmentReturnProofRecord(borrowId, notes),
      "Failed to reject return photo proof."
    );
  };

  const rejectEquipmentBorrow = (borrowId: string, notes?: string) => {
    if (!hasPermission(currentUser.role, "BORROW_MANAGE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Administrator privileges required." });
    }
    return runBorrowAction(
      () => db.rejectEquipmentBorrowRecord(borrowId, notes),
      "Failed to reject equipment borrow request."
    );
  };

  const deleteEquipmentBorrow = (borrowId: string) => {
    if (!hasPermission(currentUser.role, "BORROW_CREATE")) {
      return Promise.resolve({ success: false, error: "Forbidden: Authentication required." });
    }
    return runBorrowAction(
      () => db.deleteEquipmentBorrowRecord(borrowId),
      "Failed to delete equipment borrow record."
    );
  };

  // Conflict Checker (uses campus-wide anonymized scheduleSlots)
  const checkConflict = useCallback(
    (
      facilityId: FacilityId,
      date: string,
      startTime: string,
      endTime: string,
      excludeReservationId?: string
    ): FacilityScheduleEntry | null => {
      const conflict = scheduleSlots.find((slot) =>
        db.checkTimeConflict(
          slot,
          facilityId,
          date,
          startTime,
          endTime,
          excludeReservationId
        )
      );
      return conflict || null;
    },
    [scheduleSlots]
  );

  const createReservation = async (
    data: Omit<
      Reservation,
      | "id"
      | "reservationCode"
      | "status"
      | "submittedAt"
      | "userId"
      | "userName"
      | "userRole"
      | "userEmail"
      | "department"
    >
  ) => {
    if (!hasPermission(currentUser.role, "RESERVATION_CREATE")) {
      return {
        success: false,
        error: "Forbidden: Administrators oversee bookings and cannot submit reservations.",
      };
    }
    try {
      const leadCheck = validateReservationLeadTime(currentUser.role, data.date);
      if (!leadCheck.valid) {
        return { success: false, error: leadCheck.message };
      }

      // Refresh schedule slots right before creation to catch recent concurrent bookings
      const latestSlots = await db.fetchFacilitySchedule();
      setScheduleSlots(latestSlots);

      const res = await db.createReservationRecord(data, currentUser, latestSlots);
      if (!res.success) {
        return { success: false, conflict: res.conflict };
      }

      if (res.reservation) {
        setReservations((prev) => [res.reservation!, ...prev]);
      }
      if (res.log) {
        setApprovalLogs((prev) => [res.log!, ...prev]);
      }

      try {
        const [slots, notifs] = await Promise.all([
          db.fetchFacilitySchedule(),
          db.fetchNotifications(currentUser.id, currentUser.role),
        ]);
        setScheduleSlots(slots);
        setNotifications(notifs);
      } catch (refreshErr) {
        // Post-commit refresh failure must not hide the confirmed reservation tracking code.
        console.warn("Post-submission refresh failed:", refreshErr);
      }

      return { success: true, reservationCode: res.reservationCode };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to submit reservation request."),
      };
    }
  };

  const approveReservation = async (
    reservationId: string,
    notes?: string
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESERVATION_APPROVE")) {
      return { success: false, error: "Forbidden: Only Facility Administrators can approve reservations." };
    }
    const target = reservations.find((r) => r.id === reservationId);
    if (!target) return { success: false, error: "Reservation not found." };

    try {
      const overlap = checkConflict(
        target.facilityId,
        target.date,
        target.startTime,
        target.endTime,
        target.id
      );
      if (overlap) {
        return {
          success: false,
          error: `Schedule overlap with "${overlap.eventName}" (${overlap.startTime} - ${overlap.endTime}).`,
        };
      }

      const newLog = await db.approveReservationRecord(target, currentUser, notes);

      setReservations((prev) =>
        prev.map((r) =>
          r.id === reservationId
            ? {
                ...r,
                status: "APPROVED",
                reviewedAt: new Date().toISOString().replace("T", " ").substring(0, 16),
                reviewedBy: currentUser.name,
                adminNotes: notes || "Approved by facility administrator.",
              }
            : r
        )
      );
      setApprovalLogs((prev) => [newLog, ...prev]);

      const [slots, notifs, freshResources, freshBorrowers] = await Promise.all([
        db.fetchFacilitySchedule(),
        target.userId === currentUser.id
          ? db.fetchNotifications(currentUser.id, currentUser.role)
          : Promise.resolve(null),
        target.resources.length > 0 ? db.fetchResources() : Promise.resolve(null),
        target.resources.length > 0 ? db.fetchEquipmentBorrowers() : Promise.resolve(null),
      ]);
      setScheduleSlots(slots);
      if (notifs) setNotifications(notifs);
      if (freshResources) setResources(freshResources);
      if (freshBorrowers) setEquipmentBorrowers(freshBorrowers);

      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to approve reservation."),
      };
    }
  };

  const rejectReservation = async (
    reservationId: string,
    reason: string
  ): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESERVATION_APPROVE")) {
      return { success: false, error: "Forbidden: Only Facility Administrators can reject reservations." };
    }
    const target = reservations.find((r) => r.id === reservationId);
    if (!target) return { success: false, error: "Reservation not found." };

    try {
      const newLog = await db.rejectReservationRecord(target, currentUser, reason);

      setReservations((prev) =>
        prev.map((r) =>
          r.id === reservationId
            ? {
                ...r,
                status: "REJECTED",
                reviewedAt: new Date().toISOString().replace("T", " ").substring(0, 16),
                reviewedBy: currentUser.name,
                rejectionReason: reason,
              }
            : r
        )
      );
      setApprovalLogs((prev) => [newLog, ...prev]);

      const [slots, notifs] = await Promise.all([
        db.fetchFacilitySchedule(),
        target.userId === currentUser.id
          ? db.fetchNotifications(currentUser.id, currentUser.role)
          : Promise.resolve(null),
      ]);
      setScheduleSlots(slots);
      if (notifs) setNotifications(notifs);

      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to reject reservation."),
      };
    }
  };

  const completeReservation = async (reservationId: string): Promise<ActionResult> => {
    if (!hasPermission(currentUser.role, "RESERVATION_APPROVE")) {
      return { success: false, error: "Forbidden: Only Facility Administrators can complete reservations." };
    }
    const target = reservations.find((r) => r.id === reservationId);
    if (!target) return { success: false, error: "Reservation not found." };

    try {
      const newLog = await db.completeReservationRecord(target, currentUser);
      setReservations((prev) =>
        prev.map((r) => (r.id === reservationId ? { ...r, status: "COMPLETED" } : r))
      );
      setApprovalLogs((prev) => [newLog, ...prev]);

      const [slots, freshResources] = await Promise.all([
        db.fetchFacilitySchedule(),
        target.resources.length > 0 ? db.fetchResources() : Promise.resolve(null),
      ]);
      setScheduleSlots(slots);
      if (freshResources) setResources(freshResources);

      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to complete reservation."),
      };
    }
  };

  const cancelReservation = async (reservationId: string): Promise<ActionResult> => {
    try {
      await db.cancelReservationRecord(reservationId);
      setReservations((prev) =>
        prev.map((r) => (r.id === reservationId ? { ...r, status: "CANCELLED" } : r))
      );
      const slots = await db.fetchFacilitySchedule();
      setScheduleSlots(slots);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to cancel reservation."),
      };
    }
  };

  const updateReservation = async (
    reservationId: string,
    data: Omit<
      Reservation,
      | "id"
      | "reservationCode"
      | "status"
      | "submittedAt"
      | "userId"
      | "userName"
      | "userRole"
      | "userEmail"
      | "department"
    >
  ) => {
    const target = reservations.find((r) => r.id === reservationId);
    if (!target) {
      return { success: false, error: "Reservation record not found." };
    }
    const isAdmin = hasPermission(currentUser.role, "RESERVATION_APPROVE");
    if (!isAdmin && target.userId !== currentUser.id) {
      return { success: false, error: "Forbidden: You can only edit your own reservations." };
    }
    if (target.status !== "PENDING") {
      return { success: false, error: "Only pending reservations can be edited." };
    }

    try {
      const leadCheck = validateReservationLeadTime(currentUser.role, data.date);
      if (!leadCheck.valid) {
        return { success: false, error: leadCheck.message };
      }

      const latestSlots = await db.fetchFacilitySchedule();
      setScheduleSlots(latestSlots);

      const res = await db.updateReservationRecord(
        target,
        data,
        currentUser,
        latestSlots
      );
      if (!res.success) {
        return { success: false, conflict: res.conflict };
      }

      if (res.reservation) {
        setReservations((prev) =>
          prev.map((r) => (r.id === reservationId ? res.reservation! : r))
        );
      }
      if (res.log) {
        setApprovalLogs((prev) => [res.log!, ...prev]);
      }

      try {
        const slots = await db.fetchFacilitySchedule();
        setScheduleSlots(slots);
      } catch (refreshErr) {
        console.warn("Post-update schedule refresh failed:", refreshErr);
      }

      return { success: true, reservationCode: target.reservationCode };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to update reservation request."),
      };
    }
  };

  const deleteReservation = async (reservationId: string): Promise<ActionResult> => {
    const target = reservations.find((r) => r.id === reservationId);
    if (!target) {
      return { success: false, error: "Reservation record not found." };
    }
    const isAdmin = hasPermission(currentUser.role, "RESERVATION_APPROVE");
    if (!isAdmin) {
      if (target.userId !== currentUser.id) {
        return { success: false, error: "Forbidden: You can only delete your own reservations." };
      }
      if (target.status === "APPROVED" || target.status === "COMPLETED") {
        return {
          success: false,
          error: "Approved or completed bookings cannot be deleted by requesters. Contact an Administrator.",
        };
      }
    }

    try {
      const newLog = await db.deleteReservationRecord(reservationId, target, currentUser);
      setReservations((prev) => prev.filter((r) => r.id !== reservationId));
      setScheduleSlots((prev) => prev.filter((s) => s.id !== reservationId));
      if (selectedReservationForReview?.id === reservationId) {
        setSelectedReservationForReview(null);
      }
      if (newLog) setApprovalLogs((prev) => [newLog, ...prev]);

      if (target.status === "APPROVED" && target.resources.length > 0) {
        const [freshResources, freshBorrowers] = await Promise.all([
          db.fetchResources(),
          db.fetchEquipmentBorrowers(),
        ]);
        setResources(freshResources);
        setEquipmentBorrowers(freshBorrowers);
      }

      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: getErrorMessage(err, "Failed to delete reservation."),
      };
    }
  };

  const markNotificationAsRead = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (!target || target.read || currentUser.id === "guest") return;

    try {
      await db.markNotificationAsRead(target, currentUser.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };

  const markAllNotificationsAsRead = async () => {
    if (!currentUser.id || currentUser.id === "guest") return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;

    try {
      await db.markAllNotificationsAsRead(currentUser.id, unread);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error("Failed to mark all notifications as read:", err);
    }
  };

  const deleteNotification = async (id: string): Promise<ActionResult> => {
    if (!currentUser.id || currentUser.id === "guest") {
      return { success: false, error: "Not authenticated." };
    }
    const target = notifications.find((n) => n.id === id);
    if (!target) return { success: false, error: "Notification not found." };

    try {
      await db.deleteNotificationRecord(target, currentUser.id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to delete notification.") };
    }
  };

  const clearReadNotifications = async (): Promise<ActionResult> => {
    if (!currentUser.id || currentUser.id === "guest") {
      return { success: false, error: "Not authenticated." };
    }
    const readItems = notifications.filter((n) => n.read);
    if (readItems.length === 0) return { success: true };

    try {
      await db.clearReadNotifications(currentUser.id, readItems);
      setNotifications((prev) => prev.filter((n) => !n.read));
      return { success: true };
    } catch (err) {
      return { success: false, error: getErrorMessage(err, "Failed to clear notifications.") };
    }
  };

  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter((n) => !n.read).length;
  }, [notifications]);

  const openBookingModal = (facilityId?: FacilityId, date?: string, time?: string) => {
    if (!hasPermission(currentUser.role, "RESERVATION_CREATE")) return;
    setEditingReservation(null);
    setPreselectedFacilityId(facilityId || null);
    setPreselectedDate(date || null);
    setPreselectedTime(time || null);
    setIsBookingModalOpen(true);
  };

  const openEditBookingModal = (reservation: Reservation) => {
    setEditingReservation(reservation);
    setPreselectedFacilityId(reservation.facilityId);
    setPreselectedDate(reservation.date);
    setPreselectedTime(reservation.startTime);
    setIsBookingModalOpen(true);
  };

  const closeBookingModal = () => {
    setIsBookingModalOpen(false);
    setEditingReservation(null);
    setPreselectedFacilityId(null);
    setPreselectedDate(null);
    setPreselectedTime(null);
  };

  return (
    <AppContext.Provider
      value={{
        isAuthenticated: auth.isAuthenticated,
        isAuthLoading: auth.isLoading,
        authView: auth.authView,
        setAuthView: auth.setAuthView,
        currentUser,
        allUsers,
        login,
        register,
        resetPassword,
        changePassword,
        logout,
        updateUserProfile,
        toggleUserStatus,
        updateUserRole,
        facilities,
        updateFacilityStatus,
        updateFacilityDetails,
        resources,
        createResource,
        updateResource,
        deleteResource,
        equipmentBorrowers,
        createEquipmentBorrow,
        approveEquipmentBorrow,
        submitEquipmentReturnProof,
        fetchEquipmentReturnProof,
        returnEquipmentBorrow,
        rejectEquipmentReturnProof,
        rejectEquipmentBorrow,
        deleteEquipmentBorrow,
        reservations,
        scheduleSlots,
        createReservation,
        updateReservation,
        deleteReservation,
        approveReservation,
        rejectReservation,
        completeReservation,
        cancelReservation,
        approvalLogs,
        notifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        deleteNotification,
        clearReadNotifications,
        unreadNotificationsCount,
        activeTab,
        setActiveTab,
        resourcesSection,
        setResourcesSection,
        openResourcesTab,
        selectedFacilityId,
        setSelectedFacilityId,
        isBookingModalOpen,
        editingReservation,
        preselectedFacilityId,
        preselectedDate,
        preselectedTime,
        openBookingModal,
        openEditBookingModal,
        closeBookingModal,
        selectedReservationForReview,
        setSelectedReservationForReview,
        dataError,
        clearDataError,
        checkConflict,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
