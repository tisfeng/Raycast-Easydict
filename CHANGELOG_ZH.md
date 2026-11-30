# `Easydict` 更新日志

## [v3.7.0] - 2026-11-30

### ✨ 新特性

- 新增 **Search Selected Text** 命令，会在 Raycast 获取焦点前读取选中文本并发起全新查询。在窗口未关闭时通过快捷键查询新选区，可直接替换当前结果（直接再次唤起 **Search Word** 通常只会回到上一次界面）。若当前未选中任何文本，则会重新打开上一次查询并恢复当时手动选择的目标语言（保留 30 分钟，清空搜索框时立即清除；开启查询缓存时也会随 **Clear Query Cache** 一并清除）。
  - 感谢 [@d3faulter](https://github.com/d3faulter)！
- 支持在 **Manage Providers** 中直接启用或停用内置词典与翻译服务。在此修改的状态会覆盖扩展设置中的对应开关（标签旁显示 `*`）；切换回与扩展设置一致或选择 **Follow Extension Settings** 即可清除覆盖，API Key 及其他选项仍保留在扩展设置中。
  - 感谢 [@RUSRUSHB](https://github.com/RUSRUSHB)！

### 🐞 修复

- 更新 `@deeplx/core`，修复 DeepLX 翻译失效的问题。
- 修正百度翻译对斯洛伐克语、马来语、斯洛文尼亚语、印地语、高棉语和老挝语的语种代码，并停止向百度发送不支持的蒙古语查询。

## [v3.6.0] - 2026-11-24

### ⚠️ 行为变更

- 移除了腾讯云机器翻译（TMT）的文本翻译和语种识别。若要使用腾讯翻译，请在 **Manage Providers** 添加 **Tencent TokenHub** 预设，并填写独立的 TokenHub API Key。默认模型为 `hy-mt2-lite`。此前保存的腾讯翻译仍可在 **Favorite Words** 中查看。

### ✨ 新特性

- 新增 **Wiktionary Dictionary**，无需 API 密钥，可补充英语与丹麦语等语言对的词典查询。查英语单词时会显示可用的目标语言译文，并为作为回退的英文释义加上标注。词条可包含国际音标、发音录音、词形变化和用法示例。设置界面现在会显示三个内置词典的开关。Wiktionary 默认关闭，可在扩展设置中启用。
  - 感谢 [@d3faulter](https://github.com/d3faulter)！

## [v3.5.0] - 2026-10-02

### ✨ 新特性

#### Windows OCR 截图翻译

- **OCR Translate** 现已支持 Windows：框选屏幕区域，使用系统内置的 Windows OCR 引擎在本地识别文字，并在 Easydict 中查询。如需识别 Windows 显示语言以外的语言，请在 Windows 设置中安装对应的 OCR 语言包。
- 新增 **Select OCR Language** 命令，可将某个已安装的 Windows OCR 语言固定为使用语言；默认的 **Automatic (Windows profile)** 会使用 Windows 语言设置中的 OCR 语言。

感谢 [@duckieeeduck](https://github.com/duckieeeduck) 提供 Windows 版原始实现（[raycast/extensions#30884](https://github.com/raycast/extensions/pull/30884)）！

### 🐞 修复

- Query Cache、AI Query Cache、AnkiConnect URL 和 Anki Deck 不再出现在首次运行的偏好设置表单中。这些均为可选设置，留空时会回退到默认值。

## [v3.4.0] - 2026-10-01

### ✨ 新特性

#### 收藏单词添加到 Anki

- 在收藏单词中新增 **Add to Anki** 和 **Add All to Anki** 操作，通过 AnkiConnect 插件把卡片发送到 Anki。卡片包含单词、音标、发音音频、翻译和词典释义。
- 可以通过新增的 **Add Favorites to Anki Automatically** 设置自动同步收藏单词到 Anki（默认关闭）。删除收藏不会删除对应的 Anki 卡片。

感谢 [@cassieliang6709](https://github.com/cassieliang6709) 贡献此功能！

### 💎 改进

- 优化内容页渲染：单词与音标改用可自然换行的文本排版，取代固定尺寸图片；收藏详情不再重复显示语言方向。
- 当 **Query Cache** 与 **AI Query Cache** 均为 **Off** 时隐藏 **Clear Query Cache**（此时没有缓存可清除）。
- 收藏数据无法读取时可以选择恢复或导出，而不是直接丢弃。

### 🐞 修复

- 修复 **Requery All Services** 的快捷键冲突：朗读相关操作保留 `Cmd+R` / `Cmd+Shift+R`，**Requery All Services** 改用 `Cmd+Option+R`（Windows 为 `Ctrl+Alt+R`）。
  - 感谢 [@qizidog](https://github.com/qizidog)
- 修正塞尔维亚语偏好别名（`sr` → `sr-Latn`）的解析。
- AI Provider 从不受支持的 JSON 输出回退时，保持正在进行的查询继续运行。
- Provider 目录刷新时，保持 AI 模型加载状态。

## [v3.3.0] - 2026-09-19

### ✨ 新特性

#### 可选查询缓存

- 新增已完成的词典查询和翻译结果的本地缓存，可分别通过 **Query Cache** 和 **AI Query Cache** 设置。两项默认均为 **Off**，可选择 **Words Only** 或 **All Text** 模式。
- 当任一缓存设置允许缓存当前输入时，语言检测也可复用已确认的检测结果。
- 缓存结果会显示时钟标识。可使用 **Requery All Services** 重新查询所有服务、**Regenerate AI Result** 重新生成单个 AI Provider 的结果，或使用 **Clear Query Cache** 清除查询缓存。

### 💎 改进

- 优化结果预览、详情页和收藏内容的排版，让标题、音标和翻译方向更清晰，并用紧凑表格展示简短的单词译文、词形和短语。
- Google 翻译现在支持完整翻译超过 1,830 字符的长文本，并保留段落换行。

### 🐞 修复

- 修复旧网页翻译接口导致的 Google 翻译失败。
- 启用 **Flags are not languages** 后，收藏列表会显示语言代码，便于区分源语言和目标语言。

## [v3.2.0] - 2026-09-09

### ⚠️ 行为变更

#### 🆕 自定义 AI Provider

- 现在可通过 Raycast AI 或任意 OpenAI 兼容端点接入 LLM，用于翻译和查词。
- **旧设置自动迁移。** 打开 Search Word 或 Manage Providers 时，已配置的 OpenAI 和 Gemini 设置会转换为普通 AI Provider，保留连接配置、启用状态和排序。已导入 Provider 的修改会保留；此前已退出的 Provider 不会重新创建。
- **AI Provider 统一在 Manage Providers 管理。** 旧 Extension Settings 仅保留为导入来源，不再运行独立服务。编辑、禁用或删除 AI Provider 不会恢复旧服务；如需重新复制旧配置，可使用 **Add from Legacy OpenAI/Gemini Settings…**，新副本初始为禁用状态。
- **Provider 排序现在统一由 Manage Providers 管理。** 内置和 AI Provider 共用同一顺序，可通过 **Move Up**/**Move Down** 或 macOS 的 Cmd+Shift+Up/Down、Windows 的 Ctrl+Shift+Up/Down 调整。**Legacy Service List Order** 仅在新顺序保存前负责初始化。

### ✨ 新特性

#### AI 词典结果

- 每个配置都可在 Word & Term Results 中选择 Plain Translation 或 AI-Generated Dictionary Entry。
- 词典模式仅用于单词和术语，其他输入仍使用普通翻译。新建 Provider 或修改连接相关配置后会默认提供 Test & Save，同时仍可选择 Save Without Testing。JSON 输出模式会根据预设选择默认值。若端点明确不支持原生 JSON 输出，会自动切换为基于提示词的输出并显示提示；遇到格式异常的输出会自动重试一次而不修改当前设置。生成词典结果可能耗时较长。

#### 汉字笔顺

- 可在实时查询或已收藏的翻译结果中选择 **Show Stroke Order**，查看汉字笔顺图。
  - 感谢 [@MagEk1511](https://github.com/MagEk1511)

## [v3.1.0] - 2026-08-12

### ✨ 新特性

- 新增收藏单词功能，支持保存翻译结果并在收藏列表中查看和管理。
  - 感谢 [@TTsWorld](https://github.com/TTsWorld)

### 🔧 维护

- 更新项目依赖项。

## [v3.0.0] - 2026-08-11

### ⚠️ 行为变更

- 移除了内置的系统代理检测与转发机制。如果您依赖操作系统的代理设置，请开启 **Raycast → Settings → Advanced → Use System Proxy Settings**。
- 将 **Play Text** 重命名为 **Read Text**。快捷键变更为 `Cmd+R`，并为 **Read Result Text** 增加了独立的快捷键：`Cmd+Shift+R`。

### ✨ 新特性

- 新增 Windows 平台支持，包含原生的 TTS 语音合成与跨平台音频播放能力。
- 新增繁体中文作为 DeepL 目标语言支持。
- 新增选项：支持隐藏语言选择和标题中的国家/地区 emoji。
- 为腾讯和火山翻译的语言检测功能新增了独立的开关选项，以便更好地管理 API 额度。

### 💎 改进

#### 架构与性能

- 全面重构底层架构，提升可维护性、扩展性与长期稳定性。
- 重构音频系统，统一管理下载、播放与语音合成逻辑。
- 重组项目结构，通过移除不必要的依赖并使用原生实现替代，进一步减小插件体积。

#### 翻译体验

- 优化 OpenAI 翻译提示词，以更少的 token 消耗提供更好的翻译质量。
- 改进有道词典的格式化逻辑。
- 优化 Linguee 的 HTML 解析逻辑。
- 提升跨翻译提供商的语言处理一致性。

#### 开发者体验

- 改进项目文档和仓库组织。
- 引入自动文档生成，保持语言支持表格与代码实现的一致性。
- 改进构建工具链与开发自动化。

### 🐞 修复

- 修复扩展从后台恢复时，搜索文本偶尔会闪现的历史遗留问题。
- 修复必应翻译在特定边界情况下因递归过深导致的查询失败，并解决并发请求中的竞态问题。
- 修复部分词典连续播放音频时产生的播放冲突与缓存覆盖问题。
- 修复 DeepLX 翻译始终失败的问题。
- 修复格鲁吉亚语虽然能在偏好设置中选择但无法正常翻译的问题，已在内部补全了对该语言的完整支持。
- 修复了包含单引号的文本发送给 Apple Translate 时被错误转义的问题。

## [v2.11.3] - 2026-05-15

### 💎 改进

- 优化类型安全。
- 更新依赖，提升稳定性。

### 🐞 修复

- 移除密码字段的默认值，防止运行时类型不匹配。

## [v2.11.2] - 2026-04-13

### 💎 改进

- 移除 `crypto-js` 和 `qs` 依赖，简化火山翻译。
- 用 `nano-staged` 替换 `lint-staged`。
- 更新依赖，提升稳定性。

### 🐞 修复

- 支持 OpenAI 推理模型的 `max_completion_tokens` 参数。

## [v2.11.1] - 2026-02-16

### 💎 改进

- 在语言设置中加入挪威语（"no"）。
- 更新依赖，提升稳定性。

## [问题修复] - 2025-07-09

- 移除未使用的 Icon 文件。

## [v2.11.0] - 2025-07-09

### ✨ 新功能

- 添加 DeepLX 翻译支持。
- 添加 Gemini 翻译支持。

### 💎 改进

- 更新依赖并优化稳定性。

## [v2.10.2] - 2025-02-28

### ✨ 新特性

- 将 API Key 输入框控件由 `textfield` 替换为 `password` 类型。https://github.com/raycast/extensions/pull/17214

## [v2.10.1] - 2025-01-12

### 🐞 修复

- 更新有道翻译 API，修复翻译失败的问题。
- 将 Bing 重试次数上限设为 3 次，避免过多重试。

## [v2.9.3] - 2024-09-13

### 🐞 修复

- 修复了 Bing 语种识别 API 失败，导致查询过程卡住的问题。https://github.com/raycast/extensions/issues/14357

## [v2.9.2] - 2024-08-25

### 💎 优化

- 支持 HTTP OpenAI API endpoint，感谢 [rookiezn](https://github.com/rookiezn) 的 PR。
- 支持设置 OpenAI 模型，默认为 `gpt-4o-mini`。
- DeepL 翻译支持阿拉伯语。
- 移除了已废弃的内置 DeepL API key。
- 移除了对有道翻译官方 API 的支持，现默认只使用网页 API。

### 🐞 修复

- 修复了 argument 参数可能丢失问题。https://github.com/tisfeng/Raycast-Easydict/pull/63

## [v2.9.1] - 2024-01-08

### 💎 优化

- 支持自定义 OpenAI API URL，感谢 [liyaodong](https://github.com/liyaodong) 的 PR。
- 优化了语种识别功能，添加百度语种识别为默认选项。

## [v2.9.0] - 2023-05-17

### ✨ 新功能

- 添加了 OCR 截图翻译命令，感谢 [aidevjoe](https://github.com/aidevjoe) 的 PR。

![](https://github-production-user-asset-6210df.s3.amazonaws.com/25194972/238993145-9dbe2fbb-8407-49bc-8909-adb0515e850e.png)

## [v2.8.2] - 2023-04-25

### 🐞 修复

- 修复了 OpenAI 翻译可能丢失首字符的问题。
- 修复了 OpenAI 默认未启用代理的问题。

## [v2.8.1] - 2023-03-28

### 🐞 修复

- 修复请求 OpenAI 翻译时可能报错崩溃的问题。

## [v2.8.0] - 2023-03-17

### ✨ 新功能

- 支持 OpenAI 翻译。

![OpenAI](https://user-images.githubusercontent.com/25194972/225886686-b99e5a97-6269-489d-b0bb-40be6d7d1d32.png)

## [v2.7.3] - 2023-02-28

### 💎 优化

- 当使用 Easydict 作为 Fallback Command 时，使用用户输入文本作为查询词（而不是选中文本）。

## [v2.7.2] - 2023-01-17

### 🐞 修复

- 修复了 Bing 翻译失败问题。

## [v2.7.1] - 2023-01-08

### 💎 优化

- 优化了系统代理的获取方式。

### 🐞 修复

- 修复了一些已知问题。

## [v2.7.0] - 2022-12-16

### 💎 优化

- 优化单词考试收录等级显示，改用 tag 标签显示。

### 🐞 修复

- 修复了 arguments 查询时，输入文本不显示问题。

## [v2.6.2] - 2022-11-02

### 🐞 修复

- 修复了 DeepL 翻译额度超支时出现意外错误提示的问题。

## [v2.6.1] - 2022-10-26

### 💎 优化

- 优化代码。
- 更新 README。

### 🐞 修复

- 修复了最新版 Raycast 1.42.0 在 arguments 为空时会导致扩展崩溃的问题。

## [v2.6.0] - 2022-10-18

### ✨ 新功能

- 新增支持了 [Arguments](https://developers.raycast.com/information/arguments)。
- 新增支持了乌克兰语等 25 种语言，总计支持 48 种语言。

![arguments-1666060638](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/arguments-1666060638.png)

![hello-1666060655](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/hello-1666060655.png)

![Ukrainian-1666061433](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Ukrainian-1666061433.png)

### 💎 优化

- 优化了多行文本翻译时详情页面的显示效果。
- 详情页面添加了 `Copy Text` 和打开网页查询的动作。

### 🐞 修复

- 修复了一些已知问题。

## [v2.5.0] - 2022-10-12

### ✨ 新功能

- 新增支持有道现代汉语词典。

![yi-1665582552](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/yi-1665582552.png)

![ai-1665582591](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/ai-1665582591.png)

![ai-1665582690](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/ai-1665582690.png)

### 💎 优化

- 优化了动作列表，修改默认的 return 动作为 `Copy Text`。
- 修改 Linguee 默认支持系统代理。
- 修改所有列表都支持“Show More Details”。

### 🐞 修复

- 修复了许多已知问题。

## [v2.4.1] - 2022-10-02

### 💎 优化

- 优化了语种识别。
- 优化了 DeepL 翻译体验，默认使用系统代理（若有的话）。

### 🐞 修复

- 修复了谷歌翻译报错问题，默认使用系统代理。

> 注意 ⚠️：由于目前谷歌翻译中国版无法使用，只能使用国际版，因此需要走代理才能继续使用谷歌翻译。

## [v2.4.0] - 2022-09-29

### ✨ 新功能

- 新增支持字节跳动旗下的 [火山翻译](https://translate.volcengine.com/translate)。
- 新增支持火山语种识别。
- 支持在子页面查看更多详情内容（快捷键 'Cmd + M'）。

![volcano-1664442567](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/volcano-1664442567.png)

![detail-1664443083](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/detail-1664443083.png)

![showMore-1664440735](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/showMore-1664440735.png)

![easydict-2-1664439977](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-2-1664439977.png)

### 💎 优化

- 优化了语种识别的速度和准确度。
- 隐私改进：除 Google 和 Bing 语种识别默认开启外（无需 key，不会记录个人信息！），其它语种识别仅在用户开启对应的翻译引擎时才启用。

### 🐞 修复

- 修复了播放 web 有道单词发音可能失败问题。
- 修复了一些 macOS 13.0 Ventura Beta 版本兼容性问题。

## [v2.3.1] - 2022-09-25

### 💎 优化

- 优化了图标显示。

### 🐞 修复

- 修复了获取有道翻译 cookie 可能失败导致崩溃的问题。
- 修复了 web 有道词典某些情况下不显示释义问题。

## [v2.3.0] - 2022-09-20

### ✨ 新功能

- 添加 [Bing Translator](https://www.bing.com/translator) 支持。
- 添加 Bing 语种识别。

![Bing-1663603058](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Bing-1663603058.png)

### 💎 优化

- 优化了启动速度，飞一般的感觉～
- 优化了语种识别的速度和准确度。

### 🐞 修复

- 修复了一些已知问题。

## [v2.2.0] - 2022-09-12

### ✨ 新功能

- 添加有道词典维基百科释义。
- 添加 Linguee 单词音标和收录考试类型。

### 🐞 修复

- 修复了 Web 有道翻译可能会出现错误 toast 的问题。

![Swift-1662903813](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/Swift-1662903813.png)

## [v2.1.0] - 2022-09-03

### ✨ 新功能

- 添加实验性功能：新的有道词典和有道翻译 API，可以在没有 AppKey 的情况下使用。
- 新的中英有道词典，支持显示更丰富的释义内容。
- 支持自由排序，可以任意调整词典或翻译结果显示顺序。

![优雅 -1662172376](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/优雅-1662172376.png)

## [v2.0.0] - 2022-08-20

### ✨ 新功能

- 添加支持 Linguee 词典，支持 19 种查询语言。
- 添加谷歌语种识别和百度语种识别。
- 支持系统代理。
- 新增置顶显示打开当前查询网络词典、翻译 action。
- 支持查询单词时，同时显示词典和翻译内容。
- 新增显示查询语言 from-to，如 English🇺🇸 --> Chinese-Simplified🇨🇳。

![easydict-2](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-2-1661158964.png)

### 💎 优化

- 重构了项目代码结构。
- 提升了自动识别语言的精度。
- 使用了新的有道词典网页。

### 🐞 修复

- 修复了许多已知问题。

## [v1.4.1] - 2022-08-01

### 💎 优化

- 新增是否显示 Open In Eudic 选项，默认开启。
- 改进了 DeepL 请求错误时的处理，增加超出翻译限额的提示。

### 🐞 修复

- 修复了从网页下载的 Eudic 没有被正确识别的 Bug。

## [v1.4.0] - 2022-07-27

### ✨ 新特性

- 支持 Google 翻译。

![Google](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-6-1658584161.png)

### 🐞 修复

- 修复了一个网络翻译可能会导致崩溃的问题。

## [v1.3.1] - 2022-07-21

### 🐞 修复

- 修复了可能多次显示更新日志提示的问题。
- 修复了有道翻译请求异常错误未处理问题。

## [v1.3.0] - 2022-07-20

### ✨ 新特性

- 支持 DeepL 翻译。
- 支持手动排序翻译结果显示。

![easydict-5](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/easydict-5-1658309785.png)

### 💎 改进

- 使用了一些新的 icon 去适配 `raycast` 新 API。

### 🐞 修复

- 修复了删除输入框文本会导致重复查询选中文本问题。
- 修复了动作按钮渲染时会闪烁显示 “✨ New Version Released” 问题。

## [v1.2.0] - 2022-07-04

### ✨ 新特性

- 支持苹果🍎系统翻译，需搭配快捷指令食用。（请查看 [如何在 Easydict 中使用 macOS 🍎 系统翻译？](https://github.com/tisfeng/Raycast-Easydict/blob/main/docs/%E5%A6%82%E4%BD%95%E5%9C%A8Easydict%E4%B8%AD%E4%BD%BF%E7%94%A8macOS%F0%9F%8D%8E%E7%B3%BB%E7%BB%9F%E7%BF%BB%E8%AF%91.md)）
- 支持苹果🍎系统语言识别。
- 添加查看最近版本更新日志功能。

![Apple](https://camo.githubusercontent.com/276cfc7149fe09b1e67357f970e1aeb72cb5a73e4458f5b0c4b820297ca50ff0/68747470733a2f2f692e696d6775722e636f6d2f686e57656c644b2e6a7067)

### 💎 优化

- 改用腾讯、百度、有道等翻译服务自家的 logo，增加图标辨识度。
- 优化取词查询的响应速度。
- 优化自动识别输入文本语言的速度和准确度。

## [v1.1.0] - 2022-06-20

### ✨ 新特性

- 支持腾讯文本翻译服务。
- 支持获取最前窗口应用中的选中文本，改用划词查询替代剪贴板查询。
- 在偏好设置中新增开关选项，允许手动开启或关闭部分翻译服务。
- 在偏好设置中新增自动播放发音选项，开启后查到单词（`word`）会自动朗读。

### 💎 改进

- 提升请求响应速度。
- 提升输入文本语种识别准确度，优先使用腾讯语种识别 API。
- 优化长文本翻译结果的展示效果。
- 优化文本发音功能。
- 优化单词音标显示。
- 改进翻译接口异常的处理方式。

### 🐞 修复

- 修复了在线词典链接始终为中英互查的问题，现已支持根据不同语种自动切换。

## [v1.0.0] - 2022-06-16

### ✨ 新特性

- 支持有道词典，以及有道、百度和彩云翻译 API。
- 充分利用有道词典 API：提供丰富的查词信息，包括基本释义、发音、考试词频、多词性释义、词形与时态变化、网络释义和网络短语。
- 支持自动查询剪贴板文本，默认开启。
- 如果 Mac 上安装了[欧路词典](https://apps.apple.com/us/app/eudic-%E6%AC%A7%E8%B7%AF%E8%AF%8D%E5%85%B8/id434350458?l=zh&mt=12)，支持一键打开并快速查词。

![](https://raw.githubusercontent.com/tisfeng/ImageBed/main/uPic/AhuT70-1658411805.jpg)
