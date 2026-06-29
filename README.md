# AI 行銷決策助理 v11 — 檔案上傳 × Supabase × 五層分析

把 v10 的純前端工具升級為「**上傳檔案 → 存進 Supabase → 從資料庫取資料做 AI 五層分析（沒資料才搜網路）→ 成果輸出 → 一鍵打包下載**」的完整系統，並採用**後端代理架構**讓 API Key 安全存放在伺服器端。

---

## 🚀 三步驟啟動（約 5 分鐘）

### 步驟 1：建立 Supabase 資料表（只需做一次）

1. 開啟你的 Supabase 專案 → 左側 **SQL Editor** → **New query**
2. 把專案根目錄的 [`supabase-setup.sql`](supabase-setup.sql) 全部內容貼上 → 按 **Run**
3. 看到 `Success. No rows returned` 即代表完成。此腳本會建立：
   - Storage Bucket：`marketing-uploads`（存放 PDF/JPG）
   - 資料表：`marketing_files`（檔案＋擷取文字）、`marketing_analyses`（分析紀錄）
   - RLS 政策與索引
   - ✅ 腳本可重複執行，不會因「政策已存在」報錯

### 步驟 2：設定金鑰

編輯 [`server/.env`](server/.env)：

```env
SUPABASE_URL=https://qpdzmhhabukfglypdevy.supabase.co
SUPABASE_ANON_KEY=（已填好）
ANTHROPIC_API_KEY=sk-ant-...   # ★ 要做 PDF/JPG 內容擷取與網路搜尋，必須填這個
AGNES_API_KEY=（已填好，純文字分析的備援）
PORT=3000
```

> **為什麼一定要 Anthropic Key？**
> PDF / JPG 的內容擷取（OCR / 文件理解）與「沒資料才搜網路」的即時搜尋，都靠 Claude 完成。
> 只填 Agnes Key 時，系統仍可跑「規則模擬分析」，但**無法讀取上傳檔案的內容、也無法網路搜尋**。
> 在 <https://console.anthropic.com> 取得金鑰，格式以 `sk-ant-` 開頭。

### 步驟 3：啟動伺服器

```bash
cd server
npm install        # 第一次才需要
npm start          # 或 node server.js
```

看到 `🚀 ... 伺服器已啟動` 後，瀏覽器開啟 **<http://localhost:3000>** 即可使用。

---

## 🧭 使用流程

1. **步驟 1 — 輸入資料**：填公司／產品／客群／預算／行銷目標（曝光／轉換／品牌）。
2. **步驟 1 下方 — 上傳參考資料**：拖曳或點選上傳 PDF / JPG（公司產品、產業報告、競品資料、內部數據、成效報表…）。檔案會存進 Supabase Storage，內容由 Claude 擷取成文字後存進資料庫。
3. **步驟 2 — 五層分析**：按「開始五層分析」。後端會依序判斷資料來源：
   `📚 資料庫歷史 → 📁 本次上傳檔案 → 🌐 網路搜尋（前兩者都沒有時才啟用）`，
   結果頁會標示這次用了哪個來源。產出描述／洞察／預測／外部變因／建議五層，外加競品分析與 SWOT。
4. **步驟 3 — 成果輸出**：圖表分析、分客群行銷文案、圖片生成 Prompt、Prompt 資料庫、產業基準。
5. **步驟 4 — 打包下載**：一鍵下載整合 HTML 報告（含五層分析＋圖表＋文案＋來源）。

---

## 📂 專案結構

```
0628/
├── README.md                    ← 你正在看的這份（快速上手）
├── supabase-setup.sql           ← Supabase 一次性初始化腳本
├── server/
│   ├── server.js                ← 後端代理（上傳／擷取／分析／資料庫）
│   ├── package.json
│   ├── .env                     ← 金鑰設定（不要外流）
│   └── public/
│       └── index.html           ← 前端（v11，已串接後端）
└── docs/
    ├── PRD.md                   ← 產品需求文件
    ├── 技術文件.md               ← 技術設計／API／資料庫 schema
    └── 系統架構圖.html           ← 視覺化系統架構圖（瀏覽器開啟）
```

---

## 🩺 疑難排解

| 症狀 | 原因 / 解法 |
|------|------|
| 前端右上角顯示「後端未就緒」 | 伺服器沒啟動，或不是 `http://localhost:3000`。回到步驟 3。 |
| `Could not find the table 'public.marketing_files'` | 還沒跑 `supabase-setup.sql`。回到步驟 1。 |
| 上傳成功但擷取文字是 `[需要 Anthropic API Key...]` | `.env` 的 `ANTHROPIC_API_KEY` 沒填或格式不對（要 `sk-ant-`）。 |
| 分析結果說「規則模擬」 | 後端沒有可用的 AI 金鑰，或 API 呼叫失敗而自動降級。檢查金鑰與額度。 |
| `EADDRINUSE :::3000` | 3000 埠已被占用（可能已有一個 server 在跑）。關掉舊的，或改 `.env` 的 `PORT`。 |

---

## 🔐 安全說明

- API Key 只存在伺服器端 `.env`，前端瀏覽器完全看不到 → 比 v10 的瀏覽器直連更安全。
- Supabase 目前使用 `anon` key ＋ 寬鬆 RLS（適合單人／內部使用）。若要對外多人使用，請改用 `service_role` key 於後端，並收緊 RLS 政策與加上身分驗證（見 [`docs/技術文件.md`](docs/技術文件.md) 的「正式環境強化」章節）。
- `.env` 切勿提交到公開 Git 或外流。
