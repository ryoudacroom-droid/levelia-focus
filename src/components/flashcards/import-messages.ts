const reasons:Record<string,[string,string]>={
  "SQLite 160 MiB":["The Anki database exceeds 160 MiB after extraction. Export a smaller deck.","قاعدة Anki أكبر من 160 MiB بعد فك الضغط. صدّر مجموعة أصغر."],
  "SQLite 96 MiB":["The database exceeds 96 MiB.","قاعدة البيانات أكبر من 96 MiB."],
  "expanded note text":["Expanded note text exceeds 192 MiB. Split the deck in Anki.","حجم نصوص الملاحظات بعد التجهيز تجاوز 192 MiB. قسّم المجموعة في Anki."],
  "tag volume":["Tags exceed 40 MiB in UTF-8.","حجم الوسوم بترميز UTF-8 تجاوز 40 MiB."],
  "data volume":["Portable packs allow 64 MiB of card data including metadata. Select fewer cards.","حد بيانات البطاقات في حزمة Levelia هو 64 MiB شامل بيانات التعريف. اختار بطاقات أقل."],
  "card limit":["The limit is 100,000 cards per import.","الحد ١٠٠٬٠٠٠ بطاقة في المرة الواحدة."],
  "text size":["Text files must be at most 24 MiB.","حد الملف النصي 24 MiB."],
  "media limit":["Each attachment must be between 12 bytes and 24 MiB.","حجم كل مرفق لازم يكون من ١٢ بايت إلى 24 MiB."],
  "media index":["The media index exceeds 16 MiB.","فهرس المرفقات أكبر من 16 MiB."],
  "selected volume":["Selected media exceed 8 GiB. Select fewer topics.","المرفقات المختارة أكبر من 8 GiB. اختار موضوعات أقل."],
  volume:["ZIP entries exceed 12 GiB after extraction.","محتويات الأرشيف بعد فك الضغط أكبر من 12 GiB."],
  "ZIP directory":["The archive requires a read larger than 24 MiB. Split it in Anki.","الأرشيف يتطلب قراءة أكبر من 24 MiB دفعة واحدة. قسّمه في Anki."],
  "ZIP entry":["Unsupported, encrypted or duplicate ZIP entry, or more than 120,010 entries.","الأرشيف فيه ملف غير مدعوم أو مشفّر أو مكرر، أو أكتر من ١٢٠٬٠١٠ ملفات."],
  "zstd window":["The compression window exceeds 64 MiB. Export a smaller deck.","فك الضغط يحتاج نافذة أكبر من 64 MiB. صدّر مجموعة أصغر."],
  "zstd blocks":["More than 131,072 compression blocks in one file. Export a smaller deck.","الملف فيه أكتر من ١٣١٬٠٧٢ كتلة مضغوطة. صدّر مجموعة أصغر."],
  pixels:["Images must fit within 8,192 × 8,192 and 16 megapixels.","حد الصورة ٨١٩٢ × ٨١٩٢ وبحد أقصى ١٦ مليون بكسل."],
  parts:["Choose all parts of one pack, up to 2,048 files.","اختار كل أجزاء حزمة واحدة، بحد أقصى ٢٠٤٨ ملف."],
  "pack length":["Deck names exceed the portable limit of 1,024 characters or 2,048 for a path.","اسم المجموعة أطول من ١٠٢٤ حرف أو المسار أطول من ٢٠٤٨ حرف."],
  quota:["Not enough local storage. Free space or select fewer topics.","المساحة المتاحة مش كفاية. وفّر مساحة أو اختار موضوعات أقل."],
  stale:["Your library changed during import. Reopen the file to keep the latest changes.","المكتبة اتغيّرت أثناء الاستيراد. افتح الملف تاني عشان تحافظ على آخر التعديلات."],
  schema:["Unsupported Anki database structure. Export the deck again in Anki.","بنية قاعدة Anki غير مدعومة. صدّر المجموعة من Anki من جديد."],
  collection:["No readable Anki collection was found in this file.","الملف لا يحتوي على قاعدة Anki قابلة للقراءة."],
  worker:["The import worker stopped. Try a smaller deck or a device with more memory.","توقفت معالجة الملف. جرّب مجموعة أصغر أو جهاز بذاكرة أكبر."],
  "single source":["Select one source file or all parts of one Levelia pack.","اختار ملف واحد أو كل أجزاء حزمة Levelia واحدة."],
  "missing media":["Missing attachment","مرفق مفقود"],
  "unsupported media":["Unsupported attachment","مرفق غير مدعوم"],
  "unsupported template":["Unsupported card template","قالب البطاقة غير مدعوم"],
  "unsupported model":["Unsupported note type","نوع الملاحظة غير مدعوم"],
  "unsupported ordinal":["Unsupported card variant","نسخة البطاقة غير مدعومة"],
  "duplicate ordinal":["Repeated card variant","نسخة البطاقة مكررة"],
  duplicate:["Duplicate card","بطاقة مكررة"],
  "missing stable ID":["Missing stable ID","المعرّف الثابت مفقود"],
  field:["Missing field or field longer than 131,071 characters","حقل مفقود أو أطول من ١٣١٬٠٧١ حرف"],
  "cloze limit":["More than 100 blanks or 2 million generated characters","أكتر من ١٠٠ فراغ أو مليوني حرف بعد التوليد"],
  path:["Invalid attachment name","اسم المرفق غير صالح"],
};

export function importMessage(reason:string,ar:boolean){
  if(reason.startsWith("Attachment 24 MiB: "))return (ar?"المرفق أكبر من 24 MiB · ":"Attachment exceeds 24 MiB · ")+reason.slice("Attachment 24 MiB: ".length);
  if(Object.hasOwn(reasons,reason))return reasons[reason][ar?1:0];
  if(/memory|allocation|array buffer|out of bounds/i.test(reason))
    return ar?"الذاكرة المتاحة مش كفاية لفك الملف وفتح قاعدة البيانات. جرّب مجموعة أصغر.":"Not enough memory to unpack and open the database. Try a smaller deck.";
  if(/^(integrity|missing parts|chunk|header|part header)/.test(reason))
    return ar?"الحزمة تالفة أو ناقصة. اختار كل أجزاء نفس الحزمة.":"Damaged or incomplete pack. Select all parts from the same export.";
  if(/^zstd/.test(reason))
    return ar?"بيانات Zstandard تالفة أو غير مدعومة. أعد التصدير من Anki.":"Damaged or unsupported Zstandard data. Export again from Anki.";
  return ar?"تعذّرت قراءة الملف أو تنسيقه غير مدعوم. اختار نسخة محلية سليمة.":"Unreadable or unsupported file. Choose an intact local copy.";
}

export function issueMessage(issue:string,ar:boolean){
  const split=issue.indexOf(": ");
  const detail=issue.slice(split+2).replace(/^excluded · /,"");
  const reason=Object.keys(reasons).find(key=>detail===key||detail.startsWith(key+" "));
  const label=reason?importMessage(reason,ar)+detail.slice(reason.length):ar?"بيانات البطاقة غير صالحة":"Invalid card data";
  return split<0?label:issue.slice(0,split)+" · "+label;
}
