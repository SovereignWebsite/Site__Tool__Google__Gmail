// Public OAuth client ID only (never a secret). Empty until Dinis makes the gmail-tool Web client in RiskMandate's
// Internal project (brief G8-G9; origin https://gmail.google.tool.sovereignweb.site), recorded in cl-1.gcp's clients.json.
// domain: which Google accounts may sign in. 'riskmandate.ai' (the default) admits only that Workspace domain;
// null admits any Google account whose email Google has verified (External client, or a fork for personal Gmail).
// Sovereign Mail's Web client in the shared Google project sovereign-apps (External, Testing; cl-1.gcp, 13 Dec 2026).
window.GMAIL_CONFIG = { clientId: '156007469166-cjrampru5mprlba8tnqatl0jr0jc7d50.apps.googleusercontent.com', domain: null };
