"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "../../context/AppContext";
import {
  buildDepartmentOptions,
  getCampusDateYMD,
  hasPermission,
} from "../../lib/rbac";
import {
  compressImageFileToDataUrl,
  sanitizeWholeNumberInput,
} from "../../lib/utils";
import {
  BorrowerType,
  BorrowStatus,
  EquipmentBorrowRecord,
  FacilityId,
  ResourceCategory,
  ResourceCondition,
  ResourceItem,
} from "../../types";
import { Card, CardHeader, CardBody } from "../ui/Card";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Input, Select } from "../ui/Input";
import {
  Wrench,
  CheckCircle,
  PlusCircle,
  Trash,
  Camera,
  Image as ImageIcon,
  Package,
} from "@phosphor-icons/react";

const BORROW_STATUS_FILTERS: readonly ("ALL" | BorrowStatus)[] = [
  "ALL",
  "PENDING",
  "BORROWED",
  "RETURN_PENDING",
  "RETURNED",
  "REJECTED",
];

function formatBorrowStatus(status: "ALL" | BorrowStatus): string {
  if (status === "ALL") return "All";
  if (status === "RETURN_PENDING") return "Return Pending";
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function getBorrowStatusClasses(status: BorrowStatus): string {
  switch (status) {
    case "BORROWED":
      return "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
    case "RETURN_PENDING":
      return "bg-violet-50 text-violet-800 border-violet-300 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800";
    case "RETURNED":
      return "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    case "REJECTED":
      return "bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
    default:
      return "bg-blue-50 text-blue-800 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
  }
}

export function ResourcesView() {
  const {
    resources,
    facilities,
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
    currentUser,
    resourcesSection,
    setResourcesSection,
  } = useApp();

  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(null);
  const [resourceToDelete, setResourceToDelete] = useState<ResourceItem | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ResourceCategory>("AV_EQUIPMENT");
  const [facilityScope, setFacilityScope] = useState<FacilityId | "CAMPUS_WIDE">("CAMPUS_WIDE");
  const [unit, setUnit] = useState("Units");
  const [newCondition, setNewCondition] = useState<ResourceCondition>("EXCELLENT");
  const [newTotal, setNewTotal] = useState<string>("10");
  const [newAvailable, setNewAvailable] = useState<string>("10");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Equipment Borrowed Items State (public.equipment_borrowers)
  const [borrowFilter, setBorrowFilter] = useState<"ALL" | BorrowStatus>("ALL");
  const [borrowActionError, setBorrowActionError] = useState<string | null>(null);
  const [borrowBusyId, setBorrowBusyId] = useState<string | null>(null);
  const [returnProofModalRecord, setReturnProofModalRecord] =
    useState<EquipmentBorrowRecord | null>(null);
  const [returnProofPreview, setReturnProofPreview] = useState<string>("");
  const [returnNotes, setReturnNotes] = useState<string>("");
  const [returnProofError, setReturnProofError] = useState<string | null>(null);
  const [isSubmittingProof, setIsSubmittingProof] = useState(false);
  const [proofImages, setProofImages] = useState<Record<string, string>>({});
  const proofVersionsRef = React.useRef<Record<string, string>>({});
  const [loadingProofId, setLoadingProofId] = useState<string | null>(null);
  const [previewProofRecord, setPreviewProofRecord] = useState<EquipmentBorrowRecord | null>(null);
  const [isBorrowModalOpen, setIsBorrowModalOpen] = useState(false);
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerType, setBorrowerType] = useState<BorrowerType>("STUDENT");
  const [borrowerIdNumber, setBorrowerIdNumber] = useState("");
  const [borrowerDept, setBorrowerDept] = useState("");
  const [borrowResourceId, setBorrowResourceId] = useState("");
  const [borrowQty, setBorrowQty] = useState("1");
  const [borrowPurpose, setBorrowPurpose] = useState("");
  const [borrowDate, setBorrowDate] = useState(() => getCampusDateYMD());
  const [dueDate, setDueDate] = useState(() => getCampusDateYMD());
  const [borrowError, setBorrowError] = useState<string | null>(null);
  const [isSubmittingBorrow, setIsSubmittingBorrow] = useState(false);

  const isAdmin = hasPermission(currentUser.role, "RESOURCE_MANAGE");
  const canBorrow = hasPermission(currentUser.role, "BORROW_CREATE");
  const canManageBorrowers = hasPermission(currentUser.role, "BORROW_MANAGE");

  const handleOpenCreate = () => {
    setSelectedResource(null);
    setName("");
    setCategory("AV_EQUIPMENT");
    setFacilityScope("CAMPUS_WIDE");
    setUnit("Units");
    setNewCondition("EXCELLENT");
    setNewTotal("10");
    setNewAvailable("10");
    setSaveError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (res: ResourceItem) => {
    setSelectedResource(res);
    setName(res.name);
    setCategory(res.category);
    setFacilityScope(res.facilityScope || "CAMPUS_WIDE");
    setUnit(res.unit || "Units");
    setNewCondition(res.condition);
    setNewTotal(String(res.totalQuantity));
    setNewAvailable(String(res.availableQuantity));
    setSaveError(null);
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setSaveError("Equipment name is required.");
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    const parsedTotal = newTotal ? Number(newTotal) : 0;
    const parsedAvailable = newAvailable ? Number(newAvailable) : 0;
    const safeTotal = Math.max(0, Math.floor(Number.isFinite(parsedTotal) ? parsedTotal : 0));
    const safeAvailable = Math.min(
      Math.max(0, Math.floor(Number.isFinite(parsedAvailable) ? parsedAvailable : safeTotal)),
      safeTotal
    );

    const basePayload = {
      name: name.trim(),
      category,
      facilityScope,
      unit: unit.trim() || "Units",
      condition: newCondition,
      totalQuantity: safeTotal,
    };

    const result = selectedResource
      ? await updateResource(selectedResource.id, {
          ...basePayload,
          // Omit availableQuantity unless explicitly changed so concurrent booking deductions aren't clobbered.
          ...(safeAvailable !== selectedResource.availableQuantity
            ? { availableQuantity: safeAvailable }
            : {}),
        })
      : await createResource({ ...basePayload, availableQuantity: safeAvailable });

    setIsSaving(false);
    if (!result.success) {
      setSaveError(result.error || "Failed to save equipment record.");
      return;
    }

    setIsModalOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!resourceToDelete) return;
    setIsSaving(true);
    setDeleteError(null);
    const result = await deleteResource(resourceToDelete.id);
    setIsSaving(false);
    if (!result.success) {
      setDeleteError(result.error || "Failed to delete equipment item.");
      return;
    }
    setResourceToDelete(null);
  };

  const borrowableResources = resources.filter(
    (r) => r.condition !== "UNDER_REPAIR" && r.availableQuantity > 0
  );

  const handleOpenBorrow = () => {
    const today = getCampusDateYMD();
    const firstItem = borrowableResources[0] || resources[0];
    setBorrowResourceId(firstItem?.id || "");
    setBorrowQty("1");
    setBorrowPurpose("");
    setBorrowDate(today);
    setDueDate(today);
    setBorrowError(null);
    if (isAdmin) {
      setBorrowerName("");
      setBorrowerType("FACULTY");
      setBorrowerIdNumber("");
      setBorrowerDept("");
    } else {
      setBorrowerName(currentUser.name);
      setBorrowerType(currentUser.role === "FACULTY" ? "FACULTY" : "STUDENT");
      setBorrowerIdNumber(currentUser.studentOrEmployeeId);
      setBorrowerDept(currentUser.department);
    }
    setIsBorrowModalOpen(true);
  };

  const selectedBorrowResource = resources.find((r) => r.id === borrowResourceId);

  const handleSubmitBorrow = async () => {
    if (isSubmittingBorrow) return;
    if (!borrowResourceId || !selectedBorrowResource) {
      setBorrowError("Please select an equipment item.");
      return;
    }
    if (isAdmin && !borrowerName.trim()) {
      setBorrowError("Borrower name is required.");
      return;
    }
    const parsedQty = borrowQty ? Number(borrowQty) : 0;
    if (!borrowQty || !Number.isFinite(parsedQty) || parsedQty < 1) {
      setBorrowError("Borrow quantity must be at least 1.");
      return;
    }
    if (parsedQty > selectedBorrowResource.availableQuantity) {
      setBorrowError(
        `Only ${selectedBorrowResource.availableQuantity} ${selectedBorrowResource.unit} available.`
      );
      return;
    }
    if (!borrowDate || !dueDate || dueDate < borrowDate) {
      setBorrowError("Due date must be on or after the borrow date.");
      return;
    }

    setIsSubmittingBorrow(true);
    setBorrowError(null);
    const res = await createEquipmentBorrow({
      borrowerName,
      borrowerType,
      borrowerIdNumber,
      department: borrowerDept,
      resourceId: borrowResourceId,
      quantity: parsedQty,
      purpose: borrowPurpose,
      borrowDate,
      dueDate,
    });
    setIsSubmittingBorrow(false);
    if (!res.success) {
      setBorrowError(res.error || "Failed to save borrow record.");
      return;
    }
    setIsBorrowModalOpen(false);
    setResourcesSection("borrowed");
  };

  const runRowBorrowAction = async (
    borrowId: string,
    fn: () => Promise<{ success: boolean; error?: string }>
  ) => {
    setBorrowBusyId(borrowId);
    setBorrowActionError(null);
    const res = await fn();
    setBorrowBusyId(null);
    if (!res.success && res.error) {
      setBorrowActionError(res.error);
    }
  };

  const filteredBorrowers = equipmentBorrowers.filter(
    (b) => borrowFilter === "ALL" || b.status === borrowFilter
  );

  const proofArchiveLoans = equipmentBorrowers.filter(
    (b) => b.hasReturnProof && b.status !== "PENDING"
  );
  const borrowedBadgeCount = canManageBorrowers
    ? equipmentBorrowers.filter((b) => b.status === "PENDING" || b.status === "RETURN_PENDING")
        .length
    : equipmentBorrowers.filter(
        (b) => b.userId === currentUser.id && b.status === "BORROWED"
      ).length;
  const pendingProofKey = equipmentBorrowers
    .filter((b) => b.hasReturnProof && b.status === "RETURN_PENDING")
    .map((b) => `${b.id}|${b.returnSubmittedAt || ""}`)
    .join(",");
  const selectedSavedProof = returnProofModalRecord?.hasReturnProof
    ? proofImages[returnProofModalRecord.id]
    : undefined;

  useEffect(() => {
    if (resourcesSection !== "borrowed" || !pendingProofKey) return;
    let active = true;
    fetchEquipmentReturnProof(undefined, true)
      .then((map) => {
        if (!active) return;
        const nextVersions = { ...proofVersionsRef.current };
        for (const entry of pendingProofKey.split(",")) {
          const [id, submittedAt] = entry.split("|");
          if (id) nextVersions[id] = submittedAt || "";
        }
        proofVersionsRef.current = nextVersions;
        setProofImages((prev) => ({ ...prev, ...map }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [resourcesSection, pendingProofKey, fetchEquipmentReturnProof]);

  const openProofModalForLoan = async (record: EquipmentBorrowRecord) => {
    const version = record.returnSubmittedAt || "";
    const cached = proofImages[record.id];
    if (cached && proofVersionsRef.current[record.id] === version) {
      setPreviewProofRecord({ ...record, returnProofImage: cached });
      return;
    }
    setLoadingProofId(record.id);
    setBorrowActionError(null);
    try {
      const map = await fetchEquipmentReturnProof(record.id);
      if (map[record.id]) {
        proofVersionsRef.current[record.id] = version;
        setProofImages((prev) => ({ ...prev, ...map }));
        setPreviewProofRecord({ ...record, returnProofImage: map[record.id] });
      } else {
        setBorrowActionError("Return photo proof is no longer available.");
      }
    } catch {
      setBorrowActionError("Could not load return photo proof.");
    } finally {
      setLoadingProofId(null);
    }
  };

  const openReturnProofPageForLoan = (record: EquipmentBorrowRecord) => {
    setReturnProofModalRecord(record);
    setReturnProofPreview("");
    setReturnNotes(record.returnNotes || "");
    setReturnProofError(null);
    setResourcesSection("borrowed");
    if (record.hasReturnProof && !proofImages[record.id]) {
      fetchEquipmentReturnProof(record.id)
        .then((map) => {
          if (map[record.id]) {
            setProofImages((prev) => ({ ...prev, ...map }));
          }
        })
        .catch(() => {});
    }
  };

  const handleReturnPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReturnProofError(null);
    const compressed = await compressImageFileToDataUrl(file);
    if (!compressed.valid || !compressed.sanitized) {
      setReturnProofError(compressed.error || "Invalid return photo.");
      e.target.value = "";
      return;
    }
    setReturnProofPreview(compressed.sanitized);
  };

  const handleSubmitReturnProof = async (finalizeImmediately = false) => {
    if (isSubmittingProof || !returnProofModalRecord) return;
    const proofImage = returnProofPreview || selectedSavedProof || "";
    if (!proofImage) {
      setReturnProofError("Please upload or capture a clear photo of the returned equipment.");
      return;
    }

    const targetId = returnProofModalRecord.id;
    setIsSubmittingProof(true);
    setReturnProofError(null);
    const res =
      finalizeImmediately && canManageBorrowers
        ? await returnEquipmentBorrow(targetId, returnNotes, proofImage)
        : await submitEquipmentReturnProof(targetId, proofImage, returnNotes);
    setIsSubmittingProof(false);

    if (!res.success) {
      setReturnProofError(res.error || "Failed to submit return photo proof.");
      return;
    }
    setProofImages((prev) => ({ ...prev, [targetId]: proofImage }));
    setReturnProofPreview("");
    setReturnNotes("");
    setReturnProofModalRecord(null);
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 font-sans">
            Campus Resource & Equipment Inventory
          </h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
            Centralized inventory tracking for multimedia systems, audio gear, and event furniture
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canBorrow && (
            <Button
              variant={isAdmin ? "secondary" : "primary"}
              size="sm"
              onClick={handleOpenBorrow}
              disabled={borrowableResources.length === 0}
              icon={<PlusCircle size={15} weight="bold" />}
              className="min-h-[44px] sm:min-h-[36px]"
            >
              {isAdmin ? "Log Borrower" : "Borrow Equipment"}
            </Button>
          )}
          {isAdmin && (
            <>
              <div className="text-xs px-3 py-1.5 rounded-lg bg-emerald-100 text-[#0F5132] font-semibold flex items-center gap-1.5">
                <CheckCircle size={15} weight="fill" />
                <span>Admin Inventory Management Active</span>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleOpenCreate}
                icon={<PlusCircle size={15} weight="bold" />}
                className="min-h-[44px] sm:min-h-[36px]"
              >
                Add Equipment
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Sub-page Switcher: Inventory vs Borrowed Items */}
      <div
        role="tablist"
        aria-label="Resources sections"
        className="flex flex-wrap items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3 print:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={resourcesSection === "inventory"}
          onClick={() => setResourcesSection("inventory")}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
            resourcesSection === "inventory"
              ? "bg-[#0F5132] text-white shadow-xs"
              : "bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          }`}
        >
          <Package size={15} weight="bold" />
          <span>Inventory</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={resourcesSection === "borrowed"}
          onClick={() => setResourcesSection("borrowed")}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors ${
            resourcesSection === "borrowed"
              ? "bg-[#0F5132] text-white shadow-xs"
              : "bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          }`}
        >
          <Camera size={15} weight="bold" />
          <span>Borrowed Items</span>
          {borrowedBadgeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-zinc-950">
              {borrowedBadgeCount}
            </span>
          )}
        </button>
      </div>

      {resourcesSection === "inventory" ? (
        <>
      {/* Resource Inventory Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-6">
        {resources.map((item) => {
          const pct =
            item.totalQuantity > 0
              ? Math.min(100, Math.round((item.availableQuantity / item.totalQuantity) * 100))
              : 0;

          return (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="bg-zinc-50/50 dark:bg-zinc-800/40">
                <div>
                  <div className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                    {item.name}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 tracking-wider">
                    {item.category}
                  </span>
                </div>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border ${
                    item.condition === "EXCELLENT"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                      : item.condition === "GOOD"
                      ? "bg-blue-50 text-blue-800 border-blue-300"
                      : "bg-amber-50 text-amber-800 border-amber-300"
                  }`}
                >
                  {item.condition}
                </span>
              </CardHeader>

              <CardBody className="space-y-4">
                {/* Stock Stats */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800">
                    <span className="text-zinc-400 block text-[10px] uppercase">
                      Available Stock
                    </span>
                    <strong className="text-lg text-[#0F5132] dark:text-emerald-400">
                      {item.availableQuantity}
                    </strong>{" "}
                    <span className="text-zinc-500 text-[11px]">{item.unit}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800">
                    <span className="text-zinc-400 block text-[10px] uppercase">
                      Total Inventory
                    </span>
                    <strong className="text-lg text-zinc-900 dark:text-zinc-100">
                      {item.totalQuantity}
                    </strong>{" "}
                    <span className="text-zinc-500 text-[11px]">{item.unit}</span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-zinc-500 text-[11px]">
                    <span>Availability Ratio</span>
                    <span className="font-semibold text-zinc-700 dark:text-zinc-300">{pct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F5132]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

              </CardBody>

              {isAdmin && (
                <div className="p-3 bg-zinc-50/70 dark:bg-zinc-800/40 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDeleteError(null);
                      setResourceToDelete(item);
                    }}
                    icon={<Trash size={14} />}
                    className="text-xs text-rose-700 border-rose-200 hover:bg-rose-50 min-h-[44px] sm:min-h-0 sm:h-8"
                  >
                    Delete
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleOpenEdit(item)}
                    icon={<Wrench size={14} />}
                    className="text-xs min-h-[44px] sm:min-h-0 sm:h-8 flex-1 sm:flex-initial justify-center"
                  >
                    Edit Item
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      </>
      ) : (
        <div className="space-y-6">
      {/* Borrowed Items Table (public.equipment_borrowers) */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Borrowed Items
            </h2>
            <p className="text-xs text-zinc-500">
              {canManageBorrowers
                ? "Tracks equipment borrowed across reservations and standalone requests, including return photo proofs."
                : "Your borrowed equipment items, linked reservations, and return photo submissions."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {BORROW_STATUS_FILTERS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setBorrowFilter(status)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  borrowFilter === status
                    ? "bg-[#0F5132] text-white border-[#0F5132]"
                    : "bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                }`}
              >
                {formatBorrowStatus(status)}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardBody className="space-y-3">
          {borrowActionError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 font-medium"
            >
              {borrowActionError}
            </div>
          )}

          {filteredBorrowers.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              No borrowed items match this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
                    {canManageBorrowers && <th className="py-2.5 pr-3">Borrower</th>}
                    <th className={`py-2.5 ${canManageBorrowers ? "px-3" : "pr-3"}`}>
                      Equipment &amp; Qty
                    </th>
                    <th className="py-2.5 px-3">Dates</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Return Proof</th>
                    <th className="py-2.5 pl-3 text-right print:hidden">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {filteredBorrowers.map((b) => {
                    const isBusy = borrowBusyId === b.id;
                    const isOwnerPending =
                      b.status === "PENDING" && b.userId === currentUser.id;
                    return (
                      <tr key={b.id} className="align-top">
                        {canManageBorrowers && (
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {b.borrowerName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500">
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono text-[10px] font-semibold">
                                {b.borrowerType}
                              </span>
                              {b.borrowerIdNumber && <span>{b.borrowerIdNumber}</span>}
                              {b.department && <span>· {b.department}</span>}
                            </div>
                          </td>
                        )}
                        <td className={`py-3 ${canManageBorrowers ? "px-3" : "pr-3"}`}>
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {b.resourceName} × {b.quantity}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">{b.borrowCode}</div>
                          {b.reservationCode && (
                            <div className="text-[11px] font-medium text-[#0F5132] dark:text-emerald-400">
                              Reservation <span className="font-mono">{b.reservationCode}</span>
                              {b.eventName ? ` · ${b.eventName}` : ""}
                            </div>
                          )}
                          {b.purpose && (
                            <div className="text-[11px] text-zinc-500 truncate max-w-xs">
                              {b.purpose}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[11px] text-zinc-600 dark:text-zinc-400">
                          <div>Out: {b.borrowDate}</div>
                          <div>Due: {b.dueDate}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${getBorrowStatusClasses(
                              b.status
                            )}`}
                          >
                            {formatBorrowStatus(b.status)}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {b.hasReturnProof ? (
                            <button
                              type="button"
                              disabled={loadingProofId === b.id}
                              onClick={() => openProofModalForLoan(b)}
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F5132] dark:text-emerald-400 hover:underline disabled:opacity-50"
                            >
                              <ImageIcon size={15} weight="bold" />
                              <span>{loadingProofId === b.id ? "Loading..." : "View Photo"}</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-400">
                              {b.status === "BORROWED" ? "Required on return" : "—"}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap print:hidden">
                          <div className="inline-flex items-center gap-1.5">
                            {canManageBorrowers && b.status === "PENDING" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowBorrowAction(b.id, () => approveEquipmentBorrow(b.id))
                                  }
                                  className="text-[11px] h-7 px-2"
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowBorrowAction(b.id, () => rejectEquipmentBorrow(b.id))
                                  }
                                  className="text-[11px] h-7 px-2 text-rose-700 border-rose-200"
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {(b.status === "BORROWED" || b.status === "RETURN_PENDING") &&
                              (b.userId === currentUser.id || canManageBorrowers) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => openReturnProofPageForLoan(b)}
                                  icon={<Camera size={13} />}
                                  className="text-[11px] h-7 px-2"
                                >
                                  {b.hasReturnProof ? "Update Proof" : "Return Photo"}
                                </Button>
                              )}
                            {canManageBorrowers && b.status === "RETURN_PENDING" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowBorrowAction(b.id, () => returnEquipmentBorrow(b.id))
                                  }
                                  className="text-[11px] h-7 px-2"
                                >
                                  Verify &amp; Return
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowBorrowAction(b.id, () =>
                                      rejectEquipmentReturnProof(b.id)
                                    )
                                  }
                                  className="text-[11px] h-7 px-2 text-amber-700 border-amber-200"
                                >
                                  Request New Photo
                                </Button>
                              </>
                            )}
                            {(canManageBorrowers || isOwnerPending) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() =>
                                  runRowBorrowAction(b.id, () => deleteEquipmentBorrow(b.id))
                                }
                                className="text-[11px] h-7 px-2 text-rose-600"
                              >
                                {canManageBorrowers ? "Delete" : "Cancel"}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Return Photo Proof Gallery & Verification Queue (inside Borrowed Items tab) */}
      {proofArchiveLoans.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {canManageBorrowers
                  ? "Return Proof Submissions (Admin Review)"
                  : "Your Submitted Return Proofs"}
              </h2>
              <p className="text-xs text-zinc-500">
                {canManageBorrowers
                  ? "Inspect borrower-uploaded return photos and confirm return to restore equipment availability."
                  : "Track verification status of your submitted equipment return photos."}
              </p>
            </div>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {proofArchiveLoans.map((item) => {
                const isBusy = borrowBusyId === item.id;
                const photoSrc = proofImages[item.id];
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => openProofModalForLoan(item)}
                      className="relative h-44 w-full bg-zinc-100 dark:bg-zinc-950 overflow-hidden group text-left"
                    >
                      {photoSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photoSrc}
                          alt={`Return proof for ${item.resourceName}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-zinc-500">
                          <ImageIcon size={24} className="text-zinc-400" />
                          <span>
                            {item.status === "RETURN_PENDING"
                              ? "Loading return photo..."
                              : loadingProofId === item.id
                              ? "Loading..."
                              : "Click to view return photo"}
                          </span>
                        </div>
                      )}
                      {photoSrc && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold">
                          Click to Enlarge
                        </span>
                      )}
                    </button>

                    <div className="p-4 space-y-2.5 text-xs flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-zinc-900 dark:text-zinc-100">
                              {item.resourceName} × {item.quantity}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {canManageBorrowers ? `${item.borrowerName} · ` : ""}
                              <span className="font-mono">{item.borrowCode}</span>
                            </div>
                            {item.reservationCode && (
                              <div className="text-[11px] text-[#0F5132] dark:text-emerald-400 font-medium">
                                Res: <span className="font-mono">{item.reservationCode}</span>
                                {item.eventName ? ` · ${item.eventName}` : ""}
                              </div>
                            )}
                          </div>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${getBorrowStatusClasses(
                              item.status
                            )}`}
                          >
                            {formatBorrowStatus(item.status)}
                          </span>
                        </div>

                        {item.returnSubmittedAt && (
                          <div className="text-[11px] text-zinc-500">
                            Photo submitted: {item.returnSubmittedAt}
                          </div>
                        )}
                        {item.returnNotes && (
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-2">
                            {item.returnNotes}
                          </p>
                        )}
                      </div>

                      {canManageBorrowers && item.status === "RETURN_PENDING" && (
                        <div className="flex flex-col gap-2 mt-2">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              runRowBorrowAction(item.id, () => returnEquipmentBorrow(item.id))
                            }
                            icon={<CheckCircle size={14} weight="bold" />}
                            className="w-full justify-center"
                          >
                            Verify Photo &amp; Confirm Return
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              runRowBorrowAction(item.id, () =>
                                rejectEquipmentReturnProof(item.id)
                              )
                            }
                            className="w-full justify-center text-amber-700 border-amber-200"
                          >
                            Request New Photo
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}
        </div>
      )}

      {/* Submit / Update Return Photo Proof Modal (launched per row from Borrowed Items) */}
      <Modal
        isOpen={Boolean(returnProofModalRecord)}
        onClose={() => !isSubmittingProof && setReturnProofModalRecord(null)}
        title={
          returnProofModalRecord?.status === "RETURN_PENDING"
            ? `Update Return Photo · ${returnProofModalRecord.resourceName}`
            : `Submit Return Photo · ${returnProofModalRecord?.resourceName || "Equipment"}`
        }
        subtitle={
          returnProofModalRecord
            ? `${returnProofModalRecord.borrowCode} · Qty: ${returnProofModalRecord.quantity} · Due ${returnProofModalRecord.dueDate}${
                returnProofModalRecord.reservationCode
                  ? ` · Res ${returnProofModalRecord.reservationCode}`
                  : ""
              }`
            : undefined
        }
        maxWidth="lg"
        error={returnProofError}
        onDismissError={() => setReturnProofError(null)}
        footer={
          <div className="flex flex-wrap justify-end gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              disabled={isSubmittingProof}
              onClick={() => setReturnProofModalRecord(null)}
            >
              Cancel
            </Button>
            {canManageBorrowers && returnProofModalRecord && (
              <Button
                variant="outline"
                size="sm"
                loading={isSubmittingProof}
                onClick={() => handleSubmitReturnProof(true)}
                icon={<CheckCircle size={15} weight="bold" />}
              >
                Upload &amp; Confirm Return
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              loading={isSubmittingProof}
              disabled={!returnProofModalRecord}
              onClick={() => handleSubmitReturnProof(false)}
              icon={<Camera size={15} weight="bold" />}
            >
              {returnProofModalRecord?.status === "RETURN_PENDING"
                ? "Update Return Photo"
                : "Submit Return Photo"}
            </Button>
          </div>
        }
      >
        {returnProofModalRecord && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
                Return Photo Proof <span className="text-rose-600">*</span>
              </label>
              <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-[#0F5132] bg-zinc-50/70 dark:bg-zinc-900/40 cursor-pointer transition-colors text-center">
                <Camera size={24} className="text-[#0F5132] dark:text-emerald-400" />
                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Choose Photo or Take Picture
                </span>
                <span className="text-[11px] text-zinc-500">
                  PNG, JPEG, or WebP (large photos are automatically resized under 1 MB)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  capture="environment"
                  onChange={handleReturnPhotoChange}
                  className="sr-only"
                />
              </label>
            </div>

            {(returnProofPreview || selectedSavedProof) && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={returnProofPreview || selectedSavedProof}
                  alt="Equipment return proof preview"
                  className="w-full max-h-60 object-contain rounded-lg bg-white dark:bg-zinc-950"
                />
              </div>
            )}

            <Input
              label="Return Condition / Handover Notes (Optional)"
              placeholder="e.g. Returned complete with cables and carrying case"
              value={returnNotes}
              onChange={(e) => setReturnNotes(e.target.value)}
            />
          </div>
        )}
      </Modal>

      {/* Full-Resolution Return Proof Preview Modal */}
      <Modal
        isOpen={Boolean(previewProofRecord)}
        onClose={() => setPreviewProofRecord(null)}
        title={
          previewProofRecord
            ? `Return Proof · ${previewProofRecord.resourceName} (${previewProofRecord.borrowCode})`
            : "Return Photo Proof"
        }
        subtitle={
          previewProofRecord
            ? `Borrower: ${previewProofRecord.borrowerName} · Qty: ${previewProofRecord.quantity}`
            : undefined
        }
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap justify-end gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPreviewProofRecord(null)}
            >
              Close
            </Button>
            {previewProofRecord &&
              canManageBorrowers &&
              previewProofRecord.status === "RETURN_PENDING" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={borrowBusyId === previewProofRecord.id}
                    onClick={async () => {
                      const id = previewProofRecord.id;
                      await runRowBorrowAction(id, () => rejectEquipmentReturnProof(id));
                      setPreviewProofRecord(null);
                    }}
                    className="text-amber-700 border-amber-200"
                  >
                    Request New Photo
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={borrowBusyId === previewProofRecord.id}
                    onClick={async () => {
                      const id = previewProofRecord.id;
                      await runRowBorrowAction(id, () => returnEquipmentBorrow(id));
                      setPreviewProofRecord(null);
                    }}
                    icon={<CheckCircle size={15} weight="bold" />}
                  >
                    Verify Photo &amp; Confirm Return
                  </Button>
                </>
              )}
          </div>
        }
      >
        {previewProofRecord?.returnProofImage && (
          <div className="space-y-3 text-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewProofRecord.returnProofImage}
              alt={`Submitted return proof for ${previewProofRecord.borrowCode}`}
              className="w-full max-h-[65vh] object-contain rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
            />
            {previewProofRecord.returnSubmittedAt && (
              <div className="text-zinc-500">
                Submitted: <strong>{previewProofRecord.returnSubmittedAt}</strong>
              </div>
            )}
            {previewProofRecord.returnNotes && (
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
                <strong>Borrower Notes:</strong> {previewProofRecord.returnNotes}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Resource Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        title={selectedResource ? `Edit Equipment: ${selectedResource.name}` : "Add Campus Equipment"}
        subtitle="Administrator inventory and maintenance tracking"
        maxWidth="md"
        footer={
          <div className="flex flex-col sm:flex-row justify-end gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              disabled={isSaving}
              onClick={() => setIsModalOpen(false)}
              className="min-h-[44px] sm:min-h-0"
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={isSaving}
              onClick={handleSave}
              className="min-h-[44px] sm:min-h-0"
            >
              {selectedResource ? "Save Changes" : "Create Equipment"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {saveError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {saveError}
            </div>
          )}
          <Input
            label="Equipment Name"
            placeholder="e.g. LED Stage Spotlight Kit"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ResourceCategory)}
              options={[
                { value: "AV_EQUIPMENT", label: "AV Equipment" },
                { value: "AUDIO", label: "Audio System" },
                { value: "FURNITURE", label: "Furniture" },
                { value: "DISPLAY", label: "Display & Projection" },
              ]}
            />
            <Input
              label="Measurement Unit"
              placeholder="e.g. Units, Chairs, Sets"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </div>

          <Select
            label="Allocation Scope"
            value={facilityScope}
            onChange={(e) => setFacilityScope(e.target.value as FacilityId | "CAMPUS_WIDE")}
            options={[
              { value: "CAMPUS_WIDE", label: "Campus-Wide Warehouse" },
              ...facilities.map((f) => ({ value: f.id, label: f.name })),
            ]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Total Inventory Quantity"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={newTotal}
              onChange={(e) => {
                const clean = sanitizeWholeNumberInput(e.target.value);
                setNewTotal(clean);
                if (!selectedResource) {
                  setNewAvailable(clean);
                } else if (clean !== "" && newAvailable !== "" && Number(newAvailable) > Number(clean)) {
                  setNewAvailable(clean);
                }
              }}
              onBlur={() => {
                if (!newTotal) setNewTotal("0");
                if (!newAvailable) setNewAvailable("0");
              }}
            />
            <Input
              label="Available Stock"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={newAvailable}
              onChange={(e) => {
                const clean = sanitizeWholeNumberInput(e.target.value);
                if (clean === "") {
                  setNewAvailable("");
                  return;
                }
                const maxTotal = Number(newTotal || 0);
                setNewAvailable(String(Math.min(Number(clean), maxTotal)));
              }}
              onBlur={() => {
                if (!newAvailable) setNewAvailable("0");
              }}
            />
          </div>

          <Select
            label="Equipment Operational Condition"
            value={newCondition}
            onChange={(e) => setNewCondition(e.target.value as ResourceCondition)}
            options={[
              { value: "EXCELLENT", label: "Excellent - Fully Certified & Calibrated" },
              { value: "GOOD", label: "Good - Normal Operating Wear" },
              { value: "FAIR", label: "Fair - Functional, Requires Inspection" },
              { value: "UNDER_REPAIR", label: "Under Repair - Temporarily Decommissioned" },
            ]}
          />
        </div>
      </Modal>

      {/* Delete Resource Confirmation Modal */}
      <Modal
        isOpen={!!resourceToDelete}
        onClose={() => !isSaving && setResourceToDelete(null)}
        title="Delete Equipment Item"
        subtitle="Past reservation records preserve item names automatically."
        maxWidth="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              disabled={isSaving}
              onClick={() => setResourceToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={isSaving}
              onClick={handleConfirmDelete}
              icon={<Trash size={14} weight="bold" />}
            >
              Delete Permanently
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs text-zinc-600 dark:text-zinc-300">
          {deleteError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
              {deleteError}
            </div>
          )}
          <p>
            Are you sure you want to delete <strong>{resourceToDelete?.name}</strong> from the campus equipment inventory?
          </p>
        </div>
      </Modal>

      {/* Borrow / Log Equipment Modal */}
      <Modal
        isOpen={isBorrowModalOpen}
        onClose={() => !isSubmittingBorrow && setIsBorrowModalOpen(false)}
        title={isAdmin ? "Log Equipment Borrower" : "Borrow Campus Equipment"}
        subtitle={
          isAdmin
            ? "Records a direct loan in public.equipment_borrowers and deducts stock"
            : "Submit an equipment borrow request for Facility Administrator release"
        }
        maxWidth="md"
        error={borrowError}
        onDismissError={() => setBorrowError(null)}
        footer={
          <div className="flex flex-col sm:flex-row justify-end gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              disabled={isSubmittingBorrow}
              onClick={() => setIsBorrowModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={isSubmittingBorrow}
              onClick={handleSubmitBorrow}
            >
              {isAdmin ? "Record Loan" : "Submit Borrow Request"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {isAdmin && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Borrower Full Name"
                  placeholder="e.g. Prof. Maria Santos"
                  value={borrowerName}
                  onChange={(e) => setBorrowerName(e.target.value)}
                  required
                />
                <Select
                  label="Borrower Role"
                  value={borrowerType}
                  onChange={(e) => setBorrowerType(e.target.value as BorrowerType)}
                  options={[
                    { value: "FACULTY", label: "Faculty" },
                    { value: "STAFF", label: "Staff" },
                    { value: "STUDENT", label: "Student" },
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="ID Number"
                  placeholder="e.g. EMP-1042 or 2026-10482"
                  value={borrowerIdNumber}
                  onChange={(e) => setBorrowerIdNumber(e.target.value)}
                />
                <Select
                  label="Department / College"
                  value={borrowerDept}
                  onChange={(e) => setBorrowerDept(e.target.value)}
                  options={buildDepartmentOptions(borrowerDept)}
                />
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Select
                label="Equipment Item"
                value={borrowResourceId}
                onChange={(e) => setBorrowResourceId(e.target.value)}
                options={borrowableResources.map((r) => ({
                  value: r.id,
                  label: `${r.name} (${r.availableQuantity} ${r.unit} avail)`,
                }))}
                required
              />
            </div>
            <Input
              label="Quantity"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={borrowQty}
              onChange={(e) => setBorrowQty(sanitizeWholeNumberInput(e.target.value))}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Borrow Date"
              type="date"
              value={borrowDate}
              onChange={(e) => setBorrowDate(e.target.value)}
              required
            />
            <Input
              label="Return / Due Date"
              type="date"
              min={borrowDate}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />
          </div>

          <Input
            label="Purpose / Remarks"
            placeholder="e.g. Classroom presentation or departmental assembly"
            value={borrowPurpose}
            onChange={(e) => setBorrowPurpose(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
