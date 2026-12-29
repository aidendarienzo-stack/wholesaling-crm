# Read-only command-center pilot

Separate owner-only pilot UI for the existing CRM; not deployed from this branch. Source is generic and includes no CRM project ID, account details, credentials, access tokens or records. For a private deployment, copy config.example.js to config.js and set the CRM's publishable key (never a service-role key), URL and owner email. Update index.html's Content-Security-Policy connect-src to the exact Supabase origin. Keep the hosting deployment owner-private. Browser calls use the signed-in user's JWT and existing RLS; no role changes, write APIs, exports, or messaging.

Cloud commands: Find buyers for [existing deal street address]; Show JV deals; Show closing priorities; Show projected fees YYYY-MM. Match results use the existing match_buyers RPC and are not funding guarantees.

Optional local AI: install Ollama, pull a supported local model, configure OLLAMA_ORIGINS to the exact private deployment origin, and keep Ollama bound to 127.0.0.1. On Windows, restart Ollama after updating the user environment variable; confirm it is running locally. Never expose Ollama to the internet. If the browser blocks loopback access, fixed commands still work. The model only parses the instruction into one of four validated, read-only actions. No remote inference or paid API calls.

Testing before production changes: node --check app.js; verify private access, reject an unapproved account, use the owner login to test all four queries against actual CRM, and test local AI on the owner's machine. No unattended schedule is configured. Do not merge or deploy this branch over the existing CRM without review.
