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

export type NarrativeArchetype =
  | 'minute_by_minute_shock'
  | 'myth_vs_physics'
  | 'level_escalation'
  | 'patient_zero_mystery'
  | 'versus_survival_duel';

export type ThumbnailArchetype =
  | 'editorial_left'
  | 'editorial_right'
  | 'cinema_bottom'
  | 'forensic_dossier';

export type AccentPalette =
  | 'biolum_cyan'
  | 'electric_gold'
  | 'crimson_alert'
  | 'solar_amber'
  | 'ice_laser';

export type MusicVariant =
  | 'biomedical_pulse'
  | 'abyssal_pressure'
  | 'clockwork_trauma'
  | 'neural_synapse';

export type ShortCaptionTheme = 'cyan_pulse' | 'gold_impact' | 'crimson_alert';

export interface CreativeDnaPlan {
  recommendedCategory: TopicCategory;
  narrativeArchetype: NarrativeArchetype;
  narrativeInstructionEs: string;
  thumbnailArchetype: ThumbnailArchetype;
  accentPalette: AccentPalette;
  narratorVoice: 'Fenrir' | 'Charon' | 'Orus';
  musicVariant: MusicVariant;
  shortCaptionTheme: ShortCaptionTheme;
  targetShortMinWords: number;
  targetShortMaxWords: number;
  forbiddenStatBadges: string[];
  forbiddenOpeningPhrases: string[];
  learningBriefEs: string;
}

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
  phaseLabel: string;
  survivalPct: number;
  heartRateBpm: number;
  vitalMetricLabel: string;
  organOrSystem: string;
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
  spokenBeatEs?: string;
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

export interface BridgeShortBeat {
  spokenBeatEs: string;
  visualType: 'video_broll' | 'ai_cinema' | 'animated_map';
  visualPromptEn: string;
  videoSearchQueries: string[];
}

export interface BridgeShortSpec {
  hookTitle: string;
  narrationEs: string;
  shortBeats?: BridgeShortBeat[];
  visualPromptsEn: string[];
  videoSearchQueries: string[];
  pexelsFallbackQueries: string[];
  mapSpec?: MapSpec;
  youtubeTitle: string;
  youtubeDescription: string;
  pinnedComment?: string;
  hashtags: string[];
}

export interface DocumentaryScript {
  visualAlignmentVersion: number;
  topicId: string;
  slug: string;
  category: TopicCategory;
  mood: DocuMood;
  colorLook: CinemaColorLook;
  creativeDna?: {
    narrativeArchetype: NarrativeArchetype;
    thumbnailArchetype: ThumbnailArchetype;
    accentPalette: AccentPalette;
    narratorVoice: string;
    musicVariant: MusicVariant;
    shortCaptionTheme: ShortCaptionTheme;
  };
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
