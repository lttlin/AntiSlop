# AntiSlop

**[Live demo ↗](https://lttlin.github.io/AntiSlop/)** · [Quick guide](https://lttlin.github.io/tools/antislop/) · [All tools](https://lttlin.github.io/)

[中文](README.md) · [Sample draft](examples/bookshop.md) · [MIT](LICENSE)

AntiSlop is a local editor for Chinese prose. Underlines appear as you type. Select a passage to see why it was flagged, a possible edit, and a reason you might keep it. The interface and rules are in Simplified Chinese.

For example, 又再次 can often be shortened to 再次. Three consecutive sentences starting with 我记得 (“I remember”) might be a deliberate refrain. You choose what to keep. The checker makes no claim about authorship or AI generation.

![The Chinese editor with the sample bookshop essay and five suggestions](docs/editor.png)

## Run locally

Use Node.js 22.18 or later with npm. Node.js 24 is recommended. From the repository root, run

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:4313](http://127.0.0.1:4313). The server binds to loopback only and exits if the port is occupied. Initial installation needs access to the package registry. Writing and checking require no remote service, account, or API key.

## Try the editor

1. Start with [the bookshop essay](examples/bookshop.md). Click an underline or suggestion. On a narrow screen, tap 检查建议 at the bottom. Expand 什么情况下可以保留？ to see an exception.
2. Use 删除此处 to delete an opener, the pencil to rewrite a passage, or 忽略 to dismiss just one occurrence. Suggestions requiring facts leave the wording to you.
3. Click a category to filter and click again to reset. The sliders button opens rule settings, including restoring ignored matches. Focus mode hides the inspector and underlines.
4. Open the filename menu to start a draft, rename it, or reload the sample. Import accepts UTF-8 `.md`, `.markdown` and `.txt` files up to 1 MiB. Export downloads a new `.md` file with LF line endings and no BOM. It leaves the original file untouched.

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Undo an edit, dismissal, or file change | ⌘ Z | Ctrl Z |
| Redo | ⌘ Shift Z | Ctrl Shift Z |
| Export Markdown, or JSON while previewing a report | ⌘ S | Ctrl S |
| Leave focus mode | Esc | Esc |

## Review changes in batches

Choose **批量校对** next to 检查建议. The preview follows the sidebar category filter and includes only enabled, undismissed suggestions with a single explicit replacement. Eligible rules shorten redundant wording, double approximations and verb phrases using 进行. Review deletions, structural rewrites and suggestions that need facts individually.

1. Compare the red struck-through text and the green replacement in context. The line and column identify each occurrence. Nothing is selected initially. Selections carry across pages of 24 items. 全选所有页 selects all candidates in the current scope.
2. Choose **应用所选** to apply the checked changes together. A single undo restores the batch. Newly detected suggestions stay pending.
3. Cancel or press Esc to discard the selection. Switching documents or changing the matches invalidates the preview. The preview contains draft excerpts and stays in this page only. Neither saved drafts nor JSON reports include preview data. Normal autosave settings apply to the edited document.

Try “众所周知，我又再次出门，等了大约十分钟左右。” Select only “又再次 → 再次” and apply. The result is “众所周知，我再次出门，等了大约十分钟左右。” The opener and the unchecked approximation remain intact.

## Preview a report without the draft

Select **校对报告** next to 检查建议. The preview covers the editor and lists locations, categories, reasons and general advice in source order. Select a line and column to return to that match. The report includes every enabled category and skips dismissed occurrences. Sidebar filters do not affect reports.

For example, the sample draft has five suggestions. Filtering the sidebar to 冗余表达 shows two cards but keeps all five in the report. Dismiss one match and reopen the report to see four. Undo restores five.

Select **下载 JSON 报告** to save `antislop-report.json`. The file matches a single CLI `--json` record with `input` set to 1. The preview loads long lists in batches. The download always includes all results, with an empty `issues` array when none remain.

Reports contain numeric locations and fixed rule metadata. They omit draft text, replacements, titles, filenames and paths. Positions use the editor's LF-normalized text and the units described in the CLI section below. Before sharing, consider that positions and rule IDs still reveal match lengths and patterns. The ⌘/Ctrl S shortcut saves only JSON during preview and exports the full draft after you close it.

## Data on this device

The browser runs the checks locally. The app does not upload drafts, load remote fonts, or collect analytics. By default, the site's `localStorage` holds **one current draft**, its name, dismissed matches, and rule settings. This copy is unencrypted and visible to other people using the same browser profile.

Use the shield button to disable autosave and remove the saved copy. Other tabs on the same origin and browser profile pause autosave too. Each tab needs an explicit opt-in to resume. Open tabs share one draft, so export important text first.

On a shared device, choose “清空草稿和撤销记录” and confirm to turn off autosave, remove the saved copy and clear the current tab’s filename, document, dismissals and undo history. Other open pages, the clipboard and exported files are unaffected. If the browser blocks storage access, check the warning and clear site data yourself.

## What gets flagged

| Category | Example | What to consider |
| --- | --- | --- |
| 空泛开场 · Generic opening | 众所周知，门朝北开。 | Start with the statement instead of assuming agreement. |
| 冗余表达 · Redundancy | 大约十二分钟左右 | Keep just one approximation marker. |
| 空话套话 · Vague claim | 取得了显著成效 | State a measurable change if the facts support it. |
| 重复句式 · Repetition | 这里有猫。这里有狗。这里有一匹马。 | Consider varying repeated sentence openings. |

The 11 rules use phrase lists, patterns and adjacent sentences, primarily in Simplified Chinese. Lightweight exclusions cover common Markdown headings, block quotes, code, links and front matter. Link destinations may include one level of parentheses. Reference-style links with a definition are skipped. The checker never opens a link.

Paired quotes and Chinese book-title marks can span lines within a paragraph. A blank line, heading or new Markdown list item stops an incomplete quotation from masking later text. In the example below, only the last occurrence of “又再次” is flagged.

~~~text
她念道：“白猫又再次出现。
众所周知，这家书店在街角。”我又再次路过。
~~~

Nested markup, multi-paragraph dialogue, rhetoric and specialist vocabulary can lead to missed or unwanted matches. Review edits in context. Each change rescans the draft.

## Check drafts in a terminal

Run these commands from the repository root. The Chinese checker reads local UTF-8 `.md`, `.markdown` and `.txt` files or standard input, up to 1 MiB per draft. It leaves source files unchanged.

```sh
node scripts/check.ts examples/bookshop.md
node scripts/check.ts --json examples/clean.md examples/bookshop.md
node scripts/check.ts --strict --skip rhythm < examples/clean.md
```

- Use `--plain` to check Markdown as ordinary prose. Repeat `--skip` to turn off categories listed by `--help`.
- `--json` writes one JSON object per input. Each record has a one-based `input` number. Issues include rule IDs, categories, reasons, general advice and positions. Reports omit paths, matched text and proposed replacements.
- Lines and columns start at 1. Offsets `from` and `to` are zero-based with an exclusive end. Columns and offsets count UTF-16 code units after removing a leading UTF-8 BOM.
- A completed check exits with 0. With `--strict`, suggestions give exit code 1. Argument and input errors take precedence and return 2.

## Reuse the engine

The TypeScript code under `src/engine` has no runtime dependencies. After `npm run build`, import it as ESM from the repository root or copy the entire `dist/engine/` folder including type declarations.

```js
import { check, applyEdit } from 'antislop'

const text = '🐈 我又再次走进书店。'
const [hit] = check(text, { disabled: ['vague'] })
console.log(hit.text, hit.from, hit.to) // 又再次 4 7
console.log(applyEdit(text, hit)) // 🐈 我再次走进书店。
```

- `check(text, { markdown: true, disabled: [] })` returns non-overlapping issues in source order. Disable any of `opening`, `redundant`, `vague` and `rhythm`. Setting `markdown: false` keeps inline quotation protection.
- `from` and `to` are UTF-16 offsets suitable for `slice(from, to)`, with an exclusive end. `line` is one-based. At equal starts the longer match wins.
- An empty `replacement` means deletion. An undefined value requests a manual edit. `applyEdit(text, hit, edit)` verifies the target text. Recheck after each edit.
- Use `createReport(check(text))` for a report without the draft. If some matches were dismissed, pass the remaining issues to `createReport`. Serializing raw `check` results includes matched text.

## Develop and verify

```sh
npm test
npm run check
npm run build
npm run preview
```

Stop the dev server before previewing on the same port. The build writes the static app and standalone ESM engine to `dist/`. Tests cover both positive and negative examples, Unicode offsets, Markdown exclusions, overlaps and edit history. See the [browser checklist](docs/checks.md).

To contribute a rule, add its reason, advice and exception in [rules.ts](src/engine/rules.ts). Include an expected match and a counterexample in [engine.test.ts](tests/engine.test.ts). Use [the second sample](examples/clean.md) as a false-positive check.

[Slop Sans](https://github.com/context-dot-dev/slopsans) inspired the inline feedback. The Chinese rules, copy and examples were written independently for this project. The editor uses CodeMirror and Lucide icons.

[MIT](LICENSE) © AntiSlop contributors
