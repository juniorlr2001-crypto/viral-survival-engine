import { CONFIG } from '../config.js';
import {
  BeatVisualType,
  BiometricTelemetry,
  CameraMotion,
  CinemaColorLook,
  CreativeDnaPlan,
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

const DANGLING_SPANISH_WORDS = new Set([
  'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'EN', 'CON', 'POR', 'PARA', 'SIN', 'BAJO', 'SOBRE', 'ENTRE', 'HACIA', 'HASTA', 'UN', 'UNA', 'Y', 'O', 'QUE',
]);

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

function sanitizeThumbnailHeadline(rawHeadline: string, fallback = 'ERROR LETAL'): string {
  const cleaned = String(rawHeadline || '')
    .toUpperCase()
    .replace(/[¿?¡!"'.,:;()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;

  const words = cleaned.split(' ').slice(0, 4);
  while (words.length > 1 && DANGLING_SPANISH_WORDS.has(words[words.length - 1])) {
    words.pop();
  }
  const joined = words.join(' ').slice(0, 19).trim();
  const finalWords = joined.split(' ');
  while (finalWords.length > 1 && DANGLING_SPANISH_WORDS.has(finalWords[finalWords.length - 1])) {
    finalWords.pop();
  }
  const res = finalWords.join(' ').trim();
  return res.length >= 4 ? res : fallback;
}

function sanitizeMobileTitle(rawTitle: string, fallback: string): string {
  let title = String(rawTitle || fallback).replace(/\s+/g, ' ').trim();
  if (title.length > 64 && title.includes(':')) {
    const [left, right] = title.split(':').map(s => s.trim());
    if (left.length >= 28 && left.length <= 62) title = left;
    else if (right && right.length >= 28 && right.length <= 62) title = right;
  }
  return title.slice(0, 72).trim();
}

async function callGeminiJson<T = any>(prompt: string, validate?: (raw: any) => T): Promise<T> {
  if (!CONFIG.GEMINI_API_KEY) {
    throw new Error('Falta SURV_GEMINI_API_KEY en .env para redactar el guion de simulación.');
  }

  const models = [
    'gemini-3.5-flash',
    'gemini-3.6-flash',
    'gemini-3.7-flash',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-flash-latest',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
  ];
  let lastError = '';

  for (let round = 1; round <= 4; round++) {
    if (round > 1) {
      const waitSec = round * 12;
      console.log(`[ScriptEngine] ⏳ Reintentando ronda ${round}/4 tras ${waitSec}s de espera...`);
      await new Promise(r => setTimeout(r, waitSec * 1000));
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
              temperature: 0.75,
              maxOutputTokens: 32768,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(90_000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          lastError = `${model} HTTP ${res.status}: ${errText.slice(0, 220)}`;
          console.warn(`[ScriptEngine] ⚠️ ${lastError}`);
          if (res.status === 429 || res.status === 503) await new Promise(r => setTimeout(r, 8000));
          continue;
        }

        const data: any = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('').trim();
        if (!text) {
          lastError = `${model} devolvió respuesta vacía.`;
          console.warn(`[ScriptEngine] ⚠️ ${lastError}`);
          continue;
        }
        const parsed = extractJsonObject(text);
        const result = validate ? validate(parsed) : (parsed as T);
        console.log(`[ScriptEngine] ✅ Guion de simulación generado con ${model} (${text.length} chars).`);
        return result;
      } catch (err: any) {
        lastError = `${model}: ${err?.message || err}`;
        console.warn(`[ScriptEngine] ⚠️ ${lastError}`);
      }
    }
  }
  throw new Error(`No se pudo generar el guion con Gemini: ${lastError}`);
}

export async function generateDocumentaryScript(
  topic: DocumentaryTopic,
  options: { quickMode?: boolean; creativePlan?: CreativeDnaPlan } = {}
): Promise<DocumentaryScript> {
  const isQuick = Boolean(options.quickMode);
  const plan = options.creativePlan;
  const chapterCount = isQuick ? 2 : 5;
  const beatsPerChapter = isQuick ? 6 : 14;
  const wordsPerChapter = isQuick ? '75 a 95' : '125 a 145';
  const totalTargetWords = isQuick
    ? '160 a 190 palabras (~1 min)'
    : '625 a 725 palabras (4.0 a 4.7 minutos de ritmo implacable y cero relleno)';

  const shortMinW = plan?.targetShortMinWords || 50;
  const shortMaxW = plan?.targetShortMaxWords || 62;

  const factsBlock = topic.verifiedFacts
    ? topic.verifiedFacts.slice(0, 4200)
    : 'Usa únicamente hechos científicos, médicos y físicos reales verificados.';

  const narrativeBlock = plan
    ? `\nESTRUCTURA NARRATIVA ROTATIVA DE ESTE EPISODIO (ANTI-MONOTONÍA):\n- Arquetipo asignado: ${plan.narrativeInstructionEs}\n- PROHIBIDO empezar el título igual que episodios recientes: ${plan.forbiddenOpeningPhrases.join(' | ') || 'ninguno'}.\n- PROHIBIDO repetir estos badges de esquina ya usados: ${plan.forbiddenStatBadges.join(', ')}.`
    : '';

  const learningBlock = plan?.learningBriefEs ? `\n${plan.learningBriefEs}\n` : '';

  const thumbCompositionCue =
    plan?.thumbnailArchetype === 'editorial_right'
      ? 'el fenómeno biológico/físico hiperrealista y brillante DEBE ubicarse en el LADO IZQUIERDO (tercio izquierdo), dejando el LADO DERECHO oscuro y limpio para el texto'
      : plan?.thumbnailArchetype === 'cinema_bottom'
        ? 'el sujeto o fenómeno físico/médico brillante DEBE ubicarse en el CENTRO SUPERIOR del encuadre, dejando el TERCIO INFERIOR más oscuro para el titular'
        : 'el sujeto o fenómeno biológico/físico brillante DEBE ubicarse en el LADO DERECHO (tercio derecho), dejando el LADO IZQUIERDO oscuro y limpio para el texto';

  const prompt = `Eres director jefe de simulaciones científicas y de supervivencia viral para YouTube (estilo Zack D. Films / Brew / How To Beat / Veritasium) en español latinoamericano neutro, diseñado para ENGANCHAR A TODO TIPO DE PÚBLICO desde el segundo 0.0.

TEMA VERIFICADO:
- Título semilla: ${topic.titleSeed}
- Enfoque: ${topic.angle}
- Categoría: ${topic.category}
- Atmósfera visual base: ${topic.visualTheme}
${narrativeBlock}
${learningBlock}
DOSSIER CIENTÍFICO/HISTÓRICO REAL (Wikipedia):
${factsBlock}

REGLAS ESTRICTAS PARA RETENCIÓN >75% Y ANTI-SLOP IA:
1. Extensión 16:9: ${totalTargetWords}, dividido en exactamente ${chapterCount} fases de ${wordsPerChapter} palabras cada una en segunda persona ("Tú / Tu cuerpo / Tus pulmones"), directo, físico, cero relleno poético y sin markdown.
2. SEGUNDO 0.0 + OPEN LOOP ACUMULATIVO (RETENCIÓN >=75%): Arranca en la primera sílaba con el error mortal o la física directa sobre el espectador ("El 95% comete este error en el primer segundo...", "Una sola gota basta para...", "Si haces esto, tus pulmones colapsan en..."). PROHIBIDO saludar o dar introducciones lentas. En los primeros 15 segundos plantea una paradoja física contraintuitiva que SOLO se resuelve en la fase 5, inserta un giro de re-enganche al abrir la fase 3 ("Pero la verdadera trampa mortal ocurre un segundo después...") y cierra cada fase con una incógnita sin resolver.
3. PROHIBIDO CLICHÉS DE IA (ESTILO HUMANO VERITASIUM / ZACK D. FILMS):
   - NUNCA uses frases genéricas de IA como "en un abrir y cerrar de ojos", "batalla silenciosa", "dato escalofriante", "bomba de tiempo", "sin previo aviso", "desenlace fatal", "imagina por un momento".
   - Usa COMPARACIONES FÍSICAS TANGIBLES y fuentes reales verificables ("tus pulmones se comprimen al tamaño de una pelota de tenis", "la presión equivale a tres autos sobre tu pecho", citando Ley de Boyle / NASA / NEJM / caso clínico real).
4. "youtubeTitle" (EMPAQUETADO MÓVIL DE ALTO CTR >=5% — CERO SPOILERS):
   - Máximo 54 caracteres ideales (tope absoluto 60) para verse COMPLETO sin cortarse en celulares.
   - Comprensible al instante con brecha de curiosidad abierta; PROHIBIDO dar la respuesta en el título o repetir literalmente las palabras de "thumbnailHeadline". Evita dos puntos ":" innecesarios.
5. Cada fase incluye "vitals" reales coherentes con ese instante ("phaseLabel", "survivalPct", "heartRateBpm", "vitalMetricLabel", "organOrSystem") y exactamente ${beatsPerChapter} planos ("scenes", ~70 cortes sincronizados cada ~4.3s):
   - OBLIGATORIO PARA SINCRONIZACIÓN 1:1: Cada escena en "scenes" DEBE llevar "spokenBeatEs" (la frase exacta de 10-14 palabras que el narrador dice MIENTRAS se ve ese plano). La suma de todos los "spokenBeatEs" debe reproducir exactamente toda la narración de la fase, en orden y sin omisiones ni repeticiones.
   - REGLA DE ORO VISUAL: Tanto "visualPromptEn" como "videoSearchQueries" de cada escena DEBEN mostrar LITERALMENTE el objeto, órgano, entorno o acción física mencionada en SU propio "spokenBeatEs" (ej. si "spokenBeatEs" habla de los alvéolos colapsando, busca "lungs alveoli medical" o dibuja un diagrama 3D de alvéolos colapsando — PROHIBIDO poner nubes, pasillos oscuros o caras aleatorias).
   - ~10 planos "video_broll" con 3 búsquedas cortas de 2 palabras concretas en inglés ("videoSearchQueries").
   - 2-3 planos "ai_cinema" con prompt DE DIAGRAMA ANATÓMICO 3D O SIMULACIÓN FORENSE CLARA Y BIEN ILUMINADA EN INGLÉS ("visualPromptEn", ej. clean 3D medical cross-section anatomical render, laboratory forensic visualization, crisp studio lighting). PROHIBIDO pedir primeros planos de rostros, ojos, labios o piel humana en "visualPromptEn" (parecen de plástico/IA); usa diagramas internos, objetos o vistas amplias.
   - Máximo 1 plano "biometric_hud" y máximo 1-2 "stat_dossier" EN TODO EL VIDEO (NO en cada fase, para evitar tarjetas repetitivas); NO uses "animated_map".
6. "bridgeShort" (RETENCIÓN >=100% + SINCRONIZACIÓN LITERAL BEAT POR BEAT — ~24 SEGUNDOS RESPIRABLES):
   - "shortBeats": arreglo de exactamente 6 escenas en orden cronológico (~4 segundos por escena, SIN cortes frenéticos). Cada escena lleva:
     * "spokenBeatEs": una frase completa exacta de narrationEs (distribuye ENTRE ${shortMinW} Y ${shortMaxW} PALABRAS entre las 6 escenas, ~8-11 palabras cada una).
     * "visualType": "video_broll" | "ai_cinema" (NUNCA "animated_map"; usa "ai_cinema" SOLO para un diagrama anatómico interno o simulación física no filmable, y "video_broll" para acciones/objetos filmables).
     * "visualPromptEn": descripción LITERAL en inglés de diagrama 3D / acción que coincida con ESTE "spokenBeatEs" exacto (PROHIBIDO pedir close-ups de rostros o piel humana).
     * "videoSearchQueries": 2 búsquedas cortas en inglés (2 palabras concretas) que coincidan literalmente con lo que cuenta ESE "spokenBeatEs".
   - Segundos 0-4 (beat 1): INTERRUPCIÓN DE PATRÓN + MISTERIO INMEDIATO (error contraintuitivo o cifra física chocante; nunca reveles la solución en los primeros 5 segundos).
   - Segundos 4-20 (beats 2-5): Escalada física paso a paso con el mecanismo anatómico exacto ("Demuéstralo" con ciencia real).
   - Últimos 4 segundos (beat 6 — LOOP CIRCULAR SIN PAUSA): PROHIBIDO despedirse o decir "Mira el video completo". Termina con una cláusula inconclusa que conecte gramaticalmente directo con la primera palabra del beat 1.
   - "pinnedComment": Pregunta polarizante A vs B o reto físico ("¿Tú qué harías...?") + referencia natural al título completo en el canal.
6. MINIATURA 16:9 DE ALTO BRILLO Y CTR:
   - "thumbnailHeadline": 2 o 3 PALABRAS COMPLETAS EN ESPAÑOL EN MAYÚSCULAS (máx 14 chars en total, ej. "NO SALTES", "1 GOTA BASTA", "45 SEGUNDOS", "NO NADES ASÍ", "PULMÓN ROTO"). PROHIBIDO frases cortadas a la mitad como "11KM BAJO" o terminar en preposición ("BAJO", "DE", "EN").
   - "thumbnailStatBadge": dato corto ESPECÍFICO Y ÚNICO de este caso (máx 11 chars, ej. "1,100 ATM", "195 BPM", "-40°C", "15 SEG", "95% FALLA"). PROHIBIDO usar "0.1% VIVE".
   - "thumbnailPromptEn": póster hiperrealista 70mm EN INGLÉS MUY BIEN ILUMINADO Y COLORIDO (sujeto brillante y nítido en pantallas pequeñas, NUNCA oscuro ni negro sobre negro): ${thumbCompositionCue}. SIN texto, SIN letras.

IMPORTANTE: "chapters" DEBE contener exactamente ${chapterCount} elementos (chapterNumber 1..${chapterCount}), cada uno con ${beatsPerChapter} escenas en "scenes", y "bridgeShort.shortBeats" DEBE contener exactamente 6 elementos.
DEVUELVE EXCLUSIVAMENTE UN OBJETO JSON VÁLIDO:
{
  "colorLook": "biomedical_cyan | ocean_noir | jungle_emerald | arctic_steel | coldwar_tungsten | cosmos_gold | vintage_sepia",
  "visualStyleGuideEn": "string",
  "youtubeTitle": "string (<= 58 chars ideal)",
  "thumbnailHeadline": "string (2-3 palabras completas mayúsculas)",
  "thumbnailSubBadge": "string (máx 20 chars)",
  "thumbnailStatBadge": "string (máx 11 chars, específico y sin repetir 0.1% VIVE)",
  "thumbnailPromptEn": "string (alto brillo y contraste sobre el sujeto, sin texto)",
  "primaryMapSpec": {
    "title": "string",
    "from": { "name": "string", "lat": 0, "lon": 0 },
    "to": { "name": "string", "lat": 0, "lon": 0 },
    "distanceLabel": "string",
    "dateLabel": "string"
  },
  "youtubeDescriptionIntro": "string",
  "youtubeTags": ["12 tags en español"],
  "pinnedComment": "string (pregunta A vs B de supervivencia)",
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
          "spokenBeatEs": "Frase exacta de 10-14 palabras narrada durante este plano visual",
          "visualType": "video_broll | ai_cinema | biometric_hud | stat_dossier | animated_map | archival_evidence",
          "visualPromptEn": "Literal 3D anatomical/physical visualization in English matching spokenBeatEs",
          "videoSearchQueries": ["2-word concrete noun query 1", "query 2", "query 3"],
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
    "hookTitle": "string (máx 30 chars)",
    "narrationEs": "string (${shortMinW}-${shortMaxW} palabras exactas = unión exacta de shortBeats, loop circular sin despedida)",
    "shortBeats": [
      {
        "spokenBeatEs": "frase exacta de narrationEs; distribuye el total de palabras en exactamente 6 escenas completas y bien acompasadas",
        "visualType": "video_broll | ai_cinema",
        "visualPromptEn": "Literal 3D/physical prompt in English matching this exact spokenBeatEs (NO human face/skin close-ups)",
        "videoSearchQueries": ["concrete query 1", "concrete query 2"]
      }
    ],
    "visualPromptsEn": ["p1", "p2", "p3"],
    "videoSearchQueries": ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9", "q10", "q11"],
    "pexelsFallbackQueries": ["q1", "q2", "q3", "q4"],
    "youtubeTitle": "string (máx 65 chars, incluye #Shorts)",
    "youtubeDescription": "string",
    "pinnedComment": "string (pregunta rápida A vs B para comentarios del Short)",
    "hashtags": ["#Supervivencia", "#Ciencia", "#CuerpoHumano", "#Simulacion", "#Shorts"]
  }
}`;

  const normalizeScript = (raw: any): DocumentaryScript => {
  if (!Array.isArray(raw?.chapters) || raw.chapters.length < chapterCount) {
    throw new Error(
      `Gemini devolvió ${Array.isArray(raw?.chapters) ? raw.chapters.length : 0}/${chapterCount} capítulos válidos.`
    );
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
        : s === 0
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
      const fallbackQ = String(src.pexelsFallbackQuery || rawQueries[0] || '').trim();
      const visualPromptEn = String(
        src.visualPromptEn ||
          `${topic.visualTheme}, clean 3D anatomical and scientific simulation photography, crisp studio lighting, no text, no watermark`
      ).trim();
      const videoSearchQueries = rawQueries.length > 0
        ? rawQueries.slice(0, 3)
        : [fallbackQ || topic.visualTheme.split(/[\s,]+/).filter(w => w.length > 3).slice(0, 2).join(' ') || 'scientific simulation'];

      const motion: CameraMotion = MOTIONS.includes(src.cameraMotion)
        ? src.cameraMotion
        : MOTIONS[(globalScene - 1) % MOTIONS.length];

      const cleanBeat = String(src.spokenBeatEs || '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\*\*|\*|##|#/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      scenes.push({
        sceneNumber: globalScene++,
        spokenBeatEs: cleanBeat || undefined,
        visualType: vType === 'animated_map' ? 'video_broll' : vType,
        visualPromptEn,
        videoSearchQueries,
        pexelsFallbackQuery: fallbackQ || videoSearchQueries[0],
        cameraMotion: motion,
        subtitleCue: String(src.subtitleCue || ch.chapterTitle || '').trim().slice(0, 80),
        locationStamp: src.locationStamp ? String(src.locationStamp).trim().slice(0, 50) : undefined,
        keyQuoteEs: src.keyQuoteEs ? String(src.keyQuoteEs).trim().slice(0, 88) : undefined,
        statOverlay: vType === 'stat_dossier' ? parsedStat : undefined,
        biometricHud: vType === 'biometric_hud' ? vitals : undefined,
        mapSpec: undefined,
        weight: 1 / beatsPerChapter,
      });
    }

    if (!hasBiometricBeat && chIdx % 2 === 0 && scenes.length >= 3) {
      scenes[2].visualType = 'biometric_hud';
      scenes[2].biometricHud = vitals;
    }

    // Lock 1:1 spoken-beat synchronization when spokenBeatEs are present
    const spokenParts = scenes.map(sc => sc.spokenBeatEs || '').filter(Boolean);
    let cleanNarration = String(ch.narrationEs || spokenParts.join(' ') || '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\*\*|\*|##|#/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const normalizeForMatch = (text: string) => text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const normalizedNarration = normalizeForMatch(cleanNarration);
    const normalizedBeatNarration = normalizeForMatch(spokenParts.join(' '));
    if (
      spokenParts.length !== scenes.length ||
      !normalizedBeatNarration ||
      normalizedBeatNarration !== normalizedNarration
    ) {
      const narrationWords = cleanNarration.split(/\s+/).filter(Boolean);
      if (narrationWords.length < scenes.length) {
        throw new Error(`La fase ${chIdx + 1} no tiene suficiente narración para sincronizar sus escenas.`);
      }

      const beatWeights = scenes.map(scene => Math.max(1, (scene.spokenBeatEs || '').split(/\s+/).filter(Boolean).length));
      const totalBeatWeight = beatWeights.reduce((total, weight) => total + weight, 0);
      let wordOffset = 0;
      let cumulativeWeight = 0;
      for (let sceneIndex = 0; sceneIndex < scenes.length; sceneIndex++) {
        cumulativeWeight += beatWeights[sceneIndex];
        const remainingScenes = scenes.length - sceneIndex - 1;
        const proportionalEnd = Math.round((cumulativeWeight / totalBeatWeight) * narrationWords.length);
        const wordEnd = sceneIndex === scenes.length - 1
          ? narrationWords.length
          : Math.min(
              narrationWords.length - remainingScenes,
              Math.max(wordOffset + 1, proportionalEnd)
            );
        scenes[sceneIndex].spokenBeatEs = narrationWords.slice(wordOffset, wordEnd).join(' ');
        wordOffset = wordEnd;
      }
      console.warn(
        `[ScriptEngine] Los fragmentos narrados de la fase ${chIdx + 1} no coincidían exactamente; se redistribuyó la narración original en orden entre las escenas.`
      );
    }
    cleanNarration = scenes.map(scene => scene.spokenBeatEs || '').join(' ').replace(/\s+/g, ' ').trim();
    const totalChars = scenes.reduce((acc, sc) => acc + Math.max(12, (sc.spokenBeatEs || '').length), 0) || 1;
    for (const sc of scenes) {
      sc.weight = Number((Math.max(12, (sc.spokenBeatEs || '').length) / totalChars).toFixed(4));
    }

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
  const rawShortBeats: any[] = Array.isArray(rawShort.shortBeats) ? rawShort.shortBeats : [];
  const shortQueryFallbacks: string[] = [
    ...(Array.isArray(rawShort.videoSearchQueries) ? rawShort.videoSearchQueries : []),
    ...(Array.isArray(rawShort.pexelsFallbackQueries) ? rawShort.pexelsFallbackQueries : []),
    ...normalizedChapters.flatMap((c: any) => c.scenes.map((sc: any) => sc.videoSearchQueries?.[0])),
  ]
    .map((query: any) => String(query || '').trim())
    .filter(Boolean);
  const shortPromptFallbacks: string[] = [
    ...(Array.isArray(rawShort.visualPromptsEn) ? rawShort.visualPromptsEn : []),
    ...normalizedChapters.flatMap((c: any) => c.scenes.map((sc: any) => sc.visualPromptEn)),
  ]
    .map((p: any) => String(p || '').trim())
    .filter(Boolean);

  const normalizedShortBeats = rawShortBeats.slice(0, 6).map((b: any, index: number) => {
    const videoSearchQueries = Array.isArray(b?.videoSearchQueries)
      ? b.videoSearchQueries.map((query: any) => String(query).trim()).filter(Boolean).slice(0, 3)
      : [];
    if (videoSearchQueries.length === 0) {
      const fb = shortQueryFallbacks[index % Math.max(1, shortQueryFallbacks.length)];
      if (fb) videoSearchQueries.push(fb);
    }
    const visualPromptEn =
      String(b?.visualPromptEn || '').trim() ||
      shortPromptFallbacks[index % Math.max(1, shortPromptFallbacks.length)] ||
      `${topic.visualTheme}, clean 3D scientific simulation, crisp studio lighting, no text`;

    return {
      spokenBeatEs: String(b?.spokenBeatEs || '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\*\*|\*/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
      visualType: (['video_broll', 'ai_cinema'].includes(b?.visualType)
        ? b.visualType
        : 'video_broll') as 'video_broll' | 'ai_cinema',
      visualPromptEn,
      videoSearchQueries,
    };
  });

  const cleanShortNarration = (text: string) => text
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\*\*|\*|##|#/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const rawShortNarration = cleanShortNarration(String(rawShort.narrationEs || ''));

  while (normalizedShortBeats.length < 6) {
    if (normalizedShortBeats.length >= 3) {
      let splitIdx = 0;
      let maxWords = -1;
      for (let i = 0; i < normalizedShortBeats.length; i++) {
        const wc = normalizedShortBeats[i].spokenBeatEs.split(/\s+/).filter(Boolean).length;
        if (wc > maxWords) {
          maxWords = wc;
          splitIdx = i;
        }
      }
      const target = normalizedShortBeats[splitIdx];
      const words = target.spokenBeatEs.split(/\s+/).filter(Boolean);
      const mid = Math.max(1, Math.floor(words.length / 2));
      const firstHalf = { ...target, spokenBeatEs: words.slice(0, mid).join(' ') };
      const secondHalf = {
        ...target,
        spokenBeatEs: words.slice(mid).join(' '),
        videoSearchQueries: [...target.videoSearchQueries],
      };
      normalizedShortBeats.splice(splitIdx, 1, firstHalf, secondHalf);
    } else {
      const idx = normalizedShortBeats.length;
      normalizedShortBeats.push({
        spokenBeatEs: '',
        visualType: 'video_broll',
        visualPromptEn:
          shortPromptFallbacks[idx % Math.max(1, shortPromptFallbacks.length)] ||
          `${topic.visualTheme}, clean 3D scientific simulation, crisp studio lighting, no text`,
        videoSearchQueries: [
          shortQueryFallbacks[idx % Math.max(1, shortQueryFallbacks.length)] || 'human anatomy simulation',
        ],
      });
    }
  }

  const beatShortNarration = normalizedShortBeats.map(beat => beat.spokenBeatEs).filter(Boolean).join(' ').trim();
  const rawShortWordCount = rawShortNarration.split(/\s+/).filter(Boolean).length;
  const beatShortWordCount = beatShortNarration.split(/\s+/).filter(Boolean).length;
  const safeMinW = Math.max(30, shortMinW - 18);
  const safeMaxW = Math.min(100, shortMaxW + 24);
  const shortNarrationSource = rawShortWordCount >= shortMinW && rawShortWordCount <= shortMaxW
    ? rawShortNarration
    : beatShortWordCount >= shortMinW && beatShortWordCount <= shortMaxW
      ? beatShortNarration
      : rawShortWordCount >= safeMinW && rawShortWordCount <= safeMaxW
        ? rawShortNarration
        : beatShortWordCount >= safeMinW && beatShortWordCount <= safeMaxW
          ? beatShortNarration
          : rawShortNarration || beatShortNarration;
  const sourceShortWords = shortNarrationSource.split(/\s+/).filter(Boolean);
  const normalizeShortText = (text: string) => text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const sourceShortWordCount = sourceShortWords.length;
  const shortNarrationMatchesBeats =
    normalizeShortText(beatShortNarration) === normalizeShortText(shortNarrationSource) &&
    normalizedShortBeats.every(b => b.spokenBeatEs.length > 0);

  if (!shortNarrationMatchesBeats && sourceShortWordCount >= 6) {
    const beatWeights = normalizedShortBeats.map(beat => Math.max(1, beat.spokenBeatEs.split(/\s+/).filter(Boolean).length));
    const totalBeatWeight = beatWeights.reduce((total, weight) => total + weight, 0);
    let wordOffset = 0;
    let cumulativeWeight = 0;

    for (let beatIndex = 0; beatIndex < normalizedShortBeats.length; beatIndex++) {
      cumulativeWeight += beatWeights[beatIndex];
      const remainingBeats = normalizedShortBeats.length - beatIndex - 1;
      const proportionalEnd = Math.round((cumulativeWeight / totalBeatWeight) * sourceShortWordCount);
      const wordEnd = beatIndex === normalizedShortBeats.length - 1
        ? sourceShortWordCount
        : Math.min(
            sourceShortWordCount - remainingBeats,
            Math.max(wordOffset + 1, proportionalEnd)
          );
      normalizedShortBeats[beatIndex].spokenBeatEs = sourceShortWords.slice(wordOffset, wordEnd).join(' ');
      wordOffset = wordEnd;
    }

    console.warn(
      '[ScriptEngine] Los fragmentos del Short no coincidían con su narración; se redistribuyó el texto original en orden entre los 6 visuales específicos.'
    );
  }

  const finalShortWordCount = normalizedShortBeats.reduce(
    (total, beat) => total + beat.spokenBeatEs.split(/\s+/).filter(Boolean).length,
    0
  );
  const shortVisualsMissing = normalizedShortBeats.filter(
    beat => !beat.spokenBeatEs || !beat.visualPromptEn || beat.videoSearchQueries.length === 0
  ).length;
  if (
    normalizedShortBeats.length !== 6 ||
    shortVisualsMissing > 0 ||
    finalShortWordCount < safeMinW ||
    finalShortWordCount > safeMaxW
  ) {
    throw new Error(
      `El Short no devolvió beats visuales válidos: ${normalizedShortBeats.length}/6 beats, ${finalShortWordCount} palabras (rango seguro ${safeMinW}-${safeMaxW}), ${shortVisualsMissing} sin visuales específicos.`
    );
  }
  if (finalShortWordCount < shortMinW || finalShortWordCount > shortMaxW) {
    console.warn(
      `[ScriptEngine] ⚠️ Short con ${finalShortWordCount} palabras (objetivo ideal ${shortMinW}-${shortMaxW}); continuando dentro del rango seguro (${safeMinW}-${safeMaxW}).`
    );
  }

  const shortPrompts = normalizedShortBeats.map(beat => beat.visualPromptEn).slice(0, 4);

  const shortVidQueries = normalizedShortBeats.length >= 6
    ? normalizedShortBeats.map(b => b.videoSearchQueries[0] || '').filter(Boolean)
    : Array.isArray(rawShort.videoSearchQueries) && rawShort.videoSearchQueries.length >= 4
      ? rawShort.videoSearchQueries.slice(0, 16).map((s: any) => String(s).trim()).filter(Boolean)
      : normalizedChapters
          .flatMap((c: any) => c.scenes.map((sc: any) => sc.videoSearchQueries[0]))
          .filter(Boolean)
          .slice(0, 16);

  const shortPexels = Array.isArray(rawShort.pexelsFallbackQueries) && rawShort.pexelsFallbackQueries.length >= 3
    ? rawShort.pexelsFallbackQueries.slice(0, 8).map((s: any) => String(s).trim())
    : shortVidQueries.slice(0, 6);

  const shortNarration = normalizedShortBeats.map(beat => beat.spokenBeatEs).join(' ');
  const alignedShortBeats = normalizedShortBeats;

  const slug = `${slugify(topic.id)}-${new Date().toISOString().slice(0, 10)}`;
  const colorLook: CinemaColorLook = VALID_COLOR_LOOKS.includes(raw.colorLook)
    ? raw.colorLook
    : topic.category === 'cuerpo_limite'
      ? 'biomedical_cyan'
      : 'ocean_noir';

  const cleanYoutubeTitle = sanitizeMobileTitle(raw.youtubeTitle, topic.titleSeed);
  const cleanHeadline = sanitizeThumbnailHeadline(raw.thumbnailHeadline, 'ERROR LETAL');

  let cleanStatBadge = raw.thumbnailStatBadge
    ? String(raw.thumbnailStatBadge).trim().toUpperCase().slice(0, 14)
    : undefined;
  if (cleanStatBadge && (cleanStatBadge === '0.1% VIVE' || plan?.forbiddenStatBadges?.includes(cleanStatBadge))) {
    cleanStatBadge = `${normalizedChapters[4]?.vitals?.heartRateBpm || 190} BPM`;
  }

  return {
    visualAlignmentVersion: 2,
    topicId: topic.id,
    slug,
    category: topic.category,
    mood: topic.mood,
    colorLook,
    creativeDna: plan
      ? {
          narrativeArchetype: plan.narrativeArchetype,
          thumbnailArchetype: plan.thumbnailArchetype,
          accentPalette: plan.accentPalette,
          narratorVoice: plan.narratorVoice,
          musicVariant: plan.musicVariant,
          shortCaptionTheme: plan.shortCaptionTheme,
        }
      : undefined,
    visualStyleGuideEn: String(
      raw.visualStyleGuideEn ||
        `${topic.visualTheme}, authentic documentary photography, natural available light, restrained color grading, subtle film grain, scientifically plausible 3D only for unfilmable processes, no text, no watermarks`
    ).trim(),
    youtubeTitle: cleanYoutubeTitle,
    thumbnailHeadline: cleanHeadline,
    thumbnailSubBadge: String(raw.thumbnailSubBadge || 'SIMULACIÓN REAL').trim().toUpperCase().slice(0, 22),
    thumbnailStatBadge: cleanStatBadge,
    thumbnailPromptEn: String(raw.thumbnailPromptEn || topic.visualTheme).trim(),
    primaryMapSpec,
    youtubeDescriptionIntro: String(raw.youtubeDescriptionIntro || topic.angle).trim(),
    youtubeTags: Array.isArray(raw.youtubeTags) && raw.youtubeTags.length > 0
      ? raw.youtubeTags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 15)
      : ['supervivencia', 'cuerpo humano', 'simulacion', 'ciencia extrema', 'que pasaria si'],
    pinnedComment: String(raw.pinnedComment || '¿Qué harías tú en los primeros 10 segundos? Te leemos en los comentarios.').trim(),
    chapters: normalizedChapters,
    bridgeShort: {
      hookTitle: String(rawShort.hookTitle || cleanHeadline).trim().slice(0, 32),
      narrationEs: shortNarration,
      shortBeats: alignedShortBeats.length >= 6 ? alignedShortBeats : undefined,
      visualPromptsEn: shortPrompts,
      videoSearchQueries: shortVidQueries,
      pexelsFallbackQueries: shortPexels,
      mapSpec: sanitizeMapSpec(rawShort.mapSpec) || primaryMapSpec,
      youtubeTitle: String(rawShort.youtubeTitle || `${cleanYoutubeTitle.slice(0, 56)} #Shorts`).trim().slice(0, 85),
      youtubeDescription: String(
        rawShort.youtubeDescription ||
          `Simulación completa en el canal @${CONFIG.CHANNEL_NAME}: "${cleanYoutubeTitle}".`
      ).trim(),
      pinnedComment: String(
        rawShort.pinnedComment ||
          `¿Qué harías tú en los primeros 10 segundos? 👇 Simulación completa "${cleanYoutubeTitle}" en el canal @${CONFIG.CHANNEL_NAME}`
      ).trim(),
      hashtags: Array.isArray(rawShort.hashtags) && rawShort.hashtags.length > 0
        ? rawShort.hashtags.slice(0, 5).map((h: any) => String(h).trim())
        : ['#Supervivencia', '#Ciencia', '#CuerpoHumano', '#Simulacion', '#Shorts'],
    },
  };
  };

  return await callGeminiJson(prompt, normalizeScript);
}
