# Changelog

All notable changes to this project are documented here. Dates follow the `YYYY-MM-DD` format.

## [0.1.0] - 2026-10-21

### Added

- 建立基础目录骨架：`src/`、`tests/`、`scripts/`、`data/`。
- `src/inventory.ts`：递归扫描 Markdown 文件，记录相对路径、字节数、SHA-256 与编码（`utf-8`、`utf-8-bom`、`utf-16le`、`utf-16be`、`binary`），按路径排序输出确定性清单；默认排除 `.git/`、`node_modules/` 与项目文档 `README.md`、`CHANGELOG.md`。
- `src/verify-baseline.ts`：对比当前文件与基线清单，识别 `missing`、`modified`、`added` 差异。
- `scripts/generate-baseline.ts`、`scripts/verify-baseline.ts`：基线生成与校验命令行入口。
- `data/baseline-inventory.json`：基线版本 v1，覆盖根目录全部 500 个 Markdown 语料文件。
- `tests/inventory.test.ts`、`tests/verify-baseline.test.ts`：11 个单元测试，覆盖编码检测、哈希计算、文件收集、清单构建与差异校验。
- `package.json`：提供 `baseline`、`verify`、`test` 脚本入口。
- `README.md`：说明项目用途、目录结构、清单格式与初始命令。
