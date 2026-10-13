# Forest Letters v0.2 resource volumes

These tools package the already built, verified native fragments into new Sites
resource volumes; the last part037 stays on the primary platform. They do not compile UE, publish a Site, push Git, change DNS,
or replace the old 0.1 A/B volumes.

Use Node 24 with `--experimental-strip-types`. Required inputs are the actual
versioned manifest and hosting plan produced after the real ZIP exists. Register
the plan's exact new origins, part count and ranges in
`src/forest/download-manifest.ts` before running. No dummy Site IDs or inferred
origins are accepted. Volume IDs are new `c`–`z`; the fixed four parent origins
and the existing `noctis-forest-download-v1` protocol are retained.

```powershell
& 'D:\nodejs\node.exe' --experimental-strip-types tools/distribution/forest-volume.mjs build '--hosting-plan=E:\UnrealProjects\ForestLetters\Docs\DOWNLOAD_HOSTING-v0.2.0.json' --volume=c
& 'D:\nodejs\node.exe' --experimental-strip-types tools/distribution/forest-volume.mjs audit '--volume-root=E:\UnrealProjects\ForestLetters\Builds\Hosting\v0.2.0\volume-c' '--source-root=E:\休闲\noctis-game-platform\public'
& 'D:\nodejs\node.exe' tools/distribution/test-volume-bridge.mjs '--volume-root=E:\UnrealProjects\ForestLetters\Builds\Hosting\v0.2.0\volume-c'
& 'D:\nodejs\node.exe' --experimental-strip-types tools/distribution/forest-volume.mjs verify-all '--hosting-plan=E:\UnrealProjects\ForestLetters\Docs\DOWNLOAD_HOSTING-v0.2.0.json'
```

The default output is the game's own
`E:\UnrealProjects\ForestLetters\Builds\Hosting\v0.2.0\volume-<id>`. The tools
require regular files, check every source/copy SHA and exact path, reject
different existing output instead of overwriting it, keep at most 240 MiB of
fragments per volume, and require the public artifact below 256 MiB. There are
no delete, move, shell subprocess or cleanup operations. `verify-all` streams
the actual per-volume parts and primary public part037 in manifest order and checks the complete ZIP SHA
without making a duplicate ZIP.

`bridge-template.js` is copied byte-for-byte from this project's original 0.1
template (SHA256 `44e40a2ef89f8879453dc2081dc31e13ec26218df08f81844ccd127806eae3e1`).
The generated bridge pins exact parent Window/origin, nonce/request IDs, own
origin and file whitelist, bounded read/length/SHA and transferable buffers.
The VM test adapts the project's existing original tests for new independent
volumes: adjacent unlisted parts, wrong origin/Window/nonce/protocol, one active
request, replay, corrupt/oversized bytes, cancellation and pagehide. It verifies
one actual copied part, but performs no network/browser embed or full download.
Actual HTTP, iframe download, installation and cooked gameplay are separate
release checks, recorded by the release coordinator.
