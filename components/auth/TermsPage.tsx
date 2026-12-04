"use client";

import React from "react";
import { useApp } from "../../context/AppContext";
import { Button } from "../ui/Button";
import { ThemeToggle } from "../ui/ThemeToggle";
import { TermsSections } from "../legal/TermsContent";
import { ArrowLeft, Buildings, FileText } from "@phosphor-icons/react";

export function TermsPage() {
  const { setAuthView } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] dark:bg-[#09090B] font-sans relative px-4 py-8 sm:py-12">
      <div className="max-w-4xl w-full mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setAuthView("landing")}
            className="flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors py-2 px-3 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
          >
            <ArrowLeft size={16} weight="bold" />
            <span>Back to Home</span>
          </button>

          <ThemeToggle className="rounded-full" />
        </div>

        <div className="p-1.5 rounded-[2rem] bg-zinc-200/60 dark:bg-zinc-800/50 ring-1 ring-black/[0.05] dark:ring-white/[0.08] shadow-xl">
          <div className="rounded-[calc(2rem-0.375rem)] bg-white dark:bg-zinc-900 border border-black/[0.03] dark:border-white/[0.05] p-6 sm:p-10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#0F5132] flex items-center justify-center text-white shadow-sm shrink-0">
                  <Buildings size={24} weight="bold" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest font-bold text-[#0F5132] dark:text-emerald-400">
                    <FileText size={12} weight="fill" />
                    <span>Campus Policy &amp; Terms</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                    Terms and Conditions
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAuthView("login")}>
                  Sign In
                </Button>
                <Button variant="primary" size="sm" onClick={() => setAuthView("register")}>
                  Create Account
                </Button>
              </div>
            </div>

            <TermsSections />
          </div>
        </div>
      </div>
    </div>
  );
}
