-- =====================================================
-- AI 行銷決策助理 v11 — Supabase 資料庫初始化腳本
-- 請在 Supabase Dashboard → SQL Editor 中執行此腳本
-- =====================================================

-- 1. 建立 Storage Bucket（存放上傳的 PDF/JPG 檔案）
INSERT INTO storage.buckets (id, name, public)
VALUES ('marketing-uploads', 'marketing-uploads', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Storage RLS 政策（允許匿名上傳與讀取）
-- 先 DROP 再 CREATE，確保此腳本可重複執行不報錯
DROP POLICY IF EXISTS "Allow public uploads" ON storage.objects;
CREATE POLICY "Allow public uploads" ON storage.objects
  FOR INSERT TO anon WITH CHECK (bucket_id = 'marketing-uploads');

DROP POLICY IF EXISTS "Allow public reads" ON storage.objects;
CREATE POLICY "Allow public reads" ON storage.objects
  FOR SELECT TO anon USING (bucket_id = 'marketing-uploads');

DROP POLICY IF EXISTS "Allow public deletes" ON storage.objects;
CREATE POLICY "Allow public deletes" ON storage.objects
  FOR DELETE TO anon USING (bucket_id = 'marketing-uploads');

-- 3. 建立上傳檔案資料表
CREATE TABLE IF NOT EXISTS marketing_files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  filename TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'jpg', 'jpeg', 'png')),
  file_url TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size INTEGER,
  extracted_text TEXT,
  category TEXT DEFAULT 'general',
  org_name TEXT,
  tags TEXT[],
  uploaded_at TIMESTAMPTZ DEFAULT now()
);

-- 4. 建立分析紀錄資料表
CREATE TABLE IF NOT EXISTS marketing_analyses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  org_name TEXT,
  product TEXT,
  industry TEXT,
  goal TEXT,
  input_data JSONB,
  analysis_result JSONB,
  file_ids UUID[],
  data_sources TEXT[],
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. 啟用 RLS 並設定政策
ALTER TABLE marketing_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketing_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for marketing_files" ON marketing_files;
CREATE POLICY "Allow all for marketing_files" ON marketing_files
  FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for marketing_analyses" ON marketing_analyses;
CREATE POLICY "Allow all for marketing_analyses" ON marketing_analyses
  FOR ALL TO anon USING (true) WITH CHECK (true);

-- 6. 建立索引加速查詢
CREATE INDEX IF NOT EXISTS idx_files_org ON marketing_files (org_name);
CREATE INDEX IF NOT EXISTS idx_files_category ON marketing_files (category);
CREATE INDEX IF NOT EXISTS idx_analyses_org ON marketing_analyses (org_name);
CREATE INDEX IF NOT EXISTS idx_analyses_product ON marketing_analyses (product);
CREATE INDEX IF NOT EXISTS idx_analyses_created ON marketing_analyses (created_at DESC);
