document.addEventListener('DOMContentLoaded', async () => {
  const enabledToggle = document.getElementById('enabledToggle');
  const statusDot = document.getElementById('statusDot');
  const statusPill = document.getElementById('statusPill');
  const statChecked = document.getElementById('statChecked');
  const statBlocked = document.getElementById('statBlocked');
  const statAllowed = document.getElementById('statAllowed');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');

  const strictModeToggle = document.getElementById('strictModeToggle');
  const allowedChannelsInput = document.getElementById('allowedChannels');
  const blockedKeywordsInput = document.getElementById('blockedKeywords');
  const aiProviderSelect = document.getElementById('aiProvider');
  const apiKeyGroup = document.getElementById('apiKeyGroup');
  const apiKeyInput = document.getElementById('apiKey');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const testAiBtn = document.getElementById('testAiBtn');
  const saveStatus = document.getElementById('saveStatus');

  const lockBox = document.getElementById('lockBox');
  const lockTitle = document.getElementById('lockTitle');
  const lockCountdown = document.getElementById('lockCountdown');
  const lockMinutesInput = document.getElementById('lockMinutes');
  const lockUnit = document.getElementById('lockUnit');
  const lockBtn = document.getElementById('lockBtn');
  let currentLockDelay = 0;
  let currentLockUntil = 0;

  // Tabs
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  function updateApiKeyVisibility() {
    apiKeyGroup.style.display = aiProviderSelect.value === 'none' ? 'none' : 'block';
  }

  function renderHistory(history = []) {
    if (!history.length) {
      historyList.innerHTML = '<div class="empty-state">No videos checked yet. Open a YouTube video to test.</div>';
      return;
    }

    historyList.innerHTML = '';
    for (const item of history) {
      const card = document.createElement('div');
      card.className = 'history-item';

      const top = document.createElement('div');
      top.className = 'history-top';

      const title = document.createElement('span');
      title.className = 'history-title';
      title.textContent = item.title || 'Untitled Video';
      title.title = item.title || '';

      const badge = document.createElement('span');
      badge.className = `badge ${item.decision === 'block' ? 'block' : 'allow'}`;
      badge.textContent = item.decision === 'block' ? 'Blocked' : 'Allowed';

      top.appendChild(title);
      top.appendChild(badge);

      const meta = document.createElement('div');
      meta.className = 'history-meta';
      meta.textContent = `${item.category || 'General'} • ${item.reason || ''}`;

      card.appendChild(top);
      card.appendChild(meta);
      historyList.appendChild(card);
    }
  }

  function applyEnabledState(enabled) {
    statusDot.classList.toggle('paused', !enabled);
    document.body.classList.toggle('is-disabled', !enabled);
    statusPill.textContent = enabled ? 'Active' : 'Disabled';
  }

  function formatRemaining(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }

  function isLockActive() {
    if (currentLockDelay <= 0) return false;
    if (currentLockUntil === 0) return true;
    return currentLockUntil > Date.now();
  }

  function applyLockState(lockDelayMinutes, lockUntil) {
    currentLockDelay = Number(lockDelayMinutes) || 0;
    currentLockUntil = Number(lockUntil) || 0;
    const remaining = currentLockUntil - Date.now();
    const isArmed = currentLockDelay > 0 && currentLockUntil === 0;
    const isCountingDown = currentLockDelay > 0 && remaining > 0;
    const isLocked = isArmed || isCountingDown;

    lockBox.classList.toggle('locked', isLocked);
    enabledToggle.disabled = isLocked;
    strictModeToggle.disabled = isLocked;
    allowedChannelsInput.disabled = isLocked;
    blockedKeywordsInput.disabled = isLocked;
    aiProviderSelect.disabled = isLocked;
    apiKeyInput.disabled = isLocked;
    saveSettingsBtn.disabled = isLocked;

    lockMinutesInput.style.display = isLocked ? 'none' : 'inline-block';
    lockUnit.style.display = isLocked ? 'none' : 'inline';

    if (isArmed) {
      enabledToggle.checked = true;
      applyEnabledState(true);
      lockTitle.textContent = 'Focus Lock Active';
      lockCountdown.textContent = `Locked (${currentLockDelay}m unlock delay)`;
      lockBtn.textContent = 'Unlock';
      lockBtn.disabled = false;
    } else if (isCountingDown) {
      enabledToggle.checked = true;
      applyEnabledState(true);
      lockTitle.textContent = 'Unlocking...';
      lockCountdown.textContent = `Unlocks in ${formatRemaining(remaining)}`;
      lockBtn.textContent = 'Keep Locked';
      lockBtn.disabled = false;
    } else {
      currentLockDelay = 0;
      currentLockUntil = 0;
      lockTitle.textContent = 'Focus Lock';
      lockCountdown.textContent = 'Set unlock delay (0–30 min)';
      lockBtn.textContent = 'Lock';
      lockBtn.disabled = false;
    }
  }

  setInterval(() => {
    if (currentLockDelay > 0 && currentLockUntil > 0) {
      applyLockState(currentLockDelay, currentLockUntil);
    }
  }, 1000);

  async function loadState() {
    const data = await chrome.storage.local.get(null);
    const enabled = data.enabled !== false;
    enabledToggle.checked = enabled;
    applyEnabledState(enabled);
    applyLockState(data.lockDelayMinutes || 0, data.lockUntil || 0);

    const stats = data.stats || { checked: 0, blocked: 0, allowed: 0 };
    statChecked.textContent = stats.checked || 0;
    statBlocked.textContent = stats.blocked || 0;
    statAllowed.textContent = stats.allowed || 0;

    strictModeToggle.checked = Boolean(data.strictMode);
    allowedChannelsInput.value = (data.allowedChannels || []).join(', ');
    blockedKeywordsInput.value = (data.blockedKeywords || []).join(', ');
    aiProviderSelect.value = data.aiProvider || 'none';
    apiKeyInput.value = data.apiKey || '';
    updateApiKeyVisibility();

    renderHistory(data.history || []);
  }

  enabledToggle.addEventListener('change', async () => {
    if (isLockActive()) {
      enabledToggle.checked = true;
      return;
    }
    const enabled = enabledToggle.checked;
    applyEnabledState(enabled);
    await chrome.storage.local.set({ enabled });
  });

  lockBtn.addEventListener('click', () => {
    if (currentLockDelay > 0 && currentLockUntil === 0) {
      // Armed -> user pushed Unlock, so NOW start the delay countdown
      chrome.runtime.sendMessage({ type: 'BEGIN_UNLOCK' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) return;
        applyLockState(res.lockDelayMinutes, res.lockUntil);
      });
      return;
    }

    if (currentLockDelay > 0 && currentLockUntil > Date.now()) {
      // Counting down -> user wants to step back from unlocking and stay locked
      chrome.runtime.sendMessage({ type: 'CANCEL_UNLOCK' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) return;
        applyLockState(res.lockDelayMinutes, res.lockUntil);
      });
      return;
    }

    const raw = Math.floor(Number(lockMinutesInput.value) || 0);
    const mins = Math.max(0, Math.min(30, raw));
    lockMinutesInput.value = mins;
    if (mins <= 0) return;
    chrome.runtime.sendMessage({ type: 'START_LOCK', minutes: mins }, (res) => {
      if (chrome.runtime.lastError || !res?.ok) return;
      applyLockState(res.lockDelayMinutes, res.lockUntil);
    });
  });

  aiProviderSelect.addEventListener('change', updateApiKeyVisibility);

  saveSettingsBtn.addEventListener('click', async () => {
    const parseList = (str) =>
      str
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    await chrome.storage.local.set({
      strictMode: strictModeToggle.checked,
      allowedChannels: parseList(allowedChannelsInput.value),
      blockedKeywords: parseList(blockedKeywordsInput.value),
      aiProvider: aiProviderSelect.value,
      apiKey: apiKeyInput.value.trim()
    });

    saveStatus.style.color = '#34d399';
    saveStatus.textContent = 'Saved!';
    setTimeout(() => {
      saveStatus.textContent = '';
    }, 1800);
  });

  testAiBtn.addEventListener('click', () => {
    saveStatus.style.color = '#a1a1aa';
    saveStatus.textContent = 'Testing...';
    chrome.runtime.sendMessage(
      {
        type: 'TEST_AI_KEY',
        provider: aiProviderSelect.value,
        apiKey: apiKeyInput.value.trim()
      },
      (res) => {
        if (chrome.runtime.lastError || !res) {
          saveStatus.style.color = '#f87171';
          saveStatus.textContent = 'Extension error';
          return;
        }
        if (res.ok) {
          saveStatus.style.color = '#34d399';
          saveStatus.textContent = `OK (${res.result.decision})`;
        } else {
          saveStatus.style.color = '#f87171';
          saveStatus.textContent = res.error || 'Failed';
        }
      }
    );
  });

  clearHistoryBtn.addEventListener('click', async () => {
    await chrome.storage.local.set({
      history: [],
      stats: { checked: 0, blocked: 0, allowed: 0 }
    });
    await loadState();
  });

  await loadState();
});
