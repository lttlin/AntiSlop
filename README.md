# AntiSlop

**[在线试用 ↗](https://lttlin.github.io/AntiSlop/)** · [上手示例](https://lttlin.github.io/zh/tools/antislop/) · [全部工具](https://lttlin.github.io/zh/)

[English](README.en.md) · [示例文稿](examples/bookshop.md) · [MIT](LICENSE)

一款在本机运行的中文写作检查器。写作时，波浪线标出可能值得再读一遍的地方。点开标注，看看为什么会提示，在哪些语境里又值得保留。

比如，“又再次”可以精简为“再次”。但回忆里连续三句“我记得”，也许正是作者想留下的节奏。AntiSlop 只提示语言现象，不推断作者身份或 AI 生成概率。

![AntiSlop 编辑器，左侧为街角的旧书店样稿，右侧为五条可展开的建议](docs/editor.png)

## 启动

需要 Node.js 22.18 及以上版本和 npm。推荐 Node.js 24。在仓库根目录执行

```sh
npm ci
npm run dev
```

浏览器打开 [http://127.0.0.1:4313](http://127.0.0.1:4313)。服务仅绑定本机，端口被占用时会退出。首次安装需要联网获取依赖，写作和检查无需账号、密钥或外部服务。

## 先试一段

1. 首次打开会载入[《街角的旧书店》](examples/bookshop.md)。点正文的波浪线或右侧建议，查看原因、建议和保留例外。窄屏下点底部的“检查建议”。
2. 点“删除此处”精简开头，或点铅笔自己改写。需要补充事实的提示只提供手动改写。忽略只影响当前这一处。
3. 点分类名筛选，再点一次取消。检查设置可以停用某一类，或恢复已忽略的建议。专注写作会临时隐藏标记和面板。
4. 从左上角的文件名菜单新建、重命名或重开示例。导入支持不超过 1 MiB 的 UTF-8 `.md`、`.markdown` 和 `.txt`。导出下载新的 `.md` 文件，不覆盖源文件。编辑器将换行统一为 LF，导出不带 BOM。

| 操作 | macOS | Windows / Linux |
| --- | --- | --- |
| 撤销编辑、忽略或换稿 | ⌘ Z | Ctrl Z |
| 重做 | ⌘ Shift Z | Ctrl Shift Z |
| 导出 Markdown，报告预览中改为下载 JSON | ⌘ S | Ctrl S |
| 退出专注写作 | Esc | Esc |

## 查看不含原文的校对报告

点「检查建议」旁的**校对报告**。预览会遮住文稿，按原文顺序列出行列、分类、原因和通用建议。点行列可回到对应标注。报告包含当前启用的所有分类，跳过已忽略的条目。侧栏的临时分类筛选只影响浏览。

例如，示例文稿有 5 条建议。筛选「冗余表达」后侧栏只显示 2 条，报告仍有 5 条。忽略其中一处后，重新打开报告会看到 4 条。撤销后恢复为 5 条。

点**下载 JSON 报告**可保存 `antislop-report.json`。文件与终端 `--json` 的单份记录格式一致，`input` 固定为 1。预览分批显示长列表，下载始终包含全部结果。没有待处理建议时也可下载，`issues` 为空数组。

报告只使用数字位置和固定规则文案，不写入原文、替换内容、标题、文件名或路径。位置依据编辑器中已统一为 LF 的文本计算，详见下方终端说明。分享前请留意，行列、偏移和规则 ID 仍会透露问题分布与命中长度。预览时按 ⌘/Ctrl S 只下载报告，关闭预览后该快捷键会导出全文。

## 本地数据

编辑器在浏览器内检查文稿。应用不上传正文，不加载远程字体，不收集使用记录。默认用当前站点的 `localStorage` 保存**最后一份**文稿、文件名、忽略记录和规则开关。此副本未加密，使用同一浏览器配置的人可能看到它。

点顶部盾牌可关闭自动保存并移除本地副本。同一浏览器配置、同一站点的其他标签页也会暂停自动保存。重新开启需要在相应页面手动操作。多个页面仍共用一份草稿，请先导出重要内容。

共用设备上可选「清空草稿和撤销记录」。确认后会关闭自动保存、移除本机副本，并清空当前页的文件名、正文、忽略记录和撤销历史。其他已打开的页面、剪贴板和导出的文件不会被清空。请留意保存状态，浏览器若拒绝访问存储，仍需手动清除站点数据。

## 规则与边界

| 类型 | 样例 | 判断依据 |
| --- | --- | --- |
| 空泛开场 | 众所周知，门朝北开。 | 只看行首或列表项开头，保留后面的陈述 |
| 冗余表达 | 大约十二分钟左右 | 估算标志重复，可改成“大约十二分钟” |
| 空话套话 | 取得了显著成效 | 请作者补充可核实的变化 |
| 重复句式 | 这里有猫。这里有狗。这里有一匹马。 | 连续句首、相邻关联结构和整句重复 |

11 条规则使用词表、正则和相邻句比较，主要覆盖简体中文。Markdown 处理会跳过常见标题、引用块、代码、链接和文档头。链接可使用引用式写法，目标地址中可包含一层括号。检查器不会打开链接。

同一段中成对的引号或书名号可以跨行。下例只提示最后一句中的“又再次”。引号没有闭合时，空行、标题和新的列表项会阻止它继续遮住后文。

~~~text
她念道：“白猫又再次出现。
众所周知，这家书店在街角。”我又再次路过。
~~~

复杂的嵌套标记、跨段对话和专业术语仍可能误报或漏报，排比等修辞需要作者判断。每次编辑都会重新扫描文稿。

## 在终端检查文稿

在仓库根目录运行。检查器只读取指定的本地文件或标准输入，不改写文稿。每份输入限 1 MiB，可用 UTF-8 的 `.md`、`.markdown` 或 `.txt` 文件。

```sh
node scripts/check.ts examples/bookshop.md
node scripts/check.ts --json examples/clean.md examples/bookshop.md
node scripts/check.ts --strict --skip rhythm < examples/clean.md
```

- 默认跳过常见 Markdown 标记。使用 `--plain` 可按普通文本检查。可以重复使用 `--skip` 跳过指定类别，详见 `--help`。
- `--json` 每份输入输出一行 JSON。`input` 是从 1 开始的输入序号。每条建议有规则 ID、类别、原因、通用建议和位置。报告省略文件路径、命中的原文和替换内容。
- 行号和列号从 1 开始，`from` 和 `to` 从 0 开始，范围不含结束位置。列号和偏移按去掉 UTF-8 BOM 后的 UTF-16 码元计算。
- 检查完成返回 0。`--strict` 遇到建议时返回 1。参数或读取错误返回 2，优先于 1。

## 单独使用规则引擎

`src/engine` 不依赖浏览器、编辑器或第三方库。运行 `npm run build` 后，可在仓库根目录用 Node.js ESM 引入，也可直接复用 `dist/engine/` 目录及其类型声明。

```js
import { check, applyEdit } from 'antislop'

const text = '🐈 我又再次走进书店。'
const [hit] = check(text, { disabled: ['vague'] })
console.log(hit.text, hit.from, hit.to) // 又再次 4 7
console.log(applyEdit(text, hit)) // 🐈 我再次走进书店。
```

- `check(text, { markdown: true, disabled: [] })` 按原文顺序返回互不重叠的提示。可禁用 `opening`、`redundant`、`vague`、`rhythm`。`markdown: false` 取消 Markdown 过滤，仍保护行内引语。
- `from` 和 `to` 是原字符串的 UTF-16 半开区间，可直接传给 `slice`。`line` 从 1 开始。相同起点优先保留较长匹配。
- `replacement` 为空字符串表示建议删除，缺省表示需要手动改写。`applyEdit(text, hit, edit)` 会校验目标文字。每次改写后请重新检查。
- 用 `createReport(check(text))` 生成不含原文的报告。若已忽略部分条目，传入过滤后的检查结果。直接序列化 `check` 的结果会包含命中的文字。

## 开发与验证

```sh
npm test
npm run check
npm run build
npm run preview
```

开发与预览使用相同端口，启动预览前请先停止开发服务。构建会输出静态应用和 ESM 引擎至 `dist/`。测试覆盖正反语料、Unicode 位置、Markdown 例外、重叠提示和编辑历史。浏览器复测步骤见[交互检查表](docs/checks.md)。

新增规则时，请在 [rules.ts](src/engine/rules.ts) 写明原因、建议和例外，并在 [engine.test.ts](tests/engine.test.ts) 增加至少一对正反样例。可用[《雨停以后》](examples/clean.md) 检查误报。

边写边标注的交互灵感来自 [Slop Sans](https://github.com/context-dot-dev/slopsans)。中文规则、文案和样稿均为本项目独立编写。编辑器使用 CodeMirror，图标使用 Lucide。

[MIT 许可证](LICENSE) © AntiSlop contributors
