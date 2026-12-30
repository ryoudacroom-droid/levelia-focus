// Older APKs ignore artifactAvailable. Keep the public export on the prior version
// until the signed asset has been checked and the source manifest is enabled.
const fs = process.getBuiltinModule("node:fs");
const path = "out/app-version.json";
const manifest = JSON.parse(fs.readFileSync(path, "utf8"));
if (manifest.artifactAvailable === false) {
  fs.writeFileSync(
    path,
    JSON.stringify(
      {
        ...manifest,
        latestVersion: "1.2.2",
        releaseNotesAr: [],
        releaseNotesEn: [],
      },
      null,
      2,
    ) + "\n",
  );
}
