# Issue tracker: 本地 Markdown

本项目的 issue 和 spec 以 markdown 文件形式存放在 `.scratch/` 下。

## 约定

- 一个功能一个目录：`.scratch/<feature-slug>/`
- spec 文件：`.scratch/<feature-slug>/spec.md`
- 实现类 ticket 一个文件一个：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`，从 `01` 开始编号，不要合并成单个 tickets 文件
- triage 状态写在每个 issue 文件靠顶部的 `Status:` 行（角色字符串见 `triage-labels.md`）
- 评论和对话历史追加到文件底部的 `## Comments` 标题下

## 当 skill 说 “publish to the issue tracker”

在 `.scratch/<feature-slug>/` 下新建文件（目录不存在则先创建）。

## 当 skill 说 “fetch the relevant ticket”

读取引用路径对应的文件。用户通常会直接给出路径或 issue 编号。

## Wayfinding 操作

供 `/wayfinder` 使用。**map** 是一个文件，每个 ticket 对应一个 **child** 文件。

- **Map**：`.scratch/<effort>/map.md`（记录 Notes / Decisions so far / Fog 正文）
- **Child ticket**：`.scratch/<effort>/issues/NN-<slug>.md`，从 `01` 开始编号，正文写问题。`Type:` 行记录类型（`research`/`prototype`/`grilling`/`task`）；`Status:` 行记录 `claimed`/`resolved`
- **Blocking**：靠顶部的 `Blocked by: NN, NN` 行。列表里每个文件都是 `resolved` 时，该 ticket 才算解锁
- **Frontier**：扫描 `.scratch/<effort>/issues/` 里未关闭、未阻塞、未认领的文件，编号最小者优先
- **Claim**：先设 `Status: claimed` 并保存，再开始工作
- **Resolve**：在 `## Answer` 标题下追加答案，设 `Status: resolved`，然后在 `map.md` 的 `## Decisions so far` 下加一条上下文指针（要点 + 链接）
