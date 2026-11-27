import { CONFIG } from '../config.js';
import {
  BeatVisualType,
  BiometricTelemetry,
  CameraMotion,
  CinemaColorLook,
  DocumentaryScript,
  DocumentaryTopic,
  MapSpec,
  StatOverlay,
} from '../types.js';

const MOTIONS: CameraMotion[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left'];
const VALID_VISUAL_TYPES: BeatVisualType[] = [
  'video_broll',
  'ai_cinema',
  'animated_map',
  'stat_dossier',
  'biometric_hud',
  'archival_evidence',
];
const VALID_COLOR_LOOKS: CinemaColorLook[] = [
  'biomedical_cyan',
  'ocean_noir',
  'jungle_emerald',
  'arctic_steel',
  'coldwar_tungsten',
  'cosmos_gold',
  'vintage_sepia',
];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('La respuesta de Gemini no contiene un bloque JSON válido.');
  }
  const slice = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch {
    const sanitized = slice
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
    return JSON.parse(sanitized);
  }
}

function sanitizeMapSpec(raw: any): MapSpec | undefined {
  if (!raw || typeof raw !== 'object' || !raw.from) return undefined;
  const fLat = Number(raw.from.lat);
  const fLon = Number(raw.from.lon);
  if (!Number.isFinite(fLat) || !Number.isFinite(fLon)) return undefined;
  if (Math.abs(fLat) > 85 || Math.abs(fLon) > 180) return undefined;

  const map: MapSpec = {
    title: String(raw.title || 'SIMULACIÓN GEOGRÁFICA').trim().slice(0, 48),
    from: {
      name: String(raw.from.name || 'Origen').trim().slice(0, 32),
      lat: fLat,
      lon: fLon,
    },
    distanceLabel: raw.distanceLabel ? String(raw.distanceLabel).trim().slice(0, 24) : undefined,
    dateLabel: raw.dateLabel ? String(raw.dateLabel).trim().slice(0, 34) : undefined,
  };

  if (raw.to) {
    const tLat = Number(raw.to.lat);
    const tLon = Number(raw.to.lon);
    if (Number.isFinite(tLat) && Number.isFinite(tLon) && Math.abs(tLat) <= 85 && Math.abs(tLon) <= 180) {
      map.to = {
        name: String(raw.to.name || 'Destino').trim().slice(0, 32),
        lat: tLat,
        lon: tLon,
      };
    }
  }
  return map;
}

function sanitizeStatOverlay(raw: any): StatOverlay | undefined {
  if (!raw || typeof raw !== 'object' || !raw.value) return undefined;
  const value = String(raw.value).trim().slice(0, 24);
  if (!value) return undefined;
  return {
    eyebrow: raw.eyebrow ? String(raw.eyebrow).trim().slice(0, 38) : 'DATO CIENTÍFICO VERIFICADO',
    value,
    label: String(raw.label || '').trim().slice(0, 64),
    detail: raw.detail ? String(raw.detail).trim().slice(0, 96) : undefined,
  };
}

function sanitizeVitals(raw: any, chapterIdx: number): BiometricTelemetry {
  const defaultSurv = [96, 74, 48, 19, 1.4, 88][chapterIdx % 6];
  const defaultBpm = [84, 112, 138, 166, 192, 96][chapterIdx % 6];
  const pct = Number.isFinite(Number(raw?.survivalPct))
    ? Math.max(0.1, Math.min(99.9, Number(raw.survivalPct)))
    : defaultSurv;
  const bpm = Number.isFinite(Number(raw?.heartRateBpm))
    ? Math.max(40, Math.min(220, Math.round(Number(raw.heartRateBpm))))
    : defaultBpm;

  return {
    phaseLabel: String(raw?.phaseLabel || `FASE 0${chapterIdx + 1}`).trim().toUpperCase().slice(0, 36),
    survivalPct: pct,
    heartRateBpm: bpm,
    vitalMetricLabel: String(raw?.vitalMetricLabel || 'OXÍGENO Y PRESIÓN CRÍTICA').trim().toUpperCase().slice(0, 44),
    organOrSystem: String(raw?.organOrSystem || 'SISTEMA NERVIOSO Y CARDIOVASCULAR').trim().toUpperCase().slice(0, 38),
    dangerLevel: pct < 15 ? 'EXTREME' : pct < 35 ? 'CRITICAL' : pct < 65 ? 'HIGH' : 'MODERATE',
  };
}

async function callGeminiJson(prompt: string): Promise<any> {
  if (!CONFIG.GEMINI_API_KEY) {
    throw new Error('Falta SURV_GEMINI_API_KEY en .env para redactar el guion de simulación.');
  }

  const models = [
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
  ];
  let lastError = '';

  for (let round = 1; round <= 3; round++) {
    if (round > 1) {
      await new Promise(r => setTimeout(r, round * 10_000));
    }
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(CONFIG.GEMINI_API_KEY)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.72,
              maxOutputTokens: 32768,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(120_000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastError = `${model} HTTP ${res.status}: ${errText.slice(0, 220)}`;
          if (res.status === 429 || res.status === 503) await new Promise(r => setTimeout(r, 6000));
          continue;
        }

        const data: any = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('').trim();
        if (!text) continue;
        return extractJsonObject(text);
      } catch (err: any) {
        lastError = `${model}: ${err?.message || err}`;
      }
    }
  }
  throw new Error(`No se pudo generar el guion con Gemini: ${lastError}`);
}

export async function generateDocumentaryScript(
  topic: DocumentaryTopic,
  options: { quickMode?: boolean } = {}
): Promise<DocumentaryScript> {
  const isQuick = Boolean(options.quickMode);
  const chapterCount = isQuick ? 2 : 6;
  const beatsPerChapter = isQuick ? 6 : 12;
  const wordsPerChapter = isQuick ? '75 a 95' : '215 a 245';
  const totalTargetWords = isQuick
    ? '160 a 190 palabras (~1 min)'
    : '1,320 a 1,460 palabras (8.5 a 9.5 minutos de simulación intensa sin relleno)';

  const factsBlock = topic.verifiedFacts
    ? topic.verifiedFacts.slice(0, 4200)
    : 'Usa únicamente hechos científicos, médicos y físicos reales verificados.';

  const prompt = `Eres director jefe de simulaciones científicas y de supervivencia viral para YouTube (estilo Zack D. Films / Brew / How To Beat / Kurzgesagt Dark / Veritasium) en español latinoamericano neutro.

TEMA VERIFICADO:
- Título semilla: ${topic.titleSeed}
- Enfoque: ${topic.angle}
- Categoría: ${topic.category}
- Atmósfera visual base: ${topic.visualTheme}

DOSSIER CIENTÍFICO/HISTÓRICO REAL (Wikipedia):
${factsBlock}

TAREA:
Escribe un guion de SIMULACIÓN EN SEGUNDA PERSONA ("Tú / Tu cuerpo / Tus pulmones") diseñado específicamente para ENGANCHAR AL PÚBLICO MÁS FRÍO desde el segundo 0.0 y retenerlo hasta el final mediante una ESCALADA PROGRESIVA DE 6 FASES (con telemetría biométrica en pantalla: probabilidad de supervivencia cayendo de ~96% hasta el punto crítico ~0.5% en la Fase 5, y el protocolo científico real de salvación o desenlace en la Fase 6).

REQUISITOS ESTRICTOS DE NARRACIÓN PARA PÚBLICO FRÍO:
1. Extensión total: ${totalTargetWords}, dividido en exactamente ${chapterCount} fases (capítulos).
2. Cada fase DEBE tener ${wordsPerChapter} palabras de narración directa, visceral y ultra clara (hablándole a "ti" en segunda persona o combinando la simulación en tu cuerpo con el caso humano real documentado; cero relleno poético, sin markdown ni asteriscos).
3. Fase 1 (GANCHO ANTI-PÚBLICO FRÍO EN SEGUNDO 0.0): Arranca en el segundo 0 con la situación física o biológica inmediata ("Si una sola gota de...", "En el primer segundo en que...", "A diez metros bajo el agua tus pulmones..."). PROHIBIDO saludar.
4. Cada fase incluye un objeto "vitals" con la telemetría biométrica exacta de ese momento:
   - "phaseLabel": ej. "FASE 01 // MINUTO 00:05" o "NIVEL 03 // 1,000 METROS"
   - "survivalPct": número de 0.1 a 99 (ej. Fase 1: 96, Fase 2: 74, Fase 3: 45, Fase 4: 16, Fase 5: 0.8, Fase 6: 85)
   - "heartRateBpm": número de 60 a 205 (ej. 82, 115, 142, 175, 198, 95)
   - "vitalMetricLabel": medición clave corta (ej. "OXÍGENO EN SANGRE: 72%", "PRESIÓN: 9 ATMÓSFERAS", "TEMP INTERNA: 41.8°C")
   - "organOrSystem": órgano o sistema bajo estrés (ej. "SISTEMA NERVIOSO CENTRAL", "ALVÉOLOS PULMONARES")
5. Cada capítulo DEBE tener exactamente ${beatsPerChapter} planos visuales ("scenes", 72 planos en total, cortes cada ~6-7 segundos):
   - ~7 planos "video_broll" con 3 búsquedas cortas en inglés ("videoSearchQueries", 2-3 palabras simples).
   - 2 planos "ai_cinema" con prompt cinematográfico 70mm / simulación médica hiperrealista EN INGLÉS ("visualPromptEn").
   - 1 plano "biometric_hud" (mostrará en pantalla el monitor biométrico con la barra de supervivencia y ECG).
   - 1 plano "stat_dossier" con cifra clave ("statOverlay": { "eyebrow", "value", "label", "detail" }).
   - 1 plano "animated_map" o "archival_evidence" cuando aplique.
6. "bridgeShort" (DISEÑO VIRAL FASE 2 Y 3 — LOOP CIRCULAR INFINITO DE 33 A 39 SEGUNDOS):
   - "narrationEs": 84 a 98 palabras exactas en segunda persona.
   - Segundos 0-2: Gancho biológico/físico instantáneo imposible de deslizar.
   - Segundos 2-30: Escalada rápida minuto a minuto con cifras exactas.
   - Segundos 30-36 (LOOP CIRCULAR): PROHIBIDO despedirse o decir "Mira el video completo en el canal". La última oración debe revelar el dato más inquietante y terminar con un conector que enganche gramaticalmente con la primera palabra del segundo 0:00.
   - Incluye 14 búsquedas de video vertical ("videoSearchQueries") y 3 prompts heroicos ("visualPromptsEn").
7. "thumbnailHeadline": 2 a 3 PALABRAS ULTRA CORTAS EN MAYÚSCULAS (máx 14 chars en total) de alto impacto para público frío (ej. "99% MUERE AQUÍ", "NO SALTES", "1 GOTA BASTA", "0.1% VIVE", "45 SEGUNDOS", "NO NADES ASÍ").
8. "thumbnailStatBadge": dato corto explosivo para la esquina superior derecha (máx 11 chars, ej. "0.1% VIVE", "9 ATM", "195 BPM", "-40°C", "45 SEG").
9. "thumbnailPromptEn": póster 16:9 hiperrealista de altísimo CTR en inglés con COMPOSICIÓN REGLA DE TERCIOS: el sujeto o fenómeno biológico/físico dramático ubicado limpiamente en el LADO DERECHO del encuadre (tercio derecho), dejando el LADO IZQUIERDO oscuro y limpio para el texto. Iluminación cinematográfica 70mm de alto contraste, SIN texto, SIN letras.

DEVUELVE EXCLUSIVAMENTE UN OBJETO JSON VÁLIDO CON ESTA ESTRUCTURA:
{
  "colorLook": "biomedical_cyan | ocean_noir | jungle_emerald | arctic_steel | coldwar_tungsten | cosmos_gold | vintage_sepia",
  "visualStyleGuideEn": "string",
  "youtubeTitle": "string (máx 75 chars)",
  "thumbnailHeadline": "string (2-3 palabras cortas mayúsculas)",
  "thumbnailSubBadge": "string (máx 22 chars, ej: SIMULACIÓN REAL)",
  "thumbnailStatBadge": "string (máx 11 chars)",
  "thumbnailPromptEn": "string",
  "primaryMapSpec": {
    "title": "string",
    "from": { "name": "string", "lat": 0, "lon": 0 },
    "to": { "name": "string", "lat": 0, "lon": 0 },
    "distanceLabel": "string",
    "dateLabel": "string"
  },
  "youtubeDescriptionIntro": "string",
  "youtubeTags": ["12 tags en español"],
  "pinnedComment": "string (pregunta de supervivencia A vs B para generar debate masivo en comentarios)",
  "chapters": [
    {
      "chapterNumber": 1,
      "chapterTitle": "string",
      "chapterDate": "string",
      "chapterLocation": "string",
      "narrationEs": "string",
      "vitals": {
        "phaseLabel": "FASE 01 // MINUTO 00:05",
        "survivalPct": 96,
        "heartRateBpm": 88,
        "vitalMetricLabel": "OXÍGENO EN SANGRE: 98%",
        "organOrSystem": "SISTEMA RESPIRATORIO"
      },
      "scenes": [
        {
          "sceneNumber": 1,
          "visualType": "video_broll | ai_cinema | biometric_hud | stat_dossier | animated_map | archival_evidence",
          "visualPromptEn": "string",
          "videoSearchQueries": ["q1", "q2", "q3"],
          "pexelsFallbackQuery": "string",
          "cameraMotion": "zoom_in | zoom_out | pan_left | pan_right",
          "subtitleCue": "string",
          "locationStamp": "string opcional",
          "keyQuoteEs": "string opcional",
          "statOverlay": { "eyebrow": "string", "value": "string", "label": "string", "detail": "string" },
          "mapSpec": { "title": "string", "from": { "name": "string", "lat": 0, "lon": 0 }, "to": { "name": "string", "lat": 0, "lon": 0 }, "distanceLabel": "string", "dateLabel": "string" }
        }
      ]
    }
  ],
  "bridgeShort": {
    "hookTitle": "string (máx 32 chars)",
    "narrationEs": "string (84-98 palabras, loop circular sin despedida)",
    "visualPromptsEn": ["p1", "p2", "p3"],
    "videoSearchQueries": ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9", "q10", "q11", "q12", "q13", "q14"],
    "pexelsFallbackQueries": ["q1", "q2", "q3", "q4"],
    "youtubeTitle": "string (incluye #Shorts)",
    "youtubeDescription": "string",
    "hashtags": ["#Supervivencia", "#Ciencia", "#CuerpoHumano", "#Simulacion", "#Shorts"]
  }
}`;

  const raw = await callGeminiJson(prompt);
  if (!Array.isArray(raw?.chapters) || raw.chapters.length === 0) {
    throw new Error('Gemini no devolvió capítulos válidos.');
  }

  const primaryMapSpec = sanitizeMapSpec(raw.primaryMapSpec);
  let globalScene = 1;
  let mapsAssigned = 0;

  const normalizedChapters = raw.chapters.slice(0, chapterCount).map((ch: any, chIdx: number) => {
    const vitals = sanitizeVitals(ch.vitals, chIdx);
    const rawScenes = Array.isArray(ch.scenes) && ch.scenes.length > 0 ? ch.scenes : [];
    const scenes = [];
    let hasBiometricBeat = false;

    for (let s = 0; s < beatsPerChapter; s++) {
      const src = rawScenes[s] || rawScenes[s % Math.max(1, rawScenes.length)] || {};
      let vType: BeatVisualType = VALID_VISUAL_TYPES.includes(src.visualType)
        ? src.visualType
        : s === 0 || s === 6
          ? 'ai_cinema'
          : s === 2
            ? 'biometric_hud'
            : s === 4
              ? 'stat_dossier'
              : 'video_broll';

      if (vType === 'biometric_hud') hasBiometricBeat = true;

      const parsedMap = sanitizeMapSpec(src.mapSpec);
      const parsedStat = sanitizeStatOverlay(src.statOverlay);

      let finalMapSpec = parsedMap;
      if (vType === 'animated_map') {
        if (!finalMapSpec && primaryMapSpec && mapsAssigned < 2) finalMapSpec = primaryMapSpec;
        if (!finalMapSpec) vType = 'video_broll';
        else mapsAssigned++;
      }

      if (vType === 'stat_dossier' && !parsedStat) {
        vType = 'video_broll';
      }

      const rawQueries: string[] = Array.isArray(src.videoSearchQueries)
        ? src.videoSearchQueries.map((q: any) => String(q).trim()).filter(Boolean)
        : [];
      const fallbackQ = String(src.pexelsFallbackQuery || rawQueries[0] || 'dark medical monitor pulse').trim();
      const videoSearchQueries = rawQueries.length > 0 ? rawQueries.slice(0, 3) : [fallbackQ];

      const motion: CameraMotion = MOTIONS.includes(src.cameraMotion)
        ? src.cameraMotion
        : MOTIONS[(globalScene - 1) % MOTIONS.length];

      scenes.push({
        sceneNumber: globalScene++,
        visualType: vType,
        visualPromptEn: String(
          src.visualPromptEn ||
            `${topic.visualTheme}, feature-film 70mm cinema and biomedical simulation photography, dramatic lighting, no text, no watermark`
        ).trim(),
        videoSearchQueries,
        pexelsFallbackQuery: fallbackQ,
        cameraMotion: motion,
        subtitleCue: String(src.subtitleCue || ch.chapterTitle || '').trim().slice(0, 80),
        locationStamp: src.locationStamp ? String(src.locationStamp).trim().slice(0, 50) : undefined,
        keyQuoteEs: src.keyQuoteEs ? String(src.keyQuoteEs).trim().slice(0, 88) : undefined,
        statOverlay: vType === 'stat_dossier' ? parsedStat : undefined,
        biometricHud: vType === 'biometric_hud' ? vitals : undefined,
        mapSpec: vType === 'animated_map' ? finalMapSpec : undefined,
        weight: 1 / beatsPerChapter,
      });
    }

    if (chIdx === 0 && scenes.length > 0 && scenes[0].visualType === 'video_broll') {
      scenes[0].visualType = 'ai_cinema';
    }

    // Guarantee 1 live Biometric & Survival HUD card in every chapter so the viewer tracks the 96% -> 0.5% countdown!
    if (!hasBiometricBeat && scenes.length >= 3) {
      scenes[2].visualType = 'biometric_hud';
      scenes[2].biometricHud = vitals;
    }

    const cleanNarration = String(ch.narrationEs || '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\*\*|\*|##|#/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      chapterNumber: chIdx + 1,
      chapterTitle: String(ch.chapterTitle || `Fase ${chIdx + 1}`).trim(),
      chapterDate: ch.chapterDate ? String(ch.chapterDate).trim().slice(0, 28) : vitals.phaseLabel,
      chapterLocation: ch.chapterLocation ? String(ch.chapterLocation).trim().slice(0, 36) : vitals.organOrSystem,
      narrationEs: cleanNarration,
      vitals,
      scenes,
    };
  });

  const rawShort = raw.bridgeShort || {};
  const shortPrompts = Array.isArray(rawShort.visualPromptsEn) && rawShort.visualPromptsEn.length >= 2
    ? rawShort.visualPromptsEn.slice(0, 4).map((s: any) => String(s).trim()).filter(Boolean)
    : normalizedChapters[0].scenes.slice(0, 3).map((sc: any) => sc.visualPromptEn);

  const shortVidQueries = Array.isArray(rawShort.videoSearchQueries) && rawShort.videoSearchQueries.length >= 4
    ? rawShort.videoSearchQueries.slice(0, 15).map((s: any) => String(s).trim()).filter(Boolean)
    : normalizedChapters
        .flatMap((c: any) => c.scenes.map((sc: any) => sc.videoSearchQueries[0]))
        .filter(Boolean)
        .slice(0, 15);

  const shortPexels = Array.isArray(rawShort.pexelsFallbackQueries) && rawShort.pexelsFallbackQueries.length >= 3
    ? rawShort.pexelsFallbackQueries.slice(0, 8).map((s: any) => String(s).trim())
    : shortVidQueries.slice(0, 6);

  const shortNarration = String(rawShort.narrationEs || normalizedChapters[0].narrationEs.slice(0, 520))
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\*\*|\*/g, '')
    .replace(/(?:Si quieres conocer|Para conocer|Mira|Descubre|Encuentra)\s+(?:la historia completa|el documental completo|la simulación completa|toda la verdad)[^.!?]*[.!?]?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const slug = `${slugify(topic.id)}-${new Date().toISOString().slice(0, 10)}`;
  const colorLook: CinemaColorLook = VALID_COLOR_LOOKS.includes(raw.colorLook)
    ? raw.colorLook
    : topic.category === 'cuerpo_limite'
      ? 'biomedical_cyan'
      : 'ocean_noir';

  return {
    topicId: topic.id,
    slug,
    category: topic.category,
    mood: topic.mood,
    colorLook,
    visualStyleGuideEn: String(
      raw.visualStyleGuideEn ||
        `${topic.visualTheme}, feature-film 70mm anamorphic and biomedical simulation cinematography, ultra sharp, no text, no watermarks`
    ).trim(),
    youtubeTitle: String(raw.youtubeTitle || topic.titleSeed).trim().slice(0, 95),
    thumbnailHeadline: String(raw.thumbnailHeadline || '99% FALLA AQUÍ').trim().toUpperCase().slice(0, 24),
    thumbnailSubBadge: String(raw.thumbnailSubBadge || 'SIMULACIÓN REAL').trim().toUpperCase().slice(0, 24),
    thumbnailStatBadge: raw.thumbnailStatBadge ? String(raw.thumbnailStatBadge).trim().toUpperCase().slice(0, 14) : '0.1% VIVE',
    thumbnailPromptEn: String(raw.thumbnailPromptEn || topic.visualTheme).trim(),
    primaryMapSpec,
    youtubeDescriptionIntro: String(raw.youtubeDescriptionIntro || topic.angle).trim(),
    youtubeTags: Array.isArray(raw.youtubeTags) && raw.youtubeTags.length > 0
      ? raw.youtubeTags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 15)
      : ['supervivencia', 'cuerpo humano', 'simulacion', 'ciencia extrema', 'que pasaria si'],
    pinnedComment: String(raw.pinnedComment || '¿Qué harías tú en los primeros 10 segundos? Te leemos en los comentarios.').trim(),
    chapters: normalizedChapters,
    bridgeShort: {
      hookTitle: String(rawShort.hookTitle || raw.thumbnailHeadline || 'LÍMITE VITAL').trim().slice(0, 36),
      narrationEs: shortNarration,
      visualPromptsEn: shortPrompts,
      videoSearchQueries: shortVidQueries,
      pexelsFallbackQueries: shortPexels,
      mapSpec: sanitizeMapSpec(rawShort.mapSpec) || primaryMapSpec,
      youtubeTitle: String(rawShort.youtubeTitle || `${topic.titleSeed.slice(0, 68)} #Shorts`).trim().slice(0, 95),
      youtubeDescription: String(
        rawShort.youtubeDescription ||
          `Simulación completa en nuestro canal ${CONFIG.CHANNEL_NAME}.`
      ).trim(),
      hashtags: Array.isArray(rawShort.hashtags) && rawShort.hashtags.length > 0
        ? rawShort.hashtags.slice(0, 6).map((h: any) => String(h).trim())
        : ['#Supervivencia', '#Ciencia', '#CuerpoHumano', '#Simulacion', '#Shorts'],
    },
  };
}
