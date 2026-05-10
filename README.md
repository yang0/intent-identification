# intent-identification

意图澄清工具。将模糊的用户请求转化为结构化的 `intent_contract_v1`，供下游 skill 安全执行。

## 核心能力

- **最小澄清** — 每次只问一个真正阻塞的问题，不过度追问
- **结构化契约** — 输出 `intent_contract_v1` JSON，下游 skill 可直接消费
- **领域无关** — 不绑定 YouTube、写作、研究等任何单一领域

## 使用

```bash
# 校验 intent_contract_v1 JSON
bun scripts/validate_intent_contract.js --input-file contract.json
```

编排者（AI agent）阅读 SKILL.md 中的策略指导执行澄清对话，不依赖脚本。

## 目录结构

```
intent-identification/
├── SKILL.md                              # 完整技能文档
├── README.md
├── scripts/
│   ├── validate_intent_contract.js       # 契约校验
│   └── validate_intent_contract.test.js
├── examples/
│   ├── intent_contract.needs_clarification.json
│   └── intent_contract.ready.youtube.json
└── agents/
    └── openai.yaml
```
