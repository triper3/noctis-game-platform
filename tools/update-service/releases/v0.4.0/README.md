# Fixed public release inputs for ForestLetters 0.4.0

`template.json` freezes full103-part game delivery, the exact original-byte inventory Base64/SHA, the independently signed file-delta contract, and launcher0.5.0 r3. `input-audit.json` records the original public input sizes/SHA. `public-key.xml` is public-only; its canonical XML fingerprint is in `release-config.json`.

These files contain no signing private key. Production signing occurs only inside the dedicated Sites Worker with the already configured secret binding. Never place the key into Git, source, a build variable, or the artifact.

To restore buildable Site source in an officially opened checkout for the same saved project ID:

```text
node tools/update-service/stage-host-source.mjs --site-root=<opened-dedicated-site-checkout>
```

Then, from that checkout, run:

```text
node build.mjs
node validate.mjs
```

The staged source has no absolute filesystem dependency or npm package dependency. It includes runtime, build/validation scripts, fixed public release inputs, and package metadata. The output consists only of `dist/server/index.js` and the preserved `dist/.openai/hosting.json`. Identical builds are idempotent; different existing source/output is rejected. A newer release must use a higher sequence base and its own reviewed source checkpoint, never mutate old release inputs.

Source history and these commands make the exact public build recoverable. They do not by themselves deploy, restore a cloud secret, or provide an automatic rollback. Owner save/deploy and public feed/.NET verification remain separate steps.
