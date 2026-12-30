"use client";
import Image from "next/image";
import { avatarPoster } from "@/lib/avatars";
import { useState } from "react";
import { getAvatarById } from "@/lib/avatars";
import { useLanguage } from "@/store/useLanguageStore";
export function Portrait({ id }: { id?: string | null }) {
  const item = getAvatarById(id),
    { isAr } = useLanguage();
  const [failed, setFailed] = useState("");
  const name = isAr ? item.nameAr : item.nameEn;
  return failed === item.id ? (
    <span
      role="img"
      aria-label={name}
      className="grid h-full place-items-center text-accent-primary"
    >
      Levelia
    </span>
  ) : (
    <Image unoptimized width={320} height={320}
      className="h-full w-full object-contain"
      alt={name}
      src={avatarPoster(item.id)}
      onError={() => setFailed(item.id)}
    />
  );
}
