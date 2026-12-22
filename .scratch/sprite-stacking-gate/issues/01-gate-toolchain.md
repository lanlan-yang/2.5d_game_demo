# 01: 四视图闸门工具链落地

**What to build:** 把上游 `sprite-stacking` 技能变成项目里随时能跑的堆叠闸门：技能脚本复制进仓库并固定版本，Python 依赖装在项目内虚拟环境，提供一条 npm 命令生成切片条带和检查图；同时把「为什么做闸门、为什么复制技能、为什么检查图入库」写成 ADR，并在术语表补上「四视图模型表」「堆叠闸门」。完成后，任何人或 agent 都能用同一条命令对四视图模型表做切片前检查，不依赖只读的 `ply2d` 参考目录。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 上游技能包复制到仓库内固定工具目录，记录上游 commit（`d375859`）与 MIT 许可证，`ply2d` 参考目录保持未修改
- [ ] 项目内虚拟环境与依赖清单就绪（Pillow、NumPy），现有全局 NumPy 损坏不再阻塞闸门
- [ ] `npm run check:views` 可用：解析项目内 Python、转发参数、创建输出目录、非零退出码原样传出
- [ ] 检查产物按素材归档到检查目录；交互式转台页面加入忽略规则，不进入版本库
- [ ] 自动化测试覆盖命令行接缝：虚拟环境存在时用现有石头四视图模型表在临时目录跑通，断言切片条带与检查图结构正确；不存在的输入返回非零退出；虚拟环境缺失时整组跳过
- [ ] 新增闸门 ADR，并在 `GLOSSARY.md` 增加「四视图模型表」「堆叠闸门」
- [ ] 建立 `.scratch/topdown-scene/` 的 `needs-triage` backlog 条目，记录 01–10 完成后重绘星露谷式俯视场景
- [ ] `npm run typecheck`、`npm test`、`npm run build` 通过
