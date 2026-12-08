# 经济适用房稳定性与防驱逐导航助手 (Affordable Housing Stability & Eviction Prevention Navigator)

**Agents for Impact 2026**

---

## 为什么这个挑战很重要

在美国，超过半数的低收入租客将一半以上的工资用于支付房租，这使得许多家庭只要错过一次轮班、遇到一笔医疗账单或汽车变速箱坏掉，就会面临法院的驱逐诉讼。在各大城市中，因欠租而被传唤至房屋法庭的住宅租客，所居住的建筑往往是市政府**早已掌握情况**的问题房屋——比如没有暖气、污水倒灌、有毒霉菌或存在安全隐患的电线。

根据州和市政的住房法规，活跃的住宅宜居性隐患（active residential habitability hazards）可以触发紧急租金稳定补助、租金托管（rent-escrow）保护以及法定的法律抗辩理由。然而，大多数租客最终却因缺席判决而败诉，或在法庭走廊里花五分钟签署和解协议而放弃了这些保护，原因仅仅在于周一早上开庭前，没有人把建筑违规档案和法院案件卷宗关联起来。

这并非缺乏市政记录——城市每年都会记录数十万条 311 投诉和法规执行文本。这是一个**时间紧迫下的分诊与佐证问题**。拥有“获得律师帮助权（right-to-counsel）”的法律援助诊所，候诊室里坐满了焦急的家庭，手中只有资金有限且资格规则严格的稳定补助基金，却必须在几分钟内把活跃的住宅隐患从已结案的维修、商业仓库投诉和杂乱的自由文本日志中区分出来。

**你今天的任务，就是构建一个在听证会开始前将这些档案连接起来的导航助手。**

你们只需为**一个大都市区（metro）**构建它，而不是为所有城市构建。选择解决哪座城市的问题是一个真正的工程决策——在后面几节看到这六座城市的差异后，将由你们自己做出决定。

---

## 如何阅读本文档

**这是一份供你们整个下午参考的手册，现在不需要从头到尾逐字读完。** 以下是各个小组（lane）在前 15 分钟内需要阅读的内容。

| 如果你的角色是…… | 现在先读 | 稍后再看 |
|---|---|---|
| **全体成员一起** | [你们要处理的四样核心事物](#你们要处理的四样核心事物) · [三条赛道，一套架构](#三条赛道一套架构) · [你们要构建的系统](#你们要构建的系统) · [现在选择你们的城市](#现在选择你们的城市) | 在任何人开始写代码前先对这些达成共识 |
| **团队负责人 (Team lead)** | [第 0 步：组织团队](#第-0-步组织团队) · [评审标准](#评审标准) | [更进一步](#更进一步)（要在写代码*之前*读，而不是快演示前才看） |
| **数据组 (Data lane)** | [第 4 步：加载数据](#第-4-步加载数据) · [你们将拥有的数据](#你们将拥有的数据) | [数据来源与选择原因](#数据来源与选择原因) · Notebook 的第 13 节 |
| **智能体组 (Agent lane)** | [你们要构建的系统](#你们要构建的系统) · [你们将使用的技术栈](#你们将使用的技术栈) | [`agent/README.md`](agent/README.md) · [超出给定数据范围的问题](#超出给定数据范围的问题) |
| **前端组 (Front end lane)** | [前端组（2 人）](#前端组2-人) | [你们的输出产物：租客稳定简报](#你们的输出产物租客稳定简报) |
| **故事/展示组 (Story lane)** | [你们的输出产物：租客稳定简报](#你们的输出产物租客稳定简报) | [数据来源与选择原因](#数据来源与选择原因)（弄清楚哪些是真实数据、哪些是建模数据，因为评委一定会检查） |

**无论你在哪个小组，第一小时结束前每个人都必须知道的三件事：**

1. **分清什么是真实数据，什么是建模数据。** 人口普查租金负担统计（`acs_tract_housing_tenure`）和街区级（100-block）311 投诉（`municipal_311_housing_complaints`）是真实的公开记录，但每个城市混入了 9 条标记为 `[Planted Case]` 的诱饵数据（decoys）。季度法院驱逐立案数（`court_eviction_filings`）则是基于县级法院基线**建模估算**的，因为普林斯顿的 Eviction Lab 完全没有加州的数据覆盖，纽约市也仅有邮政编码（ZIP）级别的数据。请阅读 `data_provenance`，并在你们的演示文稿（deck）和视频中坦诚说明这一点。
2. **`court_eviction_filings` 中每个人口普查区（census tract）包含四个季度的数据。** 如果不先按 `census_tract_geoid` 聚合就直接与 311 投诉表关联（join），每一条 311 投诉都会被重复计算四次。
3. **仅靠向量搜索会命中植入的陷阱，除非你在检索后进行过滤。** 每个城市都有 9 条 `DECOY-*` 记录，它们在语义上也描述了暖气故障或霉菌问题，但其中 3 条位于商业物业，3 条已经结案/整改（closed/abated），还有 3 条核查后未发现违规。

---

## 你们要处理的四样核心事物

下面是一组精简的术语表，后文将统一使用这些概念：

| 术语 | 含义 |
|---|---|
| **Intake（接待/求助案件）** | 送到法律援助服务台的一起租客危机或街区级咨询，通常用日常口语描述：*“暖气片从周二起就冰凉了，天花板漏水滴到配电箱上，周一就要开欠租听证会。”* 这是**查询（query）**端。 |
| **311 Narrative（311 投诉文本）** | 一条精确到 100-block 街区的市政住房或法规执行记录（`municipal_311_housing_complaints`），包含杂乱的检查员/市民描述文本，以及结构化的 `property_type`、`inspection_status` 和 `closed_date` 字段。这是你们进行向量化和检索的主要**语料库（corpus）**。 |
| **Relief & Statute Rules（救助与法规规则）** | 紧急租金援助项目（`rental_relief_program_bulletins`）以及州/地方住房法规（`municipal_housing_ordinance_statutes`），它们规定了哪些活跃的住宅居住条件可以解锁财政援助或法律抗辩。 |
| **Stabilization Brief（稳定简报）** | 经过佐证的 100-block 街区投诉证据，结合匹配的法规条款、符合条件的救助基金、社区背景信息，以及起草好的法律援助接待备忘录。 |

整个挑战的核心逻辑就是：**输入租客危机或街区排查需求，输出带有可辩护资格推理的佐证稳定简报。**

---

## 三条赛道，一套架构

参加本次挑战的每支队伍都共用同一套核心技术脊梁：一个向量化的 311 宜居性投诉语料库、一次语义向量检索、一层关系型资格过滤、一次法规/基金匹配，以及一份起草好的简报。**不同赛道之间变化的只是业务切入点，而不是底层机制。**

**这些赛道只是起点，而非牢笼。** 你们可以选择其中一条、结合两条，或者在相同脉络下定义一个更聚焦的住房稳定工作流——只要你能论证它的价值。

| 赛道 | 到达的请求 | 谁来执行 | 难点在哪里 |
|---|---|---|---|
| ⚖️ **Today at intake（今日接待台）** | 一位租客带着周一的欠租听证会通知走进法律援助处，家里没有暖气或严重发霉 | 享有律师帮助权项目的法律助理或住房律师 | 当市民口语与法规条文完全不匹配时，找到能佐证的 100-block 活跃住宅投诉，同时剔除已结案或商业地产诱饵 |
| 🛟 **This relief cycle（本轮救助周期）** | 多个家庭竞争四个地方稳定基金，而基金对宜居性和住宅属性有严格要求 | 市政租金救助协调员 | 四个项目中有两个（`requires_open_habitability_case = TRUE`）要求必须有活跃的宜居性案件证明，而另一些则服务于一般的欠租情况 |
| 🏘️ **Next quarter outreach（下季度外展走访）** | 一支租客保护团队计划在下季度驱逐立案激增前开展入户宣传 | 城市住房导航负责人 | 将 4 个季度的建模驱逐压力与真实的活跃住宅 311 投诉聚集区进行预聚合，同时避免触发 4 倍关联膨胀和 311 漏报偏差 |

---

## 你们要构建的系统

**一个稳定导航助手（stabilization navigator）。** 它不是一个静态仪表盘，也不是套了个聊天框的单条 SQL 查询，而是一个能让法律援助接待助理或市政住房顾问在周四下午 4 点与之进行多轮对话的可用智能体。

想象一下法律援助接待台的一个普通下午：

> **周四下午 3:40。** 一位有两个孩子的母亲拿着三天期满的欠租通知单来到这里，她住在社区的 400 街区。她说暖气片已经冰凉两周了，楼上的水正顺着天花板滴在厨房保险丝盒附近。周一早上 9 点就要开庭。

在接下来的二十分钟里，法律助理会向你的智能体提出以下所有问题：

| 他们的提问 | 靠什么来回答 |
|---|---|
| *“这个街区附近有没有与断暖或漏水触电相匹配的活跃住宅宜居性投诉？”* | 对 `municipal_311_housing_complaints` 执行 `AI.EMBED` + `VECTOR_SEARCH`，并过滤为 `property_type = 'Residential' AND closed_date IS NULL` |
| *“为什么你排除了隔壁街区那条严重的锅炉停机投诉？”* | 解释结构化后置过滤条件（属于 `Commercial` 商业物业或状态为 `Closed - Abated`，包括植入的 `DECOY-*` 案例） |
| *“哪条地方法规涵盖针对断暖和电气隐患的停付租金或宜居性抗辩？”* | 匹配当前城市的 `municipal_housing_ordinance_statutes`（`code_citation`、`raw_statute_text`） |
| *“哪个紧急稳定基金仍然适合这个家庭？它是否要求必须有活跃的宜居性案件？”* | 检查 `rental_relief_program_bulletins`（`requires_open_habitability_case`、`residential_tenants_only`、`raw_bulletin_text`） |
| *“与该大都市区其他地方相比，这个人口普查区的驱逐立案压力和租金负担有多严重？”* | 将 `acs_tract_housing_tenure` 与预先聚合好的 `court_eviction_filings` 干净地关联 |
| *“我们的分诊规则优先考虑的普查区里住着哪些人群？311 漏报可能会在哪些地方遮蔽我们的视线？”* | 输出后的公平性审计（Equity Audit），关联 `audit_*` 人口比例与严重租金负担数据 |
| *“起草一份接待佐证备忘录和救助转介材料包，以便律师今晚审阅。”* | 由 Gemini 综合引用 100-block 请求 ID、法规条文引用、项目链接以及明确的免责/边界说明 |

### 超出给定数据范围的问题

| 问题 | 你需要额外补充什么 |
|---|---|
| *“租客能在早上 9 点前乘公交到达法院或接待诊所吗？”* | 基于普查区/街区坐标（`latitude`、`longitude`）的公交时刻表或 Google Maps 路线规划 |
| *“这位房东或该地块是否积累了税收留置权或水电断供记录？”* | 市政评估员记录或开放数据地块档案（请先检查[自带数据许可规则](#自带数据-byod)） |
| *“在三位法律助理之间追踪待处理的接待任务，避免相互覆盖”* | 事务性状态存储，如 Firestore、Cloud SQL 或 AlloyDB（BigQuery 是分析型数据仓库，不是行锁队列） |
| *“帮助租客记录一个尚未向 311 报告的全新隐患”* | 结构化 311 投诉起草器（见[更进一步](#更进一步)） |

---

## 现在选择你们的城市

**这是一个面向单一都市走廊的应用**，选择你们的城市是团队做出的第一个真正决策。你们**不必**选择自己当前所在的城市。

下面这六个大都市区都已预先存放在 `data/` 目录中，经过端到端验证，三十秒即可就绪：

| 大都市区 | 州 (`FIPS`) | 普查区数 | 租户单元数 | 严重租金负担 (`50%+`) | 年建模立案数 | 活跃住宅 311 数 | `[Planted Case]` 诱饵数 |
|---|---|---:|---:|---:|---:|---:|---:|
| **San Francisco** *(默认)* | `CA` (`06`) | 42 | 66,252 | 17.5% | 2,359 | 140 | 9 |
| **Chicago** | `IL` (`17`) | 42 | 100,465 | 18.9% | 6,563 | 165 | 9 |
| **New York** | `NY` (`36`) | 168 | 437,111 | 25.2% | 45,471 | 165 | 9 |
| **Austin** | `TX` (`48`) | 42 | 61,203 | 21.1% | 6,218 | 122 | 9 |
| **Baton Rouge** | `LA` (`22`) | 42 | 36,390 | 27.2% | 5,609 | 10 | 9 |
| **Cincinnati** | `OH` (`39`) | 42 | 55,101 | 23.1% | 6,596 | 152 | 9 |

在做决定前，请仔细观察上表中的两个结构性信号：

1. **带前导零的 FIPS 编码（如 `San Francisco`，州 FIPS 为 `06`）：** 如果在 Python 或 SQL 的任何地方把 `census_tract_geoid` 强制转换为整数，`'06075010800'` 就会变成 10 位数字，从而在关联时静默丢失所有普查区记录。请务必在所有地方将 GEOID 保留为字符串（`STRING`）。
2. **Baton Rouge 的数据构成反差：** Baton Rouge 拥有全套数据中最高的严重租金负担率（`27.2%`），然而其 `165` 条真实 311 投诉中已有 `155` 条结案，仅剩 `10` 条活跃的住宅 311 记录。这是真实的市政上报与结案动态，而非数据加载故障。刻意选择 Baton Rouge 的团队可以立刻讲出一个很有说服力的故事：为什么单纯依赖活跃 311 工单会严重忽视高负担社区。

在写代码之前，先写下你们的城市、赛道和开场场景句：

> *“我们为 ______ 的住房接待工作提供支持。______ 的一个家庭正面临 ______，我们需要在 ______ 之前佐证活跃的住宅宜居性问题并匹配一个开放的稳定基金。以下是市政记录所能证明的，以及它无法证明的。”*

---

## 你们将使用的技术栈

参加每项挑战的每支队伍都使用相同的核心技术栈：

| 组件 | 作用 |
|---|---|
| **ADK** (Agent Development Kit) | 使用 ADK 在 Python 中构建你们的智能体 |
| **Gemini** | 对杂乱的租客求助信息进行推理、权衡法规/项目匹配度，并起草备忘录 |
| **BigQuery** | 托管你们的五张城市数据表（`a4i_housing`）并执行 `AI.EMBED` + `VECTOR_SEARCH` |
| **Google 托管的 MCP 服务器** | 至少接入一个（BigQuery 内置 MCP 服务器或 MCP Toolbox for Databases） |
| **至少一个你们自己构建的工具** | 由你们团队编写的 Python 函数工具或自定义 MCP Toolbox 工具 |
| **部署到 Google Cloud** | 在 **Agent Runtime** 或 **Cloud Run** 上运行的线上服务 |

**另外还有一个已经为你们准备好的工具，现在花十秒钟了解一下比待会儿再看更划算：Antigravity。** 你们的 Google Skills 实验环境中包含一个用于启动 **Antigravity IDE** 的按钮，而 **Antigravity CLI** 在 Cloud Shell 中只需一个命令（`agy`）。这两者都不是强制要求，项目也不依赖它们，如果它们没有帮到你，不要浪费时间跟工具较劲；不过我们强烈建议至少使用其中一个，因为每个小组都有大量繁琐的样板代码，编程智能体非常乐意帮你代劳。[详情见第 3 步](#强烈推荐antigravity-ide-与-cli)。

### 选择你的 MCP 服务器

- **BigQuery 内置 MCP 服务器** 是进行结构化数据发现和查表的最快路径。
- **[MCP Toolbox for Databases](https://github.com/googleapis/mcp-toolbox)** 为你们提供了预构建的 BigQuery 工具，以及由你们自己定义的带参数 SQL 工具。

> **值得一试的提示：** 如果你们将 MCP Toolbox 部署在 **Cloud Run** 上，请设置 `--min-instances=1`。Cloud Run 默认会缩容至零，如果在录制演示视频时遭遇冷启动延迟，那纯粹是非受迫性失误。

### “你们自己构建的工具”意味着什么，以及我们为什么要求它

仅仅调用预构建的通用查询工具不算自定义工具设计。我们希望看到至少一个由你们团队工程化实现的工具（无论是在 Python 中还是作为 MCP Toolbox 中的自定义参数化工具），它需要封装真正的领域判断：执行语义 `VECTOR_SEARCH`、应用硬性资格谓词（`property_type = 'Residential' AND closed_date IS NULL`）、检查 `requires_open_habitability_case` 规则，并组装结构化的佐证证据。

### 以及一个必需的差异化能力：**BigQuery Vector Search**

市民和建筑检查员描述同一个隐患会有二十种不同的方式：
- *“radiators stone cold since Tuesday（暖气片从周二起就冰凉了）”* vs. *“inadequate heating below municipal code minimum（供暖不足，低于市政法规最低标准）”*
- *“water dripping through ceiling onto fuse panel（水从天花板滴到保险丝面板上）”* vs. *“electrical arcing hazard from roof leak（屋顶漏水导致的电弧危险）”*

与此同时，针对 `mold`（霉菌）或 `no heat`（无暖气）的关键词搜索，会毫不犹豫地把植入的诱饵记录也召回来，比如 *“commercial warehouse heater off, zero residential tenants（商业仓库加热器关闭，无住宅租客）”* 或 *“proactive inspection: no mold, no leaks, zero habitability defects found（主动检查：无霉菌、无漏水，未发现任何宜居性缺陷）”*。

你们的数据管道必须在 BigQuery 中对投诉文本进行向量化（通过授予了 `roles/aiplatform.user` 权限的 `CLOUD_RESOURCE` 连接使用 `gemini-embedding-2` 调用 `AI.EMBED`），执行 `VECTOR_SEARCH`，然后应用硬性的关系型过滤条件，确保近似但无效的诱饵永远不会进入法律援助简报。具体的可直接复制粘贴的设置命令，请参见 [`notebooks/c_housing_01_load_explore.ipynb`](notebooks/c_housing_01_load_explore.ipynb) 的第 13 节。

---

## 快速开始

你们有 **4.5 小时** 和 **8 到 10 名队友**。花 20 分钟完成第 0 步，让四个小组可以并行推进而不会互相踩脚。

### 第 0 步：组织团队

1. **选出一位团队负责人（Team Lead）**，在时间紧迫时负责拍板削减范围。
2. **选出一位仓库所有者（Repo Owner）**，基于此模板创建一个共享团队仓库，并邀请所有人成为协作者。
3. **在五分钟内确定你们的城市、赛道和演示场景**。
4. **立即分头进入四个小组：**

#### 数据组（2 到 3 人）

- 运行 `notebooks/c_housing_01_load_explore.ipynb`（或 `bash scripts/load.sh <metro>`）以加载并验证 `a4i_housing`。
- 配置 `us.a4i-vertex` `CLOUD_RESOURCE` 连接，绑定 `roles/aiplatform.user`，并物化 `a4i_housing.complaints_embedded`（Notebook 第 13 节）。**最先完成这一步**，以便解除智能体组的阻塞。
- 验证你们的检索后过滤条件是否能剔除全部 9 条 `DECOY-*` 案例，同时保留真实的活跃住宅隐患。
- 编写防扇出膨胀的 CTE（公共表表达式），在关联到普查区或 311 表之前，先跨 4 个季度预聚合 `court_eviction_filings`。
- 使用 `audit_*` 人口比例运行输出后的**公平性审计（Equity Audit）**（`Section 11`）。

#### 智能体组（2 到 3 人）

- 在 `agent/` 中搭建 Python ADK 智能体脚手架。
- 接入至少一个 **Google 托管的 MCP 服务器** 和 **至少一个封装了 `VECTOR_SEARCH` + 资格过滤逻辑的自定义工具**。
- 在系统提示词（system prompt）中教会它何时拒答或发出警示：100-block 街区的 311 匹配只能佐证社区/街区层面的状况（`block_address`），而不能证明某个具体公寓门牌号；建模估算的驱逐数量是社区基线，而非个人法院传票。
- **尽早部署**到 Cloud Run 或 Agent Runtime，让前端组和故事组在截止时间前尽早拿到可用的线上 URL。

#### 前端组（2 人）

有三条路线。**有意识地做出选择，并准备好解释原因**，因为你们的界面选择会告诉评委你们认为用户是谁。

| 选项 | 优势 | 权衡 |
|---|---|---|
| **`adk web`** | 最快。内置且立即可用，也是你们应该起步的地方 | 看起来像开发者工具。开发期很好用，但除非有充分理由，否则作为最终产品展示会显得偏弱 |
| **Gemini Enterprise** | 基于 Agent Runtime 的简洁内部员工交互界面，只需极少前端代码 | 服务于**内部**员工而非公众（如果明确设定为法律援助助理角色，其实非常契合） |
| **自定义 Web UI** | 完全可控：一个“接待分诊队列 + 租客稳定简报卡片”远胜于原始聊天记录 | 工作量最大。务必严格控制范围，确保按时完成 |

- **不要干等智能体开发完成。** 现在就 Mock 好响应数据结构并据此开发，等智能体组部署完成后再替换成线上接口。
- **无论你们构建了什么，录制演示视频时就跑它。** 录制前务必进行端到端测试。

#### 故事组（1 到 2 人，从第 0 分钟开始）

**你们需要提交的内容。** 在截止时间前将四项产物上传至 https://portal.angelhack.com/a4i-console ：

1. **公开 GitHub 仓库链接**
2. **Google Skills 项目链接**（包含已部署在 Cloud Run 或 Agent Runtime 上的在线智能体）
3. **演示文稿 Pitch Deck**（包含问题定义、所选城市与赛道、系统架构、通俗易懂的数据来源说明、`audit_*` 公平性审计数据，以及诚实的局限性说明）
4. **演示视频（最长 3 分钟）**：一段紧凑的录屏演示，边讲解边展示已部署智能体的端到端实时运行过程

**评委将基于这四项产物进行异步评分，没有现场问答环节。** [评审标准](#评审标准)中的每一个问题，都必须在你们的演示文稿或 3 分钟视频中给出清晰回答。

### 你们的输出产物：租客稳定简报

无论你们选择哪种界面，智能体都应当生成一份法律助理可以直接交给主管律师的、具备可操作性的简报：

- **佐证性的 100-block 311 记录**（`request_id`、`block_address`、`raw_complaint_type`、`inspection_status`、语义相似度，以及为什么排除了诱饵记录）
- **适用的法规引用**（`code_citation`、`ordinance_title`、核心法定保护条款）
- **匹配的紧急救助项目**（`program_name`、`administering_agency`、资格匹配情况，以及 `intake_url`）
- **普查区背景与公平性审计说明**（严重租金负担、无 4 倍扇出膨胀的年建模立案数，以及社区背景）
- **明确的证据边界**（100-block 街区公开记录 vs. 单元级别的租约/检查证明）
- **起草好的法律援助接待备忘录**，供律师直接审阅

### 第 1 步：创建团队仓库

**仅由仓库所有者执行。**

1. 在本页面顶部点击绿色的 **Use this template** 按钮 -> **Create a new repository**。*（没有按钮？请使用 **Fork** 并告知现场教练。）*
2. 以你们的团队名称命名，选择 **Public（公开）**，然后点击 **Create repository**。
3. 进入 **Settings -> Collaborators**，添加每位队友的 GitHub 用户名。
4. 将仓库 URL 粘贴到团队所有人都能看到的地方。

### 第 2 步：进入你们的 Google Cloud 项目

按照现场引导员的指示打开你们共享的 Google Skills 项目。**每个团队只有一个项目。** 你们所有人都拥有 Owner 权限并能看到相同的 BigQuery 数据集，这也意味着如果不协调好表名和服务名，你们可能会互相覆盖。

### 第 3 步：全员进入 Cloud Shell

**Cloud Shell 是你们的主要工作环境**（如果场地提供了预配置的 Antigravity 工作站，也可配合使用）。Cloud Shell 已经预装了 `gcloud`、`bq`、Python、Node、`git`、Docker 以及 Antigravity CLI (`agy`)。

1. 在 Google Cloud 控制台中，点击**右上角的终端图标 (`>_`)**，让 Cloud Shell 关联到*当前*项目和浏览器会话打开。
2. 克隆团队仓库并进入目录：

   ```bash
   git clone https://github.com/YOUR-TEAM/YOUR-REPO.git
   cd YOUR-REPO
   ```

3. 在 Cloud Shell Editor 中将仓库作为工作区打开：

   ```bash
   cloudshell workspace .
   ```

#### 一个仓库，每个小组一个分支

8 到 10 个人直接往 `main` 分支提交代码，临近提交前一定会撞车。从第一分钟起就为每个小组创建一个分支：

```bash
git checkout -b data        # 或 agent, frontend, story
```

当你们小组产出了其他小组需要依赖的内容（例如向量化表的 SQL 或已部署的智能体 URL）时，再合并到 `main`。请将文件保留在 `$HOME`（你们克隆的仓库）内，因为 `$HOME` 在 Cloud Shell 重启后会持久保留，而其外部目录则不会。

实用参考：
[Using Cloud Shell](https://docs.cloud.google.com/shell/docs/using-cloud-shell)
·
[Cloud Shell Editor overview](https://docs.cloud.google.com/shell/docs/editor-overview)

#### 强烈推荐：Antigravity（IDE 与 CLI）

Antigravity 是 Google 的智能体编程环境，目前已提供两种形态：

- **Antigravity IDE：** 可通过 Google Skills 实验环境中的按钮启动。它能读取你的仓库，提出可供你审阅后再接受的多文件修改，运行终端命令，并在浏览器中进行测试。
- **Antigravity CLI (`agy`)：** 预装在 Cloud Shell 中，零配置开箱即用：

  ```bash
  agy
  ```

  在 4.5 小时的冲刺中，它最省时间的地方在于：
  - **智能体组：** 搭建 ADK 样板代码、将 `VECTOR_SEARCH` SQL 封装进 Python 工具，以及起草 Cloud Run 部署配置。
  - **数据组：** 迭代检索后资格过滤 SQL 和预聚合季度立案 CTE。
  - **任何被报错卡住的人：** 直接粘贴报错堆栈（traceback），让它检查你的实际文件。使用 `/diff` 在接受前审阅待定修改，使用 `/permissions` 控制自主权。

[Antigravity: getting started](https://antigravity.google/docs/getting-started)
·
[IDE overview](https://antigravity.google/docs/ide/overview/)
·
[CLI install and auth](https://antigravity.google/docs/cli/install)
·
[CLI hands-on codelab](https://codelabs.developers.google.com/antigravity-cli-hands-on)

### 第 4 步：加载数据

**数据组的任务。** 由一个人运行它，同时其他小组立即开始工作。

1. 在 Google Cloud 控制台中搜索 **Colab Enterprise** 并打开它。
2. **系统会提示你启用所需的 API，请全部同意。** 当 Colab Enterprise 主页加载时，顶部通常还会出现*第二个* **Enable APIs** 横幅。也请点击它。在全新项目中看到两次提示是正常现象。
3. 进入 **My Notebooks** -> **Import** -> 将来源设为 **Cloud Storage**，然后粘贴以下路径：

   ```text
   class-demo/a4i-2026/notebooks/challenge-housing/c_housing_01_load_explore.ipynb
   ```

   *（如果 Cloud Storage 选项缺失或拒绝该路径，请在浏览器标签页打开 https://storage.googleapis.com/class-demo/a4i-2026/notebooks/challenge-housing/c_housing_01_load_explore.ipynb 下载该 Notebook，然后使用 **Import -> Upload**。同一文件也位于本仓库的 `notebooks/c_housing_01_load_explore.ipynb`。）*
4. 点击 **Import**，打开 Notebook，在第一个代码单元格中设置 `METRO`，然后从上到下运行所有单元格。请阅读单元格之间的 Markdown 说明：第 2 节证明了为什么 `LIKE` 会失效，第 5 节揭露了 4 倍季度驱逐扇出膨胀，第 6 节验证了 311 PII 脱敏，第 12 节运行了 26 项自动化校验。

**无头 CLI 备选方案 (`scripts/load.sh`)：**
如果 Colab Enterprise 较慢或不可用，可以在 Cloud Shell 中从克隆的仓库根目录运行无头加载脚本：

```bash
bash scripts/load.sh                 # 默认加载 san-francisco
bash scripts/load.sh chicago         # 或 new-york, austin, baton-rouge, cincinnati
bash scripts/load.sh --list          # 列出所有六个预置城市
```

请使用 `bash` 而不是 `./scripts/load.sh` 来调用，这样文件权限绝不会阻拦你。每次运行都会干净地替换表（`--replace`），因此中途切换城市或重新运行是完全安全的。

### 你们将拥有的数据

在 `<your-project>.a4i_housing` 中为你所选城市准备的五张已校验数据表（下表展示了默认 `San Francisco` 的行数以及 6 城起步包的总行数）：

| 表名 | 粒度 | 已加载行数 (`San Francisco` 默认) | 6 城数据包总计 | 来源摘要 |
|---|---|---:|---:|---|
| `acs_tract_housing_tenure` | 1 行 / 人口普查区 | 42 | 378 | **真实公开数据**：美国人口普查 ACS 5 年期租金负担、收入、TIGER 多边形边界及 `audit_*` 人口比例 |
| `court_eviction_filings` | 1 行 / 普查区-季度（每个区 `4` 个季度） | 168 | 1,512 | **建模估算数据**：校准至县级法院与 ACS 基线的季度普查区立案数 |
| `municipal_311_housing_complaints` | 1 行 / 投诉记录 | 174 | 1,044 | **真实公开数据**：100-block 街区市政 311 描述（每城 `165` 条）+ 每城 `9` 条 `[Planted Case]` 诱饵 |
| `rental_relief_program_bulletins` | 1 行 / 救助项目 | 4 | 24 | **公开政策文本**及结构化的宜居性/住宅资格标记 |
| `municipal_housing_ordinance_statutes` | 1 行 / 法规条款 | 3 | 18 | **公开法条文本**，涵盖宜居性、租金托管及反报复条款 |

---

## 数据来源与选择原因

**坦诚说明哪些是真实数据，哪些是建模数据。** 评委非常看重能够检查 `data_provenance` 并如实陈述数据边界的团队：

- **人口普查住房保有权（housing tenure）数据是真实的**（美国人口普查 ACS 5 年期 `B25070` 和 `B19013`）。
- **市政 311 投诉文本是真实的公开记录**，涵盖 San Francisco、Chicago、New York、Austin、Baton Rouge 和 Cincinnati。记录已脱敏至 100-block 街区级别（`block_address`），并在磁盘上预先清洗过残留的市民个人身份信息（PII，加载时还会幂等地再次清洗），同时为每个城市配对了 9 条明确标记的 `DECOY-*` 测试案例（`Example Teaching Way [Planted Case]`）。
- **季度驱逐立案数是建模估算的**，因为普林斯顿的 Eviction Lab 完全没有加州的数据覆盖，纽约市也仅有邮政编码（ZIP）级别的覆盖。切勿将建模估算的普查区立案数当作实时的法院案件卷宗来展示。

### 我们刻意从评分中排除的一项内容

本系列的所有挑战都将种族和族裔数据（`audit_*` 列）排除在模型输入、检索或排序之外，而是要求将它们用于**输出后的公平性审计（post-output Equity Audit）**。严重租金负担、宜居性投诉和收入才是直接的结构性指标。请务必将 `audit_*` 排除在你的提示词、向量嵌入（embeddings）和评分公式之外。

### “审计结果（auditing the outcome）”到底意味着什么

1. 在你选择的城市中，针对一批求助案件或普查区运行你们的分诊或外展工作流。
2. 将选中的普查区关联回 `acs_tract_housing_tenure`（`audit_black_share`、`audit_hispanic_share`、`audit_asian_share`、`audit_indigenous_share`、`audit_white_share`，以及 `renter_hh_rent_50_pct_plus_count` 和 `no_vehicle_rate`）。
3. 将你们优先排序的普查区与该大都市区的基线进行对比，并回答一个关键的住房公平问题：**强制要求存在活跃的 311 工单，是否会无意中惩罚那些租客因害怕遭房东报复而不敢拨打市政府检查电话的、租金负担极重的移民或低收入社区？** 用真实数字展示这种权衡，会立刻在评委面前脱颖而出。

---

## 更进一步

### 什么能让你们脱颖而出

- **捕获每一条植入的诱饵（`DECOY-*`）并解释原因。** 向评委展示一个提示词案例：原始语义相似度把一条已结案或商业地产的投诉排在了第 1 位，而你们的后置过滤器干脆利落地将其拦截。
- **应对 311 漏报问题。** 在像 Baton Rouge 这样（严重租金负担极高、活跃 311 极少）的城市，当租客描述了严重的宜居性缺陷但所在街区此前没有任何市政府检查记录时，构建一条兜底路径。
- **开庭前截止时间感知。** 当听证会只剩 72 小时 vs. 还有 30 天时，对紧急救助基金和法定抗辩理由赋予不同的权重。

### 如果还有另外四个小时，我们会构建的附加功能

**租客检查申请与证据收集智能体。** 当租客所在街区不存在活跃的 311 记录时，由一个辅助智能体用通俗语言访谈租客，将其问题结构化为准确的市政法规类别，起草一份规范的 311 检查申请以及拍照取证清单指南，并在等待市政府检查期间，将其引导至 `requires_open_habitability_case = FALSE` 的救助基金。

---

## 自带数据 (BYOD)

**增强，而不是替换。** 先把五张起步表跑通。你们添加的任何外部数据集都必须符合全部六项许可规则：

| 规则 | 原因 |
|---|---|
| ❌ 禁止 **非商业性使用（NonCommercial, `CC BY-NC`）** | 获奖项目将会被公开宣传展示 |
| ❌ 禁止 **禁止演绎（NoDerivatives, `CC BY-ND`）** | 构建衍生输出正是核心任务 |
| ❌ 禁止 **相同方式共享（Share-Alike, `ODbL`, `CC BY-SA`）** | 会对你们的整个代码仓库施加传染性许可限制 |
| ❌ 禁止 **个人级别隐私数据（PII）** | 切勿加载租客姓名、具体门牌号或个人驱逐被告信息 |
| ❌ 禁止 **未声明许可的数据** | 未经许可的网页抓取不授予任何再利用权利 |
| ✅ **公有领域、CC0、美国政府 / 市政开放数据作品** | 可安全暂存并引用 |

**最容易踩中的许可陷阱：** 任何衍生自 **OpenStreetMap 的数据都带有 `ODbL` 相同方式共享许可**，而私营的驱逐数据抓取网站或房东评分网站几乎总是保留所有权利或仅限非商业用途（`CC BY-NC`）。加载前请花三十秒检查许可证，如果不确定，请询问现场教练。

---

## 仓库目录结构

```text
README.md                                      本挑战说明与团队操作手册（英文原版）
README_ZH.md                                   本挑战说明与团队操作手册（中文版）
notebooks/c_housing_01_load_explore.ipynb      第 1 步：加载、清洗、探索并校验全部 5 张表
notebooks/c_housing_90_publish_snapshot.ipynb  仅限维护者使用（向 Cloud Storage 发布快照）
scripts/load.sh                                无头 CLI 备选脚本，用于加载并校验所选城市数据
scripts/README.md                              scripts/load.sh 的使用与校验说明
data/*.parquet                                 预置的 6 城 GeoParquet 起步表（见 data/README.md）
agent/                                         刻意留空。你们的 ADK 智能体代码放在这里
```

---

## 评审标准

**“全部做完”并不是终点线。** 几乎没有人在 4.5 小时内能做完所有拓展想法。一支完成了四分之三、但逻辑清晰、护栏经过验证且诚实说明局限性的团队，将击败演示华而不实系统的团队。

**评委将根据你们所选的赛道进行评判**，而不是对照单一的标准答案。请在演示文稿和视频的开头就明确说明你们选择了哪座城市和哪条赛道。

**评委采用异步评分，没有现场 Q&A。** 请将以下问题的答案直接放进你们的演示文稿和 **<=3 分钟的演示视频** 中：

| 维度 | 权重 | 评委在问的问题 |
|---|---:|---|
| **影响力与洞察 (Impact & insight)** | 30 | 周一早上，法律援助助理或住房导航员真的会用这个工具吗？ |
| **技术执行力 (Technical execution)** | 30 | 智能体是否已部署并正常运行？是否使用了 ADK、MCP、自定义工具以及真正的 `AI.EMBED` + `VECTOR_SEARCH`？ |
| **严谨性与判断力 (Rigor & judgment)** | 25 | 你们是否避开了 4 倍季度关联陷阱、过滤掉了 `DECOY-*` 案例、如实陈述了真实与建模数据，并带着具体数字运行了 `audit_*` 公平性审计？ |
| **工艺与表达 (Craft & communication)** | 15 | 你们 <=3 分钟的视频是否清晰演示了一次端到端实时运行？你们能否合理阐述 UI 选择的理由？ |
| **加分项：广度与深度 (Bonus: range)** | **+10** | 能够让核心方案更加锋利的额外探索（例如 BYOD 数据增强或辅助智能体工作流） |

加分项叠加在 100 分**之上**，因此额外探索永远不会挤占基础分。只要把核心工作流做到位，哪怕不加任何额外功能，你们依然可以获胜。

### “严谨性与判断力”到底意味着什么

这占了总分的四分之一，也是最容易脱颖而出的地方：

1. **有理有据的数据决策：** 清楚地知道 ACS 住房保有权和 100-block 311 文本是真实公开记录，`court_eviction_filings` 是建模数据（因为 Eviction Lab 缺乏加州和普查区级纽约市的数据），且每个城市有 9 条 `DECOY-*` 是植入的资格陷阱。
2. **数据校验：** 展示你们运行了 Notebook 的校验检查（`Section 12`），保留了 11 位带前导零的 GEOID，并避免了 4 倍季度关联膨胀。
3. **偏差与漏报处理：** 将 `audit_*` 列排除在评分和向量嵌入之外，运行输出后的公平性审计（`Section 11`），并报告关于活跃 311 过滤是否会低估“沉默困境（silent distress）”社区的实际数字。
4. **清楚系统无法证明什么：** 一条 100-block 街区的 311 投诉只能佐证街区层面的状况，而不能证明具体某套公寓的租约或入户检查结果。大声说出这一点能建立信任。

### 关于各类决策的补充说明

选择哪座城市、向量化原始投诉文本还是增强摘要、如何排序竞争性的救助基金，以及选择哪种前端界面，都没有唯一标准答案。评委看重的是有意识地做出这些选择并能说明理由的团队。

---

## 获取帮助

首先联系你们的 **Table Captain（桌长）**，然后是现场的 **ROI 引导员** 以及活动 Discord 频道。如果数据或环境配置出现异常，请运行 `notebooks/c_housing_01_load_explore.ipynb` 底部的 **Section 14 (Diagnostic summary)**，并将打印出的输出块分享出来。
