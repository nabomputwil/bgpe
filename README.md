# BGPE Corpus Tooling

本仓库用于管理一批中文 Markdown 语料文件（根目录 500 个 `.md` 文件），并提供基线清单生成、完整性校验与后续结构化重构所需的工具链。

语料文件本身仅作为待分析与重构的数据保留；本项目的目标是建立可重复、可验证的工程化流程，而非修改语料内容。

## 目录结构

```text
src/                    核心逻辑（清单构建、编码检测、基线校验）
scripts/                命令行入口（生成基线、校验基线）
tests/                  node:test 单元测试
data/                   生成的基线清单数据
data/baseline-inventory.json  基线文件清单（路径、字节数、SHA-256、编码）
```

## 环境要求

- Node.js >= 22.6（使用内置 TypeScript 执行与 `node:test`，无需额外依赖）

## 初始命令

```bash
# 生成 / 更新基线清单（扫描根目录全部 .md，排除 README.md 与 CHANGELOG.md）
npm run baseline
# 或：node scripts/generate-baseline.ts

# 校验当前文件与基线是否一致
npm run verify
# 或：node scripts/verify-baseline.ts

# 运行单元测试
npm test
# 或：node --test tests/*.test.ts
```

## 基线清单格式

`data/baseline-inventory.json` 包含 `version`、`generatedAt`、`root`、`fileCount`、`totalBytes` 与 `entries` 数组。每条记录包含：

| 字段 | 说明 |
| --- | --- |
| `path` | 相对于仓库根目录的 POSIX 路径 |
| `bytes` | 文件字节数 |
| `sha256` | 原始字节的 SHA-256 十六进制摘要 |
| `encoding` | 检测到的编码：`utf-8`、`utf-8-bom`、`utf-16le`、`utf-16be` 或 `binary` |

校验命令会报告 `missing`（基线中有、磁盘上缺失）、`modified`（内容或大小变化）和 `added`（新增文件），并在发现差异时返回非零退出码。

## 变更记录

详见 [CHANGELOG.md](CHANGELOG.md)。
