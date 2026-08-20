// ─────────────────────────────────────────────────────────────────────────────
//  TEMPLATE. Canonical deliberately holds no real values.
//
//  This file is per-deployment, not shared code, which is why tools/install
//  does NOT copy it: doing so would overwrite every app's working config with
//  these placeholders and break all of them at once.
//
//  Each app keeps its own copy in its own sync/ folder. To point a NEW game at
//  an existing Firebase project, copy that project's config from any app that
//  already works, or from the Firebase console:
//    Project settings (gear) → General → scroll to "Your apps" → Config
//
//  These values are PUBLIC BY DESIGN. Firebase expects them to ship in client
//  code, and committing them to a public repo is correct — they are an address,
//  not a secret. Your protection is firebase-rules.json, not their secrecy.
//  They are absent here only because canonical does not need them.
// ─────────────────────────────────────────────────────────────────────────────

export const firebaseConfig = {
  apiKey: "PASTE_ME",
  authDomain: "PASTE_ME.firebaseapp.com",
  databaseURL: "https://PASTE_ME-default-rtdb.firebaseio.com",
  projectId: "PASTE_ME",
  appId: "PASTE_ME",
};

// Sanity check so a forgotten paste fails loudly instead of silently not syncing.
if (firebaseConfig.apiKey === "PASTE_ME") {
  console.warn(
    "[kidsync] firebase-config.js still has placeholder values. " +
    "Sync is disabled; the app will run in local-only mode. " +
    "Copy the project config in — see README.md."
  );
}
