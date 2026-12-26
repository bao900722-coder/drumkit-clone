# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-12-18 · 采样器指南原版 ver_c2baeff2-6fc：脚本触发首页默认示例（灵敏度6），实测 casio-mt40-drumpattern-kit.zip 仅含 kick-01.wav 至 kick-72.wav、snare-01.wav 至 snare-23.wav，无插件或预映射预设。/#kit 定位输入区，桌面和390×844可见，320×568未核实；示例按钮初始宽度零，不能假定可点击。站内切片试听不能替代外部采样器导入及逐垫试听， (from dijiang:turn_8a5175356b374150827e)

## Lessons
- 2026-12-25 · components/native/renderCopy.tsx inline-link regex must allow an empty link target: `[^)]*` not `[^)]+`, so copy's `[label](/)` renders as a real anchor. — why: ver_b1336752 post-launch finding: "[the tool on the home page](/)" rendered as raw bracket text because the regex required ≥1 char after the scheme, so a link to "/" never matched. (from run_6fe8b8cd-a42)
- 2026-12-18 · QA automatically replaces header-only sample WAVs with playable audio. Keep data-operation="tool-spec", data-jtbd-action, data-tool-input and data-tool-output on the real controls. — why: playableAcceptanceFiles replaces empty WAVs; the earlier idle sample was missing tool-spec selectors, not evidence of a corrupt upload. (from run_8249161b-f9b)
- 2026-12-18 · Drumkit Clone 设计已定稿：方向 "Rack amber"（#1b1714/#ffb020，Chakra Petch+Figtree），签名物为 MPC pad 网格；交付走 USE_CHECKED_DRAFT，勿重写契约。 why: check_design 已零 findings 通过；重写会引入回归，改动只送 changes 复检。 (from run_1a99f6c7-ae4-design)
