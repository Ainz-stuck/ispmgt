"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { ThemeToggle } from "../ui/ThemeToggle";
import {
  Buildings,
  Eye,
  EyeSlash,
  SignIn,
  ArrowLeft,
  WarningCircle,
  CheckCircle,
} from "@phosphor-icons/react";

export function LoginPage() {
  const { login, setAuthView } = useApp();
  const { authNotice, clearAuthNotice } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please provide your institutional email and password.");
      return;
    }

    setIsLoading(true);
    setError(null);
    clearAuthNotice();

    const res = await login(email, password);
    setIsLoading(false);
    if (!res.success) {
      setError(res.error || "Login failed.");
    }
  };

  const isPositiveNotice = !error && Boolean(authNotice?.startsWith("Registration"));
  const displayError = error || (!isPositiveNotice ? authNotice : null);

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 sm:p-8 pt-16 sm:pt-16 bg-[#FAFAFB] dark:bg-[#09090B] font-sans relative">
      {/* Return to Landing link */}
      <button
        type="button"
        onClick={() => setAuthView("landing")}
        className="absolute top-4 sm:top-6 left-4 sm:left-6 flex items-center gap-2 text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors py-2 px-3 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
      >
        <ArrowLeft size={16} weight="bold" />
        <span>Return to Landing</span>
      </button>

      <ThemeToggle className="absolute top-4 sm:top-6 right-4 sm:right-6 rounded-full" />

      {/* Split Double-Bezel Hardware Auth Enclosure: Left CHMSU Photo + Right Login Form */}
      <div className="w-full max-w-5xl p-1.5 rounded-[2.25rem] bg-zinc-200/60 dark:bg-zinc-800/50 ring-1 ring-black/[0.05] dark:ring-white/[0.08] shadow-2xl">
        <div className="w-full rounded-[calc(2.25rem-0.375rem)] bg-white dark:bg-zinc-900 border border-black/[0.03] dark:border-white/[0.05] shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)] overflow-hidden grid grid-cols-1 lg:grid-cols-2">
          {/* Left Panel: CHMSU Campus Photo */}
          <div className="relative min-h-[210px] sm:min-h-[260px] lg:min-h-full bg-zinc-950 overflow-hidden">
            <Image
              src="/images/campus_hero.jpg"
              alt="Carlos Hilado Memorial State University - Talisay Campus"
              fill
              priority
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/35 to-zinc-950/15" />
            <div className="relative z-10 h-full flex flex-col justify-end p-6 sm:p-8 text-white">
              <div className="inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 text-[10px] font-mono uppercase tracking-widest bg-emerald-950/80 border border-emerald-500/30 text-emerald-200 mb-2">
                CHMSU Talisay Campus
              </div>
              <p className="text-sm sm:text-base font-semibold leading-snug text-zinc-100 max-w-sm">
                Centralized Facility Booking &amp; Equipment Logistics Portal
              </p>
            </div>
          </div>

          {/* Right Panel: UniSpace Login Form */}
          <div className="p-7 sm:p-9 space-y-6 flex flex-col justify-center">
            {/* Logo & Heading */}
            <div className="text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#0F5132] flex items-center justify-center text-white mx-auto shadow-md ring-2 ring-emerald-600/30">
                <Buildings size={26} weight="bold" />
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                UniSpace
              </h1>
              <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                Carlos Hilado Memorial State University - Talisay Campus
              </p>
            </div>

            {/* Verification Notice */}
            {isPositiveNotice && authNotice && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-start gap-2">
                <CheckCircle size={16} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {/* Error Notification */}
            {displayError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 rounded-xl text-xs flex items-start gap-2">
                <WarningCircle size={16} weight="fill" className="text-rose-600 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}

            {/* Main Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Institutional Email Address"
                type="email"
                placeholder="e.g. name@chmsu.edu.ph"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

            {/* Password with Show/Hide toggle */}
            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Password <span className="text-rose-600">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your account password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] h-11 sm:h-10 px-3.5 pr-10 text-xs rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30 focus:border-[#0F5132]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="min-h-[44px] min-w-[44px] absolute right-0 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Forgot Password */}
            <div className="flex items-center justify-end text-xs pt-1">
              <button
                type="button"
                onClick={() => setAuthView("forgot-password")}
                className="font-medium text-[#0F5132] dark:text-emerald-400 hover:underline min-h-[44px] flex items-center"
              >
                Forgot password?
              </button>
            </div>

            {/* Submit Button with Button-in-Button */}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              pill
              fullWidth
              disabled={isLoading}
              trailingIcon={<SignIn size={18} weight="bold" />}
              className="mt-2 shadow-lg min-h-[48px]"
            >
              {isLoading ? "Authenticating..." : "Login"}
            </Button>
          </form>

          {/* Footer: Create Account & Terms */}
          <div className="text-center text-xs text-zinc-500 pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
            <div>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => setAuthView("register")}
                className="font-bold text-[#0F5132] dark:text-emerald-400 hover:underline ml-1"
              >
                Create Account
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => setAuthView("terms")}
                className="text-[11px] font-medium text-zinc-500 hover:text-[#0F5132] dark:hover:text-emerald-400 underline underline-offset-2"
              >
                Terms &amp; Conditions
              </button>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
