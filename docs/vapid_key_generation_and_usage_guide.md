# VAPID 密钥对生成与使用说明

Web Push 协议通过 **VAPID（Voluntary Application Server Identification，RFC 8292）** 身份验证机制，确保只有持有对应私钥的应用服务器才能向浏览器推送服务发送消息。

---

## 1. VAPID 公私钥的生成方法

VAPID 密钥是一对基于 **P-256（prime256v1）** 椭圆曲线的密钥，必须编码为 **无填充的 Base64URL** 字符串。以下是三种最常用的生成方式：

### 方法一：使用 `web-push` 命令行一键生成（最推荐）

无需全局安装，直接通过 `npx` 执行：

```bash
npx web-push generate-vapid-keys
```

执行后终端会直接输出一对符合规范的密钥：

```text
=======================================

Public Key:
BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U

Private Key:
UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls

=======================================
```

### 方法二：使用 Node.js 内置 `crypto` 模块生成（零依赖）

如果不想安装任何第三方包，可以直接运行一段 Node.js 脚本（Node 16+ 支持 `base64url` 编码）：

```bash
node -e "
const crypto = require('crypto');
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});
const pubJwk = publicKey.export({ format: 'jwk' });
const privJwk = privateKey.export({ format: 'jwk' });

// 未压缩 P-256 公钥格式为 0x04 || x || y（共 65 字节）
const rawPub = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.from(pubJwk.x, 'base64url'),
  Buffer.from(pubJwk.y, 'base64url'),
]);

console.log('VAPID_PUBLIC_KEY :', rawPub.toString('base64url'));
console.log('VAPID_PRIVATE_KEY:', privJwk.d);
"
```

### 方法三：使用 OpenSSL 命令行生成

在安装了 OpenSSL 的 Linux / macOS / Git Bash 环境中：

```bash
openssl ecparam -name prime256v1 -genkey -noout -out vapid_private.pem
openssl ec -in vapid_private.pem -outform DER | tail -c +8 | head -c 32 | base64 | tr '/+' '_-' | tr -d '='
openssl ec -in vapid_private.pem -pubout -outform DER | tail -c 65 | base64 | tr '/+' '_-' | tr -d '='
rm -f vapid_private.pem
```

*(第一行输出为 Private Key，第二行输出为 Public Key)*

---

## 2. VAPID 公私钥在项目中的分工与使用

生成密钥对后，公钥和私钥在系统中的流向完全不同：

### 2.1 公钥（`VAPID_PUBLIC_KEY`）—— 绑定浏览器订阅

1. **存放位置**：
   * 前端 `.env.local` 中的 `VITE_VAPID_PUBLIC_KEY`
   * Worker 本地 `.dev.vars` 和线上 Secrets 中的 `VAPID_PUBLIC_KEY`
2. **使用时机**：
   * 用户在前端页面点击“确认订阅”时，前端将 Base64URL 格式的公钥转换为 `Uint8Array`，传给 `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`。
   * 浏览器推送服务（如 FCM / Mozilla Autopush / WNS）会记录该订阅与这把公钥的绑定关系。

### 2.2 私钥（`VAPID_PRIVATE_KEY`）—— 签发推送请求

1. **存放位置**：
   * **仅存放在后端**：Worker 本地的 `.dev.vars` 和 Cloudflare 线上 Secrets（`npx wrangler secret put VAPID_PRIVATE_KEY`）。
   * **安全红线**：私钥绝对不能写入前端代码或 `VITE_` 开头的环境变量中。
2. **使用时机**：
   * 当 Cloudflare Durable Object 的 `alarm()` 到点触发时，Worker 使用私钥和 `VAPID_SUBJECT`（如 `mailto:admin@example.com`）签发一个有效期短（如 12 小时）的 `ES256` JWT，放进 `Authorization: vapid t=<JWT>, k=<PUBLIC_KEY>` 请求头中，同时用订阅对象里的 `p256dh` 与 `auth` 对提醒内容进行 `aes128gcm` 加密后发往 `subscription.endpoint`。
   * 浏览器推送服务收到请求后，用之前绑定的公钥验证 JWT 签名；验证通过后才会将推送下发到用户的 PC 浏览器。

---

## 3. 常见注意事项

* **更换密钥的影响**：一旦替换了线上使用的 `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`，此前用旧公钥创建的浏览器 `PushSubscription` 将无法再用新私钥推送（推送服务会返回 `401` 或 `403`）。此时需要在前端重新订阅更新存储的订阅对象。
* **格式校验**：确保复制密钥时没有多出空格或换行符；公钥解码后固定为 **65 字节**（以 `0x04` 开头，Base64URL 字符串通常为 87 个字符），私钥解码后固定为 **32 字节**（Base64URL 字符串通常为 43 个字符）。