import type {
  McqPackJson,
  McqQuestion,
  StudyBlock,
  StudyBlockKind,
  StudyBlockTone,
  StudyFileRecord,
  StudyMaterialJson,
  StudyPage,
  StudyVisualReference,
  TodayStudyProgress,
} from "@/types/study";

const VALID_BLOCK_KINDS = new Set<StudyBlockKind>([
  "paragraph",
  "bullets",
  "callout",
  "table",
  "mnemonic",
  "visual_reference",
]);

const VALID_BLOCK_TONES = new Set<StudyBlockTone>([
  "info",
  "warning",
  "high-yield",
]);

export type StudyValidationErrorCode =
  | "empty"
  | "invalid_json"
  | "incomplete_json"
  | "missing_type"
  | "missing_pages"
  | "missing_questions"
  | "invalid_answer_index"
  | "unsupported_structure";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch && fenceMatch[1] !== undefined) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function parseVisualReference(
  raw: unknown,
  prefix: string,
  errors: string[]
): StudyVisualReference | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isRecord(raw)) {
    errors.push(`${prefix}: "visualReference" must be an object.`);
    return undefined;
  }
  if (!isPositiveInt(raw.pdfPage)) {
    errors.push(`${prefix}: "visualReference.pdfPage" must be a positive integer.`);
    return undefined;
  }
  if (!isNonEmptyString(raw.title)) {
    errors.push(`${prefix}: "visualReference.title" must be a non-empty string.`);
    return undefined;
  }
  if (raw.slideLabel !== undefined && typeof raw.slideLabel !== "string") {
    errors.push(`${prefix}: "visualReference.slideLabel" must be a string if provided.`);
  }
  if (raw.note !== undefined && typeof raw.note !== "string") {
    errors.push(`${prefix}: "visualReference.note" must be a string if provided.`);
  }
  return {
    pdfPage: raw.pdfPage,
    title: raw.title.trim(),
    ...(isNonEmptyString(raw.slideLabel) ? { slideLabel: raw.slideLabel.trim() } : {}),
    ...(isNonEmptyString(raw.note) ? { note: raw.note.trim() } : {}),
  };
}

/**
 * Extracts a JSON example embedded inside an AI prompt (used by verification tests).
 */
export function extractPromptJsonExample(promptText: string): string | null {
  const marker = "COMPLETE VALID MINIMAL EXAMPLE:";
  const idx = promptText.indexOf(marker);
  if (idx === -1) return null;
  const after = promptText.slice(idx + marker.length);
  const start = after.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < after.length; i += 1) {
    const ch = after[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return after.slice(start, i + 1);
      }
    }
  }
  return null;
}

export function getFriendlyValidationError(
  code: StudyValidationErrorCode | undefined,
  isAr: boolean
): string {
  switch (code) {
    case "empty":
      return isAr
        ? "محتوى JSON فارغ. الصق النص أو اختر ملفاً."
        : "JSON input is empty. Paste JSON text or choose a file.";
    case "incomplete_json":
      return isAr
        ? "هذا الملف غير مكتمل. يُرجى إعادة توليد ملف JSON كاملاً."
        : "This file is incomplete. Please regenerate the complete JSON.";
    case "invalid_json":
      return isAr
        ? "هذا الملف ليس بتنسيق JSON صحيح."
        : "This file is not valid JSON.";
    case "missing_type":
      return isAr
        ? "لم نتمكن من تحديد نوع المادة (محاضرات أو بنك أسئلة)."
        : "We could not identify the material type.";
    case "missing_pages":
      return isAr
        ? "هذه المادة الدراسية تفتقد إلى الصفحات."
        : "This Study material is missing its pages.";
    case "missing_questions":
      return isAr
        ? "بنك الأسئلة هذا لا يحتوي على أي أسئلة صالحة."
        : "This Question Bank is missing its questions.";
    case "invalid_answer_index":
      return isAr
        ? "بنك الأسئلة هذا يحتوي على رقم إجابة غير صالح."
        : "This Question Bank contains an invalid answer.";
    case "unsupported_structure":
    default:
      return isAr
        ? "بنية الملف غير مدعومة أو ينقصها حقول مطلوبة."
        : "This file structure is unsupported or missing required fields.";
  }
}

export function parseAndValidateStudyJson(
  rawText: string
):
  | { ok: true; data: McqPackJson | StudyMaterialJson }
  | { ok: false; errorCode: StudyValidationErrorCode; errors: string[] } {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    return { ok: false, errorCode: "empty", errors: ["JSON input is empty."] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid JSON syntax.";
    const looksTruncated =
      /unexpected end|unterminated/i.test(message) ||
      (cleaned.startsWith("{") && !cleaned.endsWith("}"));
    return {
      ok: false,
      errorCode: looksTruncated ? "incomplete_json" : "invalid_json",
      errors: [`Invalid JSON syntax: ${message}`],
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      errorCode: "unsupported_structure",
      errors: ["Top-level JSON value must be an object ({ ... })."],
    };
  }

  // Note: Intentionally ignore any untrusted reward/progress injection fields:
  // rewardAmount, claimedPageCount, claimedQuestionCount, completionPercentage,
  // isCompleted, earnedPoints, eligibility.
  const errors: string[] = [];
  const type = parsed.type;
  if (type !== "mcq" && type !== "study") {
    errors.push('Field "type" must be either "mcq" or "study".');
    return { ok: false, errorCode: "missing_type", errors };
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
      return { ok: false, errorCode: "missing_questions", errors };
    }

    const seenIds = new Set<string>();
    const validatedQuestions: McqQuestion[] = [];
    let hasAnswerIndexError = false;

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

      const validCorrectIndex =
        typeof rawQ.correctIndex === "number" &&
        Number.isInteger(rawQ.correctIndex) &&
        rawQ.correctIndex >= 0 &&
        (validOptions.length === 0 || rawQ.correctIndex < validOptions.length);

      if (!validCorrectIndex) {
        hasAnswerIndexError = true;
        errors.push(
          `${prefix}: "correctIndex" must be a 0-based integer within options bounds.`
        );
      }

      // Explanation is OPTIONAL in Phase 5 (for banks without original explanations)
      if (
        rawQ.explanation !== undefined &&
        rawQ.explanation !== null &&
        typeof rawQ.explanation !== "string"
      ) {
        errors.push(`${prefix}: "explanation" must be a string if provided.`);
      }

      if (
        rawQ.highYield !== undefined &&
        rawQ.highYield !== null &&
        typeof rawQ.highYield !== "string"
      ) {
        errors.push(`${prefix}: "highYield" must be a string if provided.`);
      }

      if (
        rawQ.mnemonic !== undefined &&
        rawQ.mnemonic !== null &&
        typeof rawQ.mnemonic !== "string"
      ) {
        errors.push(`${prefix}: "mnemonic" must be a string if provided.`);
      }

      const visualReference = parseVisualReference(
        rawQ.visualReference,
        prefix,
        errors
      );

      const questionNumber =
        typeof rawQ.questionNumber === "number" ||
        typeof rawQ.questionNumber === "string"
          ? rawQ.questionNumber
          : undefined;

      if (
        isNonEmptyString(rawQ.id) &&
        isNonEmptyString(rawQ.stem) &&
        validOptions.length >= 2 &&
        typeof rawQ.correctIndex === "number" &&
        Number.isInteger(rawQ.correctIndex) &&
        rawQ.correctIndex >= 0 &&
        rawQ.correctIndex < validOptions.length
      ) {
        validatedQuestions.push({
          id: rawQ.id.trim(),
          ...(questionNumber !== undefined ? { questionNumber } : {}),
          stem: rawQ.stem.trim(),
          options: validOptions,
          correctIndex: rawQ.correctIndex,
          ...(isNonEmptyString(rawQ.explanation)
            ? { explanation: rawQ.explanation.trim() }
            : {}),
          ...(isNonEmptyString(rawQ.highYield)
            ? { highYield: rawQ.highYield.trim() }
            : {}),
          ...(isNonEmptyString(rawQ.mnemonic)
            ? { mnemonic: rawQ.mnemonic.trim() }
            : {}),
          ...(visualReference ? { visualReference } : {}),
        });
      }
    });

    if (errors.length > 0) {
      return {
        ok: false,
        errorCode: hasAnswerIndexError
          ? "invalid_answer_index"
          : "unsupported_structure",
        errors: errors.slice(0, 12),
      };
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
    return { ok: false, errorCode: "missing_pages", errors };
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

    if (!isPositiveInt(rawP.pageNumber)) {
      errors.push(`${pPrefix}: "pageNumber" must be a positive integer.`);
    }

    if (rawP.pdfPage !== undefined && !isPositiveInt(rawP.pdfPage)) {
      errors.push(`${pPrefix}: "pdfPage" must be a positive integer if provided.`);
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

      // Support canonical "kind" (and safe alias "type": "visual_reference")
      const resolvedKind =
        typeof rawB.kind === "string"
          ? rawB.kind
          : rawB.type === "visual_reference"
            ? "visual_reference"
            : null;

      if (!resolvedKind || !VALID_BLOCK_KINDS.has(resolvedKind as StudyBlockKind)) {
        errors.push(
          `${bPrefix}: "kind" must be one of paragraph, bullets, callout, table, mnemonic, visual_reference.`
        );
        return;
      }

      const kind = resolvedKind as StudyBlockKind;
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
      } else if (kind === "visual_reference") {
        if (!isPositiveInt(rawB.pdfPage)) {
          errors.push(
            `${bPrefix} (visual_reference): "pdfPage" must be a positive integer.`
          );
        } else {
          block.pdfPage = rawB.pdfPage;
        }
        if (!isNonEmptyString(rawB.title)) {
          errors.push(
            `${bPrefix} (visual_reference): "title" must be a non-empty string.`
          );
        }
        if (rawB.slideLabel !== undefined && typeof rawB.slideLabel !== "string") {
          errors.push(
            `${bPrefix} (visual_reference): "slideLabel" must be a string if provided.`
          );
        } else if (isNonEmptyString(rawB.slideLabel)) {
          block.slideLabel = rawB.slideLabel.trim();
        }
        const optNote = isNonEmptyString(rawB.content)
          ? rawB.content.trim()
          : isNonEmptyString(rawB.note)
            ? rawB.note.trim()
            : undefined;
        if (optNote) block.content = optNote;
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
      isPositiveInt(rawP.pageNumber) &&
      isNonEmptyString(rawP.heading)
    ) {
      validatedPages.push({
        id: rawP.id.trim(),
        pageNumber: rawP.pageNumber,
        ...(isPositiveInt(rawP.pdfPage) ? { pdfPage: rawP.pdfPage } : {}),
        heading: rawP.heading.trim(),
        ...(isNonEmptyString(rawP.summary)
          ? { summary: rawP.summary.trim() }
          : {}),
        blocks: validatedBlocks,
      });
    }
  });

  if (errors.length > 0) {
    return {
      ok: false,
      errorCode: "unsupported_structure",
      errors: errors.slice(0, 12),
    };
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
      const total =
        file.questions.length > 0 ? file.questions.length : file.questionCount ?? 0;
      totalQuestions += total;
      if (file.questions.length > 0) {
        const validIds = new Set(file.questions.map((q) => q.id));
        for (const qId of Object.keys(file.attempts)) {
          if (validIds.has(qId)) completedQuestions += 1;
        }
      } else {
        completedQuestions += Math.min(total, Object.keys(file.attempts).length);
      }
    } else {
      const total = file.pages.length > 0 ? file.pages.length : file.pageCount ?? 0;
      totalPages += total;
      if (file.pages.length > 0) {
        const validIds = new Set(file.pages.map((p) => p.id));
        for (const pId of file.completedPageIds) {
          if (validIds.has(pId)) completedPages += 1;
        }
      } else {
        completedPages += Math.min(total, file.completedPageIds.length);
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
