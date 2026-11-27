import fs from 'fs';
import path from 'path';
import { CONFIG } from './config.js';
import { CuratedBeatAsset, DocumentaryScript, EpisodeResult, MediaTelemetry, TopicCategory } from './types.js';
import {
  getAllKnownTopics,
  isTopicAlreadyUsed,
  loadHistory,
  markTopicUsed,
  selectNextDocumentaryTopic,
} from './services/topicRadar.js';
import { generateDocumentaryScript } from './services/scriptEngine.js';
import { generateNarrationAudio } from './services/narratorTts.js';
import { EpisodeMediaCurator } from './services/mediaCurator.js';
import { generateDocumentaryThumbnail, generateShortThumbnail } from './services/thumbnailGenerator.js';
import { ensureCinemaSfxPack, ensureDocumentaryMusicBed } from './services/ambientMusic.js';
import { assembleBridgeShortVideo, assembleDocumentaryVideo } from './services/docuAssembler.js';
import { auditDocumentaryCompliance } from './services/complianceGuard.js';
import { uploadEpisodeBundleToYouTube } from './services/youtubeUploader.js';

function parseArg(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  const found = process.argv.find(a => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

function computeMediaTelemetry(assets: CuratedBeatAsset[], durationSec: number): MediaTelemetry {
  let videoBrollCount = 0;
  let aiCinemaCount = 0;
  let animatedMapCount = 0;
  let statDossierCount = 0;
  let biometricHudCount = 0;
  let archivalCount = 0;
  let fallbackPhotoCount = 0;

  for (const a of assets) {
    if (a.mediaKind === 'animated_map') animatedMapCount++;
    else if (a.mediaKind === 'biometric_hud') biometricHudCount++;
    else if (a.mediaKind === 'stat_dossier') statDossierCount++;
    else if (a.mediaKind === 'video') videoBrollCount++;
    else if (a.provider.includes('wikimedia') || a.provider === 'cache-archival') archivalCount++;
    else if (a.provider.includes('cloudflare') || a.provider.includes('fal') || a.provider === 'cache-ai') aiCinemaCount++;
    else fallbackPhotoCount++;
  }

  const totalBeats = Math.max(1, assets.length);
  return {
    totalBeats,
    videoBrollCount,
    aiCinemaCount,
    animatedMapCount,
    statDossierCount,
    biometricHudCount,
    archivalCount,
    fallbackPhotoCount,
    avgSecPerBeat: Number((durationSec / totalBeats).toFixed(2)),
    resolution: '1920x1080@24fps',
  };
}

async function runEpisodeGenerator(): Promise<EpisodeResult> {
  const quickMode = process.argv.includes('--quick');
  const markUsed = !process.argv.includes('--no-history');
  const category = parseArg('category') as TopicCategory | undefined;
  const topicId = parseArg('topic-id');
  const customTopic = parseArg('topic');

  console.log('\n====================================================================');
  console.log(
    `🧬 VIRAL-SURVIVAL ENGINE v3.0 — SIMULACIÓN 2ª PERSONA & HUD BIOMÉTRICO (${quickMode ? 'PRUEBA RÁPIDA' : '1080p + SHORT LOOP'})`
  );
  console.log('====================================================================\n');

  const forceDiscover = process.argv.includes('--discover');
  const topic = await selectNextDocumentaryTopic({ category, topicId, customTopic, forceDiscover });
  console.log(`[Pipeline] 🎯 Caso seleccionado: "${topic.titleSeed}" (${topic.category})`);

  const episodeSlug = `${topic.id}-${new Date().toISOString().slice(0, 10)}${quickMode ? '-quick' : ''}`;
  const outDir = path.join(CONFIG.OUTPUT_DIR, episodeSlug);
  const workDir = path.join(outDir, 'work');
  fs.mkdirSync(workDir, { recursive: true });

  const scriptPath = path.join(outDir, 'script.json');
  let script: DocumentaryScript;
  if (fs.existsSync(scriptPath) && !process.argv.includes('--fresh')) {
    script = JSON.parse(fs.readFileSync(scriptPath, 'utf-8'));
  } else {
    script = await generateDocumentaryScript(topic, { quickMode });
    script.slug = episodeSlug;
    fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2), 'utf-8');
  }

  const [musicPath, sfx] = await Promise.all([
    ensureDocumentaryMusicBed(script.mood),
    ensureCinemaSfxPack(),
  ]);

  const chapterAudios: Array<{ chapterNumber: number; audioPath: string; durationSec: number }> = [];
  for (const ch of script.chapters) {
    const audioOut = await generateNarrationAudio({
      text: ch.narrationEs,
      outputBasePath: path.join(workDir, 'audio', `chapter_${String(ch.chapterNumber).padStart(2, '0')}`),
      mood: script.mood,
      style: 'documentary',
      voiceName: 'Fenrir',
    });
    chapterAudios.push({
      chapterNumber: ch.chapterNumber,
      audioPath: audioOut.audioPath,
      durationSec: audioOut.durationSec,
    });
  }

  const shortAudio = await generateNarrationAudio({
    text: script.bridgeShort.narrationEs,
    outputBasePath: path.join(workDir, 'audio', 'bridge_short'),
    mood: script.mood,
    style: 'short',
    voiceName: 'Fenrir',
  });

  const curator = new EpisodeMediaCurator();
  await curator.preloadArchivalMedia(topic);

  // Pre-generate 16:9 thumbnail first while Cloudflare AI rate limit bucket is 100% fresh
  const thumbnailPath = path.join(outDir, 'thumbnail_16x9.jpg');
  await generateDocumentaryThumbnail(script, workDir, thumbnailPath, { curator });

  const allScenes = script.chapters.flatMap(c => c.scenes);
  const beatAssets = new Map<number, CuratedBeatAsset>();

  console.log(`[Pipeline] 🎥 Curando ${allScenes.length} planos visuales 1080p (videos HD + IA + HUD Biométrico + mapas)...`);
  for (const sc of allScenes) {
    const curated = await curator.curateDocumentaryBeat({ scene: sc, script, workDir });
    beatAssets.set(sc.sceneNumber, curated);
  }

  const allCuratedArr = Array.from(beatAssets.values());
  const shortAssets = await curator.curateBridgeShortAssets({
    script,
    workDir,
    existingBeatAssets: allCuratedArr,
  });

  const shortThumbnailPath = path.join(outDir, 'thumbnail_short_9x16.jpg');
  await generateShortThumbnail(script, workDir, shortThumbnailPath, {
    fallbackImagePath: shortAssets.find(a => a.mediaKind === 'image' && a.filePath)?.filePath,
  });

  const documentaryPath = path.join(outDir, 'documentary_16x9.mp4');
  const captionsPath = path.join(outDir, 'captions.srt');
  const assembled = await assembleDocumentaryVideo({
    script,
    chapterAudios,
    beatAssets,
    musicPath,
    sfx,
    workDir,
    outputVideoPath: documentaryPath,
    outputSrtPath: captionsPath,
  });

  const shortPath = path.join(outDir, 'short_9x16.mp4');
  const assembledShort = await assembleBridgeShortVideo({
    script,
    shortAudioPath: shortAudio.audioPath,
    shortDurationSec: shortAudio.durationSec,
    shortAssets,
    shortThumbnailPath,
    musicPath,
    sfx,
    channelName: CONFIG.CHANNEL_NAME,
    workDir,
    outputShortPath: shortPath,
  });

  const mediaTelemetry = computeMediaTelemetry(allCuratedArr, assembled.durationSec);
  const chaptersBlock = assembled.chapterTimestamps.map(c => `${c.timestamp} ${c.title}`).join('\n');

  const fullYoutubeDescription = [
    script.youtubeDescriptionIntro,
    '',
    '📌 FASES DE LA SIMULACIÓN:',
    chaptersBlock,
    '',
    `💬 ${script.pinnedComment}`,
    '',
    '🤖 Simulación científica y de supervivencia · Narración asistida con voz IA, telemetría biométrica y reconstrucción visual cinematográfica.',
    '📚 Fuentes: literatura médica, registros físicos e investigaciones científicas verificadas.',
    '',
    '#Supervivencia #CuerpoHumano #CienciaExtrema #Simulacion #QuePasariaSi',
  ].join('\n');

  const compliance = auditDocumentaryCompliance({
    script,
    fullDescription: fullYoutubeDescription,
    durationSec: assembled.durationSec,
    thumbnailPath,
    mediaTelemetry,
    quickMode,
  });

  const metadataPath = path.join(outDir, 'metadata.json');
  const metadataPackage = {
    generatedAt: new Date().toISOString(),
    engineVersion: '3.0-biomedical-survival-simulation',
    colorLook: script.colorLook,
    topicId: topic.id,
    category: topic.category,
    durationSec: Number(assembled.durationSec.toFixed(1)),
    shortDurationSec: Number(assembledShort.durationSec.toFixed(1)),
    mediaTelemetry,
    youtube: {
      title: script.youtubeTitle,
      description: fullYoutubeDescription,
      tags: script.youtubeTags,
      chapters: assembled.chapterTimestamps,
      pinnedComment: script.pinnedComment,
    },
    bridgeShort: {
      title: script.bridgeShort.youtubeTitle,
      description: `${script.bridgeShort.youtubeDescription}\n\n${script.bridgeShort.hashtags.join(' ')}`,
      hashtags: script.bridgeShort.hashtags,
    },
    compliance,
    files: {
      documentary: documentaryPath,
      bridgeShort: shortPath,
      thumbnail: thumbnailPath,
      shortThumbnail: shortThumbnailPath,
      captionsSrt: captionsPath,
    },
  };
  fs.writeFileSync(metadataPath, JSON.stringify(metadataPackage, null, 2), 'utf-8');

  if (markUsed && !quickMode) {
    markTopicUsed(topic);
  }

  const autoUpload =
    process.argv.includes('--auto-upload') ||
    (process.env.SURV_AUTO_UPLOAD || '').trim().toLowerCase() === 'true';

  if (autoUpload && CONFIG.YOUTUBE_CLIENT_ID && CONFIG.YOUTUBE_CLIENT_SECRET && CONFIG.YOUTUBE_REFRESH_TOKEN) {
    await uploadEpisodeBundleToYouTube(metadataPath);
  }

  if (
    process.argv.includes('--clean-work') ||
    (process.env.SURV_CLEAN_WORK || '').trim().toLowerCase() === 'true'
  ) {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  console.log('\n====================================================================');
  console.log('✅ SIMULACIÓN v3.0 (1080p + HUD BIOMÉTRICO + SHORT LOOP) GENERADA');
  console.log(`📁 Carpeta:      ${outDir}`);
  console.log(`🎬 Video 16:9:   ${documentaryPath} (${(assembled.durationSec / 60).toFixed(2)} min)`);
  console.log(`📱 Short 9:16:   ${shortPath} (${assembledShort.durationSec.toFixed(1)} s)`);
  console.log(`🖼️ Miniatura:    ${thumbnailPath}`);
  console.log(
    `📊 Telemetría:   ${mediaTelemetry.totalBeats} planos (${mediaTelemetry.avgSecPerBeat}s/corte) -> ` +
      `${mediaTelemetry.videoBrollCount} videos HD | ${mediaTelemetry.biometricHudCount} HUD Biométricos | ` +
      `${mediaTelemetry.aiCinemaCount} IA | ${mediaTelemetry.statDossierCount} fichas`
  );
  console.log('====================================================================\n');

  return {
    slug: episodeSlug,
    outputDir: outDir,
    documentaryPath,
    shortPath,
    thumbnailPath,
    captionsPath,
    metadataPath,
    durationSec: assembled.durationSec,
    shortDurationSec: assembledShort.durationSec,
    mediaTelemetry,
    compliance,
  };
}

if (process.argv.includes('--list-topics')) {
  const history = loadHistory();
  const allTopics = getAllKnownTopics();
  const availableCount = allTopics.filter(t => !isTopicAlreadyUsed(t, history)).length;
  console.log(`\n🧬 Banco de simulaciones verificadas (${availableCount} disponibles / ${allTopics.length} en semilla local):\n`);
  for (const t of allTopics) {
    const used = isTopicAlreadyUsed(t, history);
    console.log(`  - ${used ? '✅ [USADO]     ' : '🟢 [DISPONIBLE]'} [${t.category}] ${t.id} -> ${t.titleSeed}`);
  }
  process.exit(0);
}

runEpisodeGenerator().catch(err => {
  console.error('\n❌ Error generando simulación:', err?.stack || err?.message || err);
  process.exit(1);
});
