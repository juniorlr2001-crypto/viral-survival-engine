import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const ROOT_DIR = process.cwd();

export const CONFIG = {
  ROOT_DIR,
  DATA_DIR: path.join(ROOT_DIR, 'data'),
  OUTPUT_DIR: path.join(ROOT_DIR, 'output'),
  MUSIC_DIR: path.join(ROOT_DIR, 'assets', 'music'),
  SFX_DIR: path.join(ROOT_DIR, 'assets', 'sfx'),

  // Isolated SURV_* credentials for the new channel (zero quota collision with docusy)
  GEMINI_API_KEY: (process.env.SURV_GEMINI_API_KEY || '').trim(),
  CLOUDFLARE_ACCOUNT_ID: (process.env.SURV_CLOUDFLARE_ACCOUNT_ID || '').trim(),
  CLOUDFLARE_API_TOKEN: (process.env.SURV_CLOUDFLARE_API_TOKEN || '').trim(),
  PEXELS_API_KEY: (process.env.SURV_PEXELS_API_KEY || '').trim(),
  PIXABAY_API_KEY: (process.env.SURV_PIXABAY_API_KEY || '').trim(),
  FAL_KEY: (process.env.SURV_FAL_KEY || '').trim(),
  FAL_IMAGE_MODEL: (process.env.SURV_FAL_IMAGE_MODEL || 'fal-ai/flux/dev').trim(),
  FAL_VIDEO_MODEL: (process.env.SURV_FAL_VIDEO_MODEL || 'fal-ai/kling-video/v1.6/standard/image-to-video').trim(),

  YOUTUBE_CLIENT_ID: (process.env.SURV_YOUTUBE_CLIENT_ID || '').trim(),
  YOUTUBE_CLIENT_SECRET: (process.env.SURV_YOUTUBE_CLIENT_SECRET || '').trim(),
  YOUTUBE_REFRESH_TOKEN: (process.env.SURV_YOUTUBE_REFRESH_TOKEN || '').trim(),
  YOUTUBE_PRIVACY: ((process.env.SURV_YOUTUBE_PRIVACY || 'public').trim().toLowerCase() as
    | 'public'
    | 'unlisted'
    | 'private'),

  CHANNEL_NAME: (process.env.SURV_CHANNEL_NAME || 'AlertaBiometrica').trim(),

  // Visual & quota guardrails (11 scene images + 1 thumbnail = 12/ep -> fits 3 full episodes/day inside 10,000 free Cloudflare neurons)
  MAX_AI_IMAGES_PER_EPISODE: 11,
  MAX_AI_VIDEO_CLIPS_PER_EPISODE: 2,
  CINEMA_LETTERBOX: true,
};
