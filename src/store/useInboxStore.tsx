"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchUserInbox,
  rpcClaimAllInboxMessages,
  rpcClaimInboxMessage,
  rpcRedeemPromoCode,
  rpcSyncFirstTrialInboxGift,
  saveCloudSnapshot,
} from "@/lib/storage";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { useStudyHub } from "@/store/useStudyHubStore";
import type { InboxMessage, PromoRedeemErrorCode } from "@/types/game";

interface InboxContextValue {
  messages: InboxMessage[];
  unclaimedCount: number;
  loading: boolean;
  claimingId: string | null;
  claimingAll: boolean;
  isInboxOpen: boolean;
  openInbox: () => void;
  closeInbox: () => void;
  refreshInbox: () => Promise<void>;
  redeemCode: (code: string) => Promise<{
    ok: boolean;
    errorCode?: PromoRedeemErrorCode;
    error?: string;
    message?: InboxMessage;
  }>;
  claimOne: (messageId: string) => Promise<boolean>;
  claimAll: () => Promise<boolean>;
}

const InboxContext = createContext<InboxContextValue | null>(null);

export function InboxProvider({ children }: { children: ReactNode }) {
  const {
    user,
    authUsername,
    mode,
    accountBadges,
    lastSyncedAt,
    setAccountBadges,
    markSyncedNow,
  } = useAuth();
  const { state, applyInboxReward, pushToast } = useGameStore();
  const { hubState } = useStudyHub();
  const { t } = useLanguage();

  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);
  const [isInboxOpen, setIsInboxOpen] = useState(false);

  const syncedGiftUserRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  const hubRef = useRef(hubState);
  const badgesRef = useRef(accountBadges);
  const tRef = useRef(t);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);

  useEffect(() => {
    badgesRef.current = accountBadges;
  }, [accountBadges]);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const refreshInbox = useCallback(async () => {
    if (mode !== "authenticated" || !user) {
      setMessages([]);
      return;
    }
    setLoading(true);
    const res = await fetchUserInbox(user.id);
    if (!res.error) {
      setMessages(res.messages);
    }
    setLoading(false);
  }, [mode, user]);

  // Clear inbox on sign-out and sync First Trial Inbox gift once per signed-in user after cloud load
  useEffect(() => {
    if (mode !== "authenticated" || !user) {
      syncedGiftUserRef.current = null;
      queueMicrotask(() => {
        setMessages([]);
      });
      return;
    }

    if (!lastSyncedAt) return;
    if (syncedGiftUserRef.current === user.id) return;
    syncedGiftUserRef.current = user.id;

    let cancelled = false;
    const runInit = async () => {
      setLoading(true);
      const curState = stateRef.current;
      const curBadges = badgesRef.current;
      const isExistingAccount =
        curState.general.allTimeExp > 0 ||
        curState.general.boost > 0 ||
        curState.season.totalExp > 0 ||
        curBadges.isFirstTrial;

      await rpcSyncFirstTrialInboxGift(
        curBadges.isFirstTrial,
        isExistingAccount
      );
      if (cancelled) return;
      const res = await fetchUserInbox(user.id);
      if (!cancelled && !res.error) {
        setMessages(res.messages);
      }
      if (!cancelled) {
        setLoading(false);
      }
    };

    void runInit();
    return () => {
      cancelled = true;
    };
  }, [mode, user, lastSyncedAt]);

  const openInbox = useCallback(() => {
    setIsInboxOpen(true);
    void refreshInbox();
  }, [refreshInbox]);

  const closeInbox = useCallback(() => {
    setIsInboxOpen(false);
  }, []);

  const redeemCode = useCallback(
    async (rawCode: string) => {
      if (mode !== "authenticated" || !user) {
        return { ok: false, errorCode: "UNAUTHENTICATED" as PromoRedeemErrorCode };
      }
      const res = await rpcRedeemPromoCode(rawCode);
      if (res.ok && res.message) {
        setMessages((prev) => [res.message!, ...prev]);
      }
      return res;
    },
    [mode, user]
  );

  const claimOne = useCallback(
    async (messageId: string): Promise<boolean> => {
      if (mode !== "authenticated" || !user || claimingId || claimingAll) {
        return false;
      }
      setClaimingId(messageId);
      const res = await rpcClaimInboxMessage(messageId);
      setClaimingId(null);

      if (!res.ok || !res.rewardPayload) {
        await refreshInbox();
        return false;
      }

      const applied = applyInboxReward(res.rewardPayload);
      if (res.grantedFirstTrial || applied.grantsFirstTrial) {
        setAccountBadges({
          ...badgesRef.current,
          isFirstTrial: true,
        });
      }

      if (res.message) {
        setMessages((prev) =>
          prev
            .map((m) => (m.id === messageId ? res.message! : m))
            .sort((a, b) => Number(a.claimed) - Number(b.claimed))
        );
      }

      // Immediately persist updated game_state to Supabase so quick reloads never lose claimed rewards
      const saved = await saveCloudSnapshot(
        user.id,
        authUsername,
        applied.state,
        hubRef.current,
        badgesRef.current.resetNonce
      );
      if (saved.ok) {
        markSyncedNow();
      }

      const ti = tRef.current.inbox;
      const subSummary =
        applied.subscriptionGranted && applied.subscriptionGranted.tier !== "none"
          ? (() => {
              const grantList = [
                ...(res.rewardPayload.subscriptionGrant
                  ? [res.rewardPayload.subscriptionGrant]
                  : []),
                ...(Array.isArray(res.rewardPayload.subscriptionGrants)
                  ? res.rewardPayload.subscriptionGrants
                  : []),
              ];
              const totalDays = grantList.reduce(
                (acc, g) => acc + Math.max(0, g.days || 0),
                0
              );
              return totalDays > 0
                ? ti.subChip(applied.subscriptionGranted.tier, totalDays)
                : null;
            })()
          : null;
      pushToast({
        title: ti.claimedToastTitle,
        description: ti.claimedToastDesc(
          applied.cratesAdded,
          applied.generalExpGranted,
          Boolean(res.grantedFirstTrial || applied.grantsFirstTrial),
          subSummary
        ),
        tone: "crate",
      });
      return true;
    },
    [
      mode,
      user,
      authUsername,
      claimingId,
      claimingAll,
      applyInboxReward,
      setAccountBadges,
      markSyncedNow,
      refreshInbox,
      pushToast,
    ]
  );

  const claimAll = useCallback(async (): Promise<boolean> => {
    if (mode !== "authenticated" || !user || claimingId || claimingAll) {
      return false;
    }
    setClaimingAll(true);
    const res = await rpcClaimAllInboxMessages();
    setClaimingAll(false);

    if (!res.ok || res.claimedCount === 0) {
      await refreshInbox();
      return false;
    }

    const applied = applyInboxReward(res.rewardPayload);
    if (res.grantedFirstTrial || applied.grantsFirstTrial) {
      setAccountBadges({
        ...badgesRef.current,
        isFirstTrial: true,
      });
    }

    const claimedMap = new Map(res.messages.map((m) => [m.id, m]));
    setMessages((prev) =>
      prev
        .map((m) => claimedMap.get(m.id) ?? m)
        .sort((a, b) => Number(a.claimed) - Number(b.claimed))
    );

    const saved = await saveCloudSnapshot(
      user.id,
      authUsername,
      applied.state,
      hubRef.current,
      badgesRef.current.resetNonce
    );
    if (saved.ok) {
      markSyncedNow();
    }

    const ti = tRef.current.inbox;
    const subSummary =
      applied.subscriptionGranted && applied.subscriptionGranted.tier !== "none"
        ? (() => {
            const grantList = [
              ...(res.rewardPayload.subscriptionGrant
                ? [res.rewardPayload.subscriptionGrant]
                : []),
              ...(Array.isArray(res.rewardPayload.subscriptionGrants)
                ? res.rewardPayload.subscriptionGrants
                : []),
            ];
            const totalDays = grantList.reduce(
              (acc, g) => acc + Math.max(0, g.days || 0),
              0
            );
            return totalDays > 0
              ? ti.subChip(applied.subscriptionGranted.tier, totalDays)
              : null;
          })()
        : null;
    pushToast({
      title: ti.claimedAllToastTitle(res.claimedCount),
      description: ti.claimedToastDesc(
        applied.cratesAdded,
        applied.generalExpGranted,
        Boolean(res.grantedFirstTrial || applied.grantsFirstTrial),
        subSummary
      ),
      tone: "level",
    });
    return true;
  }, [
    mode,
    user,
    authUsername,
    claimingId,
    claimingAll,
    applyInboxReward,
    setAccountBadges,
    markSyncedNow,
    refreshInbox,
    pushToast,
  ]);

  const unclaimedCount = useMemo(
    () => messages.filter((m) => !m.claimed).length,
    [messages]
  );

  const value = useMemo<InboxContextValue>(
    () => ({
      messages,
      unclaimedCount,
      loading,
      claimingId,
      claimingAll,
      isInboxOpen,
      openInbox,
      closeInbox,
      refreshInbox,
      redeemCode,
      claimOne,
      claimAll,
    }),
    [
      messages,
      unclaimedCount,
      loading,
      claimingId,
      claimingAll,
      isInboxOpen,
      openInbox,
      closeInbox,
      refreshInbox,
      redeemCode,
      claimOne,
      claimAll,
    ]
  );

  return (
    <InboxContext.Provider value={value}>{children}</InboxContext.Provider>
  );
}

export function useInbox(): InboxContextValue {
  const ctx = useContext(InboxContext);
  if (!ctx) {
    throw new Error("useInbox must be used inside an InboxProvider");
  }
  return ctx;
}
