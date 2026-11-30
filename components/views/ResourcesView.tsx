"use client";

import React, { useState } from "react";
import { useApp } from "../../context/AppContext";
import {
  buildDepartmentOptions,
  getCampusDateYMD,
  hasPermission,
} from "../../lib/rbac";
import { sanitizeWholeNumberInput } from "../../lib/utils";
import {
  BorrowerType,
  BorrowStatus,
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
} from "@phosphor-icons/react";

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
    returnEquipmentBorrow,
    rejectEquipmentBorrow,
    deleteEquipmentBorrow,
    currentUser,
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

  // Equipment Borrowers State (equipment_store.borrowers)
  const [borrowFilter, setBorrowFilter] = useState<"ALL" | BorrowStatus>("ALL");
  const [borrowActionError, setBorrowActionError] = useState<string | null>(null);
  const [borrowBusyId, setBorrowBusyId] = useState<string | null>(null);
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

                <div className="text-[11px] text-zinc-500">
                  Allocation:{" "}
                  <strong className="text-zinc-700 dark:text-zinc-300">
                    {item.facilityScope === "CAMPUS_WIDE"
                      ? "Campus-Wide"
                      : facilities.find((f) => f.id === item.facilityScope)?.name || item.facilityScope}
                  </strong>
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

      {/* Separate Data Store: Equipment Borrowers (equipment_store.borrowers) */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Equipment Borrowers (Faculty, Staff &amp; Students)
            </h2>
            <p className="text-xs text-zinc-500">
              {canManageBorrowers
                ? "Tracks standalone equipment loans stored in equipment_store.borrowers."
                : "Your equipment borrow requests and active loans."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "PENDING", "BORROWED", "RETURNED"] as const).map((status) => (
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
                {status === "ALL" ? "All" : status.charAt(0) + status.slice(1).toLowerCase()}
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
              No equipment borrower records match this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2.5 pr-3">Borrower</th>
                    <th className="py-2.5 px-3">Equipment &amp; Qty</th>
                    <th className="py-2.5 px-3">Dates</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {filteredBorrowers.map((b) => {
                    const isBusy = borrowBusyId === b.id;
                    const isOwnerPending =
                      b.status === "PENDING" && b.userId === currentUser.id;
                    return (
                      <tr key={b.id} className="align-top">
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
                        <td className="py-3 px-3">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {b.resourceName} × {b.quantity}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">{b.borrowCode}</div>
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
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              b.status === "BORROWED"
                                ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                                : b.status === "RETURNED"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                                : b.status === "REJECTED"
                                ? "bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                                : "bg-blue-50 text-blue-800 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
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
                            {canManageBorrowers && b.status === "BORROWED" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isBusy}
                                onClick={() =>
                                  runRowBorrowAction(b.id, () => returnEquipmentBorrow(b.id))
                                }
                                className="text-[11px] h-7 px-2"
                              >
                                Mark Returned
                              </Button>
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
            ? "Records a direct loan in equipment_store.borrowers and deducts stock"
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
