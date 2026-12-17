(function (root) {
  'use strict';

  const AI_SUBJECT_RE = /\b(ai|a\.i\.|agi|asi|chatgpt|gpt-?\d*|claude|gemini|llm|openai|anthropic|robot|robots|automation|artificial intelligence|machine intelligence|superintelligence)\b/i;

  const AI_DOOM_PHRASE_RE = /\b(ai doom|p\(?doom\)?|ai apocalypse|ai extinction|ai doomsday|ai takeover|when ai takes over|ai taking over|ai will destroy|ai will end|ai will kill|ai is terrifying|terrifying new ai|scary ai|rogue ai|skynet|roko'?s basilisk|we are cooked|we're cooked|humanity is doomed|end of humanity|human extinction|existential risk|x-risk|ai overlord|it'?s over for humans|no one is safe|point of no return|we can'?t stop ai|out of control|godfather of ai warns|dystopian future|dark future|bleak future)\b/i;

  const AI_REPLACEMENT_PHRASE_RE = /\b(ai will replace|ai is replacing|ai replaces|replaced by ai|replacing humans|replacing developers|replacing programmers|replacing engineers|replacing artists|replacing workers|jobs ai will replace|jobs that will disappear|careers ai will destroy|ai is coming for your job|ai will take your job|lose your job to ai|job apocalypse|jobless future|mass unemployment|white collar apocalypse|no jobs left|is coding dead|programming is dead|software engineering is dead|don'?t learn to code|humans are obsolete|become obsolete|can'?t compete with ai|useless because of ai)\b/i;

  const AI_FEAR_WORDS_RE = /\b(doom|doomed|apocalypse|extinction|terrifying|horrifying|scary|panic|nightmare|deadly|destroy|wipe out|take over|taking over|replace us|replace you|replace all|replace everyone|obsolete|unemployment|jobless|game over|cooked|dark side|catastrophe|collapse|dystopia|dystopian|threat to humanity|end of jobs|unstoppable)\b/gi;

  const TECHNICAL_AI_TUTORIAL_RE = /\b(tutorial|course|lecture|code along|from scratch|how to build|build a|pytorch|tensorflow|backpropagation|transformer architecture|linear algebra|alignment research|research paper)\b/i;

  const GAME_DEV_RE = /\b(game dev|gamedev|unity tutorial|unreal engine|godot|how to make a game|game programming|shader tutorial|devlog)\b/i;

  const GAMING_PATTERNS = [
    /\b(gameplay|walkthrough|playthrough|let'?s play|speedrun|twitch highlights|esports|boss fight|noob vs pro)\b/i,
    /\b(minecraft|fortnite|valorant|league of legends|roblox|elden ring|gta\s*\d*|call of duty|warzone|apex legends|overwatch|genshin impact|counter-?strike|cs2|dota|pubg|among us|balatro|palworld)\b/i,
    /\b(gaming|gamer|stream highlights|ranked match|100 days in)\b/i
  ];

  const SILLY_ENTERTAINMENT_PATTERNS = [
    /\b(prank|pranks|try not to laugh|meme|memes|shitpost|brainrot|skibidi|tiktok compilation|fails compilation|epic fails|funny moments|compilation)\b/i,
    /\b(reacts to|reaction|mukbang|asmr|unboxing|haul|vlog|day in the life|gossip|celebrity|drama|exposed|beef|roast|tier list|cancelled|canceled)\b/i,
    /\b(i spent \d+ hours|surviving \d+ days|gone wrong|you won'?t believe|cringe|silly|hilarious|comedy|sketch|skit|parody|stand-?up|trolling)\b/i,
    /\b(podcast clips|best moments|worst moments|craziest|weirdest|top \d+|movie review|trailer|livestream|stream highlights)\b/i
  ];

  const EDUCATIONAL_PATTERNS = [
    /\b(tutorial|course|lecture|lesson|crash course|full course|bootcamp|workshop|masterclass|how to|step by step|guide for beginners)\b/i,
    /\b(explained|deep dive|documentary|analysis|breakdown|overview|introduction to|fundamentals of|principles of)\b/i,
    /\b(math|mathematics|calculus|linear algebra|statistics|probability|physics|quantum|chemistry|biology|neuroscience|anatomy|medicine)\b/i,
    /\b(programming|coding|software engineering|computer science|algorithm|data structures|system design|web dev|python|javascript|typescript|rust|c\+\+|java|golang|sql|database|linux|docker|kubernetes)\b/i,
    /\b(machine learning|deep learning|neural network|transformer architecture|backpropagation|gradient descent|pytorch|tensorflow)\b/i,
    /\b(history|economics|philosophy|psychology|astronomy|astrophysics|engineering|electronics|circuits|robotics)\b/i,
    /\b(mit|stanford|harvard|oxford|khan academy|3blue1brown|veritasium|kurzgesagt|ted-ed|computerphile|numberphile)\b/i
  ];

  const BLOCKED_CATEGORIES = new Set([
    'Gaming',
    'Entertainment',
    'Comedy',
    'Film & Animation',
    'Music',
    'Sports',
    'Autos & Vehicles',
    'Pets & Animals',
    'People & Blogs',
    'News & Politics'
  ]);

  const EDUCATIONAL_CATEGORIES = new Set([
    'Education',
    'Science & Technology',
    'Howto & Style',
    'Nonprofits & Activism'
  ]);

  function normalizeList(items) {
    if (!Array.isArray(items)) return [];
    return items.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
  }

  function matchesAny(text, patterns) {
    return patterns.some((re) => re.test(text));
  }

  function countMatches(text, globalRegex) {
    if (!text) return 0;
    const matches = text.match(globalRegex);
    return matches ? matches.length : 0;
  }

  function detectAiDoomOrReplacement(title, titleAndTags, contentText) {
    const isTechnicalTutorial = TECHNICAL_AI_TUTORIAL_RE.test(title);

    // 1. Direct AI doom or replacement phrases in title/tags
    if (AI_REPLACEMENT_PHRASE_RE.test(titleAndTags)) {
      if (!isTechnicalTutorial) {
        return 'Detected AI job replacement / obsolescence content';
      }
    }
    if (AI_DOOM_PHRASE_RE.test(titleAndTags)) {
      if (!isTechnicalTutorial) {
        return 'Detected AI doom / fearmongering content';
      }
    }

    // 2. Title mentions AI + fear/doom/replacement framing
    if (AI_SUBJECT_RE.test(title) && countMatches(title, AI_FEAR_WORDS_RE) >= 1) {
      if (!isTechnicalTutorial) {
        return 'Detected AI doom / sensationalized future framing in title';
      }
    }

    // 3. Double-check actual video content (description + spoken transcript)
    if (!isTechnicalTutorial && contentText) {
      const combined = `${titleAndTags} ${contentText}`;
      const hasAiSubject = AI_SUBJECT_RE.test(combined);
      if (hasAiSubject) {
        if (AI_REPLACEMENT_PHRASE_RE.test(contentText)) {
          return 'Video content discusses AI replacing jobs / humans';
        }
        if (AI_DOOM_PHRASE_RE.test(contentText)) {
          return 'Video content discusses AI doom / dystopian future';
        }
        const fearCount = countMatches(contentText, AI_FEAR_WORDS_RE);
        if (fearCount >= 2) {
          return 'Video content repeatedly focuses on AI doom / bleak future';
        }
      }
    }

    return null;
  }

  function classifyVideoLocally(meta, settings = {}) {
    const title = String(meta?.title || '').trim();
    const channel = String(meta?.channel || '').trim();
    const category = String(meta?.category || '').trim();
    const description = String(meta?.description || '').slice(0, 2000);
    const transcript = String(meta?.transcript || '').slice(0, 3500);
    const keywords = Array.isArray(meta?.keywords) ? meta.keywords.join(' ') : '';
    const isShort = Boolean(meta?.isShort);

    const titleAndTags = `${title} ${keywords}`.trim();
    const contentText = `${description} ${transcript}`.trim();
    const fullText = `${title} ${channel} ${keywords} ${contentText}`.trim();

    // 1. Whitelisted channels
    const allowedChannels = normalizeList(settings.allowedChannels);
    if (channel && allowedChannels.some((c) => channel.toLowerCase().includes(c))) {
      return {
        decision: 'allow',
        category: 'Whitelisted',
        reason: `Channel "${channel}" is whitelisted`,
        source: 'rule'
      };
    }

    // 2. Custom blocked keywords
    const customBlocked = normalizeList(settings.blockedKeywords);
    for (const kw of customBlocked) {
      if (fullText.toLowerCase().includes(kw)) {
        return {
          decision: 'block',
          category: 'Custom Keyword',
          reason: `Matched blocked keyword "${kw}"`,
          source: 'rule'
        };
      }
    }

    const hasStrongEduSignal = matchesAny(titleAndTags, EDUCATIONAL_PATTERNS);

    // 3. AI Doom / Replacement / Bleak Future check (title + description + transcript)
    const aiDoomReason = detectAiDoomOrReplacement(title, titleAndTags, contentText);
    if (aiDoomReason) {
      return {
        decision: 'block',
        category: 'AI Doom',
        reason: aiDoomReason,
        source: 'heuristic'
      };
    }

    // 4. Gaming check
    if (!GAME_DEV_RE.test(titleAndTags)) {
      if (category === 'Gaming') {
        return {
          decision: 'block',
          category: 'Games',
          reason: 'YouTube category is Gaming',
          source: 'heuristic'
        };
      }
      if (matchesAny(titleAndTags, GAMING_PATTERNS)) {
        return {
          decision: 'block',
          category: 'Games',
          reason: 'Detected gaming content',
          source: 'heuristic'
        };
      }
    }

    // 5. Silly / Entertainment / Drama check
    if (matchesAny(titleAndTags, SILLY_ENTERTAINMENT_PATTERNS) ||
        (!hasStrongEduSignal && countMatches(contentText, /\b(prank|meme|brainrot|skibidi|reaction|mukbang|gossip|drama|roast|tier list|hilarious|cringe|comedy|funny moments)\b/gi) >= 2)) {
      if (!hasStrongEduSignal) {
        return {
          decision: 'block',
          category: 'Entertainment / Silly',
          reason: 'Detected entertainment, meme, or silly content',
          source: 'heuristic'
        };
      }
    }

    if (BLOCKED_CATEGORIES.has(category) && !hasStrongEduSignal) {
      return {
        decision: 'block',
        category: category || 'Entertainment',
        reason: `YouTube category "${category}" is non-educational`,
        source: 'heuristic'
      };
    }

    // 6. Educational check
    if (EDUCATIONAL_CATEGORIES.has(category) || hasStrongEduSignal) {
      return {
        decision: 'allow',
        category: category || 'Educational',
        reason: 'Detected educational / instructional content',
        source: 'heuristic'
      };
    }

    // 7. Shorts without educational signals
    if (isShort) {
      return {
        decision: 'block',
        category: 'Silly / Shorts',
        reason: 'Non-educational YouTube Short',
        source: 'heuristic'
      };
    }

    // 8. Strict mode fallback
    if (settings.strictMode) {
      return {
        decision: 'block',
        category: 'Unverified',
        reason: 'Strict mode: no clear educational signals found',
        source: 'heuristic'
      };
    }

    return {
      decision: 'allow',
      category: category || 'General',
      reason: 'No blocked topics detected',
      source: 'heuristic'
    };
  }

  root.FocusClassifier = {
    classifyVideoLocally
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
