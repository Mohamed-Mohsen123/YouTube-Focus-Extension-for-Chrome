# YouTube Focus Guard

A lightweight Chrome Extension (Manifest V3) that keeps you focused on YouTube by automatically detecting and redirecting away from distracting videos—such as AI doom/fearmongering, gaming, pranks, and silly entertainment—while allowing educational and technical content.

## Features

- **Instant Local Classification**: Evaluates video titles, channels, categories, descriptions, and captions/transcripts locally without requiring any external API.
- **Blocks Distractions**:
  - AI doom, fearmongering, and job-replacement clickbait (while still allowing technical AI tutorials and courses)
  - Gaming, walkthroughs, and esports (while allowing game development tutorials)
  - Pranks, memes, reaction videos, drama, and general entertainment
  - YouTube Shorts and watch pages
- **Optional AI Classifier**: Supports optional fallback classification for ambiguous videos using your own API key:
  - Google Gemini (`gemini-2.5-flash-lite` with automatic model discovery fallback)
  - Groq (`llama-3.1-8b-instant`)
  - OpenAI (`gpt-4.1-nano`)
- **Focus Lock**: Set a timed lock delay (up to 30 minutes) to prevent yourself from impulsively disabling the extension or loosening rules.
- **Strict Educational Mode**: Blocks videos unless clear educational signals are detected.
- **Custom Rules**: Whitelist specific educational channels and add extra blocked keywords.
- **Activity & Stats**: Tracks checked, blocked, and allowed counts along with recent video decisions, plus an active/paused toolbar icon state.

## Installation (Load Unpacked)

1. Clone or download this repository.
2. Open Chrome (or any Chromium-based browser like Edge or Brave) and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the project folder.

## Configuration

Click the **YouTube Focus Guard** icon in your browser toolbar to:
- Toggle the guard **ON / OFF** or arm **Focus Lock**.
- View recent video decisions and statistics under the **Recent** tab.
- Configure **Strict Educational Mode**, **Whitelisted Channels**, **Extra Blocked Keywords**, and an optional **Fast AI Classifier** under the **Rules & AI** tab.

## Privacy

- All settings, custom rules, statistics, history, and optional API keys are stored locally in `chrome.storage.local`.
- Video metadata is only sent to an AI provider if you explicitly select one and provide an API key.

## Project Structure

```text
├── manifest.json      # Extension manifest (MV3)
├── background.js      # Service worker, settings, stats, and optional AI classifier
├── classifier.js      # Local rule-based video classifier
├── content.js         # YouTube SPA/page observer, metadata extraction, and redirect logic
├── popup.html         # Extension popup UI
├── popup.css          # Popup styling
├── popup.js           # Popup interactions and settings management
└── icons/             # Active and grayscale toolbar icons
```
