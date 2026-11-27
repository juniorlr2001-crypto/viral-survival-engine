export type TopicCategory =
  | 'cuerpo_limite'
  | 'fisica_supervivencia'
  | 'escalada_niveles'
  | 'casos_imposibles';

export type DocuMood = 'survival' | 'tension' | 'mystery' | 'awe';

export type CameraMotion = 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right';

export type BeatVisualType =
  | 'video_broll'
  | 'ai_cinema'
  | 'animated_map'
  | 'stat_dossier'
  | 'biometric_hud'
  | 'archival_evidence';

export type CinemaColorLook =
  | 'biomedical_cyan'
  | 'ocean_noir'
  | 'jungle_emerald'
  | 'arctic_steel'
  | 'coldwar_tungsten'
  | 'cosmos_gold'
  | 'vintage_sepia';

export interface GeoPoint {
  name: string;
  lat: number;
  lon: number;
}

export interface MapSpec {
  title: string;
  from: GeoPoint;
  to?: GeoPoint;
  distanceLabel?: string;
  dateLabel?: string;
}

export interface StatOverlay {
  eyebrow: string;
  value: string;
  label: string;
  detail?: string;
}

export interface BiometricTelemetry {
  phaseLabel: string;      // e.g. "FASE 03 // HORA 12:00" or "NIVEL 4 // 4,000 METROS"
  survivalPct: number;     // 0.1 to 99.0
  heartRateBpm: number;    // 60 to 210
  vitalMetricLabel: string;// e.g. "OXÍGENO EN SANGRE: 71%" or "PRESIÓN EXTERNA: 400 ATM"
  organOrSystem: string;   // e.g. "SISTEMA NERVIOSO CENTRAL" or "PULMONES / ALVÉOLOS"
  dangerLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | 'EXTREME';
}

export interface DocumentaryTopic {
  id: string;
  category: TopicCategory;
  titleSeed: string;
  angle: string;
  mood: DocuMood;
  visualTheme: string;
  wikiTitleEs?: string;
  wikiTitleEn?: string;
  verifiedFacts?: string;
}

export interface DocumentaryScene {
  sceneNumber: number;
  visualType: BeatVisualType;
  visualPromptEn: string;
  videoSearchQueries: string[];
  pexelsFallbackQuery: string;
  cameraMotion: CameraMotion;
  subtitleCue: string;
  locationStamp?: string;
  keyQuoteEs?: string;
  statOverlay?: StatOverlay;
  biometricHud?: BiometricTelemetry;
  mapSpec?: MapSpec;
  weight?: number;
}

export interface DocumentaryChapter {
  chapterNumber: number;
  chapterTitle: string;
  chapterDate?: string;
  chapterLocation?: string;
  narrationEs: string;
  vitals: BiometricTelemetry;
  scenes: DocumentaryScene[];
}

export interface BridgeShortSpec {
  hookTitle: string;
  narrationEs: string;
  visualPromptsEn: string[];
  videoSearchQueries: string[];
  pexelsFallbackQueries: string[];
  mapSpec?: MapSpec;
  youtubeTitle: string;
  youtubeDescription: string;
  hashtags: string[];
}

export interface DocumentaryScript {
  topicId: string;
  slug: string;
  category: TopicCategory;
  mood: DocuMood;
  colorLook: CinemaColorLook;
  visualStyleGuideEn: string;
  youtubeTitle: string;
  thumbnailHeadline: string;
  thumbnailSubBadge: string;
  thumbnailStatBadge?: string;
  thumbnailPromptEn: string;
  primaryMapSpec?: MapSpec;
  youtubeDescriptionIntro: string;
  youtubeTags: string[];
  pinnedComment: string;
  chapters: DocumentaryChapter[];
  bridgeShort: BridgeShortSpec;
}

export interface CuratedBeatAsset {
  sceneNumber: number;
  mediaKind: 'video' | 'image' | 'animated_map' | 'stat_dossier' | 'biometric_hud';
  filePath?: string;
  backgroundVideoPath?: string;
  durationSec?: number;
  provider: string;
  mapSpec?: MapSpec;
  statOverlay?: StatOverlay;
  biometricHud?: BiometricTelemetry;
}

export interface MediaTelemetry {
  totalBeats: number;
  videoBrollCount: number;
  aiCinemaCount: number;
  animatedMapCount: number;
  statDossierCount: number;
  biometricHudCount: number;
  archivalCount: number;
  fallbackPhotoCount: number;
  avgSecPerBeat: number;
  resolution: string;
}

export interface ComplianceReport {
  compliant: boolean;
  score: number;
  checks: Record<string, boolean>;
  warnings: string[];
}

export interface EpisodeResult {
  slug: string;
  outputDir: string;
  documentaryPath: string;
  shortPath: string;
  thumbnailPath: string;
  captionsPath: string;
  metadataPath: string;
  durationSec: number;
  shortDurationSec: number;
  mediaTelemetry: MediaTelemetry;
  compliance: ComplianceReport;
}
