# 随着大模型越来越强，Agent Harness 对模型来说，是进步（正收益）还是退化（负收益）？ (2026-12-21-agent-harness-paradox)

## 1. Surface Myth / Consensus（表象共识）
- 主流直觉借用 Rich Sutton 的 Bitter Lesson（苦涩的教训）认为：外部 Agent Harness（Prompt 编排、工作流、状态路由、工具包装）本质上只是为了弥补弱模型能力不足的临时补丁。
- 因此大众普遍认为，随着基座大模型推理与规划能力指数级增强，任何外部工程脚手架都会迅速沦为多余累赘，甚至不少团队在实测中发现“给强模型加上复杂 Harness 后评测分数反而下降”，从而得出“Harness 在强模型时代整体走向负收益”的笼统结论。

## 2. Underlying Constraint & Counter-Intuitive Truth（底层约束与反直觉真相）
- 这一困惑的根源在于把两类性质**完全正交**的工程组件混为一谈：
  1. **补偿性脚手架（Compensatory Scaffolding）**：硬编码思考链、写死的状态机路由、冗长 Few-Shot 示例、强制分步格式模板。这类组件在**替模型做微观认知决策**。随着基座模型变强，它们与强模型自身的全局规划能力发生冲突，引入分布外噪声与上下文税（Context Tax），确定性地滑向**负收益**。
  2. **契约性基础设施（Contractual Infrastructure）**：物理沙盒隔离边界、确定性校验门禁（AST、编译器、类型检查、单元测试）、Context/Memory 压缩总线、工具并发协议与幂等回滚事务。这类组件**不替模型思考，而是定义物理现实的硬边界与高信噪比反馈仪表盘**。
- 反直觉真相：强模型在长程任务中工具调用密度与环境破坏半径指数级上升；受制于长链误差累乘定律（如单步 `95%` 精度在 20 步无验证链路上跌至 `35.8%`），契约性基础设施非但不会退化，反而因为强模型具备极高的“报错自愈与反馈吸收率”而转化为**超线性正收益（能力杠杆放大器）**。

## 3. Second-Order Consequence & Failure Boundary（二阶推论与失效边界）
- 行业中之所以频繁出现“越加 Harness 越蠢”的退化现象，其二阶失效边界在于**越界替代微观决策（Over-constraining）**与**注意力信道挤压（Context Tax）**：一旦 Harness 越过物理接口边界去规定“模型每一步必须怎么想”，它就会锁死强模型的搜索空间。
- 收益反转的精确边界条件：Harness 收益 $\Delta U(C)$ 随模型能力 $C$ 的演化分为两支——补偿性组件 $\partial U_{\text{comp}} / \partial C < 0$ 穿过零轴转负；契约性组件 $\partial U_{\text{infra}} / \partial C > 0$ 单调放大。唯有收敛到 **Minimal Necessary Harness（最小必要约束 + 高确定性反馈回路）**，工程架构才能在强模型时代实现真正的正协同。

## Core Thesis（唯一核心论点）
> Agent Harness 随着大模型变强究竟是正收益还是负收益，取决于它在替模型思考还是替模型验证：**补偿性脚手架（替模型做微观决策）必然随模型变强而滑向负收益，而契约性基础设施（沙盒边界、确定性门禁与可回滚反馈闭环）反而成为强模型释放潜能的超线性杠杆放大器。**

## Selected Arc & Tone Rhythm
- Arc: A (First-Principles Dissection)
- Target Duration: ~240s (~4 min, 60fps)
- Chapter Rhythm:
  1. `ch01-surface-myth` (`dark`): 破题冲突与 Bitter Lesson 悖论
  2. `ch02-orthogonal-split` (`light`): 第一性原理正交二分（补偿性脚手架 vs 契约性基础设施）
  3. `ch03-overconstraint-tax` (`dark`): 黑盒解剖：过度约束与上下文税如何压垮强模型
  4. `ch04-contractual-leverage` (`light`): 正收益来源：误差累乘破局与确定性反馈杠杆
  5. `ch05-minimal-boundary` (`dark`): 二阶演化曲线与 Minimal Necessary Harness 工程准则
