"use client";

import Link from "next/link";
import React, { useState } from "react";
import { KeyRound, ShieldAlert, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (newPassword !== confirmPassword) {
      setError("The two new passwords do not match");
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError("New password: at least 8 characters, with both letters and numbers");
      return;
    }

    setLoading(true);
    setError(null);
    // never leave the button spinning: give up after 30 s on a bad mobile connection
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        signal: ctrl.signal,
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || "Could not change the password — try again");
        setLoading(false);
        return;
      }
      setDone(true);
      // A full page load, not a client-side hop: the app remembered "/" as "go to change
      // password" from before, which kept people stuck on this screen.
      window.location.replace("/");
    } catch (err: any) {
      setError(err?.name === "AbortError" ? "The server is taking too long — check the internet connection and try again" : "Network problem — check the internet connection and try again");
      setLoading(false);
    } finally {
      clearTimeout(timer);
    }
  };

  return (
    <div className="surface-ink flex min-h-dvh flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="mx-auto w-12 h-12 bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-xl flex items-center justify-center mb-3">
          <KeyRound className="w-6 h-6" />
        </div>
        <h2 className="font-display text-2xl font-bold text-white">Set a new password</h2>
        <p className="mt-1 text-sm text-slate-400">
          Required on first login; you can also change it any time from your profile menu.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-950/60 border border-red-800 text-red-200 text-xs rounded-lg flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <Label className="text-slate-300">Temporary / Current Password</Label>
              <Input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="mt-1 border-white/15 bg-white/5 text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <Label className="text-slate-300">New password (at least 8 characters, letters and numbers)</Label>
              <Input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                className="mt-1 border-white/15 bg-white/5 text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <Label className="text-slate-300">Confirm New Password</Label>
              <Input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="mt-1 border-white/15 bg-white/5 text-white placeholder:text-slate-500"
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-brand-600 hover:bg-brand-500 text-white font-semibold mt-4"
            >
              {done ? "Password changed — opening…" : loading ? "Updating password…" : "Set Password & Continue"}
            </Button>
          </form>
        </div>
      </div>
      <Link href="/" prefetch={false} className="mx-auto mt-6 text-xs font-semibold text-slate-400 hover:text-white">
        ← Back to dashboard
      </Link>
    </div>
  );
}

