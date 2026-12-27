"use client";

import { FocusPointsIcon } from "@/components/FocusPointsIcon";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Eye,
  Loader2,
  RefreshCw,
  X,
  Zap,
} from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  getSignedReceiptUrl,
  rpcOwnerApproveTopUpOrder,
  rpcOwnerListTopUpOrders,
  rpcOwnerRejectTopUpOrder,
} from "@/lib/storage";
import { getTopUpPackage } from "@/lib/topup-catalog";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { OwnerTopUpOrderRecord, TopUpOrderStatus } from "@/types/game";

export function OwnerTopUpOrdersSection({
  onPendingCountChange,
}: {
  onPendingCountChange?: (count: number) => void;
}) {
  const { pushToast } = useGameStore();
  const { isAr, dir, t } = useLanguage();
  const isOnline = useOnlineStatus();

  const [orders, setOrders] = useState<OwnerTopUpOrderRecord[]>([]);
  const [filter, setFilter] = useState<TopUpOrderStatus>("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmApproveOrder, setConfirmApproveOrder] =
    useState<OwnerTopUpOrderRecord | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await rpcOwnerListTopUpOrders();
    if (!res.error) {
      setOrders(res.orders);
      onPendingCountChange?.(
        res.orders.filter((o) => o.status === "pending").length
      );
    }
    setLoading(false);
  }, [onPendingCountChange, isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadOrders();
    });
  }, [loadOrders]);

  const handleViewReceipt = async (path: string) => {
    const url = await getSignedReceiptUrl(path);
    if (!url) {
      pushToast({
        title: isAr ? "تعذّر تحميل الإيصال" : "Could not load receipt",
        tone: "warning",
      });
      return;
    }
    setLightboxUrl(url);
  };

  const handleApprove = async (order: OwnerTopUpOrderRecord) => {
    setBusyId(order.id);
    const res = await rpcOwnerApproveTopUpOrder(order.id);
    setBusyId(null);
    setConfirmApproveOrder(null);
    if (!res.ok) {
      pushToast({
        title: isAr ? "فشل الاعتماد" : "Approval Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: isAr
        ? `تمت الموافقة على طلب ${order.username ?? "اللاعب"}`
        : `Approved order for ${order.username ?? "player"}`,
      description: isAr
        ? "تم إرسال المكافأة إلى صندوق الوارد."
        : "Delivered straight to their Rewards Inbox.",
      tone: "level",
    });
    await loadOrders();
  };

  const handleReject = async (order: OwnerTopUpOrderRecord) => {
    setBusyId(order.id);
    const res = await rpcOwnerRejectTopUpOrder(order.id, rejectReason);
    setBusyId(null);
    setRejectId(null);
    setRejectReason("");
    if (!res.order) {
      pushToast({
        title: isAr ? "فشل الرفض" : "Reject Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: isAr
        ? `تم رفض طلب ${order.username ?? "اللاعب"}`
        : `Rejected order for ${order.username ?? "player"}`,
      tone: "warning",
    });
    await loadOrders();
  };

  const filtered = orders.filter((o) => o.status === filter);
  const pendingCount = orders.filter((o) => o.status === "pending").length;

  const filterLabels: Record<TopUpOrderStatus, string> = {
    pending: isAr ? "معلّق" : "Pending",
    approved: isAr ? "مقبول" : "Approved",
    rejected: isAr ? "مرفوض" : "Rejected",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          className="grid grid-cols-3 gap-1 rounded-xl border border-border-subtle bg-surface p-1"
        >
          {(["pending", "approved", "rejected"] as TopUpOrderStatus[]).map(
            (st) => (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={filter === st}
                onClick={() => setFilter(st)}
                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                  filter === st
                    ? "bg-accent-primary text-background"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <span>{filterLabels[st]}</span>
                {st === "pending" && pendingCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-px font-mono text-xs font-extrabold ${
                      filter === st
                        ? "bg-background text-accent-primary"
                        : "bg-accent-primary text-background"
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadOrders()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-bold text-text-secondary hover:border-accent-primary/50 hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{t.common.refresh}</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        {loading && orders.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
            {t.common.loading}
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-xs text-text-muted">
            {isAr
              ? `لا توجد طلبات ${filterLabels[filter]}.`
              : `No ${filter} orders.`}
          </p>
        ) : (
          <div className="divide-y divide-border-subtle">
            {filtered.map((o) => {
              const pkg = getTopUpPackage(o.package_id);
              const isLegacyAvatar = o.package_id.startsWith("avatar_");
              const isPointsPack = o.package_id.startsWith("points_pack_");
              const busy = busyId === o.id;

              return (
                <div
                  key={o.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-foreground">
                        {o.username ?? (isAr ? "غير معروف" : "Unknown")}
                      </span>
                      {isLegacyAvatar && (
                        <span className="rounded-full border border-border-subtle bg-background px-2 py-0.5 text-xs font-bold text-text-secondary">
                          {isAr ? "طلب شخصية سابق" : "Legacy Avatar"}
                        </span>
                      )}
                      {isPointsPack && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-accent-primary">
                          <FocusPointsIcon className="h-2.5 w-2.5" />
                          {(o.points_amount ?? 0).toLocaleString()}{" "}
                          {isAr ? "نقطة" : "pts"}
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-bold text-accent-primary">
                      {pkg ? (isAr ? pkg.nameAr : pkg.nameEn) : o.package_id} ·{" "}
                      <span dir="ltr" className="font-mono">
                        {o.amount} {o.currency}
                      </span>
                    </p>

                    {Boolean(o.is_upgrade) && (o.credited_amount ?? 0) > 0 && (
                      <p className="text-xs font-semibold text-text-secondary">
                        <span className="me-1 rounded bg-accent-primary/15 px-1.5 py-0.5 text-xs font-bold text-accent-primary">
                          {isAr ? "ترقية" : "Upgrade"}
                        </span>
                        <span dir="ltr" className="font-mono">
                          {isAr ? "الأصلي" : "Original"}:{" "}
                          {o.original_price ?? o.amount} ·{" "}
                          {isAr ? "المخصوم" : "Credited"}:{" "}
                          {o.credited_amount ?? 0} ·{" "}
                          {isAr ? "الصافي" : "Net"}:{" "}
                          {o.net_amount_charged ?? o.amount} {o.currency}
                        </span>
                      </p>
                    )}

                    <p
                      dir="ltr"
                      className="text-start font-mono text-xs text-text-secondary"
                    >
                      Ref: {o.instapay_ref} ·{" "}
                      {new Date(o.created_at).toLocaleString()}
                    </p>

                    {o.package_id.startsWith("sub_") &&
                      o.status === "pending" &&
                      (o.preview_comp_general_exp > 0 ||
                        o.preview_comp_season_track_exp > 0) && (
                        <p className="inline-flex items-center gap-1 rounded-lg border border-accent-positive/35 bg-accent-positive/10 px-2 py-0.5 font-mono text-xs text-accent-positive">
                          <Zap className="h-3 w-3" />
                          +{o.preview_comp_general_exp} Gen / +
                          {o.preview_comp_season_track_exp} Track EXP
                        </p>
                      )}

                    {o.rejection_reason && (
                      <p className="text-xs text-danger">
                        {isAr ? "السبب:" : "Reason:"} {o.rejection_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleViewReceipt(o.receipt_path)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-background px-3 text-xs font-bold text-foreground hover:border-accent-primary/60"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {isAr ? "الإيصال" : "Receipt"}
                    </button>

                    {o.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busy || !isOnline}
                          onClick={() => setConfirmApproveOrder(o)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent-positive px-3 text-xs font-extrabold text-background hover:opacity-90 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          {isAr ? "موافقة" : "Approve"}
                        </button>

                        {rejectId === o.id ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder={isAr ? "سبب الرفض..." : "Reason..."}
                              className="h-8 w-36 rounded-lg border border-danger/50 bg-background px-2.5 text-xs text-foreground placeholder:text-text-muted outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy || !isOnline}
                              onClick={() => void handleReject(o)}
                              className="h-8 rounded-lg bg-danger px-2.5 text-xs font-bold text-white disabled:opacity-50"
                            >
                              {isAr ? "تأكيد الرفض" : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectId(null);
                                setRejectReason("");
                              }}
                              className="h-8 rounded-lg border border-border-subtle bg-background px-2 text-xs text-text-secondary"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => setRejectId(o.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-danger/45 bg-danger/10 px-3 text-xs font-bold text-danger hover:bg-danger/20 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                            {isAr ? "رفض" : "Reject"}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Approve Confirmation Modal */}
      {confirmApproveOrder &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="safe-modal-pad fixed inset-0 z-[105] flex items-center justify-center bg-background/90 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setConfirmApproveOrder(null)}
          >
            <div
              className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-extrabold text-foreground">
                {isAr ? "تأكيد الموافقة على الطلب" : "Confirm Order Approval"}
              </h3>
              <div className="space-y-1 rounded-xl border border-border-subtle bg-background p-3 text-xs">
                <p className="font-bold text-foreground">
                  {confirmApproveOrder.username ?? "Player"}
                </p>
                <p className="text-accent-primary">
                  {getTopUpPackage(confirmApproveOrder.package_id)?.[
                    isAr ? "nameAr" : "nameEn"
                  ] ?? confirmApproveOrder.package_id}
                </p>
                <p dir="ltr" className="text-start font-mono text-text-secondary">
                  {confirmApproveOrder.amount} {confirmApproveOrder.currency} ·{" "}
                  {confirmApproveOrder.instapay_ref}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmApproveOrder(null)}
                  className="h-10 rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={busyId === confirmApproveOrder.id || !isOnline}
                  onClick={() => void handleApprove(confirmApproveOrder)}
                  className="h-10 rounded-xl bg-accent-positive text-xs font-extrabold text-background disabled:opacity-50"
                >
                  {t.common.confirm}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Receipt Lightbox Modal (ZERO ) */}
      {lightboxUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex h-[100dvh] w-screen items-center justify-center bg-background/95 p-4"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setLightboxUrl(null)}
          >
            <div
              className="relative max-h-[90dvh] max-w-3xl overflow-hidden rounded-2xl border border-border-subtle bg-surface p-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                aria-label={t.common.close}
                className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-background text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxUrl}
                alt="Top-up transfer receipt"
                className="max-h-[82dvh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
