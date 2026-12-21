import type { Rarity } from "@/types/game";

export interface FlexCardHeatmapDay {
  dateKey: string;
  shortLabel: string;
  exp: number;
  isToday: boolean;
  capped: boolean;
}

export interface FlexCardExportData {
  lang: "en" | "ar";
  dateStr: string;
  username: string;
  level: number;
  boost: number;
  boostLabel: string;
  titleName: string | null;
  titleRarity: Rarity | null;
  frameRarity: Rarity | null;
  frameExclusive: boolean;
  nameColorHex: string;
  allTimeStatsTag: string;
  allTimeExpLabel: string;
  allTimeExpValue: string;
  focusedTimeLabel: string;
  focusedTimeValue: string;
  sessionsSub: string;
  activeDaysLabel: string;
  activeDaysValue: string;
  bestPomoSub: string;
  totalStarsLabel: string;
  totalStarsValue: string;
  bestStarsSub: string;
  streakHighlightLabel: string;
  currentStreakDays: number;
  heatmapHeading: string;
  dailyCapLabel: string;
  heatmapDays: FlexCardHeatmapDay[];
}

const RARITY_ACCENT: Record<Rarity, string> = {
  common: "#9CA3AF",
  rare: "#38BDF8",
  epic: "#C084FC",
  legendary: "#E5A93C",
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Pure client-side Canvas 2D exporter generating an exact 1080×1920 PNG
 * (9:16 portrait story format). Zero external dependencies, zero WebGL contexts,
 * zero server uploads, zero private identifiers.
 */
export async function exportHistoryFlexCardPng(
  data: FlexCardExportData
): Promise<{ ok: true; filename: string } | { ok: false; error: string }> {
  if (typeof document === "undefined") {
    return { ok: false, error: "Export unavailable outside browser." };
  }

  try {
    if ("fonts" in document) {
      await document.fonts.ready;
    }

    const W = 1080;
    const H = 1920;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { ok: false, error: "Canvas 2D context unavailable." };
    }

    const isAr = data.lang === "ar";
    const sansFont = isAr
      ? '"Cairo", "Inter", system-ui, sans-serif'
      : '"Inter", system-ui, sans-serif';
    const monoFont = '"JetBrains Mono", ui-monospace, monospace';
    ctx.direction = isAr ? "rtl" : "ltr";

    // Outer Matte Carbon 9:16 story background
    ctx.fillStyle = "#0E0F12";
    ctx.fillRect(0, 0, W, H);

    // Subtle matte frame card centered with generous story safe margins
    const cardX = 76;
    const cardY = 148;
    const cardW = W - cardX * 2;
    const cardH = H - cardY * 2;

    drawRoundRect(ctx, cardX, cardY, cardW, cardH, 44);
    ctx.fillStyle = "#16181D";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#262A33";
    ctx.stroke();

    // Subtle top warm amber hairline accent inside card
    ctx.fillStyle = "#E5A93C";
    drawRoundRect(ctx, cardX + 64, cardY, cardW - 128, 6, 3);
    ctx.fill();

    // ----------------------------------------------------------
    // A. Brand Strip
    // ----------------------------------------------------------
    const logo = await loadImage("/levelia-focus.svg");
    const stripY = cardY + 72;

    ctx.direction = "ltr";
    if (logo) {
      const logoH = 58;
      const aspect = logo.naturalWidth > 0 ? logo.naturalWidth / logo.naturalHeight : 1;
      const logoW = Math.round(logoH * aspect);
      ctx.drawImage(logo, cardX + 58, stripY, logoW, logoH);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `800 32px ${sansFont}`;
      ctx.fillStyle = "#F4F5F7";
      ctx.fillText("Levelia", cardX + 58 + logoW + 18, stripY + 2);
      ctx.font = `700 18px ${sansFont}`;
      ctx.fillStyle = "#E5A93C";
      ctx.fillText("FOCUS", cardX + 58 + logoW + 19, stripY + 38);
    } else {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `800 32px ${sansFont}`;
      ctx.fillStyle = "#F4F5F7";
      ctx.fillText("Levelia FOCUS", cardX + 58, stripY + 12);
    }

    // Export date & all-time tag pill (right)
    const tagText = `${data.allTimeStatsTag}  ·  \u2066${data.dateStr}\u2069`;
    ctx.direction = isAr ? "rtl" : "ltr";
    ctx.font = `600 20px ${sansFont}`;
    const tagW = Math.min(390, ctx.measureText(tagText).width + 44);
    const tagH = 44;
    const tagX = cardX + cardW - 58 - tagW;
    const tagY = stripY + 7;
    drawRoundRect(ctx, tagX, tagY, tagW, tagH, 22);
    ctx.fillStyle = "#0E0F12";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#262A33";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#9CA3AF";
    ctx.fillText(fitText(ctx, tagText, tagW - 28), tagX + tagW / 2, tagY + tagH / 2 + 1);

    // Subtle divider
    ctx.fillStyle = "#262A33";
    ctx.fillRect(cardX + 58, stripY + 96, cardW - 116, 2);

    // ----------------------------------------------------------
    // B. Player Identity
    // ----------------------------------------------------------
    const centerX = W / 2;
    const avatarY = stripY + 216;
    const avatarR = 78;
    const frameColor = data.frameExclusive
      ? "#E5A93C"
      : data.frameRarity
      ? RARITY_ACCENT[data.frameRarity]
      : "#E5A93C";

    // Frame outer ring
    ctx.beginPath();
    ctx.arc(centerX, avatarY, avatarR + 8, 0, Math.PI * 2);
    ctx.fillStyle = "#0E0F12";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = frameColor;
    ctx.stroke();

    // Inner subtle silhouette initial
    ctx.beginPath();
    ctx.arc(centerX, avatarY, avatarR - 6, 0, Math.PI * 2);
    ctx.fillStyle = "#1D2028";
    ctx.fill();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 58px ${sansFont}`;
    ctx.fillStyle = "#F4F5F7";
    const initial = (data.username.trim().charAt(0) || "L").toUpperCase();
    ctx.fillText(initial, centerX, avatarY + 3);

    // Username
    const nameY = avatarY + avatarR + 48;
    ctx.font = `800 56px ${sansFont}`;
    ctx.fillStyle = data.nameColorHex || "#F4F5F7";
    ctx.fillText(fitText(ctx, data.username, cardW - 140), centerX, nameY);

    // Equipped Title Pill
    let cursorY = nameY + 56;
    if (data.titleName) {
      const titleAccent = data.titleRarity
        ? RARITY_ACCENT[data.titleRarity]
        : "#E5A93C";
      ctx.font = `700 24px ${sansFont}`;
      const tw = Math.min(cardW - 160, ctx.measureText(data.titleName).width + 52);
      const th = 48;
      drawRoundRect(ctx, centerX - tw / 2, cursorY, tw, th, 24);
      ctx.fillStyle = "#0E0F12";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = titleAccent;
      ctx.stroke();
      ctx.fillStyle = titleAccent;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fitText(ctx, data.titleName, tw - 32), centerX, cursorY + th / 2 + 1);
      cursorY += th + 24;
    } else {
      cursorY += 12;
    }

    // Level + Boost + Optional Streak Pill Row
    const pills: Array<{ text: string; color: string; bg: string; border: string }> = [
      {
        text: `Lv. ${data.level}`,
        color: "#F4F5F7",
        bg: "#0E0F12",
        border: "#262A33",
      },
    ];
    if (data.boost > 0) {
      pills.push({
        text: data.boostLabel,
        color: "#E5A93C",
        bg: "#261F10",
        border: "#E5A93C",
      });
    }
    if (data.currentStreakDays > 0) {
      pills.push({
        text: `${data.streakHighlightLabel}: ${data.currentStreakDays}d`,
        color: "#4ADE80",
        bg: "#122119",
        border: "#4ADE80",
      });
    }

    ctx.direction = isAr ? "rtl" : "ltr";
    ctx.font = `700 22px ${isAr ? sansFont : monoFont}`;
    const pillWidths = pills.map((p) => ctx.measureText(p.text).width + 40);
    const pillGap = 14;
    const totalPillsW =
      pillWidths.reduce((a, b) => a + b, 0) + pillGap * (pills.length - 1);
    let px = centerX - totalPillsW / 2;
    const pillH = 44;

    pills.forEach((p, idx) => {
      const pw = pillWidths[idx];
      drawRoundRect(ctx, px, cursorY, pw, pillH, 22);
      ctx.fillStyle = p.bg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.border;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, px + pw / 2, cursorY + pillH / 2 + 1);
      px += pw + pillGap;
    });

    // ----------------------------------------------------------
    // C. Core Achievement Stats (2×2 Grid)
    // ----------------------------------------------------------
    const statsTop = cursorY + 86;
    const gridPad = 58;
    const gap = 24;
    const boxW = (cardW - gridPad * 2 - gap) / 2;
    const boxH = 220;

    const stats = [
      {
        label: data.allTimeExpLabel,
        value: data.allTimeExpValue,
        sub:
          data.boost > 0
            ? `${data.boostLabel} · Lv. ${data.level}`
            : `Lv. ${data.level}`,
        valueColor: "#E5A93C",
      },
      {
        label: data.focusedTimeLabel,
        value: data.focusedTimeValue,
        sub: data.sessionsSub,
        valueColor: "#F4F5F7",
      },
      {
        label: data.activeDaysLabel,
        value: data.activeDaysValue,
        sub: data.bestPomoSub,
        valueColor: "#4ADE80",
      },
      {
        label: data.totalStarsLabel,
        value: data.totalStarsValue,
        sub: data.bestStarsSub,
        valueColor: "#E5A93C",
      },
    ];

    stats.forEach((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = cardX + gridPad + col * (boxW + gap);
      const by = statsTop + row * (boxH + gap);

      drawRoundRect(ctx, bx, by, boxW, boxH, 28);
      ctx.fillStyle = "#0E0F12";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#262A33";
      ctx.stroke();

      ctx.direction = isAr ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.font = `700 21px ${sansFont}`;
      ctx.fillStyle = "#9CA3AF";
      ctx.fillText(fitText(ctx, s.label, boxW - 36), bx + boxW / 2, by + 56);

      ctx.direction = "ltr";
      ctx.font = `800 58px ${monoFont}`;
      ctx.fillStyle = s.valueColor;
      ctx.fillText(fitText(ctx, s.value, boxW - 32), bx + boxW / 2, by + 118);

      ctx.direction = isAr ? "rtl" : "ltr";
      ctx.font = `600 20px ${sansFont}`;
      ctx.fillStyle = "#6B7280";
      ctx.fillText(fitText(ctx, s.sub, boxW - 36), bx + boxW / 2, by + 174);
    });

    // ----------------------------------------------------------
    // D. Last 14 Days Activity Heatmap (2 × 7)
    // ----------------------------------------------------------
    const heatY = statsTop + boxH * 2 + gap + 50;
    const heatW = cardW - gridPad * 2;
    const heatH = 290;
    const heatX = cardX + gridPad;

    drawRoundRect(ctx, heatX, heatY, heatW, heatH, 28);
    ctx.fillStyle = "#0E0F12";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#262A33";
    ctx.stroke();

    ctx.direction = isAr ? "rtl" : "ltr";
    ctx.textBaseline = "middle";
    ctx.font = `700 22px ${sansFont}`;
    ctx.fillStyle = "#F4F5F7";
    ctx.textAlign = isAr ? "right" : "left";
    ctx.fillText(
      data.heatmapHeading,
      isAr ? heatX + heatW - 34 : heatX + 34,
      heatY + 46
    );

    ctx.font = `600 18px ${isAr ? sansFont : monoFont}`;
    ctx.fillStyle = "#6B7280";
    ctx.textAlign = isAr ? "left" : "right";
    ctx.fillText(
      data.dailyCapLabel,
      isAr ? heatX + 34 : heatX + heatW - 34,
      heatY + 46
    );

    const cols = 7;
    const cellGap = 14;
    const innerW = heatW - 68;
    const cellW = (innerW - cellGap * (cols - 1)) / cols;
    const cellH = 82;
    const cellsStartX = heatX + 34;
    const cellsStartY = heatY + 86;

    data.heatmapDays.slice(0, 14).forEach((day, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = cellsStartX + col * (cellW + cellGap);
      const cy = cellsStartY + row * (cellH + cellGap);

      let bg = "#1D2028";
      let border = "#262A33";
      let expColor = "#6B7280";
      if (day.capped) {
        bg = "#4A3410";
        border = "#E5A93C";
        expColor = "#E5A93C";
      } else if (day.exp >= 50) {
        bg = "#2B2214";
        border = "#A87E30";
        expColor = "#E5A93C";
      } else if (day.exp > 0) {
        bg = "#16241B";
        border = "#4ADE80";
        expColor = "#4ADE80";
      }

      drawRoundRect(ctx, cx, cy, cellW, cellH, 14);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = day.isToday ? 3 : 1.5;
      ctx.strokeStyle = day.isToday ? "#E5A93C" : border;
      ctx.stroke();

      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 22px ${monoFont}`;
      ctx.fillStyle = expColor;
      ctx.fillText(String(day.exp), cx + cellW / 2, cy + 32);

      ctx.font = `600 14px ${monoFont}`;
      ctx.fillStyle = "#9CA3AF";
      ctx.fillText(day.shortLabel, cx + cellW / 2, cy + 60);
    });

    // Subtle footer signature
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 20px ${monoFont}`;
    ctx.fillStyle = "#6B7280";
    ctx.fillText("levelia focus", centerX, cardY + cardH - 58);

    // Export as PNG Blob
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (!blob) {
      return { ok: false, error: "Failed to encode PNG blob." };
    }

    const filename = `Levelia-Focus-${data.dateStr}.png`;
    const url = URL.createObjectURL(blob);

    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }

    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true, filename };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Export failed.",
    };
  }
}
