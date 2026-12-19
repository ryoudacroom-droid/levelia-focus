import type {
  McqPackJson,
  McqQuestion,
  StudyBlock,
  StudyBlockKind,
  StudyBlockTone,
  StudyFileRecord,
  StudyMaterialJson,
  StudyPage,
  TodayStudyProgress,
} from "@/types/study";

const VALID_BLOCK_KINDS = new Set<StudyBlockKind>([
  "paragraph",
  "bullets",
  "callout",
  "table",
  "mnemonic",
]);

const VALID_BLOCK_TONES = new Set<StudyBlockTone>([
  "info",
  "warning",
  "high-yield",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1] !== undefined) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

export function parseAndValidateStudyJson(
  rawText: string
):
  | { ok: true; data: McqPackJson | StudyMaterialJson }
  | { ok: false; errors: string[] } {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    return { ok: false, errors: ["JSON input is empty."] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid JSON syntax.";
    return { ok: false, errors: [`Invalid JSON syntax: ${message}`] };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      errors: ["Top-level JSON value must be an object ({ ... })."],
    };
  }

  const errors: string[] = [];
  const type = parsed.type;
  if (type !== "mcq" && type !== "study") {
    errors.push('Field "type" must be either "mcq" or "study".');
    return { ok: false, errors };
  }

  if (!isNonEmptyString(parsed.title)) {
    errors.push('Field "title" is required and must be a non-empty string.');
  }

  if (parsed.subtitle !== undefined && typeof parsed.subtitle !== "string") {
    errors.push('Field "subtitle" must be a string if provided.');
  }

  if (type === "mcq") {
    if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      errors.push(
        'Field "questions" must be a non-empty array for MCQ packs.'
      );
      return { ok: false, errors };
    }

    const seenIds = new Set<string>();
    const validatedQuestions: McqQuestion[] = [];

    parsed.questions.forEach((rawQ, idx) => {
      const prefix = `Question #${idx + 1}`;
      if (!isRecord(rawQ)) {
        errors.push(`${prefix} must be an object.`);
        return;
      }

      if (!isNonEmptyString(rawQ.id)) {
        errors.push(`${prefix}: "id" must be a non-empty string.`);
      } else if (seenIds.has(rawQ.id.trim())) {
        errors.push(`${prefix}: duplicate id "${rawQ.id.trim()}".`);
      } else {
        seenIds.add(rawQ.id.trim());
      }

      if (!isNonEmptyString(rawQ.stem)) {
        errors.push(`${prefix}: "stem" must be a non-empty string.`);
      }

      let validOptions: string[] = [];
      if (
        !Array.isArray(rawQ.options) ||
        rawQ.options.length < 2 ||
        !rawQ.options.every((opt) => isNonEmptyString(opt))
      ) {
        errors.push(
          `${prefix}: "options" must be an array of at least 2 non-empty strings.`
        );
      } else {
        validOptions = rawQ.options.map((o) => o.trim());
      }

      if (
        typeof rawQ.correctIndex !== "number" ||
        !Number.isInteger(rawQ.correctIndex) ||
        rawQ.correctIndex < 0 ||
        (validOptions.length > 0 && rawQ.correctIndex >= validOptions.length)
      ) {
        errors.push(
          `${prefix}: "correctIndex" must be a 0-based integer within options bounds.`
        );
      }

      if (!isNonEmptyString(rawQ.explanation)) {
        errors.push(`${prefix}: "explanation" must be a non-empty string.`);
      }

      if (rawQ.highYield !== undefined && typeof rawQ.highYield !== "string") {
        errors.push(`${prefix}: "highYield" must be a string if provided.`);
      }

      if (
        isNonEmptyString(rawQ.id) &&
        isNonEmptyString(rawQ.stem) &&
        validOptions.length >= 2 &&
        typeof rawQ.correctIndex === "number" &&
        Number.isInteger(rawQ.correctIndex) &&
        rawQ.correctIndex >= 0 &&
        rawQ.correctIndex < validOptions.length &&
        isNonEmptyString(rawQ.explanation)
      ) {
        validatedQuestions.push({
          id: rawQ.id.trim(),
          stem: rawQ.stem.trim(),
          options: validOptions,
          correctIndex: rawQ.correctIndex,
          explanation: rawQ.explanation.trim(),
          ...(isNonEmptyString(rawQ.highYield)
            ? { highYield: rawQ.highYield.trim() }
            : {}),
        });
      }
    });

    if (errors.length > 0) {
      return { ok: false, errors: errors.slice(0, 12) };
    }

    return {
      ok: true,
      data: {
        type: "mcq",
        title: (parsed.title as string).trim(),
        ...(isNonEmptyString(parsed.subtitle)
          ? { subtitle: parsed.subtitle.trim() }
          : {}),
        questions: validatedQuestions,
      },
    };
  }

  // type === "study"
  if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
    errors.push(
      'Field "pages" must be a non-empty array for Study Material packs.'
    );
    return { ok: false, errors };
  }

  const seenPageIds = new Set<string>();
  const validatedPages: StudyPage[] = [];

  parsed.pages.forEach((rawP, pIdx) => {
    const pPrefix = `Page #${pIdx + 1}`;
    if (!isRecord(rawP)) {
      errors.push(`${pPrefix} must be an object.`);
      return;
    }

    if (!isNonEmptyString(rawP.id)) {
      errors.push(`${pPrefix}: "id" must be a non-empty string.`);
    } else if (seenPageIds.has(rawP.id.trim())) {
      errors.push(`${pPrefix}: duplicate id "${rawP.id.trim()}".`);
    } else {
      seenPageIds.add(rawP.id.trim());
    }

    if (
      typeof rawP.pageNumber !== "number" ||
      !Number.isInteger(rawP.pageNumber) ||
      rawP.pageNumber < 1
    ) {
      errors.push(`${pPrefix}: "pageNumber" must be a positive integer.`);
    }

    if (!isNonEmptyString(rawP.heading)) {
      errors.push(`${pPrefix}: "heading" must be a non-empty string.`);
    }

    if (rawP.summary !== undefined && typeof rawP.summary !== "string") {
      errors.push(`${pPrefix}: "summary" must be a string if provided.`);
    }

    if (!Array.isArray(rawP.blocks) || rawP.blocks.length === 0) {
      errors.push(`${pPrefix}: "blocks" must be a non-empty array.`);
      return;
    }

    const validatedBlocks: StudyBlock[] = [];
    rawP.blocks.forEach((rawB, bIdx) => {
      const bPrefix = `${pPrefix}, Block #${bIdx + 1}`;
      if (!isRecord(rawB)) {
        errors.push(`${bPrefix} must be an object.`);
        return;
      }

      if (
        typeof rawB.kind !== "string" ||
        !VALID_BLOCK_KINDS.has(rawB.kind as StudyBlockKind)
      ) {
        errors.push(
          `${bPrefix}: "kind" must be one of paragraph, bullets, callout, table, mnemonic.`
        );
        return;
      }

      const kind = rawB.kind as StudyBlockKind;
      if (rawB.title !== undefined && typeof rawB.title !== "string") {
        errors.push(`${bPrefix}: "title" must be a string if provided.`);
      }
      if (
        rawB.tone !== undefined &&
        (typeof rawB.tone !== "string" ||
          !VALID_BLOCK_TONES.has(rawB.tone as StudyBlockTone))
      ) {
        errors.push(
          `${bPrefix}: "tone" must be one of info, warning, high-yield.`
        );
      }

      const block: StudyBlock = {
        kind,
        ...(isNonEmptyString(rawB.title) ? { title: rawB.title.trim() } : {}),
        ...(typeof rawB.tone === "string" &&
        VALID_BLOCK_TONES.has(rawB.tone as StudyBlockTone)
          ? { tone: rawB.tone as StudyBlockTone }
          : {}),
      };

      if (kind === "paragraph" || kind === "callout" || kind === "mnemonic") {
        if (!isNonEmptyString(rawB.content)) {
          errors.push(
            `${bPrefix} (${kind}): "content" must be a non-empty string.`
          );
        } else {
          block.content = rawB.content.trim();
        }
      } else if (kind === "bullets") {
        if (
          !Array.isArray(rawB.items) ||
          rawB.items.length === 0 ||
          !rawB.items.every((it) => isNonEmptyString(it))
        ) {
          errors.push(
            `${bPrefix} (bullets): "items" must be a non-empty array of strings.`
          );
        } else {
          block.items = rawB.items.map((it) => it.trim());
        }
      } else if (kind === "table") {
        if (
          !Array.isArray(rawB.headers) ||
          rawB.headers.length === 0 ||
          !rawB.headers.every((h) => typeof h === "string")
        ) {
          errors.push(
            `${bPrefix} (table): "headers" must be a non-empty array of strings.`
          );
        } else {
          block.headers = rawB.headers;
        }
        if (
          !Array.isArray(rawB.rows) ||
          !rawB.rows.every(
            (row) =>
              Array.isArray(row) && row.every((cell) => typeof cell === "string")
          )
        ) {
          errors.push(
            `${bPrefix} (table): "rows" must be an array of string arrays.`
          );
        } else {
          block.rows = rawB.rows;
        }
      }

      validatedBlocks.push(block);
    });

    if (
      isNonEmptyString(rawP.id) &&
      typeof rawP.pageNumber === "number" &&
      Number.isInteger(rawP.pageNumber) &&
      rawP.pageNumber >= 1 &&
      isNonEmptyString(rawP.heading)
    ) {
      validatedPages.push({
        id: rawP.id.trim(),
        pageNumber: rawP.pageNumber,
        heading: rawP.heading.trim(),
        ...(isNonEmptyString(rawP.summary)
          ? { summary: rawP.summary.trim() }
          : {}),
        blocks: validatedBlocks,
      });
    }
  });

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, 12) };
  }

  return {
    ok: true,
    data: {
      type: "study",
      title: (parsed.title as string).trim(),
      ...(isNonEmptyString(parsed.subtitle)
        ? { subtitle: parsed.subtitle.trim() }
        : {}),
      pages: validatedPages,
    },
  };
}

export function mapCompletionToStars(
  completed: number,
  total: number
): { percent: number; stars: 0 | 1 | 2 | 3 | 4 | 5 } {
  if (total <= 0 || completed <= 0) {
    return { percent: 0, stars: 0 };
  }
  if (completed >= total) {
    return { percent: 100, stars: 5 };
  }
  const ratio = (completed / total) * 100;
  const percent = Math.max(1, Math.min(99, Math.floor(ratio)));

  let stars: 0 | 1 | 2 | 3 | 4 | 5 = 1;
  if (percent >= 75) stars = 4;
  else if (percent >= 50) stars = 3;
  else if (percent >= 25) stars = 2;
  else stars = 1;

  return { percent, stars };
}

export function calculateTodayStudyProgress(
  files: StudyFileRecord[],
  todayKey: string
): TodayStudyProgress {
  let totalQuestions = 0;
  let completedQuestions = 0;
  let totalPages = 0;
  let completedPages = 0;
  let todayFileCount = 0;

  if (!todayKey) {
    return {
      completedItems: 0,
      totalItems: 0,
      completedQuestions: 0,
      totalQuestions: 0,
      completedPages: 0,
      totalPages: 0,
      percent: 0,
      computedStars: 0,
      todayFileCount: 0,
    };
  }

  for (const file of files) {
    if (file.targetDate !== todayKey) continue;
    todayFileCount += 1;

    if (file.type === "mcq") {
      const validIds = new Set(file.questions.map((q) => q.id));
      totalQuestions += file.questions.length;
      for (const qId of Object.keys(file.attempts)) {
        if (validIds.has(qId)) completedQuestions += 1;
      }
    } else {
      const validIds = new Set(file.pages.map((p) => p.id));
      totalPages += file.pages.length;
      for (const pId of file.completedPageIds) {
        if (validIds.has(pId)) completedPages += 1;
      }
    }
  }

  const totalItems = totalQuestions + totalPages;
  const completedItems = completedQuestions + completedPages;
  const { percent, stars } = mapCompletionToStars(completedItems, totalItems);

  return {
    completedItems,
    totalItems,
    completedQuestions,
    totalQuestions,
    completedPages,
    totalPages,
    percent,
    computedStars: stars,
    todayFileCount,
  };
}
