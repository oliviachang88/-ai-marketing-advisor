require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.jpg', '.jpeg', '.png'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error('只接受 PDF、JPG、PNG 格式'));
  }
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

function getAnthropicKey() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (key && key.startsWith('sk-ant-')) return key;
  return null;
}

function getAgnesKey() {
  return process.env.AGNES_API_KEY || '';
}

// ==================== AI Call Functions ====================

async function callClaude(systemPrompt, userPrompt, maxTokens, enableSearch, contentBlocks) {
  const key = getAnthropicKey();
  if (!key) throw new Error('ANTHROPIC_API_KEY 未設定或格式錯誤');

  const tools = enableSearch ? [{ type: 'web_search_20250305', name: 'web_search' }] : undefined;

  const userContent = [];
  if (contentBlocks && contentBlocks.length > 0) {
    userContent.push(...contentBlocks);
  }
  userContent.push({ type: 'text', text: userPrompt });

  const body = {
    model: 'claude-sonnet-4-6',
    max_tokens: maxTokens || 4000,
    system: systemPrompt,
    messages: [{ role: 'user', content: userContent }],
    ...(tools ? { tools } : {})
  };

  const resp = await fetchWithRetry(() =>
    fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    }), 2);

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Claude API ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const data = await resp.json();
  const textBlocks = (data.content || []).filter(b => b.type === 'text').map(b => b.text);
  if (!textBlocks.length) throw new Error('Claude 回應中沒有文字內容');
  return textBlocks.join('');
}

async function callAgnes(systemPrompt, userPrompt, maxTokens) {
  const key = getAgnesKey();
  if (!key) throw new Error('Agnes API Key 未設定');

  const resp = await fetchWithRetry(() =>
    fetch('https://apihub.agnes-ai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key
      },
      body: JSON.stringify({
        model: 'agnes-2.0-flash',
        max_tokens: maxTokens || 4000,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    }), 2);

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Agnes API ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const data = await resp.json();
  const text = data.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('Agnes 回應中沒有文字內容');
  return text;
}

async function callAI(systemPrompt, userPrompt, maxTokens, enableSearch, contentBlocks) {
  if (getAnthropicKey()) {
    return await callClaude(systemPrompt, userPrompt, maxTokens, enableSearch, contentBlocks);
  }
  if (getAgnesKey()) {
    return await callAgnes(systemPrompt, userPrompt, maxTokens);
  }
  throw new Error('未設定任何 AI API Key（請設定 ANTHROPIC_API_KEY 或 AGNES_API_KEY）');
}

const RETRYABLE = [429, 502, 503, 504];
async function fetchWithRetry(fn, maxRetries) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const resp = await fn();
      if (resp.ok || !RETRYABLE.includes(resp.status) || attempt >= maxRetries) return resp;
      await new Promise(r => setTimeout(r, Math.pow(2, attempt) * 1500));
    } catch (err) {
      if (attempt >= maxRetries) throw err;
      await new Promise(r => setTimeout(r, Math.pow(2, attempt) * 1500));
    }
  }
}

// ==================== File Upload & Text Extraction ====================

app.post('/api/upload', upload.array('files', 10), async (req, res) => {
  try {
    const files = req.files;
    if (!files || files.length === 0) return res.status(400).json({ error: '未選擇檔案' });

    const orgName = req.body.orgName || '';
    const category = req.body.category || 'general';
    const results = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
      const timestamp = Date.now();
      const safeName = `${timestamp}_${file.originalname.replace(/[^a-zA-Z0-9._一-鿿-]/g, '_')}`;
      const storagePath = `uploads/${safeName}`;

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('marketing-uploads')
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype,
          upsert: false
        });

      if (uploadError) {
        console.error('Supabase Storage upload error:', uploadError);
        results.push({ filename: file.originalname, error: uploadError.message });
        continue;
      }

      const { data: urlData } = supabase.storage
        .from('marketing-uploads')
        .getPublicUrl(storagePath);

      const fileUrl = urlData.publicUrl;

      let extractedText = '';
      try {
        extractedText = await extractTextFromFile(file.buffer, ext, file.mimetype);
      } catch (extractErr) {
        console.error('Text extraction error:', extractErr.message);
        extractedText = `[文字擷取失敗: ${extractErr.message}]`;
      }

      const { data: dbData, error: dbError } = await supabase
        .from('marketing_files')
        .insert({
          filename: file.originalname,
          file_type: ext,
          file_url: fileUrl,
          storage_path: storagePath,
          file_size: file.size,
          extracted_text: extractedText,
          category: category,
          org_name: orgName
        })
        .select()
        .single();

      if (dbError) {
        console.error('DB insert error:', dbError);
        results.push({ filename: file.originalname, error: dbError.message });
      } else {
        results.push({
          id: dbData.id,
          filename: dbData.filename,
          file_type: dbData.file_type,
          file_url: dbData.file_url,
          file_size: dbData.file_size,
          category: dbData.category,
          extracted_text_preview: (extractedText || '').slice(0, 200),
          uploaded_at: dbData.uploaded_at
        });
      }
    }

    res.json({ success: true, files: results });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: err.message });
  }
});

async function extractTextFromFile(buffer, ext, mimetype) {
  const base64 = buffer.toString('base64');

  if (!getAnthropicKey()) {
    return '[需要 Anthropic API Key 才能擷取檔案文字內容]';
  }

  const content = [];

  if (ext === 'pdf') {
    content.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: base64 }
    });
  } else {
    const mediaType = mimetype || (ext === 'png' ? 'image/png' : 'image/jpeg');
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data: base64 }
    });
  }

  content.push({
    type: 'text',
    text: '請完整擷取此文件中的所有文字內容，包括表格、數據、圖表中的文字。如果是圖片，請描述圖片內容並擷取所有可見文字。保持原始結構，使用換行和縮排來呈現層級關係。只輸出擷取到的內容，不要加任何前言或說明。'
  });

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': getAnthropicKey(),
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 8000,
      messages: [{ role: 'user', content }]
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Claude extraction API ${resp.status}: ${errText.slice(0, 200)}`);
  }

  const data = await resp.json();
  return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
}

// ==================== File Management ====================

app.get('/api/files', async (req, res) => {
  try {
    const orgName = req.query.orgName || '';
    let query = supabase
      .from('marketing_files')
      .select('id, filename, file_type, file_url, file_size, category, org_name, uploaded_at, extracted_text')
      .order('uploaded_at', { ascending: false })
      .limit(50);

    if (orgName) query = query.eq('org_name', orgName);

    const { data, error } = await query;
    if (error) throw error;

    const files = (data || []).map(f => ({
      ...f,
      extracted_text_preview: (f.extracted_text || '').slice(0, 300),
      extracted_text: undefined
    }));

    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/files/:id', async (req, res) => {
  try {
    const { data: file, error: findErr } = await supabase
      .from('marketing_files')
      .select('storage_path')
      .eq('id', req.params.id)
      .single();

    if (findErr) throw findErr;

    if (file?.storage_path) {
      await supabase.storage.from('marketing-uploads').remove([file.storage_path]);
    }

    const { error: delErr } = await supabase
      .from('marketing_files')
      .delete()
      .eq('id', req.params.id);

    if (delErr) throw delErr;

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== Data Retrieval (DB → Upload → Web) ====================

async function getRelevantData(orgName, product, industry) {
  const sources = [];
  let contextText = '';

  // 1. Check database for historical analyses
  const { data: analyses } = await supabase
    .from('marketing_analyses')
    .select('*')
    .or(`org_name.ilike.%${orgName}%,product.ilike.%${product}%`)
    .order('created_at', { ascending: false })
    .limit(3);

  if (analyses && analyses.length > 0) {
    sources.push('database_history');
    contextText += '\n\n=== 歷史分析紀錄 ===\n';
    for (const a of analyses) {
      contextText += `[${a.created_at}] ${a.product} (${a.goal})\n`;
      if (a.analysis_result?.descriptive) {
        contextText += `摘要: ${String(a.analysis_result.descriptive).slice(0, 500)}\n`;
      }
    }
  }

  // 2. Check uploaded files for this org
  const { data: files } = await supabase
    .from('marketing_files')
    .select('filename, category, extracted_text, uploaded_at')
    .or(`org_name.ilike.%${orgName}%,org_name.is.null`)
    .order('uploaded_at', { ascending: false })
    .limit(10);

  if (files && files.length > 0) {
    const filesWithText = files.filter(f => f.extracted_text && f.extracted_text.length > 50);
    if (filesWithText.length > 0) {
      sources.push('uploaded_files');
      contextText += '\n\n=== 已上傳的參考資料 ===\n';
      for (const f of filesWithText) {
        contextText += `\n--- 檔案: ${f.filename} (類別: ${f.category}) ---\n`;
        contextText += f.extracted_text.slice(0, 3000) + '\n';
      }
    }
  }

  // 3. If no data found, flag for web search
  if (sources.length === 0) {
    sources.push('web_search');
  }

  return { sources, contextText };
}

// ==================== Analysis Endpoint ====================

app.post('/api/analyze', async (req, res) => {
  try {
    const { inputData, systemPrompt, userPrompt } = req.body;
    if (!inputData) return res.status(400).json({ error: '缺少輸入資料' });

    const { sources, contextText } = await getRelevantData(
      inputData.orgName,
      inputData.product,
      inputData.industry
    );

    const enableSearch = sources.includes('web_search');

    let enhancedUserPrompt = userPrompt;
    if (contextText) {
      enhancedUserPrompt = `${userPrompt}\n\n【以下為資料庫中已有的相關資料，請優先參考這些資料進行分析】\n${contextText}`;
    }

    if (sources.includes('web_search') && !sources.includes('uploaded_files') && !sources.includes('database_history')) {
      enhancedUserPrompt += '\n\n【注意】資料庫中沒有找到相關歷史資料或上傳檔案，請使用網路搜尋工具取得最新市場資訊進行分析。';
    }

    const raw = await callAI(systemPrompt, enhancedUserPrompt, 4000, enableSearch);

    // Save analysis to DB
    try {
      const analysisJson = extractJson(raw);
      await supabase.from('marketing_analyses').insert({
        org_name: inputData.orgName,
        product: inputData.product,
        industry: inputData.industry,
        goal: inputData.goal,
        input_data: inputData,
        analysis_result: analysisJson,
        data_sources: sources
      });
    } catch (saveErr) {
      console.error('Failed to save analysis:', saveErr.message);
    }

    res.json({ result: raw, sources });
  } catch (err) {
    console.error('Analysis error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==================== AI Proxy Endpoints ====================

app.post('/api/ai/call', async (req, res) => {
  try {
    const { systemPrompt, userPrompt, maxTokens, enableSearch } = req.body;
    const raw = await callAI(systemPrompt, userPrompt, maxTokens || 2000, enableSearch);
    res.json({ result: raw });
  } catch (err) {
    console.error('AI call error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/copies', async (req, res) => {
  try {
    const { systemPrompt, userPrompt } = req.body;
    const raw = await callAI(systemPrompt, userPrompt, 1400, false);
    res.json({ result: raw });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ai/prompts', async (req, res) => {
  try {
    const { systemPrompt, userPrompt } = req.body;
    const raw = await callAI(systemPrompt, userPrompt, 900, false);
    res.json({ result: raw });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== History ====================

app.get('/api/analyses', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('marketing_analyses')
      .select('id, org_name, product, industry, goal, data_sources, created_at')
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;
    res.json({ analyses: data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/analyses/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('marketing_analyses')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== Health Check ====================

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    hasAnthropicKey: !!getAnthropicKey(),
    hasAgnesKey: !!getAgnesKey(),
    supabaseUrl: process.env.SUPABASE_URL ? 'configured' : 'missing',
    provider: getAnthropicKey() ? 'Claude (Anthropic)' : getAgnesKey() ? 'Agnes AI' : 'none'
  });
});

// Fallback: serve index.html for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ==================== Helper ====================

function extractJson(text) {
  let t = text.trim();
  t = t.replace(/```json/gi, '').replace(/```/g, '').trim();
  const firstObj = t.indexOf('{');
  const firstArr = t.indexOf('[');
  let start;
  if (firstObj === -1 && firstArr === -1) start = -1;
  else if (firstObj === -1) start = firstArr;
  else if (firstArr === -1) start = firstObj;
  else start = Math.min(firstObj, firstArr);
  if (start >= 0) {
    const isArr = t[start] === '[';
    const end = isArr ? t.lastIndexOf(']') : t.lastIndexOf('}');
    if (end > start) t = t.slice(start, end + 1);
  }
  t = t.replace(/,(\s*[}\]])/g, '$1');
  try {
    return JSON.parse(t);
  } catch (e) {
    console.error('JSON parse error:', e.message, '\nInput:', t.slice(0, 500));
    return null;
  }
}

// ==================== Start Server ====================

app.listen(PORT, () => {
  console.log(`\n🚀 AI 行銷決策助理 v11 伺服器已啟動`);
  console.log(`   http://localhost:${PORT}`);
  console.log(`\n📦 Supabase: ${process.env.SUPABASE_URL ? '已設定' : '❌ 未設定'}`);
  console.log(`🔑 Anthropic: ${getAnthropicKey() ? '已設定' : '❌ 未設定（將使用 Agnes AI）'}`);
  console.log(`🔑 Agnes AI: ${getAgnesKey() ? '已設定' : '❌ 未設定'}`);
  console.log(`\n💡 請確保已在 Supabase Dashboard 執行 supabase-setup.sql`);
  console.log(`   然後在瀏覽器開啟 http://localhost:${PORT}\n`);
});
