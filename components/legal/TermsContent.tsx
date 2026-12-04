"use client";

import React from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { ShieldCheck } from "@phosphor-icons/react";

const TERMS_SECTIONS: { title: string; points: string[] }[] = [
  {
    title: "1. Institutional Eligibility & Account Responsibility",
    points: [
      "Access to UniSpace is intended for bonafide students, faculty, and authorized personnel of Carlos Hilado Memorial State University (CHMSU) - Talisay Campus using official @chmsu.edu.ph credentials.",
      "Account holders are strictly responsible for all reservation requests, equipment loans, and return submissions made under their account. Sharing credentials or submitting false identity details may result in account suspension.",
    ],
  },
  {
    title: "2. Facility Reservations & Scheduling Compliance",
    points: [
      "Campus facilities operate from 06:00 to 22:00 PHT. All reservations must respect lead-time windows, maximum room capacities, and administrative review schedules.",
      "Approved schedules occupy exclusive intervals. Overlapping requests for the same facility are blocked automatically. Organizers must vacate venues on time and restore furniture and equipment to their default arrangement.",
    ],
  },
  {
    title: "3. Equipment Borrowing & Mandatory Return Photo Proof",
    points: [
      "Borrowed equipment must be returned by the agreed due date in the same functional condition as issued.",
      "Borrowers are required to submit clear photo proof of returned equipment inside the Resources module before a loan can be verified and closed by a Facility Administrator.",
      "Loss, unauthorized sub-lending, or negligent damage to university hardware or venues is subject to institutional property accountability and asset recovery rules.",
    ],
  },
  {
    title: "4. Safety, Conduct & Audit Logging",
    points: [
      "All events must follow university safety guidelines, fire-exit clearances, and decorum policies. Hazardous materials, open flames, or unapproved electrical modifications are prohibited unless expressly cleared.",
      "All bookings, approvals, status updates, and equipment return proofs are logged for operational transparency and campus compliance.",
    ],
  },
];

export function TermsSections() {
  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/80 flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300">
        <ShieldCheck size={18} weight="fill" className="text-[#0F5132] dark:text-emerald-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-zinc-900 dark:text-zinc-100">
            Carlos Hilado Memorial State University — Talisay Campus
          </strong>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
            Effective Academic Year 2026–2027. By registering, booking a campus venue, or borrowing equipment through UniSpace, you agree to comply with the terms below.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {TERMS_SECTIONS.map((section) => (
          <section
            key={section.title}
            className="p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800 space-y-2"
          >
            <h3 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {section.title}
            </h3>
            <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400 list-disc pl-4 leading-relaxed">
              {section.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TermsModal({ isOpen, onClose }: TermsModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="UniSpace Terms & Conditions"
      subtitle="CHMSU Talisay Facility Reservation & Equipment Borrowing Policy"
      maxWidth="lg"
      footer={
        <div className="flex justify-end w-full">
          <Button variant="primary" size="sm" onClick={onClose}>
            I Understand
          </Button>
        </div>
      }
    >
      <div className="max-h-[65vh] overflow-y-auto pr-1">
        <TermsSections />
      </div>
    </Modal>
  );
}
