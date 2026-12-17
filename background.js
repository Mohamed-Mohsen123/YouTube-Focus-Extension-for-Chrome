importScripts('classifier.js');

const DEFAULT_SETTINGS = {
  enabled: true,
  lockDelayMinutes: 0,
  lockUntil: 0,
  strictMode: false,
  aiProvider: 'none', // 'none' | 'gemini' | 'groq' | 'openai'
  apiKey: '',
  allowedChannels: [],
  blockedKeywords: [],
  stats: { checked: 0, blocked: 0, allowed: 0 },
  history: []
};

function isCurrentlyLocked(settings) {
  const delay = Number(settings?.lockDelayMinutes) || 0;
  const until = Number(settings?.lockUntil) || 0;
  if (delay <= 0) return false;
  if (until === 0) return true; // armed, waiting for user to press Unlock
  return until > Date.now(); // counting down
}

async function updateToolbarIcon(enabled) {
  const isEnabled = enabled !== false;
  await chrome.action.setIcon({
    path: isEnabled
      ? {
          16: 'icons/icon16.png',
          48: 'icons/icon48.png',
          128: 'icons/icon128.png'
        }
      : {
          16: 'icons/icon16-gray.png',
          48: 'icons/icon48-gray.png',
          128: 'icons/icon128-gray.png'
        }
  });
  await chrome.action.setBadgeText({ text: isEnabled ? 'ON' : 'OFF' });
  await chrome.action.setBadgeBackgroundColor({
    color: isEnabled ? '#10b981' : '#52525b'
  });
  await chrome.action.setTitle({
    title: isEnabled
      ? 'YouTube Focus Guard (Active)'
      : 'YouTube Focus Guard (Disabled)'
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(null);
  const merged = { ...DEFAULT_SETTINGS, ...existing };
  await chrome.storage.local.set(merged);
  await updateToolbarIcon(merged.enabled);
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await getSettings();
  await updateToolbarIcon(settings.enabled);
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) {
    if (changes.enabled.newValue === false) {
      const settings = await getSettings();
      if (isCurrentlyLocked(settings)) {
        await chrome.storage.local.set({ enabled: true });
        await updateToolbarIcon(true);
        return;
      }
    }
    updateToolbarIcon(changes.enabled.newValue);
  }
});

// Sync icon state whenever service worker wakes up
getSettings().then((s) => updateToolbarIcon(s.enabled)).catch(() => {});

async function getSettings() {
  const data = await chrome.storage.local.get(null);
  const merged = { ...DEFAULT_SETTINGS, ...data };
  // Auto-clear expired unlock countdown
  if (merged.lockDelayMinutes > 0 && merged.lockUntil > 0 && merged.lockUntil <= Date.now()) {
    merged.lockDelayMinutes = 0;
    merged.lockUntil = 0;
    await chrome.storage.local.set({ lockDelayMinutes: 0, lockUntil: 0 });
  }
  return merged;
}

const decisionCache = new Map();

function buildClassificationPrompt(meta) {
  return [
    'Classify this YouTube video for a focus-guard extension.',
    'BLOCK if it is: AI doom, AI job replacement, bleak/dystopian future because of AI, fearmongering, entertainment, gaming/gameplay, memes, pranks, drama, vlogs, or silly/clickbait content.',
    'ALLOW if it is: educational, tutorial, lecture, science, programming, documentary, history, math, engineering, or genuinely instructional.',
    '',
    `Title: ${meta.title || 'Unknown'}`,
    `Channel: ${meta.channel || 'Unknown'}`,
    `Category: ${meta.category || 'Unknown'}`,
    `Short: ${Boolean(meta.isShort)}`,
    `Keywords: ${(meta.keywords || []).slice(0, 10).join(', ')}`,
    `Description: ${(meta.description || '').slice(0, 350)}`,
    `Transcript: ${(meta.transcript || '').slice(0, 900)}`,
    '',
    'Reply ONLY with JSON: {"decision":"block"|"allow","category":"short label","reason":"max 8 words"}'
  ].join('\n');
}

function parseJsonResponse(text) {
  const cleaned = String(text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  if (parsed && (parsed.decision === 'block' || parsed.decision === 'allow')) {
    return {
      decision: parsed.decision,
      category: String(parsed.category || 'AI Classified'),
      reason: String(parsed.reason || 'Classified by AI'),
      source: 'ai'
    };
  }
  return null;
}

let cachedGeminiModel = null;

async function discoverGeminiModel(apiKey) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  );
  if (!res.ok) throw new Error(`Gemini models HTTP ${res.status}`);
  const data = await res.json();
  const models = (data?.models || []).filter((m) =>
    Array.isArray(m.supportedGenerationMethods) &&
    m.supportedGenerationMethods.includes('generateContent')
  );
  const pick =
    models.find((m) => /flash-lite/i.test(m.name)) ||
    models.find((m) => /flash/i.test(m.name)) ||
    models[0];
  if (!pick?.name) throw new Error('No Gemini generateContent model available');
  return pick.name.replace(/^models\//, '');
}

async function callGeminiModel(model, meta, apiKey) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildClassificationPrompt(meta) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 90,
          responseMimeType: 'application/json'
        }
      })
    });
    if (!res.ok) {
      const err = new Error(`Gemini HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return parseJsonResponse(text);
  } finally {
    clearTimeout(timeout);
  }
}

async function classifyWithGemini(meta, apiKey) {
  const candidates = cachedGeminiModel
    ? [cachedGeminiModel]
    : ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];

  for (const model of candidates) {
    try {
      const result = await callGeminiModel(model, meta, apiKey);
      cachedGeminiModel = model;
      return result;
    } catch (err) {
      if (err.status !== 404) throw err;
    }
  }

  // Auto-discover available flash/flash-lite model on the user's key
  const discovered = await discoverGeminiModel(apiKey);
  cachedGeminiModel = discovered;
  return callGeminiModel(discovered, meta, apiKey);
}

async function classifyWithOpenAICompat(url, model, meta, apiKey, providerName) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 90,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You classify YouTube videos as block or allow in JSON.' },
          { role: 'user', content: buildClassificationPrompt(meta) }
        ]
      })
    });
    if (!res.ok) throw new Error(`${providerName} HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return parseJsonResponse(text);
  } finally {
    clearTimeout(timeout);
  }
}

async function runAiClassifier(provider, apiKey, meta) {
  if (provider === 'gemini') {
    return classifyWithGemini(meta, apiKey);
  }
  if (provider === 'openai') {
    return classifyWithOpenAICompat(
      'https://api.openai.com/v1/chat/completions',
      'gpt-4.1-nano',
      meta,
      apiKey,
      'OpenAI'
    );
  }
  if (provider === 'groq') {
    return classifyWithOpenAICompat(
      'https://api.groq.com/openai/v1/chat/completions',
      'llama-3.1-8b-instant',
      meta,
      apiKey,
      'Groq'
    );
  }
  return null;
}

async function recordDecision(meta, result, settings) {
  const stats = {
    checked: (settings.stats?.checked || 0) + 1,
    blocked: (settings.stats?.blocked || 0) + (result.decision === 'block' ? 1 : 0),
    allowed: (settings.stats?.allowed || 0) + (result.decision === 'allow' ? 1 : 0)
  };

  const entry = {
    videoId: meta.videoId || '',
    title: meta.title || 'Untitled Video',
    channel: meta.channel || '',
    decision: result.decision,
    category: result.category,
    reason: result.reason,
    source: result.source,
    timestamp: Date.now()
  };

  const prevHistory = Array.isArray(settings.history) ? settings.history : [];
  const filtered = prevHistory.filter((item) => item.videoId !== entry.videoId);
  const history = [entry, ...filtered].slice(0, 30);

  await chrome.storage.local.set({ stats, history });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'TEST_AI_KEY') {
    (async () => {
      try {
        const { provider, apiKey } = message;
        if (!provider || provider === 'none' || !apiKey?.trim()) {
          sendResponse({ ok: false, error: 'Select a provider and enter an API key.' });
          return;
        }
        const testMeta = {
          title: 'AI Will Replace Every Job In 2 Years',
          channel: 'Doom Channel',
          category: 'Science & Technology',
          isShort: false,
          keywords: ['ai', 'doom', 'jobs'],
          description: 'Why humans are obsolete and society will collapse.',
          transcript: ''
        };
        const res = await runAiClassifier(provider, apiKey.trim(), testMeta);
        if (res) {
          sendResponse({ ok: true, result: res });
        } else {
          sendResponse({ ok: false, error: 'Invalid JSON response from model.' });
        }
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Request failed' });
      }
    })();
    return true;
  }

  if (message?.type === 'START_LOCK') {
    (async () => {
      const mins = Math.max(0, Math.min(30, Math.floor(Number(message.minutes) || 0)));
      const settings = await getSettings();
      if (mins <= 0 || isCurrentlyLocked(settings)) {
        sendResponse({
          ok: true,
          lockDelayMinutes: settings.lockDelayMinutes || 0,
          lockUntil: settings.lockUntil || 0
        });
        return;
      }
      // Arm lock with the chosen delay; countdown does NOT start until Unlock is clicked
      await chrome.storage.local.set({ enabled: true, lockDelayMinutes: mins, lockUntil: 0 });
      await updateToolbarIcon(true);
      sendResponse({ ok: true, lockDelayMinutes: mins, lockUntil: 0 });
    })();
    return true;
  }

  if (message?.type === 'BEGIN_UNLOCK') {
    (async () => {
      const settings = await getSettings();
      const delay = Number(settings.lockDelayMinutes) || 0;
      if (delay <= 0) {
        sendResponse({ ok: true, lockDelayMinutes: 0, lockUntil: 0 });
        return;
      }
      if (settings.lockUntil && settings.lockUntil > Date.now()) {
        sendResponse({ ok: true, lockDelayMinutes: delay, lockUntil: settings.lockUntil });
        return;
      }
      const lockUntil = Date.now() + delay * 60 * 1000;
      await chrome.storage.local.set({ lockUntil });
      sendResponse({ ok: true, lockDelayMinutes: delay, lockUntil });
    })();
    return true;
  }

  if (message?.type === 'CANCEL_UNLOCK') {
    (async () => {
      const settings = await getSettings();
      const delay = Number(settings.lockDelayMinutes) || 0;
      if (delay <= 0) {
        sendResponse({ ok: true, lockDelayMinutes: 0, lockUntil: 0 });
        return;
      }
      await chrome.storage.local.set({ enabled: true, lockUntil: 0 });
      sendResponse({ ok: true, lockDelayMinutes: delay, lockUntil: 0 });
    })();
    return true;
  }

  if (message?.type !== 'CLASSIFY_VIDEO') return false;

  (async () => {
    const settings = await getSettings();
    const isLocked = isCurrentlyLocked(settings);
    if (!settings.enabled && !isLocked) {
      sendResponse({ decision: 'allow', category: 'Paused', reason: 'Focus Guard is paused', source: 'rule' });
      return;
    }

    const meta = message.meta || {};
    let result = FocusClassifier.classifyVideoLocally(meta, settings);

    if (result.source !== 'rule' && settings.aiProvider !== 'none' && settings.apiKey?.trim()) {
      const cacheKey = `${settings.aiProvider}:${meta.videoId || meta.title}`;
      if (meta.videoId && decisionCache.has(cacheKey)) {
        result = decisionCache.get(cacheKey);
      } else {
        try {
          const aiResult = await runAiClassifier(settings.aiProvider, settings.apiKey.trim(), meta);
          if (aiResult) {
            result = aiResult;
            if (meta.videoId) {
              if (decisionCache.size > 200) decisionCache.clear();
              decisionCache.set(cacheKey, aiResult);
            }
          }
        } catch (_err) {
          // Fall back to local heuristic result on network/API errors
        }
      }
    }

    await recordDecision(meta, result, settings);
    sendResponse(result);
  })();

  return true; // keep message channel open for async response
});
