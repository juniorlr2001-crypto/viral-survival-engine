import fs from 'fs';
import path from 'path';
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

const MOOD_ATMOSPHERE_VIDEO_QUERIES: Record<string, string[]> = {
  survival: ['ocean waves', 'storm clouds', 'heavy rain', 'underwater dark', 'misty mountains', 'lightning storm'],
  tension: ['medical monitor', 'microscope cells', 'storm clouds', 'dark corridor', 'red light', 'radar screen'],
  mystery: ['brain scan', 'laboratory dark', 'fog forest', 'night sky', 'underwater light', 'dark shadows'],
  awe: ['earth space', 'underwater ocean', 'glacier ice', 'aurora borealis', 'milky way', 'volcano night'],
};

export class EpisodeMediaCurator {
  private usedVideoIds = new Set<string>();
  private recentCrossEpisodeVideoIds = new Set<string>();
  private usedArchivalUrls = new Set<string>();
  private cloudflareQuotaExhausted = false;
  private aiImagesGenerated = 0;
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

  private scoreCandidate(slugOrTags: string, query: string): number {
    const cleanText = slugOrTags.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const textTokens = new Set(cleanText.split(/\s+/).filter(Boolean));
    const STOP_TOKENS = new Set([
      'the', 'and', 'for', 'with', 'from', 'into', 'over', 'under', 'near',
      'dark', 'slow', 'motion', 'view', 'close', 'shot', 'video', 'clip', 'scene', 'background',
    ]);
    const queryTokens = query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !STOP_TOKENS.has(w));

    for (const bad of DEFAULT_BLACKLIST_WORDS) {
      if (textTokens.has(bad) && !queryTokens.includes(bad)) return -1000;
    }

    let score = 0;
    let matchedContentTokens = 0;
    for (const q of queryTokens) {
      if (textTokens.has(q)) {
        score += 12;
        matchedContentTokens++;
      } else if (cleanText.includes(q)) {
        score += 8;
        matchedContentTokens++;
      }
    }
    if (queryTokens.length > 0 && matchedContentTokens === 0) return -1;
    for (const bonus of ['medical', 'underwater', 'storm', 'night', 'microscope', 'science', 'ocean', 'fire']) {
      if (textTokens.has(bonus)) score += 2;
    }
    return score;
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
    outPath: string
  ): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (!CONFIG.PEXELS_API_KEY) return null;
    const orientation = aspect === '16:9' ? 'landscape' : 'portrait';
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
        if (this.usedVideoIds.has(key)) continue;
        if (Number(v.duration || 0) < 4) continue;
        const vw = Number(v.width || 0);
        const vh = Number(v.height || 0);
        if (aspect === '16:9' && vw <= vh) continue;
        if (aspect === '9:16' && vh <= vw) continue;

        const slug = String(v.url || '').split('/video/')[1] || '';
        let score = this.scoreCandidate(slug, query);
        if (score < 8) continue;
        if (this.recentCrossEpisodeVideoIds.has(key)) score -= 40;
        if (score < 0) continue;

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
      this.usedVideoIds.add(`pexels:${chosen.video.id}`);

      const dur = await getMediaDurationSec(outPath).catch(() => Number(chosen.video.duration || 8));
      return { path: outPath, durationSec: dur, provider: `pexels-video:${chosen.video.id}` };
    } catch {
      return null;
    }
  }

  private async tryPixabayVideo(
    query: string,
    aspect: '16:9' | '9:16',
    outPath: string
  ): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (!CONFIG.PIXABAY_API_KEY) return null;
    try {
      const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(CONFIG.PIXABAY_API_KEY)}&q=${encodeURIComponent(query)}&per_page=25&safesearch=true`;
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) return null;
      const data: any = await res.json();
      const hits: any[] = Array.isArray(data?.hits) ? data.hits : [];
      const ranked: Array<{ hit: any; link: string; score: number }> = [];

      for (const h of hits) {
        const key = `pixabay:${h.id}`;
        if (this.usedVideoIds.has(key)) continue;
        if (Number(h.duration || 0) < 4) continue;
        let score = this.scoreCandidate(String(h.tags || ''), query);
        if (score < 8) continue;
        if (this.recentCrossEpisodeVideoIds.has(key)) score -= 40;
        if (score < 0) continue;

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
      this.usedVideoIds.add(`pixabay:${chosen.hit.id}`);

      const dur = await getMediaDurationSec(outPath).catch(() => Number(chosen.hit.duration || 8));
      return { path: outPath, durationSec: dur, provider: `pixabay-video:${chosen.hit.id}` };
    } catch {
      return null;
    }
  }

  async fetchCuratedVideoClip(params: {
    queries: string[];
    mood: string;
    aspect: '16:9' | '9:16';
    outPath: string;
    allowMoodFallback?: boolean;
  }): Promise<{ path: string; durationSec: number; provider: string } | null> {
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 40_000) {
      try {
        const dur = await getMediaDurationSec(params.outPath);
        if (dur > 2) return { path: params.outPath, durationSec: dur, provider: 'cache-video' };
      } catch {
        // re-fetch
      }
    }

    const moodFallbacks = params.allowMoodFallback
      ? MOOD_ATMOSPHERE_VIDEO_QUERIES[params.mood] || MOOD_ATMOSPHERE_VIDEO_QUERIES.tension
      : [];
    const allQueries = Array.from(new Set([...params.queries, ...moodFallbacks].map(q => q.trim()).filter(Boolean)));

    for (const q of allQueries) {
      const pex = await this.tryPexelsVideo(q, params.aspect, params.outPath);
      if (pex) return pex;
      const pix = await this.tryPixabayVideo(q, params.aspect, params.outPath);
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
      ? 'authentic 70mm IMAX biomedical & physics simulation poster lighting, crisp rim light on right-side subject, dark atmospheric negative space on the left for typography, high contrast, NO cartoon look'
      : `${params.styleGuideEn}, crisp 3D scientific & anatomical cutaway visualization, clean medical studio rim lighting, sharp forensic documentary detail, NOT generic dark fantasy AI art`;
    const fullPrompt = `${params.promptEn}. ${lightingCue}, ${aspectCue}, ultra sharp 8k detail, NO text, NO letters, NO watermark, NO logos.`;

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
    aspect: '16:9' | '9:16';
    outPath: string;
  }): Promise<{ path: string; provider: string } | null> {
    if (fs.existsSync(params.outPath) && fs.statSync(params.outPath).size > 15_000) {
      return { path: params.outPath, provider: 'cache-archival' };
    }
    const next = this.archivalPool.find(a => !this.usedArchivalUrls.has(a.url));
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
    const vidOut = path.join(workDir, 'videos_16x9', `beat_${pad}.mp4`);
    const imgOut = path.join(workDir, 'scenes_16x9', `beat_${pad}.jpg`);
    const queries = scene.videoSearchQueries?.length ? scene.videoSearchQueries : [scene.pexelsFallbackQuery].filter(Boolean);

    if (scene.visualType === 'animated_map' && scene.mapSpec?.from) {
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'animated_map',
        provider: 'motion-graphics-map',
        mapSpec: scene.mapSpec,
      };
    }

    if (scene.visualType === 'biometric_hud' && scene.biometricHud) {
      const bgVid = await this.fetchCuratedVideoClip({
        queries,
        mood: script.mood,
        aspect: '16:9',
        outPath: vidOut,
        allowMoodFallback: true,
      });
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'biometric_hud',
        backgroundVideoPath: bgVid?.path,
        durationSec: bgVid?.durationSec,
        provider: bgVid ? `biometric-hud+${bgVid.provider}` : 'biometric-hud',
        biometricHud: scene.biometricHud,
      };
    }

    if (scene.visualType === 'stat_dossier' && scene.statOverlay?.value) {
      const bgVid = await this.fetchCuratedVideoClip({
        queries,
        mood: script.mood,
        aspect: '16:9',
        outPath: vidOut,
        allowMoodFallback: true,
      });
      return {
        sceneNumber: scene.sceneNumber,
        mediaKind: 'stat_dossier',
        backgroundVideoPath: bgVid?.path,
        durationSec: bgVid?.durationSec,
        provider: bgVid ? `motion-graphics-dossier+${bgVid.provider}` : 'motion-graphics-dossier',
        statOverlay: scene.statOverlay,
      };
    }

    if (scene.visualType === 'archival_evidence') {
      const arch = await this.tryFetchArchivalImage({ aspect: '16:9', outPath: imgOut });
      if (arch) {
        return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: arch.path, provider: arch.provider };
      }
    }

    if (scene.visualType === 'ai_cinema') {
      const ai = await this.tryGenerateHeroAiImage({
        promptEn: scene.visualPromptEn,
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

    const aiLast = await this.tryGenerateHeroAiImage({
      promptEn: scene.visualPromptEn,
      styleGuideEn: script.visualStyleGuideEn,
      aspect: '16:9',
      outPath: imgOut,
    });
    if (aiLast) {
      return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: aiLast.path, provider: aiLast.provider };
    }

    const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '16:9');
    return { sceneNumber: scene.sceneNumber, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' };
  }

  async curateBridgeShortAssets(params: {
    script: DocumentaryScript;
    workDir: string;
    existingBeatAssets?: CuratedBeatAsset[];
  }): Promise<CuratedBeatAsset[]> {
    const { script, workDir, existingBeatAssets = [] } = params;
    const shortBeats = script.bridgeShort.shortBeats;

    const reusableVideos = existingBeatAssets.filter(a => a.mediaKind === 'video' && a.filePath && fs.existsSync(a.filePath));
    const reusableImages = existingBeatAssets.filter(
      a => a.mediaKind === 'image' && a.filePath && fs.existsSync(a.filePath) && !a.provider.includes('procedural')
    );

    if (shortBeats && shortBeats.length >= 6) {
      const assets: CuratedBeatAsset[] = [];
      for (let i = 0; i < shortBeats.length; i++) {
        const beat = shortBeats[i];
        const slotNum = i + 1;
        const vidOut = path.join(workDir, 'videos_9x16', `short_vid_${slotNum}.mp4`);
        const imgOut = path.join(workDir, 'scenes_9x16', `short_scene_${slotNum}.jpg`);

        if (beat.visualType === 'animated_map' && (script.bridgeShort.mapSpec?.from || script.primaryMapSpec?.from)) {
          assets.push({
            sceneNumber: slotNum,
            mediaKind: 'animated_map',
            provider: 'motion-graphics-map',
            mapSpec: script.bridgeShort.mapSpec || script.primaryMapSpec,
          });
          continue;
        }

        if (beat.visualType === 'ai_cinema') {
          const ai = await this.tryGenerateHeroAiImage({
            promptEn: beat.visualPromptEn,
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
        });
        if (vid) {
          assets.push({
            sceneNumber: slotNum,
            mediaKind: 'video',
            filePath: vid.path,
            durationSec: vid.durationSec,
            provider: vid.provider,
          });
          continue;
        }

        const aiFallback = await this.tryGenerateHeroAiImage({
          promptEn: beat.visualPromptEn,
          styleGuideEn: script.visualStyleGuideEn,
          aspect: '9:16',
          outPath: imgOut,
        });
        if (aiFallback) {
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: aiFallback.path, provider: aiFallback.provider });
        } else if (reusableImages.length > 0) {
          const picked = reusableImages[i % reusableImages.length];
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: picked.filePath, provider: `reused-img:${picked.provider}` });
        } else if (reusableVideos.length > 0) {
          const picked = reusableVideos[i % reusableVideos.length];
          assets.push({ sceneNumber: slotNum, mediaKind: 'video', filePath: picked.filePath, durationSec: picked.durationSec, provider: `reused-hd:${picked.provider}` });
        } else {
          const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '9:16');
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' });
        }
      }
      return assets;
    }

    const vidQueries = script.bridgeShort.videoSearchQueries?.length
      ? script.bridgeShort.videoSearchQueries
      : script.bridgeShort.pexelsFallbackQueries || [];
    const prompts = script.bridgeShort.visualPromptsEn || [];
    const totalSlots = Math.max(11, Math.min(14, Math.max(vidQueries.length, 11)));

    const assets: CuratedBeatAsset[] = [];
    for (let i = 0; i < totalSlots; i++) {
      const slotNum = i + 1;
      const vidOut = path.join(workDir, 'videos_9x16', `short_vid_${slotNum}.mp4`);
      const imgOut = path.join(workDir, 'scenes_9x16', `short_scene_${slotNum}.jpg`);

      if (i === 2 && (script.bridgeShort.mapSpec?.from || script.primaryMapSpec?.from)) {
        assets.push({
          sceneNumber: slotNum,
          mediaKind: 'animated_map',
          provider: 'motion-graphics-map',
          mapSpec: script.bridgeShort.mapSpec || script.primaryMapSpec,
        });
        continue;
      }

      const q = vidQueries[i % Math.max(1, vidQueries.length)] || '';
      const vid = q
        ? await this.fetchCuratedVideoClip({ queries: [q], mood: script.mood, aspect: '9:16', outPath: vidOut })
        : null;
      if (vid) {
        assets.push({ sceneNumber: slotNum, mediaKind: 'video', filePath: vid.path, durationSec: vid.durationSec, provider: vid.provider });
      } else if (prompts[i % Math.max(1, prompts.length)]) {
        const aiHook = await this.tryGenerateHeroAiImage({
          promptEn: prompts[i % prompts.length],
          styleGuideEn: script.visualStyleGuideEn,
          aspect: '9:16',
          outPath: imgOut,
        });
        if (aiHook) {
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: aiHook.path, provider: aiHook.provider });
          continue;
        }
        if (reusableImages.length > 0) {
          const picked = reusableImages[i % reusableImages.length];
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: picked.filePath, provider: `reused-img:${picked.provider}` });
        } else {
          const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '9:16');
          assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' });
        }
      } else if (reusableVideos.length > 0) {
        const picked = reusableVideos[i % reusableVideos.length];
        assets.push({ sceneNumber: slotNum, mediaKind: 'video', filePath: picked.filePath, durationSec: picked.durationSec, provider: `reused-hd:${picked.provider}` });
      } else {
        const fallbackImg = await this.generateDarkProceduralBackdrop(imgOut, '9:16');
        assets.push({ sceneNumber: slotNum, mediaKind: 'image', filePath: fallbackImg, provider: 'procedural-backdrop' });
      }
    }
    return assets;
  }
}
