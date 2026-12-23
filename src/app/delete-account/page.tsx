"use client";
import { useState } from "react";
import { useLanguage } from "@/store/useLanguageStore";
import { useAuth } from "@/store/useAuthStore";
import { AccountSettings } from "@/components/auth/AccountSettings";
import { AuthModal } from "@/components/auth/AuthModal";
import { journeyCopy } from "@/lib/i18n";
export default function DeleteAccount() {
  const { lang, t, toggleLang } = useLanguage(),
    { user, openAuthModal } = useAuth(),
    [open, set] = useState(false);
  const c = journeyCopy[lang];
  return (
    <main className="mx-auto max-w-lg space-y-6 p-6">
      <button onClick={toggleLang}>English / العربية</button>
      <h1 className="text-xl font-bold">Levelia Focus · {c.deletion}</h1>
      <p>{c.details}</p>
      <button
        className="rounded-xl bg-accent-primary p-3 font-bold text-background"
        onClick={() => (user ? set(true) : openAuthModal("signin"))}
      >
        {user ? c.settings : t.auth.signIn}
      </button>
      <AuthModal />
      {open && user && <AccountSettings exit={() => set(false)} />}
    </main>
  );
}
