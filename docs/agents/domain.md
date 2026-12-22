# Domain Docs

工程类 skill 在探索代码库时，如何消费本项目的领域文档。

## 探索之前先读这些

- **`GLOSSARY.md`**（仓库根目录），或者
- 如果存在 **`GLOSSARY-MAP.md`**（仓库根目录），它会指向各上下文的 `GLOSSARY.md`，读与当前主题相关的那些
- **`docs/adr/`**：读涉及当前工作区域的 ADR

如果这些文件不存在，**静默继续**。不要指出缺失，也不要主动建议创建。`/domain-modeling` skill（通过 `/grill-with-docs` 和 `/improve-codebase-architecture` 触达）会在术语或决策真正敲定时再惰性创建它们。

## 文件结构

单上下文仓库（大多数仓库）：

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

多上下文仓库（根目录存在 `GLOSSARY-MAP.md`）：

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← 系统级决策
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← 上下文级决策
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## 使用术语表中的词汇

当你的输出提到某个领域概念（issue 标题、重构提案、假设、测试名），使用 `GLOSSARY.md` 中定义的术语，不要漂移到术语表明确避免的同义词。

如果需要的概念还不在术语表里，这是一个信号：要么你发明了项目不用的语言（重新考虑），要么存在真实的空白（记下来交给 `/domain-modeling`）。

## 标记 ADR 冲突

如果你的输出与现有 ADR 冲突，明确指出来，不要静默覆盖：

> _与 ADR-0007（event-sourced orders）冲突，但值得重新讨论，因为……_
