(() => {
  'use strict';

  let lastCheckedKey = '';
  let activeCheckToken = 0;

  function getVideoInfoFromUrl(urlStr = window.location.href) {
    try {
      const url = new URL(urlStr);
      if (url.pathname === '/watch') {
        const videoId = url.searchParams.get('v');
        if (videoId) return { videoId, isShort: false };
      }
      const shortsMatch = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]+)/);
      if (shortsMatch) {
        return { videoId: shortsMatch[1], isShort: true };
      }
    } catch (_e) {
      // ignore invalid URL
    }
    return null;
  }

  function extractJsonObjectAfter(text, marker) {
    const idx = text.indexOf(marker);
    if (idx === -1) return null;
    const start = text.indexOf('{', idx + marker.length);
    if (start === -1) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(start, i + 1));
          } catch (_e) {
            return null;
          }
        }
      }
    }
    return null;
  }

  async function fetchTranscriptSnippet(playerResponse) {
    try {
      const tracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (!Array.isArray(tracks) || !tracks.length) return '';

      const preferred =
        tracks.find((t) => /^en(-|$)/i.test(t.languageCode || '') && t.kind !== 'asr') ||
        tracks.find((t) => /^en(-|$)/i.test(t.languageCode || '')) ||
        tracks[0];

      if (!preferred?.baseUrl) return '';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);
      try {
        const sep = preferred.baseUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${preferred.baseUrl}${sep}fmt=json3`, {
          credentials: 'same-origin',
          signal: controller.signal
        });
        if (!res.ok) return '';
        const data = await res.json();
        const events = Array.isArray(data?.events) ? data.events : [];
        const parts = [];
        let totalLen = 0;
        for (const ev of events) {
          if (!Array.isArray(ev.segs)) continue;
          const line = ev.segs.map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
          if (!line) continue;
          parts.push(line);
          totalLen += line.length + 1;
          if (totalLen >= 3500) break;
        }
        return parts.join(' ').slice(0, 3500);
      } finally {
        clearTimeout(timer);
      }
    } catch (_e) {
      return '';
    }
  }

  async function fetchVideoMetadata(videoId, isShort) {
    try {
      const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
        credentials: 'same-origin'
      });
      if (!res.ok) return null;
      const html = await res.text();
      const playerResponse = extractJsonObjectAfter(html, 'ytInitialPlayerResponse = ');
      if (!playerResponse) return null;

      const details = playerResponse.videoDetails || {};
      const micro = playerResponse.microformat?.playerMicroformatRenderer || {};
      const transcript = await fetchTranscriptSnippet(playerResponse);

      return {
        videoId,
        isShort,
        title: details.title || micro.title?.simpleText || '',
        channel: details.author || micro.ownerChannelName || '',
        category: micro.category || '',
        description: details.shortDescription || micro.description?.simpleText || '',
        keywords: Array.isArray(details.keywords) ? details.keywords : [],
        transcript
      };
    } catch (_e) {
      return null;
    }
  }

  function readDomMetadata(videoId, isShort) {
    const flexy = document.querySelector('ytd-watch-flexy');
    const flexyId = flexy?.getAttribute('video-id');
    const metaId = document.querySelector('meta[itemprop="identifier"]')?.getAttribute('content');

    // Ensure DOM actually belongs to the current videoId (avoid stale SPA DOM)
    if (!isShort && flexyId && flexyId !== videoId && metaId !== videoId) {
      return null;
    }

    let title = '';
    if (isShort) {
      title = document.querySelector('ytd-reel-video-renderer[is-active] h2.title, ytd-shorts h2')?.textContent?.trim() || '';
    } else {
      title =
        document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.textContent?.trim() ||
        document.querySelector('meta[name="title"]')?.getAttribute('content')?.trim() ||
        document.title.replace(/\s*-\s*YouTube$/, '').trim();
    }

    const channel =
      document.querySelector('#owner #channel-name a, ytd-video-owner-renderer #channel-name a')?.textContent?.trim() ||
      document.querySelector('ytd-reel-video-renderer[is-active] #channel-name a')?.textContent?.trim() ||
      '';

    const category =
      document.querySelector('meta[itemprop="genre"]')?.getAttribute('content')?.trim() || '';

    const keywordsRaw =
      document.querySelector('meta[name="keywords"]')?.getAttribute('content') || '';
    const keywords = keywordsRaw
      ? keywordsRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    const description =
      document.querySelector('#description-inline-expander')?.textContent?.trim() ||
      document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ||
      '';

    if (!title) return null;

    return {
      videoId,
      isShort,
      title,
      channel,
      category,
      description,
      keywords
    };
  }

  async function getMetadata(videoId, isShort) {
    // Prefer full player response (includes full description + spoken transcript)
    const fetched = await fetchVideoMetadata(videoId, isShort);
    const domMeta = readDomMetadata(videoId, isShort);

    if (fetched && (fetched.title || domMeta?.title)) {
      return {
        videoId,
        isShort,
        title: fetched.title || domMeta?.title || '',
        channel: fetched.channel || domMeta?.channel || '',
        category: fetched.category || domMeta?.category || '',
        description: fetched.description || domMeta?.description || '',
        keywords: fetched.keywords?.length ? fetched.keywords : (domMeta?.keywords || []),
        transcript: fetched.transcript || ''
      };
    }

    if (domMeta && domMeta.title) {
      return { ...domMeta, transcript: '' };
    }

    // Fallback: wait briefly for DOM to settle
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const settled = readDomMetadata(videoId, isShort);
      if (settled && settled.title) return { ...settled, transcript: '' };
    }

    return {
      videoId,
      isShort,
      title: document.title.replace(/\s*-\s*YouTube$/, '').trim(),
      channel: '',
      category: '',
      description: '',
      keywords: [],
      transcript: ''
    };
  }

  function showToast(text, isBlocked) {
    const existing = document.getElementById('yt-focus-guard-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'yt-focus-guard-toast';
    Object.assign(toast.style, {
      position: 'fixed',
      top: '72px',
      right: '20px',
      zIndex: '2147483647',
      padding: '12px 16px',
      borderRadius: '10px',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '13px',
      fontWeight: '600',
      color: '#ffffff',
      backgroundColor: isBlocked ? 'rgba(220, 38, 38, 0.95)' : 'rgba(16, 185, 129, 0.92)',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
      backdropFilter: 'blur(6px)',
      transition: 'opacity 0.25s ease',
      maxWidth: '340px',
      lineHeight: '1.4'
    });
    toast.textContent = text;
    document.documentElement.appendChild(toast);

    if (!isBlocked) {
      setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
      }, 2400);
    }
  }

  function pauseAllVideos() {
    document.querySelectorAll('video').forEach((v) => {
      try {
        v.pause();
      } catch (_e) {
        // ignore
      }
    });
  }

  function sendClassifyMessage(meta) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
          resolve(null);
          return;
        }
        chrome.runtime.sendMessage({ type: 'CLASSIFY_VIDEO', meta }, (result) => {
          if (chrome.runtime?.lastError || !result) {
            resolve(null);
            return;
          }
          resolve(result);
        });
      } catch (_e) {
        resolve(null);
      }
    });
  }

  async function classifyWithFallback(meta) {
    let result = await sendClassifyMessage(meta);
    if (!result) {
      await new Promise((r) => setTimeout(r, 250));
      result = await sendClassifyMessage(meta);
    }
    if (!result && globalThis.FocusClassifier?.classifyVideoLocally) {
      result = globalThis.FocusClassifier.classifyVideoLocally(meta, {});
    }
    return result;
  }

  async function evaluateCurrentPage() {
    const info = getVideoInfoFromUrl();
    if (!info) {
      lastCheckedKey = '';
      return;
    }

    const key = `${info.isShort ? 'short' : 'watch'}:${info.videoId}`;
    if (key === lastCheckedKey) return;
    lastCheckedKey = key;

    const token = ++activeCheckToken;
    const meta = await getMetadata(info.videoId, info.isShort);
    if (token !== activeCheckToken) return;

    const result = await classifyWithFallback(meta);
    if (!result || token !== activeCheckToken) return;

    if (result.decision === 'block') {
      pauseAllVideos();
      showToast(
        `Focus Guard: Blocked (${result.category}) — ${result.reason}. Returning to YouTube home...`,
        true
      );
      setTimeout(() => {
        window.location.replace('https://www.youtube.com/');
      }, 750);
    } else if (result.source !== 'rule' || result.category !== 'Paused') {
      showToast(`Focus Guard: Allowed (${result.category})`, false);
    }
  }

  // Hook YouTube SPA navigation events and fallback URL observer
  window.addEventListener('yt-navigate-finish', () => {
    setTimeout(evaluateCurrentPage, 150);
  });
  window.addEventListener('yt-page-data-updated', () => {
    setTimeout(evaluateCurrentPage, 150);
  });
  window.addEventListener('popstate', () => {
    setTimeout(evaluateCurrentPage, 150);
  });

  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      setTimeout(evaluateCurrentPage, 150);
    }
  }, 600);

  // Initial check
  evaluateCurrentPage();
})();
