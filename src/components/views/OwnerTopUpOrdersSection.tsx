"use client";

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

  const [orders, setOrders] = useState<OwnerTopUpOrderRecord[]>([]);
  const [filter, setFilter] = useState<TopUpOrderStatus>("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    const res = await rpcOwnerListTopUpOrders();
    if (!res.error) {
      setOrders(res.orders);
      onPendingCountChange?.(res.orders.filter((o) => o.status === "pending").length);
    }
    setLoading(false);
  }, [onPendingCountChange]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadOrders();
    });
  }, [loadOrders]);

  const handleViewReceipt = async (path: string) => {
    const url = await getSignedReceiptUrl(path);
    if (!url) {
      pushToast({
        title: "Could not load receipt",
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
    if (!res.ok) {
      pushToast({
        title: "Approval Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: `Approved order for ${order.username ?? "player"}`,
      description: "Delivered straight to their Rewards Inbox.",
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
        title: "Reject Failed",
        description: res.error,
        tone: "warning",
      });
      return;
    }
    pushToast({
      title: `Rejected order for ${order.username ?? "player"}`,
      tone: "warning",
    });
    await loadOrders();
  };

  const filtered = orders.filter((o) => o.status === filter);
  const pendingCount = orders.filter((o) => o.status === "pending").length;

  return (
    <div className="space-y-4">
      <div className="rpg-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-3.5">
          <div className="flex flex-wrap gap-1.5">
            {(["pending", "approved", "rejected"] as TopUpOrderStatus[]).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                    filter === st
                      ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50"
                      : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  }`}
                >
                  {st}
                  {st === "pending" && pendingCount > 0 && (
                    <span className="rounded-full bg-amber-400 px-1.5 py-px font-mono text-[9px] font-extrabold text-slate-950">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {t.common.refresh}
          </button>
        </div>

        {loading && orders.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
            {t.common.loading}
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-500">
            No {filter} orders.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filtered.map((o) => {
              const pkg = getTopUpPackage(o.package_id);
              const busy = busyId === o.id;
              return (
                <div
                  key={o.id}
                  className="flex flex-col gap-3 p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-100">
                        {o.username ?? "Unknown"}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {o.email}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-amber-200">
                      {pkg ? (isAr ? pkg.nameAr : pkg.nameEn) : o.package_id} ·{" "}
                      <span dir="ltr" className="font-mono">
                        {o.amount} {o.currency}
                      </span>
                    </p>
                    <p dir="ltr" className="text-start font-mono text-[11px] text-slate-400">
                      Ref: {o.instapay_ref} · {new Date(o.created_at).toLocaleString()}
                    </p>
                    {o.package_id.startsWith("sub_") &&
                      o.status === "pending" &&
                      (o.preview_comp_general_exp > 0 ||
                        o.preview_comp_season_track_exp > 0) && (
                        <p className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
                          <Zap className="h-3 w-3" />
                          Pending Compensation: +{o.preview_comp_general_exp} Gen / +
                          {o.preview_comp_season_track_exp} Track EXP
                        </p>
                      )}
                    {o.rejection_reason && (
                      <p className="text-xs text-rose-300">
                        Reason: {o.rejection_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleViewReceipt(o.receipt_path)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/60"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Receipt
                    </button>

                    {o.status === "pending" && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprove(o)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          Approve
                        </button>

                        {rejectId === o.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Reason..."
                              className="w-36 rounded-lg border border-rose-400/50 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReject(o)}
                              className="rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-bold text-white"
                            >
                              Send
                            </button>
                            <button
                              type="button"
                              onClick={() => setRejectId(null)}
                              className="rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-300"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRejectId(o.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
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

      {/* Receipt Lightbox Modal */}
      {lightboxUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            dir={dir}
            onClick={() => setLightboxUrl(null)}
          >
            <div
              className="relative max-h-[90dvh] max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 p-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="absolute end-3 top-3 rounded-lg bg-slate-900/90 p-1.5 text-slate-200"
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
