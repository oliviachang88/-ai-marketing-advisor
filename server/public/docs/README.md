# AI 行銷決策助理 v11

> 上傳公司資料（PDF/JPG）→ 存入 Supabase → AI 五層分析 → 打包下載報告

檔案上傳 × Supabase 資料庫 × 五層分析 × 後端代理架構

---

## ✨ 功能特色

- 📁 **檔案上傳** — 支援 PDF / JPG / PNG，拖曳即上傳，存入 Supabase 雲端
- 🔍 **智慧取材** — 分析時自動依「資料庫歷史 → 上傳檔案 → 網路搜尋」三層優先序
- 🧠 **五層分析** — 描述 / 洞察 / 預測 / 外部變因 / 建議，依行銷目標切換指標
- 🔒 **後端代理** — API Key 安全存於伺服器端，前端零金鑰
- 📦 **一鍵打包** — 下載完整 HTML 決策報告（含圖表、文案、Prompt）

---

## 🚀 快速開始

### 1. 安裝依賴
```bash
cd server
npm install
```

### 2. 設定環境變數
編輯 `server/.env`，填入你的 API Key：
```env
SUPABASE_URL=https://qpdzmhhabukfglypdevy.supabase.co
SUPABASE_ANON_KEY=你的_anon_key
ANTHROPIC_API_KEY=sk-ant-你的金鑰   # 建議填，否則無法擷取檔案文字
AGNES_API_KEY=sk-你的金鑰           # 備用 AI
PORT=3000
```

### 3. 初始化資料庫（只需做一次）
1. 登入 [Supabase Dashboard](https://supabase.com/dashboard)
2. 選擇你的專案 → 左側選單 **SQL Editor**
3. 把 `supabase-setup.sql` 全文貼上 → 按 **Run**

### 4. 啟動
```bash
node server.js
```
瀏覽器開啟 👉 http://localhost:3000

---

## 📖 操作流程

| 步驟 | 動作 |
|------|------|
| 1️⃣ 輸入資料 | 填寫產品/客群資訊，上傳參考檔案（PDF/JPG） |
| 2️⃣ 五層分析 | 點「開始五層分析」，AI 依資料庫/上傳/網路產出分析 |
| 3️⃣ 成果輸出 | 查看圖表、文案、圖片 Prompt |
| 4️⃣ 打包下載 | 一鍵下載完整 HTML 報告 |

---

## 🗂️ 專案結構

```
0628/
├── supabase-setup.sql      # Supabase 初始化腳本
├── docs/                   # 文件（PRD、技術文件、架構圖）
└── server/
    ├── .env                # 環境變數（勿外流）
    ├── server.js           # 後端伺服器
    └── public/index.html   # 前端頁面
```

---

## 🔑 上傳檔案的內容類型

可上傳以下行銷決策相關資料，AI 會擷取內容並用於分析：

- 公司產品資料
- 產業報告
- 競品資料
- 市場報告
- 公司內部數據
- 成效報表

---

## ⚙️ 系統需求

- Node.js ≥ 18
- Supabase 專案（免費版即可）
- Anthropic 或 Agnes AI 的 API Key

---

## 🆘 常見問題

**Q：出現「Could not find table 'marketing_files'」？**
A：還沒執行 `supabase-setup.sql`，請到 Supabase Dashboard 的 SQL Editor 執行。

**Q：檔案上傳後沒有擷取到文字？**
A：檔案文字擷取需要 Anthropic API Key，請在 `.env` 填入 `ANTHROPIC_API_KEY`。

**Q：前端顯示「後端離線」？**
A：後端伺服器沒啟動，請執行 `node server.js`。

**Q：Port 3000 被占用？**
A：改 `.env` 的 `PORT`，或關閉占用該埠的程式。

---

## 📄 相關文件

- [PRD（產品需求文件）](PRD.md)
- [技術文件](技術文件.md)
- [系統架構圖](系統架構圖.html)（瀏覽器開啟）

---

## 🔐 安全提醒

- `.env` 含 API Key，**切勿**上傳到公開的 git repo
- 正式多人營運前，建議加上使用者驗證與更嚴格的 Supabase RLS 政策
