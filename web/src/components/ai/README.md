<!-- 这个文件用于说明 AI 通用组件的推荐接入方式与公开边界。 -->

# AI 通用组件接入说明

## 推荐入口

业务模块统一从 `web/src/components/ai/index.ts` 导入，不直接引用具体 `.vue` 文件或 `types.ts`。

```ts
import { AiChat, AiModelSelector, AiSessionMenu, type AISessionOption } from '../../components/ai'
```

## 推荐用法

优先级从高到低：

1. 完整聊天页，优先直接使用 `AiChat`
2. 需要模型切换时，再接 `AiModelSelector`
3. 需要会话切换时，再接 `AiSessionMenu`
4. 需要上下文占用展示时，再接 `AiContextMeter`

目前数学模块和 UAgent 模块都属于这一层用法。

## AiChat 核心输入

`AiChat` 是当前 AI 通用工作台的主入口，外层通常需要提供：

- `chat-id`
- `initial-messages`
- `transport`

按场景补充的常见能力：

- `upload-image`
- `upload-file`
- `draft-storage-key`
- `disabled` / `disabled-reason`
- `auto-collapse-intermediate-parts`
- `auto-scroll`
- `persisted`

`auto-scroll` 默认关闭，需要生成内容时自动追底的页面显式传 `true`。

## 公开边界

`index.ts` 里分两类导出：

- 业务推荐直接使用的公共入口：`AiChat`、`AiContextMeter`、`AiModelSelector`、`AiSessionMenu` 和共享类型
- 主要给 AI 模块内部拼装使用的基础组件：如 `AiThread`、`AiMessageShell`、`AiTextPart`

这些基础组件目前仍然保留导出，原因是还没有足够多的接入方来证明它们一定要被收回。后续如果业务接入增多，再正式缩小公开面。

## 接入约束

- 新模块默认不要全局注册这些组件
- 新模块默认不要绕过 `index.ts` 直接引用 `AiChat.vue`
- 如果发现需要同时拼很多底层组件，先判断是不是应该扩展 `AiChat`，而不是在业务页重复搭壳

## 新增页面接入清单

新增一个 AI 页面时，优先按下面顺序检查：

1. 先判断是不是完整聊天工作台

如果是，默认直接接 `AiChat`，不要先自己拼消息列表、输入框和附件区。

2. 再补页面级状态

页面自己负责：

- 当前会话 id
- 初始消息 `initial-messages`
- 对应后端接口的 `transport`
- 页面加载、切换、删除会话的状态

`AiChat` 负责聊天区本身，不负责你的业务数据拉取和会话编排。

3. 按需接工具条能力

常见组合如下：

- 模型切换：`AiModelSelector`
- 会话切换：`AiSessionMenu`
- 上下文占用：`AiContextMeter`

不要一开始把所有组件都接上，只补当前页面真正需要的能力。

4. 明确草稿和附件策略

如果页面支持持续输入，优先提供 `draft-storage-key`。如果页面支持图片或文件，再补 `upload-image` 或 `upload-file`。

5. 最后再考虑扩展公共组件

只有当至少两个业务页面出现同一类重复壳逻辑时，再考虑把能力收进 `AiChat` 或新增公共组件。

单个页面特有的需求，先留在业务页里，避免过早抽象。
