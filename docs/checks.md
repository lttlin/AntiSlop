# 浏览器交互检查 / Browser checks

在仓库根目录运行 `npm run build` 和 `npm run preview`，用独立浏览器配置打开 [本机预览](http://127.0.0.1:4313)。请使用测试文件，避免覆盖已有草稿。

Run `npm run build` and `npm run preview`. Open the [preview](http://127.0.0.1:4313) in a fresh browser profile with test data.

| 操作 / Action | 预期 / Expected |
| --- | --- |
| 首次打开 / First load | 《街角的旧书店》有 5 条建议 / Five suggestions across four categories |
| 点上一条，再按 F8 / Previous, then F8 | 序号从 1 / 5 到 5 / 5 再到 1 / 5，卡片和正文同步定位 / The card and underline wrap from line 3 to line 11 and back |
| 收起卡片后点序号 / Collapse, then click the counter | 保留序号并重新定位，撤销记录不变 / Reopens that suggestion without changing undo history |
| 只选第 5 至 7 行，进入选区校对 / Review lines 5–7 only | 上下条只在这两条之间切换，Esc 返回正文，再点“返回全文” / Esc returns to the editor with both matches still in scope. Choose 返回全文 to reset. |
| 点击“又再次”波浪线 / Select the underline | 打开对应建议和例外 / The corresponding card opens and its exception can be expanded |
| 筛选“冗余表达” / Filter redundancy | 只列两项，再次点击恢复 / Two cards appear, click again to reset |
| 忽略筛选后的第一条，再撤销 / Dismiss first filtered match and undo | 第 11 行显示 1 / 1，撤销回第 5 行 1 / 2 / Line 11 shows 1 / 1, then undo restores 1 / 2 on line 5 |
| 筛选时打开校对报告 / Open the report while filtering | 示例仍有 5 条，点行列返回对应标注 / All five entries remain, select a position to locate it |
| 下载 JSON 报告 / Download JSON | 文件名固定为 `antislop-report.json`，未改动示例的内容与 `node scripts/check.ts --json examples/bookshop.md` 一致 / The unedited sample matches the CLI output |
| 删除开头，改写一处，忽略另一处 / Delete, rewrite and dismiss | 数量逐次变化，撤销与重做顺序正确 / Counts update, undo and redo respect order |
| 从文件名菜单新建文稿 / Create a new draft | 输入“众所周知，我又再次去了旧书店。”立即出现 2 处标记 / Two live marks appear |
| 导入 `examples/clean.md` / Import clean sample | 没有建议，撤销可恢复原稿 / No suggestions, undo restores previous draft |
| 导入并导出 `examples/bookshop.md` / Round-trip sample | 未编辑的 LF 文件字节一致 / Unedited LF file matches byte for byte |
| 修改并刷新，关闭自动保存再刷新 / Reload with and without autosave | 默认恢复稿件，关闭后只保留关闭偏好 / The draft survives by default, only the opt-out flag remains when disabled |
| 缩到 390 × 844 / Small viewport | 底部建议面板展开后原文标注可见 / Current passage stays in view with the drawer open |
| 检查生产页面网络与控制台 / Inspect production traffic | 只有本地静态请求，编辑没有外部请求或控制台错误 / Local assets only, no external requests or console errors |

## 选区校对

在独立临时 Chromium 会话中运行。脚本使用合成文稿，检查键盘入口、标注跳转、选区两端、筛选、忽略、单次撤销、选区收起与恢复、报告下载、延迟换稿、输入法以及 320 和 390 像素布局。

~~~sh
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-selection open http://127.0.0.1:4313/
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-selection run-code --filename=tests/selection.js
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-selection close
~~~

手动检查时，试着反向拖选一行并进入“仅校对选区”。点选区内的波浪线，确认选区保留且对应卡片展开。改选另一行，核对范围和数量。点击没有标记的正文收起选区，批量校对和报告应暂停。点“返回全文”，焦点应回到正文。

## 批量校对与换稿 / Batch edits and draft switches

分别使用两个临时 Chromium 会话。第一组用合成文稿验证选择、撤销、跨页全选、纯文本预览、输入法和报告隐私。它还会在桌面和窄屏检查勾选与悬停时的文字对比度、快速重开后的状态，以及粘贴 2 万行文稿后一次替换 4 万处再撤销的结果。第二组模拟文件延迟读入，验证旧稿的选择与操作不会落到新稿。

Use two fresh Chromium sessions. The first checks selection, undo, pagination, literal Markdown, composition and report privacy. It also checks text contrast on selected and hovered rows at desktop and mobile widths, rapid reopening, and a 20,000-line synthetic paste followed by 40,000 replacements and one undo. The second delays file reads and checks that pending actions cannot change a replacement draft.

~~~sh
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-batch open http://127.0.0.1:4313/
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-batch run-code --filename=tests/batch.js
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-batch close
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-editing open http://127.0.0.1:4313/
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-editing run-code --filename=tests/editing.js
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-editing close
~~~

## 报告隐私与定位 / Report privacy and navigation

在全新的临时会话中运行。脚本用合成标记检查预览与实际下载，覆盖忽略、规则开关、撤销与重做、换稿、无建议、长报告和手机定位。请勿复用日常写作的浏览器配置。

Use a fresh, temporary session. The script checks the preview and real downloads with synthetic markers, including dismissals, disabled rules, undo and redo, draft switches, empty results, long reports and mobile navigation.

~~~sh
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-report open http://127.0.0.1:4313/
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-report run-code --filename=tests/report.js
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop-report close
~~~

## 引语与跨标签页隐私回归 / Quotation and multi-tab privacy checks

在独立测试会话中运行以下命令。只操作本地预览和测试草稿，检查跨行引语外的替换、跨页关闭保存、清空确认、撤销、恢复与窄屏布局。

Use a fresh session with the local preview running. This checks edits outside a multiline quote, opt-out across tabs, confirmation, undo, reload and narrow screens using only test drafts.

~~~sh
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop4313 open http://127.0.0.1:4313/
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop4313 run-code --filename=tests/privacy.js
npx --yes --package @playwright/cli@0.1.27 playwright-cli --session antislop4313 close
~~~
