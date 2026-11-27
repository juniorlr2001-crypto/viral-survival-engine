import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import { CONFIG } from '../config.js';

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

export interface CinemaSfxPack {
  braaamPath: string;
  whooshPath: string;
  riserPath: string;
  heartbeatEcgPath: string;
}

/**
 * Ensures a 100% copyright-free pulsing biomedical & survival tension score.
 */
export async function ensureDocumentaryMusicBed(
  mood: 'tension' | 'mystery' | 'awe' | 'survival'
): Promise<string> {
  fs.mkdirSync(CONFIG.MUSIC_DIR, { recursive: true });
  const customFiles = fs
    .readdirSync(CONFIG.MUSIC_DIR)
    .filter(f => /\.(mp3|wav|m4a)$/i.test(f) && !f.startsWith('synth_'))
    .sort();
  if (customFiles.length > 0) {
    const moodIdx = ['survival', 'tension', 'mystery', 'awe'].indexOf(mood);
    const picked = path.join(CONFIG.MUSIC_DIR, customFiles[Math.max(0, moodIdx) % customFiles.length]);
    return picked;
  }

  const outPath = path.join(CONFIG.MUSIC_DIR, `synth_v3_biomedical_${mood}.mp3`);
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 40_000) {
    return outPath;
  }

  const scoreMap: Record<string, [number, number, number, number, number]> = {
    tension: [55.0, 82.41, 130.81, 164.81, 2.35],  // Fast adrenaline pulse
    survival: [65.41, 98.0, 155.56, 196.0, 2.0],   // Relentless survival heartbeat ostinato
    mystery: [73.42, 110.0, 174.61, 220.0, 1.6],   // Clinical forensic enigma
    awe: [61.74, 92.5, 146.83, 185.0, 1.45],       // Deep abyss / cosmic scale
  };
  const [f1, f2, f3, f4, pulseHz] = scoreMap[mood] || scoreMap.tension;
  const dur = 90;

  const arc = `(0.64+0.36*sin(2*PI*t/28))`;
  const pulse = `(0.52+0.48*pow(0.5+0.5*sin(2*PI*${pulseHz}*t),3))`;
  const exprL = `${arc}*(0.29*${pulse}*sin(2*PI*${f1}*t) + 0.14*${pulse}*sin(2*PI*${f1 * 2}*t+0.3) + 0.14*sin(2*PI*${f2}*t)*(0.65+0.35*sin(2*PI*0.07*t)) + 0.08*sin(2*PI*${f3}*t)*(0.5+0.5*sin(2*PI*0.045*t+1.2)) + 0.045*sin(2*PI*${f4}*t)*(0.45+0.55*sin(2*PI*0.03*t+2.1)))`;
  const exprR = `${arc}*(0.29*${pulse}*sin(2*PI*${f1}*t+0.12) + 0.14*${pulse}*sin(2*PI*${f1 * 2 + 0.25}*t+0.7) + 0.14*sin(2*PI*${f2 + 0.35}*t)*(0.65+0.35*sin(2*PI*0.07*t+0.9)) + 0.08*sin(2*PI*${f3 - 0.3}*t)*(0.5+0.5*sin(2*PI*0.045*t+2.0)) + 0.045*sin(2*PI*${f4 + 0.25}*t)*(0.45+0.55*sin(2*PI*0.03*t+0.4)))`;

  console.log(`[AmbientMusic] 🎼 Sintetizando banda sonora de tensión biomédica (${mood})...`);
  await new Promise<void>((resolve, reject) => {
    ffmpeg()
      .input(`aevalsrc='${exprL}|${exprR}':s=44100:d=${dur}`)
      .inputOptions(['-f', 'lavfi'])
      .input(`anoisesrc=color=brown:amplitude=0.05:s=44100:d=${dur}`)
      .inputOptions(['-f', 'lavfi'])
      .complexFilter([
        `[0:a]lowpass=f=680,highpass=f=34,aecho=0.8:0.86:210|370:0.38|0.26[score]`,
        `[1:a]lowpass=f=240,highpass=f=42,volume=0.32[air]`,
        `[score][air]amix=inputs=2:duration=first:dropout_transition=0,afade=t=in:st=0:d=2.5,afade=t=out:st=${dur - 2.5}:d=2.5,volume=0.92[outa]`,
      ])
      .outputOptions(['-y', '-map [outa]', '-c:a libmp3lame', '-b:a 192k'])
      .output(outPath)
      .on('end', () => resolve())
      .on('error', err => reject(err))
      .run();
  });

  return outPath;
}

/**
 * Synthesizes 100% copyright-free Viral Survival & Biomedical SFX pack:
 * - sfx_braaam_v3.wav: Deep sub-drop impact for Phase openings & Short hook
 * - sfx_whoosh_v3.wav: Rapid air-cut transition for fast visual changes
 * - sfx_riser_v3.wav:  Tension riser
 * - sfx_heartbeat_ecg.wav: Realistic "lub-dub" biological heartbeat + clinical ECG monitor ping (1040 Hz)
 */
export async function ensureCinemaSfxPack(): Promise<CinemaSfxPack> {
  fs.mkdirSync(CONFIG.SFX_DIR, { recursive: true });
  const braaamPath = path.join(CONFIG.SFX_DIR, 'sfx_braaam_v3.wav');
  const whooshPath = path.join(CONFIG.SFX_DIR, 'sfx_whoosh_v3.wav');
  const riserPath = path.join(CONFIG.SFX_DIR, 'sfx_riser_v3.wav');
  const heartbeatEcgPath = path.join(CONFIG.SFX_DIR, 'sfx_heartbeat_ecg.wav');

  // 1. Deep Sub-drop BRAAAM (2.4s)
  if (!fs.existsSync(braaamPath) || fs.statSync(braaamPath).size < 20_000) {
    const dur = 2.4;
    const env = `min(1,t/0.035)*exp(-t*1.55)`;
    const expr = `${env}*(0.60*sin(2*PI*(78*exp(-t*0.70)+33)*t) + 0.26*sin(2*PI*110*t) + 0.14*sin(2*PI*165*t))`;
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(`aevalsrc='${expr}|${expr}':s=44100:d=${dur}`)
        .inputOptions(['-f', 'lavfi'])
        .audioFilters(['lowpass=f=460', 'aecho=0.8:0.82:130|260:0.40|0.25', 'afade=t=out:st=1.8:d=0.6', 'volume=0.85'])
        .outputOptions(['-y', '-c:a pcm_s16le', '-ar 44100', '-ac 2'])
        .output(braaamPath)
        .on('end', () => resolve())
        .on('error', reject)
        .run();
    });
  }

  // 2. Fast Tactical Cut Whoosh (0.95s)
  if (!fs.existsSync(whooshPath) || fs.statSync(whooshPath).size < 10_000) {
    const dur = 0.95;
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(`anoisesrc=color=pink:amplitude=0.45:s=44100:d=${dur}`)
        .inputOptions(['-f', 'lavfi'])
        .audioFilters([
          'bandpass=f=360:width_type=h:w=400',
          'afade=t=in:st=0:d=0.28',
          'afade=t=out:st=0.38:d=0.55',
          'aecho=0.8:0.75:70:0.32',
          'volume=0.78',
        ])
        .outputOptions(['-y', '-c:a pcm_s16le', '-ar 44100', '-ac 2'])
        .output(whooshPath)
        .on('end', () => resolve())
        .on('error', reject)
        .run();
    });
  }

  // 3. Tension Riser (2.0s)
  if (!fs.existsSync(riserPath) || fs.statSync(riserPath).size < 15_000) {
    const dur = 2.0;
    const expr = `pow(t/${dur},2.2)*(0.45*sin(2*PI*(42+58*t/${dur})*t) + 0.20*sin(2*PI*(84+116*t/${dur})*t))`;
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(`aevalsrc='${expr}|${expr}':s=44100:d=${dur}`)
        .inputOptions(['-f', 'lavfi'])
        .audioFilters(['lowpass=f=420', 'afade=t=out:st=1.85:d=0.15', 'volume=0.7'])
        .outputOptions(['-y', '-c:a pcm_s16le', '-ar 44100', '-ac 2'])
        .output(riserPath)
        .on('end', () => resolve())
        .on('error', reject)
        .run();
    });
  }

  // 4. Biological Heartbeat ("Lub-Dub" 52Hz/44Hz) + Clinical ECG Telemetry Ping (1040Hz) (1.4s)
  if (!fs.existsSync(heartbeatEcgPath) || fs.statSync(heartbeatEcgPath).size < 12_000) {
    const dur = 1.4;
    const lub = `exp(-pow((t-0.12)/0.055,2))*0.75*sin(2*PI*54*t)`;
    const dub = `exp(-pow((t-0.34)/0.050,2))*0.62*sin(2*PI*46*t)`;
    const ecgPing = `exp(-pow((t-0.14)/0.045,2))*0.22*sin(2*PI*1040*t)`;
    const expr = `(${lub}) + (${dub}) + (${ecgPing})`;
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(`aevalsrc='${expr}|${expr}':s=44100:d=${dur}`)
        .inputOptions(['-f', 'lavfi'])
        .audioFilters(['aecho=0.8:0.78:95:0.25', 'afade=t=out:st=1.1:d=0.3', 'volume=0.88'])
        .outputOptions(['-y', '-c:a pcm_s16le', '-ar 44100', '-ac 2'])
        .output(heartbeatEcgPath)
        .on('end', () => resolve())
        .on('error', reject)
        .run();
    });
  }

  return { braaamPath, whooshPath, riserPath, heartbeatEcgPath };
}
