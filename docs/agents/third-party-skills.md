# Third-party skills

Skills that were copied from other projects, in `.claude/skills/` or in `.agents/skills/` with links from `.claude/skills/`. `skills-lock.json` records the exact commit of each one.

## mattpocock/skills

- Skills: `grill-me`, `grill-with-docs`, `grilling`, `domain-modeling`
- Source: https://github.com/mattpocock/skills
- Commit: `688f28b1fffc493a91d0d92f4a41ec1a8a853194` (2026-12-23)
- Installed with: `npx skills@1.10.1 add https://github.com/mattpocock/skills/tree/688f28b1fffc493a91d0d92f4a41ec1a8a853194 -s grill-me grilling grill-with-docs domain-modeling -a claude-code --copy -y`
- The files are unchanged copies. `grill-me` calls `grilling`. `grill-with-docs` calls `grilling` and `domain-modeling`, so keep all four together.
- The skills are pinned to that commit. To move to a newer version, read the new files first, then run the install command again with the new commit.

License (MIT):

```
MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## google-labs-code/stitch-skills

- Skills: `design-md`, `enhance-prompt`, `react-vite-dashboard`, `remotion`, `shadcn-ui`, `site-md`, `stitch-code-to-design`, `stitch-extract-design-md`, `stitch-extract-static-html`, `stitch-generate-design`, `stitch-loop`, `stitch-manage-design-system`, `stitch-react-components`, `stitch-react-native`, `stitch-upload-to-stitch`, `taste-design`
- Source: https://github.com/google-labs-code/stitch-skills
- Commit: `5f0a59a4b58fd4e1eac60b95447bfb8005412902` (2026-12-22)
- The files are in `.agents/skills/`. The entries in `.claude/skills/` are links to the ones in use.
- Run `stitch-extract-design-md` and `stitch-extract-static-html` only on our own app or sites you trust. A security review flagged their scripts, which are unchanged. `stitch-code-to-design` uses both.
- **Changed from the originals on 2026-12-29:** `design-md`, `enhance-prompt`, `stitch-code-to-design`, `stitch-extract-design-md`, `stitch-extract-static-html`, `stitch-generate-design`, `stitch-manage-design-system`, `stitch-react-components` and `stitch-upload-to-stitch`. Their hashes in `skills-lock.json` are for the originals. Installing again overwrites these changes:
  - Links and tool names work in Claude Code, and the skills no longer pre-approve shell commands.
  - `design-md` saves to `.stitch/DESIGN.md`, never the root `DESIGN.md`. `enhance-prompt` reads `.stitch/DESIGN.stitch.md` first.
  - `stitch-upload-to-stitch` takes the API key from `STITCH_API_KEY`, not from a config file or the command line.
  - The missing `examples/metadata.json` in `stitch-manage-design-system` is back, from the same commit.
- **Not linked in `.claude/skills/`, because they don't fit these apps:** `react-vite-dashboard`, `remotion`, `shadcn-ui`, `site-md`, `stitch-loop`, `stitch-react-native`, `taste-design`. To use one again: `ln -s ../../.agents/skills/<name> .claude/skills/<name>`.
- License: Apache-2.0, https://github.com/google-labs-code/stitch-skills/blob/5f0a59a4b58fd4e1eac60b95447bfb8005412902/LICENSE
