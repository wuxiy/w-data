# 需求文档索引

## 职责

`docs/requirements/` 存放实现就绪的需求：回答“当前要构建什么、范围到哪里、对照什么基线”。它只承接已经清楚到可以驱动设计与实现的内容。

原始材料（聊天记录、外部文章、原型笔记、上游源码摘录）不直接写入本目录：先放入 `docs/input/` 保留原意，再按 `docs/guides/requirements-synthesis.md` 的方法梳理成需求。这条规则保持了原始输入与已确定需求意图之间的界限。

## 基线文件

| 文档 | 负责 |
| --- | --- |
| `product-baseline.md` | 产品基线：产品能力、首个完整闭环、早期切片允许的手工操作、开发 / 本地集成替代物与完成判据 |
| `product-scope.md` | 当前范围与约束：产品概述、用户、当前与延后范围的出处、成功度量、约束 |
| `qdata-capability-preservation.md` | qData 能力保留需求：以 qData 开源版固定快照为对照基线的保留原则、对照台账要求与验收方法 |

## 命名与维护

- 长期基线文件使用稳定名称（如 `product-scope.md`），原地更新，以当前时态描述。
- 针对某一轮工作的一次性需求梳理使用带日期的文件名，命名规则见 `docs/guides/doc-organization.md`。
- 稳定的应用行为不写在本目录：切片验收后进入 `docs/design/`，技术结构进入 `docs/architecture/`。
- 实施顺序与工作项状态属于 `docs/roadmaps/`，本目录的基线文件不重复维护。
