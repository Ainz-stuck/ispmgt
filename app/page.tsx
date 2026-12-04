"use client";

import React from "react";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { AppProvider, useApp } from "../context/AppContext";
import { Navbar } from "../components/layout/Navbar";
import { Footer } from "../components/layout/Footer";
import { LandingPage } from "../components/auth/LandingPage";
import { LoginPage } from "../components/auth/LoginPage";
import { RegisterPage } from "../components/auth/RegisterPage";
import { ForgotPasswordPage } from "../components/auth/ForgotPasswordPage";
import { TermsPage } from "../components/auth/TermsPage";
import { DashboardView } from "../components/views/DashboardView";
import { FacilitiesView } from "../components/views/FacilitiesView";
import { CalendarView } from "../components/views/CalendarView";
import { ReservationsView } from "../components/views/ReservationsView";
import { ResourcesView } from "../components/views/ResourcesView";
import { ReportsView } from "../components/views/ReportsView";
import { UserManagementView } from "../components/views/UserManagementView";
import { ProfileView } from "../components/views/ProfileView";
import { NotificationsView } from "../components/views/NotificationsView";
import { AuditLogsView } from "../components/views/AuditLogsView";
import { canAccessTab, hasPermission } from "../lib/rbac";
import { FacilityDetailModal } from "../components/facilities/FacilityDetailModal";
import { ReservationModal } from "../components/reservations/ReservationModal";
import { AdminApprovalModal } from "../components/reservations/AdminApprovalModal";

function MainAppShell() {
  const [isTabletCollapsed, setIsTabletCollapsed] = React.useState(true);

  const {
    isAuthenticated,
    isAuthLoading,
    authView,
    activeTab,
    selectedFacilityId,
    setSelectedFacilityId,
    facilities,
    openBookingModal,
    currentUser,
    dataError,
    clearDataError,
  } = useApp();
  const { authNotice, clearAuthNotice } = useAuth();

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAFAFB] dark:bg-[#09090B] gap-3">
        <div className="w-10 h-10 rounded-2xl bg-[#0F5132] flex items-center justify-center text-white shadow-md animate-pulse font-bold text-sm">
          US
        </div>
        <p className="text-xs font-medium text-zinc-500">Initializing UniSpace session...</p>
      </div>
    );
  }

  // If not authenticated or in auth screens, route to authentication modules
  if (!isAuthenticated || authView !== "app") {
    switch (authView) {
      case "login":
        return <LoginPage />;
      case "register":
        return <RegisterPage />;
      case "forgot-password":
        return <ForgotPasswordPage />;
      case "terms":
        return <TermsPage />;
      case "landing":
      default:
        return <LandingPage />;
    }
  }

  // Authenticated Role-Based System
  const selectedFacility =
    facilities.find((f) => f.id === selectedFacilityId) || null;

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-[#FAFAFB] dark:bg-[#09090B]">
      {/* WCAG 2.4.1 Bypass Blocks: Skip to Main Content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2.5 focus:bg-[#0F5132] focus:text-white focus:rounded-xl focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-yellow-400 font-semibold text-xs transition-all"
      >
        Skip to main content
      </a>

      <Navbar
        isTabletCollapsed={isTabletCollapsed}
        onToggleTabletCollapse={() => setIsTabletCollapsed(!isTabletCollapsed)}
      />

      <div
        className={`flex-1 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          isTabletCollapsed ? "md:pl-20 xl:pl-64" : "md:pl-64 xl:pl-64"
        } print:pl-0`}
      >
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 2xl:px-12 pt-4 sm:pt-6 lg:pt-8 pb-24 md:pb-8 focus:outline-none print:max-w-none print:p-0 print:m-0"
        >
          {(dataError || authNotice) && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <span>{dataError || authNotice}</span>
              <button
                type="button"
                onClick={() => {
                  if (dataError) clearDataError();
                  if (authNotice) clearAuthNotice();
                }}
                className="shrink-0 font-semibold underline hover:no-underline"
              >
                Dismiss
              </button>
            </div>
          )}
          {activeTab === "dashboard" && <DashboardView />}
          {activeTab === "facilities" && <FacilitiesView />}
          {activeTab === "calendar" && <CalendarView />}
          {activeTab === "reservations" && <ReservationsView />}
          {activeTab === "resources" && <ResourcesView />}
          {activeTab === "reports" && (canAccessTab(currentUser.role, "reports") ? <ReportsView /> : <DashboardView />)}
          {activeTab === "users" && (canAccessTab(currentUser.role, "users") ? <UserManagementView /> : <DashboardView />)}
          {activeTab === "profile" && <ProfileView />}
          {activeTab === "notifications" && <NotificationsView />}
          {activeTab === "audit-logs" && (canAccessTab(currentUser.role, "audit-logs") ? <AuditLogsView /> : <DashboardView />)}
        </main>
        <Footer />
      </div>

      {/* Global Modals */}
      <FacilityDetailModal
        facility={selectedFacility}
        isOpen={!!selectedFacilityId}
        onClose={() => setSelectedFacilityId(null)}
        onReserve={(facility) => {
          setSelectedFacilityId(null);
          openBookingModal(facility.id);
        }}
      />

      {hasPermission(currentUser.role, "RESERVATION_CREATE") && <ReservationModal />}

      <AdminApprovalModal />
    </div>
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <AppProvider>
        <MainAppShell />
      </AppProvider>
    </AuthProvider>
  );
}
