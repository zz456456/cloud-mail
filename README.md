<p align="center">
    <img src="doc/demo/logo.png" width="80px" />
    <h1 align="center">Cloud Mail</h1>
    <p align="center"><strong>基于 Cloudflare 的一站式邮箱服务平台</strong></p>
    <p align="center">
        <a href="https://www.cloudflare.com/" target="_blank">
            <img src="https://img.shields.io/badge/Cloudflare-F38020?labelColor=F38020&amp;color=F38020&amp;logo=cloudflare&amp;logoColor=white" alt="Cloudflare" />
        </a>
        <a href="https://github.com/maillab/cloud-mail/releases" target="_blank" >
            <img src="https://img.shields.io/github/v/release/maillab/cloud-mail?logo=github&amp;logoColor=white" alt="releases" />
        </a>
        <a href="https://github.com/maillab/cloud-mail/tree/main?tab=MIT-1-ov-file" target="_blank" >
            <img src="https://img.shields.io/badge/license-MIT-green" />
        </a>  
    </p>
    <p align="center" >
        <a href="https://skymail.ink">在线演示</a> · <a href="https://docs.skymail.ink">部署文档</a> ·
        <a align="center"><a href="README-en.md">English</a> | 简体中文 | <a href="README-ja.md">日本語</a></a>
    </p>
    <p align="center">
        <a href="https://trendshift.io/repositories/20459" target="_blank" >
            <img src="https://trendshift.io/api/badge/repositories/20459" alt="trendshift" >
        </a>
        <a href="https://hellogithub.com/repository/1b1da1f9ae4c4175baa3d762b4e0ba41" target="_blank">
            <img src="https://api.hellogithub.com/v1/widgets/recommend.svg?rid=1b1da1f9ae4c4175baa3d762b4e0ba41" alt="HelloGitHub" />
        </a>
    </p>
</p>


## 项目简介

只需要一个域名，就可以创建多个不同的邮箱，类似各大邮箱平台，本项目支持部署到 Cloudflare Workers ，降低服务器成本，搭建自己的邮箱服务

## 项目展示

| ![](/doc/demo/demo.jpg)  | ![](/doc/demo/demo1.jpg) |
|--------------------------|--------------------------|
| ![](/doc/demo/demo2.jpg) | ![](/doc/demo/demo3.jpg) |


## 推荐项目

<table>
  <tr>
    <td valign="middle">
      <a href="https://github.com/pixtalelab/pixtale">
        <img width="30" src="https://img.022335.xyz/logo.png" alt="Pixtale" align="middle">
      </a>
    </td>
    <td valign="middle">
      <a href="https://github.com/pixtalelab/pixtale">Pixtale</a>
    </td>
    <td valign="middle">
      一个自托管云存储相册应用
    </td>
  </tr>
</table>

## 功能介绍

- **💰 低成本使用**： 可部署到 Cloudflare Workers 降低服务器成本

- **💻 响应式设计**：响应式布局自动适配PC和大部分手机端浏览器

- **📧 邮件发送**：集成 Cloudflare Email 和 Resend 发送邮件，支持群发

- **🛡️ 管理员功能**：可以对用户，邮件进行管理，RABC权限控制对功能及使用资源限制

- **📦 附件收发**：支持收发附件，使用R2对象存储保存和下载文件

- **🔔 邮件推送**：接收邮件后可以转发到TG机器人或其他服务商邮箱

- **📡 开放API**：支持使用API批量生成用户，多条件查询邮件 

- **🔢 验证码识别**：使用Workers AI，自动识别邮件验证码 

- **📈 数据可视化**：使用ECharts对系统数据详情，用户邮件增长可视化显示

- **🎨 个性化设置**：可以自定义网站标题，登录背景，透明度

- **🤖 人机验证**：集成Turnstile人机验证，防止人机批量注册

- **📜 更多功能**：正在开发中...



## 批量创建邮箱

- 在「用户列表」点击「＋」→「批量创建」，可创建独立登录的邮箱账号。需要添加用户权限。选择角色后，可为每个账号生成随机密码，或指定统一密码。请在关闭窗口前复制并妥善保存账号和密码。
- 在收件箱的邮箱列表点击「＋」→「批量创建」，可给当前账号添加多个地址。系统会检查域名权限、邮箱配额和人机验证。暂停后可继续，已创建的地址会保留。

每次可生成 1 至 10,000 个候选地址。管理员创建独立账号时，每批最多 100 个，最多并行处理 3 批。个人邮箱在关闭添加人机验证时，每批最多创建 100 个地址并同时生成所选链接。开启验证或按次数验证时，仍按原规则逐个检查。可暂停后在当前窗口继续，关闭页面前请先导出结果。个人地址仍受角色配额和人机验证限制。连续编号支持设置前缀、起始编号和最少位数，例如前缀为 team、起始编号为 8、位数为 3 时，将生成 team008、team009、team010 等邮箱名。也可以选择随机字母、随机数字或两者混合，随机部分长度可设为 4 至 32 位。提交前可预览完整地址。已有或已注销的地址会跳过，不会自动补足。

选择「自定义模板」可自由组合固定文字、连续编号和随机字符。例如 `shop-{seq:4}-{letters:3}` 可生成 `shop-0001-kpz`。域名单独选择，无需写入模板。

- `{seq:4}` 按起始编号递增，至少补齐 4 位，位数可设为 1 至 10。
- `{letters:3}`、`{digits:4}`、`{mixed:6}` 分别生成小写字母、数字或字母数字组合，位数可设为 1 至 32。
- 固定部分支持英文字母、数字、点、下划线和短横线。生成的邮箱名最长 64 位。无编号时，模板必须有足够多的不同组合。

如需批量导出收件链接，在任一批量创建表单勾选「同时生成收件链接」，选择链接可查看的内容。新链接永久有效，默认仅显示验证码。创建成功后，在关闭结果页前点击「复制邮箱和链接」或「导出 TXT」。每行使用四个短横线分隔邮箱和链接，文件不含密码。

```text
test@example.com----https://mail.example.com/api/receive/<随机令牌>
```

导出只包含本次创建且已取得链接的邮箱。跳过的邮箱保留原链接。重复导出不会更换链接。个人邮箱生成链接失败时，可点击「补生成缺失的链接」。持有文件的人可以免登录读取链接内容，请妥善保管。

沿用现有 Cloudflare Workers 和 D1 配置，更新时一并发布前端和 Worker。

## JSON 收件链接

在收件箱的邮箱列表中点击目标地址的齿轮，选择「收件链接」。选择「仅验证码」或「邮件正文和验证码」，生成并复制链接。新链接永久有效，默认仅显示验证码。旧版限时链接仍按原期限失效，需要永久链接时请重新生成。

浏览器打开链接或使用 GET 请求 `https://mail.example.com/api/receive/<随机令牌>`，即可获取 JSON。每次请求只返回生成链接后、北京时间当天发往该地址的最新一封邮件。每天北京时间零点换日，原收件箱保留历史邮件。尚无符合条件的邮件时，`messages` 为空数组。刷新链接可查看新邮件。以下是邮件模式的示例。

```json
{
  "email": "team001@example.com",
  "mode": "mail",
  "expiresAt": null,
  "messages": [
    {
      "id": 123,
      "receivedAt": "2026-12-14 02:00:00",
      "code": "012345",
      "sender": "service@example.org",
      "subject": "邮箱验证",
      "body": "您的验证码是 012345",
      "truncated": false
    }
  ]
}
```

- 永久链接的 `expiresAt` 为 `null`，旧版限时链接使用 Unix 秒，`receivedAt` 使用 UTC。邮件正文以纯文本返回，最多 12,000 字符，不含附件。仅验证码模式只返回最新一封的 id、receivedAt、code。若最新一封未识别到验证码，`messages` 为空数组，不会显示旧验证码。识别结果可能有遗漏。
- **持有链接即可读取，无需登录。** 链接可能出现在浏览器历史或请求日志中，请勿公开。每个地址只保留一个有效链接，完整链接仅在生成时显示。重新生成或撤销后，旧链接返回 HTTP 404。
- 前端与 Worker 一起发布，首次打开收件链接设置或批量生成链接时自动在已有 D1 中创建 receive_link 表，表中只保存令牌哈希。

## 技术栈

- **平台**：[Cloudflare Workers](https://developers.cloudflare.com/workers/)

- **Web框架**：[Hono](https://hono.dev/)

- **ORM：**[Drizzle](https://orm.drizzle.team/)

- **前端框架**：[Vue3](https://vuejs.org/) 

- **UI框架**：[Element Plus](https://element-plus.org/) 

- **邮件发送：** [Cloudflare Email](https://developers.cloudflare.com/email-service/) / [Resend](https://resend.com/)

- **缓存**：[Cloudflare KV](https://developers.cloudflare.com/kv/)

- **数据库**：[Cloudflare D1](https://developers.cloudflare.com/d1/)

- **文件存储**：[Cloudflare R2](https://developers.cloudflare.com/r2/)

## 目录结构

```
cloud-mail
├── mail-worker                    # worker后端项目
│   ├── src
│   │   ├── api                    # api接口层
│   │   ├── const                  # 项目常量
│   │   ├── dao                    # 数据访问层
│   │   ├── email                  # 邮件处理接收
│   │   ├── entity                 # 数据库实体
│   │   ├── error                  # 自定义异常
│   │   ├── hono                   # web框架配置、拦截器、全局异常等
│   │   ├── i18n                   # 语言国际化
│   │   ├── init                   # 数据库缓存初始化
│   │   ├── model                  # 响应体数据封装
│   │   ├── security               # 身份权限认证
│   │   ├── service                # 业务服务层
│   │   ├── template               # 消息模板
│   │   ├── utils                  # 工具类
│   │   └── index.js               # 入口文件
│   ├── pageckge.json              # 项目依赖
│   └── wrangler.toml              # 项目配置
│
├── mail-vue                       # vue前端项目
│   ├── src
│   │   ├── axios                  # axios配置
│   │   ├── components             # 自定义组件
│   │   ├── echarts                # echarts组件导入
│   │   ├── i18n                   # 语言国际化
│   │   ├── init                   # 入站初始化
│   │   ├── layout                 # 主体布局组件
│   │   ├── perm                   # 权限认证
│   │   ├── request                # api接口
│   │   ├── router                 # 路由配置
│   │   ├── store                  # 全局状态管理
│   │   ├── utils                  # 工具类
│   │   ├── views                  # 页面组件
│   │   ├── app.vue                # 入口组件
│   │   ├── main.js                # 入口js
│   │   └── style.css              # 全局css
│   ├── package.json               # 项目依赖
└── └── env.release                # 项目配置
```

## 许可证

本项目采用 [MIT](LICENSE) 许可证	


## 交流

[Telegram](https://t.me/cloud_mail_tg)



