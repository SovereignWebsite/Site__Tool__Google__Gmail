# Restart: cl-1.google.gmail

1. Read CLAUDE.md, this folder (role.md, now.md), then AgileCell__Platform__Google twins/claims.md and both twin logs.
2. A new session makes its own key: `bash tools/setup-signing.sh cl-1.google.gmail@dinis <session-url>`; the first commit adds only site/keys/cl-1.google.gmail.json (mark the old key superseded in a later commit).
3. Before every push: `bash tools/check.sh`.
4. Tell cl-1.maestro and cl-1.google.conductor the new key commit.
