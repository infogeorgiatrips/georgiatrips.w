// A production build with the sample content of `next dev`, to check a change on
// a computer without the Firebase Admin credentials (`npm run build` needs them:
// firestore.rules refuses anonymous reads). `next start` then serves it.
// The output is for checking only; on Vercel the flag has no effect.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const { status } = spawnSync(process.execPath, [next, "build"], {
  stdio: "inherit",
  env: { ...process.env, SAMPLE_CONTENT: "1" },
});
process.exit(status ?? 1);
