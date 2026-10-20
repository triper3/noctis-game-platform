# Fixed-release cloud update feed

This small Sites Worker keeps the existing static NOCTIS site and resource Sites intact. It signs only one release descriptor embedded at build time. It has no write API, request-body parser, arbitrary signing endpoint, database, new npm dependencies or client-side private key.

Runtime secret key name: `UPDATE_SIGNING_PRIVATE_KEY_PKCS8`. Configure it as a **secret** through Sites, then deploy the saved Worker version with that environment revision. Value: RSA3072 PKCS8 PEM (or base64 DER), exponent65537. Private material stays out of Git, public files, logs and build arguments. The fixed public key must be canonical `.NET RSACryptoServiceProvider.ToXmlString(false)` XML.

Routes:

- `GET /stable.json`: RSA-3072-SHA256 envelope accepted by the launcher, UTF8 `NOCTIS-UPDATE-V1\n` prefix, PKCS#1 v1.5 signature. Fresh UTC-second issue time and seven-day expiry. `Cache-Control: private, no-store, max-age=0`; no CORS wildcard.
- `GET /health`: only service/release versions and public-key fingerprint. It does not sign or expose key configuration.
- HEAD is supported; other methods, query parameters and unknown paths are rejected. Failure returns only a generic503, never provider errors or secret values.

`sequence = sequenceBase + floor(Date.now()/1000)`, within JavaScript's exact safe-integer range and the launcher's Int64. Use a substantially higher base for each release (for example400,000,000,000 then500,000,000,000), so concurrent old Worker instances cannot outrun the newer release. Do not reuse a base for changed release content. Same release/second produces exactly the same signed bytes. The updater must keep its existing same-sequence/different-envelope and rollback checks.

The template contains **only** `schema`, `product`, `channel`, `notes`, `game`, `launcher`. The service adds `issuedAt`, `expiresAt`, `sequence`; it never fetches a remote descriptor to sign. Thus refreshing signatures depends on the hosted Worker and cloud secret, with no local computer or scheduled source deployment required. This is separate from uploading a new game release.

Build one self-contained module using public inputs only:

```text
node tools/update-service/build-service.mjs --template=<absolute-fixed-template.json> --public-key=<absolute-public-key.xml> --sequence-base=400000000000 --output=<new-site-checkout>/dist/server/index.js
```

The owner creates/opens the dedicated Site, copies its exact returned project ID into its hosting manifest, preserves its audience, pushes this exact source and uses the approved Sites save/deploy workflow. Do not invent a project ID, replace the main site's identity, or put `static` in the Worker manifest. The launcher trust feed must be the actual service's exact HTTPS `/stable.json` address; it must not follow a redirect from the old unissued main-site URL.

The frozen04 public inputs and restoration instructions live in [`releases/v0.4.0`](releases/v0.4.0/README.md). `stage-host-source.mjs --site-root=<officially-opened-dedicated-checkout>` creates self-contained public source there; `node build.mjs` then `node validate.mjs` in that checkout require no other local project or npm dependency. The artifact has only the Worker module and the preserved Site metadata. Identical inputs rebuild identically; existing different bytes are rejected.

Local verification:

```text
node tools/update-service/test-service.mjs --launcher=<actual-NoctisLauncherSetup.exe>
```

The test generates an ephemeral development key in process memory, exercises positive/negative routes, determinism, safe integer limits, wrong-key rejection and the single-file bundle, then runs the actual .NET launcher's `UpdatePolicy.Verify` in Windows PowerShell5.1. Only public envelope/trust/key fixtures and reports go to ignored `output/`; no private key is written or uploaded. It does not install a launcher, change HKCU, download a game or deploy a Site.

`node tools/update-service/test-release04.mjs --launcher=<frozen-final-r3.exe>` separately verifies the exact fixed04 template with all103 full parts,99 delta parts and67 target files through that actual .NET verifier. It also checks production public-key rejection of the ephemeral signature. Actual r3 limits are1MiB envelope,512KiB original inventory,32MiB launcher and6000 notes characters; the fixed04 local envelope is86,750 bytes, its payload64,578 bytes and its exact original inventory12,483 bytes. These are separate limits, not a32KiB overall feed limit. A public production-signed envelope must still be checked after the owner deploys the secret-bound Worker.

References: [Cloudflare Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/), [MDN importKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/importKey), [MDN sign](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/sign), and the installed Sites Worker ESM/identity-and-secrets workflow. Runtime compatibility and local cryptographic interoperation do not substitute for production cloud/public transport acceptance.
