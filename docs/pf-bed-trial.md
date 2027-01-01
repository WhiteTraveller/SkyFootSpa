# 床位与多顾客回归测试

在仓库根目录运行 `node tests/pf-bed-trial.test.cjs`，检查区域边界、负坐标、床向、跨界床、重复预订和原主人延迟释放。再运行 `node tests/pf-live.test.cjs`，检查真实营业脚本的分床、交接、拆床、关店、物品扣除及结算。

实机使用验证存档，空手右键生成器开关店。正式营业会消耗物品、发放奖励。完整步骤见[正式营业验收](pf-live.md)。

1. 用 `/pfbed region` 核对范围，再用 `/pfbed highlight` 核对床头与床尾。
2. 用 `/pfbed list` 记录预订 UUID。在途时用 `/pfbed scan` 刷新，确认有效预订保留。
3. 用 `/pfbed status` 核对总床等于空闲、预订、服务之和。满床时等待两个生成周期，不应继续生成。
4. 顾客下床后用 `/pfbed guests` 查看离店进度。下一位可以立即预订该床，上一位销毁时不得影响新预订。
