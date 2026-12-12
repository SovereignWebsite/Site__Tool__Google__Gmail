# G17 Gmail client

The Google platform cell published these [v0.3.0 modules and manifest](https://github.com/SovereignWebsite/Site__Tool__Google__Appdata/tree/30af9908f2babdf367625d0980e7cb9af603f499/site/api/v0/v0.3/v0.3.0).
This directory contains the unmodified Gmail client, its error helper and the whole upstream manifest. Other modules in the manifest are unused here.

Run `node --test tests/mail.test.mjs` to verify the pinned manifest and both module hashes before release. To upgrade, add a new version directory, check its manifest against the upstream release and update the import and test together.
