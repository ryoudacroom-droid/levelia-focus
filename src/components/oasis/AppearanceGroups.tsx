import type { ReactNode } from "react";
import type { AvatarCatalogItem } from "@/lib/avatars";
import { useLanguage } from "@/store/useLanguageStore";
import { roster } from "./visual-state.mjs";

// Always split the host's filtered list. Entitlement and pricing stay in the caller.
export function AppearanceGroups({items, children}: {
  items: readonly AvatarCatalogItem[];
  children: (item: AvatarCatalogItem) => ReactNode;
}) {
  const {isAr} = useLanguage();
  const {basic, skins} = roster(items, item => item.id);
  return <>
    {basic.length > 0 && <h3 className="col-span-full text-sm font-bold">{isAr ? "الشخصيات الأساسية" : "Base characters"}</h3>}
    {basic.map(children)}
    {skins.length > 0 && <h3 className="col-span-full text-sm font-bold">{isAr ? "المظاهر" : "Skins"}</h3>}
    {skins.map(children)}
  </>;
}