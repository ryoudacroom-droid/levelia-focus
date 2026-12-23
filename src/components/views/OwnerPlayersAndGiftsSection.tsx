"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Gift,
  Loader2,
  Megaphone,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trophy,
  User,
} from "lucide-react";
import { OwnerDirectGiftSection } from "@/components/views/OwnerDirectGiftSection";
import { formatTop3CountLabel } from "@/lib/items-catalog";
import type { CloudProfileRow } from "@/lib/storage";
import { useLanguage } from "@/store/useLanguageStore";
import type { UserRole } from "@/types/game";

interface OwnerPlayersAndGiftsSectionProps {
  profiles: CloudProfileRow[];
  loading: boolean;
  error: string | null;
  firstTrialOpen: boolean;
  togglingFirstTrial: boolean;
  busyId: string | null;
  currentUserId?: string;
  onToggleFirstTrialGlobal: () => void;
  onUpdateBadges: (
    row: CloudProfileRow,
    nextRole: UserRole,
    nextPromoter: boolean,
    nextTop3: number,
    nextFirstTrial?: boolean
  ) => void;
  onForceReset: (row: CloudProfileRow) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function OwnerPlayersAndGiftsSection({
  profiles,
  loading,
  error,
  firstTrialOpen,
  togglingFirstTrial,
  busyId,
  currentUserId,
  onToggleFirstTrialGlobal,
  onUpdateBadges,
  onForceReset,
  onDirtyChange,
}: OwnerPlayersAndGiftsSectionProps) {
  const { isAr, dir, t } = useLanguage();

  const [search, setSearch] = useState("");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [confirmResetRow, setConfirmResetRow] = useState<CloudProfileRow | null>(
    null
  );

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => p.username.toLowerCase().includes(q));
  }, [profiles, search]);

  const selectedPlayer = useMemo(
    () =>
      selectedPlayerId
        ? profiles.find((p) => p.id === selectedPlayerId) ?? null
        : null,
    [profiles, selectedPlayerId]
  );

  // Focused Player Management Subview
  if (selectedPlayer) {
    const isBusy = busyId === selectedPlayer.id;
    const isAdmin = selectedPlayer.role === "admin";
    const isSelfOwner = Boolean(
      currentUserId && selectedPlayer.id === currentUserId
    );

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setSelectedPlayerId(null);
            onDirtyChange?.(false);
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-bold text-text-secondary hover:border-accent-primary/50 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          <span>{isAr ? "قائمة اللاعبين" : "All Players"}</span>
        </button>

        {/* 1. Player Overview */}
        <section className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-accent-primary">
              <User className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-base font-extrabold text-foreground">
                  {selectedPlayer.username}
                </h2>
                {selectedPlayer.role !== "user" && (
                  <span className="rounded-full border border-accent-primary/45 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold uppercase text-accent-primary">
                    {selectedPlayer.role}
                  </span>
                )}
                {selectedPlayer.is_promoter && (
                  <span className="rounded-full border border-border-subtle bg-background px-2 py-0.5 font-mono text-xs font-bold text-text-secondary">
                    {t.common.promoter}
                  </span>
                )}
              </div>
              <p dir="ltr" className="text-start font-mono text-xs text-text-secondary">
                Lv.{selectedPlayer.general_level} · Boost {selectedPlayer.boost_count} · SZN Lv.{selectedPlayer.season_level}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowTechDetails((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-text-muted hover:text-text-secondary"
          >
            {showTechDetails ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
            <span>{isAr ? "تفاصيل تقنية" : "Technical details"}</span>
          </button>
          {showTechDetails && (
            <p
              dir="ltr"
              className="rounded-lg border border-border-subtle bg-background px-3 py-2 font-mono text-xs text-text-secondary"
            >
              Gen EXP: {selectedPlayer.general_exp}/10 · reset_nonce:{" "}
              {selectedPlayer.reset_nonce}
            </p>
          )}
        </section>

        {/* 2. Roles & Special Access */}
        <section className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
            {isAr ? "الأدوار والصلاحيات" : "Roles & Special Access"}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={isBusy || selectedPlayer.role === "owner"}
              onClick={() =>
                onUpdateBadges(
                  selectedPlayer,
                  isAdmin ? "user" : "admin",
                  selectedPlayer.is_promoter,
                  selectedPlayer.top3_finishes
                )
              }
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-45 ${
                isAdmin
                  ? "border-accent-primary bg-accent-primary/15 text-accent-primary"
                  : "border-border-subtle bg-background text-foreground hover:border-accent-primary/60"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              {isAdmin ? t.ownerPanel.revokeAdmin : t.ownerPanel.grantAdmin}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                onUpdateBadges(
                  selectedPlayer,
                  selectedPlayer.role,
                  !selectedPlayer.is_promoter,
                  selectedPlayer.top3_finishes,
                  selectedPlayer.is_first_trial
                )
              }
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-45 ${
                selectedPlayer.is_promoter
                  ? "border-accent-primary bg-accent-primary/15 text-accent-primary"
                  : "border-border-subtle bg-background text-foreground hover:border-accent-primary/60"
              }`}
            >
              <Megaphone className="h-4 w-4" />
              {selectedPlayer.is_promoter
                ? t.ownerPanel.promoterOn
                : t.ownerPanel.promoterOff}
            </button>
          </div>
        </section>

        {/* 3. Special Rewards (First Trial + Top 3 Stepper) */}
        <section className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-text-secondary">
            {isAr ? "المكافآت الخاصة" : "Special Rewards"}
          </h3>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                onUpdateBadges(
                  selectedPlayer,
                  selectedPlayer.role,
                  selectedPlayer.is_promoter,
                  selectedPlayer.top3_finishes,
                  !selectedPlayer.is_first_trial
                )
              }
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-45 ${
                selectedPlayer.is_first_trial
                  ? "border-accent-positive/45 bg-accent-positive/10 text-accent-positive"
                  : "border-border-subtle bg-background text-foreground"
              }`}
            >
              <Award className="h-4 w-4" />
              {selectedPlayer.is_first_trial
                ? t.ownerPanel.firstTrialOn
                : t.ownerPanel.firstTrialOff}
            </button>

            <div className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-subtle bg-background px-2.5">
              <Trophy className="h-4 w-4 text-accent-primary" />
              <button
                type="button"
                disabled={isBusy || selectedPlayer.top3_finishes <= 0}
                onClick={() =>
                  onUpdateBadges(
                    selectedPlayer,
                    selectedPlayer.role,
                    selectedPlayer.is_promoter,
                    selectedPlayer.top3_finishes - 1
                  )
                }
                aria-label="Decrease Top 3"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface text-foreground disabled:opacity-35"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span
                dir="ltr"
                className="min-w-10 text-center font-mono text-xs font-extrabold text-accent-primary"
              >
                {formatTop3CountLabel(selectedPlayer.top3_finishes)}
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  onUpdateBadges(
                    selectedPlayer,
                    selectedPlayer.role,
                    selectedPlayer.is_promoter,
                    selectedPlayer.top3_finishes + 1
                  )
                }
                aria-label="Increase Top 3"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface text-foreground disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* 4. Send Direct Gift (Dynamic Reward Builder) */}
        <section className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-accent-primary">
            <Gift className="h-3.5 w-3.5" />
            <span>
              {isAr
                ? `إرسال هدية إلى ${selectedPlayer.username}`
                : `Send Gift to ${selectedPlayer.username}`}
            </span>
          </h3>
          <OwnerDirectGiftSection
            profiles={profiles}
            initialRecipientId={selectedPlayer.id}
            onDirtyChange={onDirtyChange}
          />
        </section>

        {/* 5. Separated Advanced Administration (Force Reset) */}
        <section className="rounded-2xl border border-danger/40 bg-surface p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-danger">
            {isAr ? "إدارة متقدمة" : "Advanced Administration"}
          </h3>
          <p className="text-xs text-text-secondary">
            {isSelfOwner
              ? isAr
                ? "إعادة ضبط تقدمك إلى Lv. 1 مع الاحتفاظ بدور المالك."
                : "Resets your progress to Lv. 1 while keeping Owner role."
              : isAr
              ? `إعادة ضبط تقدم ${selectedPlayer.username} بالكامل إلى Lv. 1.`
              : `Resets ${selectedPlayer.username}'s progress to Lv. 1 / 0 EXP.`}
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmResetRow(selectedPlayer)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-danger/50 bg-danger/10 px-4 text-xs font-bold text-danger hover:bg-danger/20 disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.ownerPanel.forceReset}
          </button>
        </section>

        {confirmResetRow &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
              role="dialog"
              aria-modal="true"
              dir={dir}
              onClick={() => setConfirmResetRow(null)}
            >
              <div
                className="w-full max-w-sm space-y-4 rounded-2xl border border-danger/50 bg-surface p-5 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 className="text-base font-extrabold text-danger">
                  {isAr ? "تأكيد إعادة الضبط الكاملة" : "Confirm Force Reset"}
                </h3>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {isAr
                    ? `سيتم إعادة ضبط حساب ${confirmResetRow.username} إلى Lv. 1 و0 EXP. لا يمكن التراجع عن هذا الإجراء.`
                    : `This will reset ${confirmResetRow.username} to Lv. 1 / 0 EXP. This cannot be undone.`}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetRow(null)}
                    className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const target = confirmResetRow;
                      setConfirmResetRow(null);
                      onForceReset(target);
                    }}
                    className="h-10 rounded-xl bg-danger text-xs font-extrabold text-white disabled:opacity-50"
                  >
                    {t.ownerPanel.forceReset}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact First Trial Registration Gift Card */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 shrink-0 text-accent-primary" />
            <h2 className="text-sm font-extrabold text-foreground">
              {isAr ? "هدية التسجيل (First Trial)" : "First Trial Registration Gift"}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-text-secondary">
            {firstTrialOpen
              ? isAr
                ? "مفعّلة للحسابات المسجّلة حديثاً."
                : "Active for newly registered accounts."
              : isAr
              ? "مغلقة للتسجيلات الجديدة (يحتفظ بها الملاك الحاليون)."
              : "Closed for new sign-ups (existing owners keep it)."}
          </p>
        </div>
        <button
          type="button"
          disabled={togglingFirstTrial || loading}
          onClick={onToggleFirstTrialGlobal}
          className={`h-9 shrink-0 rounded-xl border px-3.5 font-mono text-xs font-extrabold transition-colors disabled:opacity-50 ${
            firstTrialOpen
              ? "border-accent-positive/45 bg-accent-positive/10 text-accent-positive"
              : "border-danger/45 bg-danger/10 text-danger"
          }`}
        >
          {togglingFirstTrial
            ? "..."
            : firstTrialOpen
            ? isAr
              ? "مفتوحة"
              : "OPEN"
            : isAr
            ? "مغلقة"
            : "CLOSED"}
        </button>
      </section>

      {/* Searchable Player Roster */}
      <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-subtle p-3.5">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.ownerPanel.searchPlaceholder}
              className="h-9 w-full rounded-xl border border-border-subtle bg-background ps-8 pe-3 text-xs text-foreground placeholder:text-text-muted outline-none focus:border-accent-primary"
            />
          </div>
          <span className="font-mono text-xs text-text-secondary">
            {t.ownerPanel.registeredUsers(filteredProfiles.length)}
          </span>
        </div>

        {error && (
          <div className="m-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {loading && profiles.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
            {t.ownerPanel.loadingPlayers}
          </div>
        ) : filteredProfiles.length === 0 ? (
          <p className="py-10 text-center text-xs text-text-muted">
            {isAr ? "لا يوجد لاعبون مطابقون." : "No matching players."}
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filteredProfiles.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => setSelectedPlayerId(row.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-elevated"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-background text-text-secondary">
                    <User className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-extrabold text-foreground">
                        {row.username}
                      </span>
                      {row.role === "owner" && (
                        <span className="rounded-full border border-accent-primary/50 bg-accent-primary/10 px-1.5 py-px font-mono text-xs font-bold uppercase text-accent-primary">
                          {t.common.owner}
                        </span>
                      )}
                      {row.role === "admin" && (
                        <span className="rounded-full border border-border-subtle bg-background px-1.5 py-px font-mono text-xs font-bold uppercase text-accent-primary">
                          {t.common.admin}
                        </span>
                      )}
                      {row.is_promoter && (
                        <span className="rounded-full border border-border-subtle bg-background px-1.5 py-px font-mono text-xs font-bold text-text-secondary">
                          {t.common.promoter}
                        </span>
                      )}
                    </div>
                    <p
                      dir="ltr"
                      className="text-start font-mono text-xs text-text-muted"
                    >
                      Lv.{row.general_level} · Top 3: {row.top3_finishes}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-text-muted rtl:rotate-180" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
