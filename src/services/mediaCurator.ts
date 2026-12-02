import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import sharp from 'sharp';
import { CONFIG } from '../config.js';
import { CuratedBeatAsset, DocumentaryScene, DocumentaryScript, DocumentaryTopic } from '../types.js';
import { getMediaDurationSec } from './narratorTts.js';

const DEFAULT_BLACKLIST_WORDS = new Set([
  'tourist', 'tourists', 'vacation', 'resort', 'bikini', 'swimsuit', 'pool', 'poolside',
  'wedding', 'bride', 'groom', 'romantic', 'couple', 'kiss', 'kissing', 'love', 'date',
  'selfie', 'influencer', 'tiktok', 'vlogger', 'makeup', 'beauty', 'fashion', 'model', 'runway',
  'shopping', 'mall', 'store', 'coffee', 'cafe', 'latte', 'restaurant', 'cooking', 'kitchen', 'chef',
  'party', 'nightclub', 'club', 'dj', 'cocktail', 'bar', 'beer', 'wine', 'champagne', 'birthday',
  'yoga', 'fitness', 'gym', 'workout', 'pilates', 'smiling', 'laughing', 'happy', 'cheerful',
  'office', 'laptop', 'meeting', 'corporate', 'business', 'businessman', 'businesswoman', 'startup',
  'microphone', 'press', 'interview', 'surfboard', 'surfer', 'surfing',
  'jetski', 'yacht', 'luxury', 'cruise', 'cat', 'dog', 'puppy', 'kitten', 'baby', 'toddler',
  'christmas', 'halloween', 'easter', 'cartoon', 'greenscreen', 'chroma', 'subscribe', 'logo',
  'dentist', 'manicure', 'haircut', 'spa', 'massage', 'skateboard', 'basketball', 'football',
  'smartphone', 'iphone', 'tablet', 'gaming', 'gamer', 'esports', 'crypto', 'bitcoin',
]);

function contentCacheKey(parts: string[]): string {
  return createHash('sha1').update(parts.join('\n')).digest('hex').slice(0, 10);
}

function isUncannyHumanCloseup(prompt: string): boolean {
  if (/\b(cross[\s-]*section|anatomical|diagram|internal|organ|alveoli|neuron|brain scan|x-ray|radiograph)\b/i.test(prompt)) {
    return false;
  }
  return /\b(face|facial|lips?|mouth|nose|eyes?|eyelids?|skin|pores?|blister|wrinkle|portrait|headshot|hands?|fingers?|close[\s-]*up\s+of\s+(?:a\s+)?(?:man|woman|person|sailor|human|diver|survivor))\b/i.test(
    prompt
  );
}

export class EpisodeMediaCurator {
  private usedVideoIds = new Set<string>();
  private recentCrossEpisodeVideoIds = new Set<string>();
  private usedArchivalUrls = new Set<string>();
  private cloudflareQuotaExhausted = false;
  private aiImagesGenerated = 0;
  private statDossiersUsed = 0;
  private archivalPool: Array<{ url: string; title: string }> = [];
  private archivalLoaded = false;

  constructor(recentStockVideoIds: string[] = []) {
    for (const id of recentStockVideoIds) {
      if (id) this.recentCrossEpisodeVideoIds.add(id);
    }
  }

  getUsedStockVideoIds(): string[] {
    return Array.from(this.usedVideoIds);
  }

  private scoreCandidate(slugOrTags: string, query: string, relaxed = false): number {
    const cleanText = slugOrTags.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const textTokens = new Set(cleanText.split(/\s+/).filter(Boolean));
    const stopTokens = new Set([
      'the', 'and', 'for', 'with', 'from', 'into', 'over', 'under', 'near', 'dark', 'slow',
      'motion', 'view', 'close', 'shot', 'video', 'clip', 'scene', 'background', 'cinematic',
    ]);
    const queryTokens = query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter((w, index, all) => w.length >= 3 && !stopTokens.has(w) && all.indexOf(w) === index);

    if (queryTokens.length === 0) return relaxed ? 1 : -1;
    for (const bad of DEFAULT_BLACKLIST_WORDS) {
      if (textTokens.has(bad) && !queryTokens.includes(bad)) return -1000;
    }

    const matched = queryTokens.filter(token => textTokens.has(token)).length;
    if (relaxed) {
      return matched * 10 + 1;
    }
    const requiredMatches = Math.min(2, Math.ceil(queryTokens.length * 0.6));
    if (matched < requiredMatches) return -1;
    return matched * 12 + (matched / queryTokens.length) * 5;
  }

  async preloadArchivalMedia(topic: DocumentaryTopic): Promise<void> {
    if (this.archivalLoaded) return;
    this.archivalLoaded = true;

    const titlesToTry: Array<{ lang: 'es' | 'en'; title: string }> = [];
    if (topic.wikiTitleEs) titlesToTry.push({ lang: 'es', title: topic.wikiTitleEs });
    if (topic.wikiTitleEn) titlesToTry.push({ lang: 'en', title: topic.wikiTitleEn });

    const seen = new Set<string>();
    const headers = { 'User-Agent': 'ViralSurvivalEngine/3.0 (scientific archival research)' };

    for (const entry of titlesToTry) {
      try {
        const cleanTitle = entry.title.trim().replace(/\s+/g, '_');
        const url = `https://${entry.lang}.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(cleanTitle)}`;
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
        if (!res.ok) continue;
        const json: any = await res.json();
        const items: any[] = Array.isArray(json?.items) ? json.items : [];

        for (const item of items) {
          if (item?.type !== 'image') continue;
          const title = String(item?.title || '');
          if (!/\.(jpe?g|png)$/i.test(title)) continue;
          if (/(flag|logo|icon|locator|commons|wikisource|symbol|coat_of_arms|signature)/i.test(title)) continue;

          const srcset: any[] = Array.isArray(item?.srcset) ? item.srcset : [];
          const bestSrc = srcset[srcset.length - 1]?.src || item?.original?.source;
          if (!bestSrc) continue;
          const fullUrl = bestSrc.startsWith('//') ? `https:${bestSrc}` : String(bestSrc);
          if (seen.has(fullUrl)) continue;
          seen.add(fullUrl);
          this.archivalPool.push({ url: fullUrl, title });
        }
      } catch {
        // non-fatal
      }
    }
  }

  private async tryPexelsVideo(
    query: string,
    aspect: '16:9' | '9:16',
    outPath: string,
    options: { relaxed?: boolean; excludeIds?: Set<string> } = {}
  ): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (!CONFIG.PEXELS_API_KEY) return null;
    const orientation = aspect === '16:9' ? 'landscape' : 'portrait';
    const seenIds = options.excludeIds || this.usedVideoIds;
    const relaxed = Boolean(options.relaxed);
    try {
      const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orientation}&per_page=15&size=medium`;
      const res = await fetch(url, {
        headers: { Authorization: CONFIG.PEXELS_API_KEY },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) return null;
      const data: any = await res.json();
      const videos: any[] = Array.isArray(data?.videos) ? data.videos : [];

      const ranked: Array<{ video: any; file: any; score: number }> = [];
      for (const v of videos) {
        const key = `pexels:${v.id}`;
        if (seenIds.has(key)) continue;
        if (Number(v.duration || 0) < 4) continue;
        const vw = Number(v.width || 0);
        const vh = Number(v.height || 0);
        if (aspect === '16:9' && vw <= vh) continue;
        if (aspect === '9:16' && vh <= vw) continue;

        const slug = String(v.url || '').split('/video/')[1] || '';
        let score = this.scoreCandidate(slug, query, relaxed);
        if (score < 0) continue;
        if (!relaxed && score < 8) continue;
        if (!options.excludeIds && this.recentCrossEpisodeVideoIds.has(key)) {
          score -= relaxed ? 12 : 40;
          if (!relaxed && score < 0) continue;
        }

        const files: any[] = Array.isArray(v.video_files) ? v.video_files : [];
        const validMp4s = files
          .filter(f => String(f.file_type || '').includes('mp4') && f.link)
          .filter(f => (aspect === '16:9' ? Number(f.width) > Number(f.height) : Number(f.height) > Number(f.width)))
          .filter(f => Math.max(Number(f.width || 0), Number(f.height || 0)) >= 1280);
        if (validMp4s.length === 0) continue;

        validMp4s.sort((a, b) => Math.abs(Math.max(a.width, a.height) - 1920) - Math.abs(Math.max(b.width, b.height) - 1920));
        ranked.push({ video: v, file: validMp4s[0], score });
      }

      if (ranked.length === 0) return null;
      ranked.sort((a, b) => b.score - a.score);
      const chosen = ranked[0];

      const dlRes = await fetch(chosen.file.link, { signal: AbortSignal.timeout(35_000) });
      if (!dlRes.ok) return null;
      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length < 40_000) return null;

      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      seenIds.add(`pexels:${chosen.video.id}`);

      const dur = await getMediaDurationSec(outPath).catch(() => Number(chosen.video.duration || 8));
      return { path: outPath, durationSec: dur, provider: `pexels-video:${chosen.video.id}` };
    } catch {
      return null;
    }
  }

  private async tryPixabayVideo(
    query: string,
    aspect: '16:9' | '9:16',
    outPath: string,
    options: { relaxed?: boolean; excludeIds?: Set<string> } = {}
  ): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (!CONFIG.PIXABAY_API_KEY) return null;
    const seenIds = options.excludeIds || this.usedVideoIds;
    const relaxed = Boolean(options.relaxed);
    try {
      const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(CONFIG.PIXABAY_API_KEY)}&q=${encodeURIComponent(query)}&per_page=25&safesearch=true`;
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return null;
      const data: any = await res.json();
      const hits: any[] = Array.isArray(data?.hits) ? data.hits : [];
      const ranked: Array<{ hit: any; link: string; score: number }> = [];

      for (const h of hits) {
        const key = `pixabay:${h.id}`;
        if (seenIds.has(key)) continue;
        if (Number(h.duration || 0) < 4) continue;
        let score = this.scoreCandidate(String(h.tags || ''), query, relaxed);
        if (score < 0) continue;
        if (!relaxed && score < 8) continue;
        if (!options.excludeIds && this.recentCrossEpisodeVideoIds.has(key)) {
          score -= relaxed ? 12 : 40;
          if (!relaxed && score < 0) continue;
        }

        const vChoice = h.videos?.large?.url ? h.videos.large : h.videos?.medium?.url ? h.videos.medium : h.videos?.small;
        if (!vChoice?.url) continue;
        const vw = Number(vChoice.width || 0);
        const vh = Number(vChoice.height || 0);
        if (aspect === '16:9') {
          if (vw <= vh || vw < 1280) continue;
        } else {
          if (vh > vw) score += 20;
          else if (vw < 1920) continue;
        }
        ranked.push({ hit: h, link: vChoice.url, score });
      }

      if (ranked.length === 0) return null;
      ranked.sort((a, b) => b.score - a.score);
      const chosen = ranked[0];

      const dlRes = await fetch(chosen.link, { signal: AbortSignal.timeout(35_000) });
      if (!dlRes.ok) return null;
      const buf = Buffer.from(await dlRes.arrayBuffer());
      if (buf.length < 40_000) return null;

      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, buf);
      seenIds.add(`pixabay:${chosen.hit.id}`);

      const dur = await getMediaDurationSec(outPath).catch(() => Number(chosen.hit.duration || 8));
      return { path: outPath, durationSec: dur, provider: `pixabay-video:${chosen.hit.id}` };
    } catch {
      return null;
    }
  }

  private async fetchCuratedPhotoFallback(params: {
    queries: string[];
    aspect: '16:9' | '9:16';
    outPath: string;
    excludeIds?: Set<string>;
  }): Promise<{ path: string; provider: string } | null> {
    if (!CONFIG.PEXELS_API_KEY) return null;
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 15_000) {
      return { path: params.outPath, provider: 'cache-photo' };
    }
    const seenIds = params.excludeIds || this.usedVideoIds;
    const orientation = params.aspect === '16:9' ? 'landscape' : 'portrait';
    const targetW = params.aspect === '16:9' ? 1920 : 1080;
    const targetH = params.aspect === '16:9' ? 1080 : 1920;

    for (const q of params.queries.map(s => s.trim()).filter(Boolean)) {
      try {
        const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=${orientation}&per_page=10`;
        const res = await fetch(url, {
          headers: { Authorization: CONFIG.PEXELS_API_KEY },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const json: any = await res.json();
        const photos: any[] = Array.isArray(json?.photos) ? json.photos : [];
        for (const p of photos) {
          const key = `pexels-photo:${p.id}`;
          if (seenIds.has(key)) continue;
          const alt = String(p.alt || p.url || '');
          if (this.scoreCandidate(alt, q, true) < 0) continue;
          const srcUrl = p.src?.large2x || p.src?.original || p.src?.landscape || p.src?.portrait;
          if (!srcUrl) continue;
          const dl = await fetch(srcUrl, { signal: AbortSignal.timeout(20_000) });
          if (!dl.ok) continue;
          const buf = Buffer.from(await dl.arrayBuffer());
          if (buf.length < 15_000) continue;
          fs.mkdirSync(path.dirname(params.outPath), { recursive: true });
          await sharp(buf)
            .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
            .jpeg({ quality: 92, mozjpeg: true })
            .toFile(params.outPath);
          seenIds.add(key);
          return { path: params.outPath, provider: `pexels-photo:${p.id}` };
        }
      } catch {
        // try next query
      }
    }
    return null;
  }

  async fetchCuratedVideoClip(params: {
    queries: string[];
    mood: string;
    aspect: '16:9' | '9:16';
    outPath: string;
    excludeIds?: Set<string>;
  }): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 40_000) {
      try {
        const dur = await getMediaDurationSec(params.outPath);
        if (dur > 2) return { path: params.outPath, durationSec: dur, provider: 'cache-video' };
      } catch {
        // re-fetch
      }
    }

    const stopWords = new Set(['the', 'and', 'with', 'from', 'into', 'over', 'under', 'near', 'dark', 'dramatic', 'cinematic', 'moody', 'vertical', 'aerial']);
    const expanded: string[] = [];
    for (const rawQ of params.queries) {
      const q = rawQ.trim();
      if (!q) continue;
      expanded.push(q);
      const words = q.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(Boolean);
      if (words.length >= 3) {
        const core = words.filter(w => !stopWords.has(w) && w.length >= 3);
        if (core.length >= 2) expanded.push(core.slice(0, 2).join(' '));
        else expanded.push(words.slice(0, 2).join(' '));
      }
    }
    const allQueries = Array.from(new Set(expanded.map(q => q.trim()).filter(Boolean)));

    for (const q of allQueries) {
      const pex = await this.tryPexelsVideo(q, params.aspect, params.outPath, { relaxed: false, excludeIds: params.excludeIds });
      if (pex) return pex;
      const pix = await this.tryPixabayVideo(q, params.aspect, params.outPath, { relaxed: false, excludeIds: params.excludeIds });
      if (pix) return pix;
    }

    for (const q of allQueries) {
      const pex = await this.tryPexelsVideo(q, params.aspect, params.outPath, { relaxed: true, excludeIds: params.excludeIds });
      if (pex) return pex;
      const pix = await this.tryPixabayVideo(q, params.aspect, params.outPath, { relaxed: true, excludeIds: params.excludeIds });
      if (pix) return pix;
    }
    return null;
  }

  async tryGenerateHeroAiImage(params: {
    promptEn: string;
    styleGuideEn: string;
    aspect: '16:9' | '9:16';
    outPath: string;
    ignoreBudget?: boolean;
  }): Promise<{ path: string; imageUrl?: string; provider: string } | null> {
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 15_000) {
      return { path: params.outPath, provider: 'cache-ai' };
    }
    if (!params.ignoreBudget && this.cloudflareQuotaExhausted) return null;
    if (!CONFIG.CLOUDFLARE_ACCOUNT_ID || !CONFIG.CLOUDFLARE_API_TOKEN) return null;
    if (!params.ignoreBudget && this.aiImagesGenerated >= CONFIG.MAX_AI_IMAGES_PER_EPISODE) return null;

    const targetW = params.aspect === '16:9' ? 1920 : 1080;
    const targetH = params.aspect === '16:9' ? 1080 : 1920;
    const aspectCue = params.aspect === '16:9'
      ? 'wide 16:9 horizontal cinema framing, main focal subject positioned on the right side of the frame'
      : 'vertical 9:16 portrait framing';
    const lightingCue = params.ignoreBudget
      ? 'natural documentary poster lighting, authentic available light, restrained colors, physically plausible subject detail, NO cartoon look'
      : `${params.styleGuideEn}, natural 35mm documentary film still or clean 3D anatomical diagram, authentic lighting; avoid close-up human faces, waxy plastic skin, and neon`;
    const fullPrompt = `${params.promptEn}. ${lightingCue}, ${aspectCue}, clear subject detail, NO deformed faces, NO skin close-up, NO text, NO letters, NO watermark, NO logos.`;

    const maxAttempts = params.ignoreBudget ? 3 : 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt > 1) await new Promise(r => setTimeout(r, attempt * 3000));
        const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(CONFIG.CLOUDFLARE_ACCOUNT_ID)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${CONFIG.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt: fullPrompt, steps: params.ignoreBudget ? 8 : 6 }),
          signal: AbortSignal.timeout(45_000),
        });

        if (res.status === 429 || res.status === 401 || res.status === 403) {
          if (attempt < maxAttempts) continue;
          this.cloudflareQuotaExhausted = true;
          return null;
        }
        if (!res.ok) {
          if (attempt < maxAttempts) continue;
          return null;
        }

        let rawBuf: Buffer | null = null;
        const contentType = res.headers.get('content-type') || '';
        if (contentType.startsWith('image/')) {
          rawBuf = Buffer.from(await res.arrayBuffer());
        } else if (contentType.includes('application/json')) {
          const json: any = await res.json();
          const b64 = json?.result?.image;
          if (typeof b64 === 'string' && b64.length > 1000) rawBuf = Buffer.from(b64, 'base64');
        }
        if (!rawBuf || rawBuf.length < 8000) {
          if (attempt < maxAttempts) continue;
          return null;
        }

        fs.mkdirSync(path.dirname(params.outPath), { recursive: true });
        await sharp(rawBuf)
          .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
          .modulate({ saturation: 1.04 })
          .jpeg({ quality: 93, mozjpeg: true })
          .toFile(params.outPath);

        this.aiImagesGenerated++;
        return { path: params.outPath, provider: 'cloudflare-flux-1-schnell' };
      } catch {
        if (attempt >= maxAttempts) return null;
      }
    }
    return null;
  }

  async tryFetchArchivalImage(params: {
    queries: string[];
    aspect: '16:9' | '9:16';
    outPath: string;
  }): Promise<{ path: string; provider: string } | null> {
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 15_000) {
      return { path: params.outPath, provider: 'cache-archival' };
    }
    const ranked = this.archivalPool
      .filter(candidate => !this.usedArchivalUrls.has(candidate.url))
      .map(candidate => ({
        candidate,
        score: Math.max(0, ...params.queries.map(query => this.scoreCandidate(candidate.title, query))),
      }))
      .filter(item => item.score >= 8)
      .sort((a, b) => b.score - a.score);
    const next = ranked[0]?.candidate;
    if (!next) return null;
    this.usedArchivalUrls.add(next.url);

    const targetW = params.aspect === '16:9' ? 1920 : 1080;
    const targetH = params.aspect === '16:9' ? 1080 : 1920;

    try {
      const res = await fetch(next.url, {
        headers: { 'User-Agent': 'ViralSurvivalEngine/3.0 (scientific archival research)' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      const raw = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(raw).metadata();
      if (!meta.width || !meta.height || Math.max(meta.width, meta.height) < 600) return null;

      const blurredBg = await sharp(raw)
        .resize(targetW, targetH, { fit: 'cover' })
        .blur(26)
        .modulate({ brightness: 0.35, saturation: 0.35 })
        .toBuffer();

      const innerPhoto = await sharp(raw)
        .resize(Math.round(targetW * 0.76), Math.round(targetH * 0.74), { fit: 'inside', withoutEnlargement: false })
        .extend({ top: 10, bottom: 10, left: 10, right: 10, background: { r: 56, g: 189, b: 248, alpha: 0.85 } })
        .png()
        .toBuffer();

      const badgeSvg = `<svg width="${targetW}" height="${targetH}" xmlns="http://www.w3.org/2000/svg">
        <rect x="72" y="96" width="420" height="50" rx="8" fill="#020617" fill-opacity="0.86" stroke="#00F5D4" stroke-width="2"/>
        <text x="96" y="128" fill="#00F5D4" font-family="Consolas, Segoe UI, monospace" font-size="20" font-weight="700" letter-spacing="3">EVIDENCIA CIENTÍFICA REAL</text>
      </svg>`;

      fs.mkdirSync(path.dirname(params.outPath), { recursive: true });
      await sharp(blurredBg)
        .composite([
          { input: innerPhoto, gravity: 'center' },
          { input: Buffer.from(badgeSvg), top: 0, left: 0 },
        ])
        .jpeg({ quality: 92, mozjpeg: true })
        .toFile(params.outPath);

      return { path: params.outPath, provider: 'wikimedia-archival' };
    } catch {
      return null;
    }
  }

  private async generateDarkProceduralBackdrop(outPath: string, aspect: '16:9' | '9:16'): Promise<string> {
    const w = aspect === '16:9' ? 1920 : 1080;
    const h = aspect === '16:9' ? 1080 : 1920;
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bg" cx="50%" cy="42%" r="72%">
          <stop offset="0%" stop-color="#0f2942"/>
          <stop offset="55%" stop-color="#081324"/>
          <stop offset="100%" stop-color="#020611"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#bg)"/>
    </svg>`;
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toFile(outPath);
    return outPath;
  }

  async curateDocumentaryBeat(params: {
    scene: DocumentaryScene;
    script: DocumentaryScript;
    workDir: string;
  }): Promise<CuratedBeatAsset> {
    const { scene, script, workDir } = params;
    const pad = String(scene.sceneNumber).padStart(2, '0');
    const cacheKey = contentCacheKey([scene.spokenBeatEs || '', scene.visualPromptEn, ...(scene.videoSearchQueries || [])]);
    const vidOut = path.join(workDir, 'videos_16x9', `beat_${pad}_${cacheKey}.mp4`);
    const imgOut = path.join(workDir, 'scenes_16x9', `beat_${pad}_${cacheKey}.jpg`);
    const queries = scene.videoSearchQueries || [];
    const exactVisualPrompt = `Documentary subject: ${script.youtubeTitle}. Spoken beat: ${scene.spokenBeatEs || scene.subtitleCue}. Specific visual evidence: ${scene.visualPromptEn}`;

    if (scene.visualType === 'biometric_hud' && scene.biometricHud) {
      const bgVid = await this.fetchCuratedVideoClip({
        queries,
        mood: script.mood,
        aspect: '16:9',
        outPath: vidOut,
      });
      if (bgVid) {
        return {
          sceneNumber: scene.sceneNumber,
          mediaKind: 'biometric_hud',
          backgroundVideoPath: bgVid.path,
          durationSec: bgVid.durationSec,
          provider: `biometric-hud+${bgVid.provider}`,
          biometricHud: scene.biometricHud,
        };
      }
      const bgPhoto = await this.fetchCuratedPhotoFallback({
        queries: [...queries, ...script.chapters.flatMap(c => c.scenes.slice(0, 2).map(s => s.videoSearchQueries?.[0] || '')).filter(Boolean)],
        aspect: '16:9',
        outPath: imgOut,
      });
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'biometric_hud',
        filePath: bgPhoto?.path,
        provider: bgPhoto ? `biometric-hud+${bgPhoto.provider}` : 'biometric-hud',
        biometricHud: scene.biometricHud,
      };
    }

    if (scene.visualType === 'stat_dossier' && scene.statOverlay?.value && this.statDossiersUsed < 2) {
      this.statDossiersUsed++;
      const bgVid = await this.fetchCuratedVideoClip({
        queries,
        mood: script.mood,
        aspect: '16:9',
        outPath: vidOut,
      });
      if (bgVid) {
        return {
          sceneNumber: scene.sceneNumber,
          mediaKind: 'stat_dossier',
          backgroundVideoPath: bgVid.path,
          durationSec: bgVid.durationSec,
          provider: `motion-graphics-dossier+${bgVid.provider}`,
          statOverlay: scene.statOverlay,
        };
      }
      const bgPhoto = await this.fetchCuratedPhotoFallback({
        queries: [...queries, ...script.chapters.flatMap(c => c.scenes.slice(0, 2).map(s => s.videoSearchQueries?.[0] || '')).filter(Boolean)],
        aspect: '16:9',
        outPath: imgOut,
      });
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'stat_dossier',
        filePath: bgPhoto?.path,
        provider: bgPhoto ? `motion-graphics-dossier+${bgPhoto.provider}` : 'motion-graphics-dossier',
        statOverlay: scene.statOverlay,
      };
    }

    if (scene.visualType === 'archival_evidence') {
      const arch = await this.tryFetchArchivalImage({ queries, aspect: '16:9', outPath: imgOut });
      if (arch) {
        return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: arch.path, provider: arch.provider };
      }
    }

    if (scene.visualType === 'ai_cinema' && !isUncannyHumanCloseup(scene.visualPromptEn)) {
      const ai = await this.tryGenerateHeroAiImage({
        promptEn: exactVisualPrompt,
        styleGuideEn: script.visualStyleGuideEn,
        aspect: '16:9',
        outPath: imgOut,
      });
      if (ai) {
        return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: ai.path, provider: ai.provider };
      }
    }

    const video = await this.fetchCuratedVideoClip({ queries, mood: script.mood, aspect: '16:9', outPath: vidOut });
    if (video) {
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'video',
        filePath: video.path,
        durationSec: video.durationSec,
        provider: video.provider,
      };
    }

    const photo = await this.fetchCuratedPhotoFallback({ queries, aspect: '16:9', outPath: imgOut });
    if (photo) {
      return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: photo.path, provider: photo.provider };
    }

    const archFallback = await this.tryFetchArchivalImage({ queries, aspect: '16:9', outPath: imgOut });
    if (archFallback) {
      return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: archFallback.path, provider: archFallback.provider };
    }

    if (!isUncannyHumanCloseup(scene.visualPromptEn)) {
      const aiLast = await this.tryGenerateHeroAiImage({
        promptEn: exactVisualPrompt,
        styleGuideEn: script.visualStyleGuideEn,
        aspect: '16:9',
        outPath: imgOut,
      });
      if (aiLast) {
        return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: aiLast.path, provider: aiLast.provider };
      }
    }

    const episodeFallbackQueries = Array.from(
      new Set(
        script.chapters
          .flatMap(ch => ch.scenes.slice(0, 3).flatMap(sc => sc.videoSearchQueries || []))
          .filter(Boolean)
      )
    ).slice(0, 8);
    if (episodeFallbackQueries.length > 0) {
      const broadVid = await this.fetchCuratedVideoClip({
        queries: episodeFallbackQueries,
        mood: script.mood,
        aspect: '16:9',
        outPath: vidOut,
      });
      if (broadVid) {
        return { sceneNumber: scene.sceneNumber, mediaKind: 'video', filePath: broadVid.path, durationSec: broadVid.durationSec, provider: broadVid.provider };
      }
    }

    const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '16:9');
    return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' };
  }

  async curateBridgeShortAssets(params: {
    script: DocumentaryScript;
    workDir: string;
  }): Promise<CuratedBeatAsset[]> {
    const { script, workDir } = params;
    const shortBeats = script.bridgeShort.shortBeats;
    if (!shortBeats || shortBeats.length < 1) {
      throw new Error('No se puede curar el Short: faltan sus beats visuales sincronizados.');
    }

    const assets: CuratedBeatAsset[] = [];
    const shortUsedIds = new Set<string>();
    for (let i = 0; i < shortBeats.length; i++) {
      const beat = shortBeats[i];
      const slotNum = i + 1;
      const cacheKey = contentCacheKey([beat.spokenBeatEs, beat.visualPromptEn, ...beat.videoSearchQueries]);
      const vidOut = path.join(workDir, 'videos_9x16', `short_vid_${slotNum}_${cacheKey}.mp4`);
      const imgOut = path.join(workDir, 'scenes_9x16', `short_scene_${slotNum}_${cacheKey}.jpg`);
      const exactVisualPrompt = `Documentary subject: ${script.youtubeTitle}. Spoken beat: ${beat.spokenBeatEs}. Specific visual evidence: ${beat.visualPromptEn}`;

      if (beat.visualType === 'ai_cinema' && !isUncannyHumanCloseup(beat.visualPromptEn)) {
        const ai = await this.tryGenerateHeroAiImage({
          promptEn: exactVisualPrompt,
          styleGuideEn: script.visualStyleGuideEn,
          aspect: '9:16',
          outPath: imgOut,
        });
        if (ai) {
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: ai.path, provider: ai.provider });
          continue;
        }
      }

      const vid = await this.fetchCuratedVideoClip({
        queries: beat.videoSearchQueries,
        mood: script.mood,
        aspect: '9:16',
        outPath: vidOut,
        excludeIds: shortUsedIds,
      });
      if (vid) {
        assets.push({ sceneNumber: slotNum, mediaKind: 'video', filePath: vid.path, durationSec: vid.durationSec, provider: vid.provider });
        continue;
      }

      const photo = await this.fetchCuratedPhotoFallback({
        queries: beat.videoSearchQueries,
        aspect: '9:16',
        outPath: imgOut,
        excludeIds: shortUsedIds,
      });
      if (photo) {
        assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: photo.path, provider: photo.provider });
        continue;
      }

      if (!isUncannyHumanCloseup(beat.visualPromptEn)) {
        const aiFallback = await this.tryGenerateHeroAiImage({
          promptEn: exactVisualPrompt,
          styleGuideEn: script.visualStyleGuideEn,
          aspect: '9:16',
          outPath: imgOut,
        });
        if (aiFallback) {
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: aiFallback.path, provider: aiFallback.provider });
          continue;
        }
      }

      const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '9:16');
      assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' });
    }
    return assets;
  }
}
