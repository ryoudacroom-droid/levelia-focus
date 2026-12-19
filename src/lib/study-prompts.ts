export const MCQ_ADJUST_PROMPT = `You are converting the attached PDF into a strict JSON MCQ Pack for Levelia Focus (a gamified Study OS).

OUTPUT REQUIREMENT (CRITICAL):
- Generate and provide the output as a **downloadable \`.json\` file** (for example: \`topic-name.json\`) using your file creation / code interpreter tool when available, instead of printing a long text wall to copy-paste.
- The file contents must be strictly valid raw JSON with NO markdown code fences (\`\`\`), NO comments, and NO extra prose inside the file.
- If your environment cannot create downloadable files, return ONLY the raw JSON object with no markdown fences or commentary.

Use this exact schema:
{
  "type": "mcq",
  "title": "Short descriptive title of the PDF/topic",
  "subtitle": "Optional chapter, exam source, or question count summary",
  "questions": [
    {
      "id": "q1",
      "stem": "Clear, complete question text",
      "options": [
        "Option A text (no 'A)' prefix needed)",
        "Option B text",
        "Option C text",
        "Option D text"
      ],
      "correctIndex": 0,
      "explanation": "Concise explanation of why the correct option is right and key distractors are wrong.",
      "highYield": "Optional one-sentence high-yield exam pearl or red flag to remember."
    }
  ]
}

Rules:
- "type" must be exactly "mcq".
- Every question must have a unique "id" ("q1", "q2", "q3", ...).
- "options" must be an array of at least 2 plain strings (do not prefix with "A."/"B.").
- "correctIndex" is 0-based (0 = first option, 1 = second option, etc.).
- Extract ALL questions faithfully without skipping any.
- Write crisp, medically/academically accurate "explanation" text and add "highYield" pearls whenever helpful.`;

export const STUDY_MATERIAL_ADJUST_PROMPT = `You are converting the attached PDF into a strict JSON Study Material Pack for Levelia Focus (a gamified Study OS).

OUTPUT REQUIREMENT (CRITICAL):
- Generate and provide the output as a **downloadable \`.json\` file** (for example: \`topic-name.json\`) using your file creation / code interpreter tool when available, instead of printing a long text wall to copy-paste.
- The file contents must be strictly valid raw JSON with NO markdown code fences (\`\`\`), NO comments, and NO extra prose inside the file.
- If your environment cannot create downloadable files, return ONLY the raw JSON object with no markdown fences or commentary.

Use this exact schema:
{
  "type": "study",
  "title": "Short descriptive title of the notes/lecture",
  "subtitle": "Optional course, module, or section subtitle",
  "pages": [
    {
      "id": "p1",
      "pageNumber": 1,
      "heading": "Focused heading for this page/section",
      "summary": "Optional 1-sentence takeaway summary",
      "blocks": [
        {
          "kind": "paragraph",
          "title": "Optional subheading",
          "content": "Clean, scannable prose paragraph."
        },
        {
          "kind": "bullets",
          "title": "Key Points",
          "items": ["Bullet 1", "Bullet 2", "Bullet 3"]
        },
        {
          "kind": "callout",
          "tone": "high-yield",
          "title": "High-Yield Exam Pearl",
          "content": "Critical concept, clinical clue, or common trap."
        },
        {
          "kind": "table",
          "title": "Comparison Table",
          "headers": ["Feature", "Condition A", "Condition B"],
          "rows": [
            ["Key finding", "Value A", "Value B"]
          ]
        },
        {
          "kind": "mnemonic",
          "title": "Memory Anchor",
          "content": "Memorable acronym or mental hook."
        }
      ]
    }
  ]
}

Rules:
- "type" must be exactly "study".
- Every page must have a unique "id" ("p1", "p2", ...) and sequential positive integer "pageNumber".
- Break dense content into digestible reading pages so each page can be marked finished cleanly.
- Valid block "kind" values: "paragraph", "bullets", "callout", "table", "mnemonic".
- Valid callout "tone" values: "info", "warning", "high-yield".
- Preserve all high-yield facts, definitions, normal values, and comparisons accurately.`;
