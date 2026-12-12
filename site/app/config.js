// Public OAuth client ID only (never a secret). Empty until Dinis makes the gmail-tool Web client in RiskMandate's
// Internal project (brief G8-G9; origin https://gmail.google.tool.sovereignweb.site), recorded in cl-1.gcp's clients.json.
// domain: which Google accounts may sign in. 'riskmandate.ai' (the default) admits only that Workspace domain;
// null admits any Google account whose email Google has verified (External client, or a fork for personal Gmail).
window.GMAIL_CONFIG = { clientId: '', domain: 'riskmandate.ai' };
