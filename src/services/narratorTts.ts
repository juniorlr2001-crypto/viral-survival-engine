import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { EdgeTTS } from 'node-edge-tts';
import { CONFIG } from '../config.js';

ffmpeg.setFfmpegPath(ffmpegInstaller.path);
ffmpeg.setFfprobePath(ffprobeInstaller.path);

function wrapPcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

export function getMediaDurationSec(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, meta) => {
      if (err) return reject(err);
      const dur = Number(meta?.format?.duration || 0);
      if (!Number.isFinite(dur) || dur <= 0) {
        return reject(new Error(`Duración inválida en ${filePath}`));
      }
      resolve(dur);
    });
  });
}

function sanitizeSpokenEs(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[\*\#\_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function trimDeadAirAndTightenAudio(
  filePath: string,
  style: 'documentary' | 'short' = 'documentary'
): Promise<number> {
  const gapSec = style === 'short' ? '0.14' : '0.26';
  const ext = path.extname(filePath);
  const tmpPath = filePath.replace(new RegExp(`\\${ext}$`), `.tight${ext}`);
  const chain = [
    `silenceremove=start_periods=1:start_duration=0:start_threshold=-46dB:stop_periods=-1:stop_duration=${gapSec}:stop_threshold=-44dB`,
    'areverse',
    'silenceremove=start_periods=1:start_duration=0:start_threshold=-46dB',
    'areverse',
  ].join(',');

  try {
    await new Promise<void>((resolve, reject) => {
      const cmd = ffmpeg().input(filePath).audioFilters(chain);
      if (ext === '.wav') cmd.outputOptions(['-y', '-c:a pcm_s16le']);
      else cmd.outputOptions(['-y', '-c:a libmp3lame', '-b:a 192k']);
      cmd.output(tmpPath).on('end', () => resolve()).on('error', err => reject(err)).run();
    });
    if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 4000) {
      const newDur = await getMediaDurationSec(tmpPath);
      if (newDur >= 2) {
        fs.renameSync(tmpPath, filePath);
        return newDur;
      }
    }
  } catch {
    // Keep original file if tightening fails
  }
  try {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  } catch {
    // ignore
  }
  return getMediaDurationSec(filePath);
}

let lastGeminiTtsCallMs = 0;

/**
 * Generates high-retention 2nd-person simulation voiceover (Gemini 2.5 Native Audio -> Edge Neural TTS -> Cloud HTTP TTS).
 */
export async function generateNarrationAudio(options: {
  text: string;
  outputBasePath: string;
  mood?: 'tension' | 'mystery' | 'awe' | 'survival';
  style?: 'documentary' | 'short';
  voiceName?: string;
}): Promise<{ audioPath: string; durationSec: number; provider: string }> {
  const cleanText = sanitizeSpokenEs(options.text);
  const wavPath = `${options.outputBasePath}.wav`;
  const mp3Path = `${options.outputBasePath}.mp3`;

  for (const cached of [wavPath, mp3Path]) {
    if (fs.existsSync(cached) && fs.statSync(cached).size > 4000) {
      try {
        const dur = await getMediaDurationSec(cached);
        if (dur > 2) {
          return { audioPath: cached, durationSec: dur, provider: 'cache' };
        }
      } catch {
        // regenerate
      }
    }
  }

  fs.mkdirSync(path.dirname(options.outputBasePath), { recursive: true });

  if (CONFIG.GEMINI_API_KEY) {
    const primaryVoice = options.voiceName || 'Fenrir';
    const styleDirective =
      options.style === 'short'
        ? 'Lee en español latinoamericano neutro con ritmo RÁPIDO, urgente, directo e hipnótico estilo simulación viral (Zack D. Films / Brew): cero pausas largas, máxima energía para atrapar al público en el primer segundo. Lee ÚNICAMENTE el texto exacto:'
        : 'Lee en español latinoamericano neutro como un narrador de simulaciones científicas y supervivencia de alto impacto: voz grave, directa, tensa y envolvente, hablándole directamente al espectador en segunda persona. Lee ÚNICAMENTE el texto exacto:';

    const ttsModels: Array<{ id: string; supportsDirective: boolean }> = [
      { id: 'gemini-2.5-flash-preview-tts', supportsDirective: true },
      { id: 'gemini-3.8-flash-tts', supportsDirective: false },
      { id: 'gemini-3.1-flash-tts-preview', supportsDirective: false },
    ];

    for (const modelCfg of ttsModels) {
      const ttsModel = modelCfg.id;
      const ttsInputText = modelCfg.supportsDirective ? `${styleDirective}\n\n${cleanText}` : cleanText;
      let selectedVoice = primaryVoice;

      for (let attempt = 1; attempt <= 4; attempt++) {
        const elapsed = Date.now() - lastGeminiTtsCallMs;
        if (lastGeminiTtsCallMs > 0 && elapsed < 10_000) {
          await new Promise(r => setTimeout(r, 10_000 - elapsed));
        }
        lastGeminiTtsCallMs = Date.now();

        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModel}:generateContent?key=${encodeURIComponent(CONFIG.GEMINI_API_KEY)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: ttsInputText }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: selectedVoice },
                  },
                },
              },
            }),
            signal: AbortSignal.timeout(90_000),
          });

          if ((res.status === 429 || res.status === 503) && attempt < 4) {
            await new Promise(r => setTimeout(r, attempt * 20_000));
            continue;
          }

          if (res.ok) {
            const data: any = await res.json();
            const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (inline?.data) {
              const rawBuf = Buffer.from(inline.data, 'base64');
              const mime = String(inline.mimeType || 'audio/L16;rate=24000');
              const rateMatch = mime.match(/rate=(\d+)/i);
              const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
              const wavBuf = /wav/i.test(mime) ? rawBuf : wrapPcm16ToWav(rawBuf, sampleRate, 1, 16);
              if (wavBuf.length > 4000) {
                fs.writeFileSync(wavPath, wavBuf);
                const dur = await trimDeadAirAndTightenAudio(wavPath, options.style);
                console.log(`[NarratorTTS] 🎙️ ${ttsModel} (${selectedVoice}) -> ${path.basename(wavPath)} (${dur.toFixed(1)}s)`);
                return { audioPath: wavPath, durationSec: dur, provider: `${ttsModel}:${selectedVoice}` };
              }
            }
          } else if (res.status === 400 && selectedVoice !== 'Fenrir') {
            selectedVoice = 'Fenrir';
            continue;
          } else if (res.status === 400 || res.status === 404) {
            break;
          }
        } catch {
          if (attempt < 4) await new Promise(r => setTimeout(r, 8000));
        }
      }
    }
  }

  const fallbackVoices = ['es-MX-JorgeNeural', 'es-AR-TomasNeural', 'es-ES-AlvaroNeural'];
  let lastErr = '';
  for (const voice of fallbackVoices) {
    try {
      const tts = new EdgeTTS({
        voice,
        lang: voice.slice(0, 5),
        rate: options.style === 'short' ? '+8%' : '+4%',
        pitch: 'default',
      });
      await tts.ttsPromise(cleanText, mp3Path);
      if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 2000) {
        const dur = await trimDeadAirAndTightenAudio(mp3Path, options.style);
        console.log(`[NarratorTTS] 🎙️ Edge Neural TTS (${voice}) -> ${path.basename(mp3Path)} (${dur.toFixed(1)}s)`);
        return { audioPath: mp3Path, durationSec: dur, provider: `edge-tts:${voice}` };
      }
    } catch (err: any) {
      lastErr = err?.message || String(err);
    }
  }

  try {
    const words = cleanText.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > 180) {
        if (cur) chunks.push(cur);
        cur = w;
      } else {
        cur = (cur + ' ' + w).trim();
      }
    }
    if (cur) chunks.push(cur);

    const bufs: Buffer[] = [];
    for (const chunk of chunks) {
      const gUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=es-US&q=${encodeURIComponent(chunk)}`;
      const gRes = await fetch(gUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15_000) });
      if (!gRes.ok) throw new Error(`Google TTS HTTP ${gRes.status}`);
      bufs.push(Buffer.from(await gRes.arrayBuffer()));
    }
    const mergedMp3 = Buffer.concat(bufs);
    if (mergedMp3.length > 2000) {
      fs.writeFileSync(mp3Path, mergedMp3);
      const dur = await getMediaDurationSec(mp3Path);
      return { audioPath: mp3Path, durationSec: dur, provider: 'cloud-http-tts:es-US' };
    }
  } catch (err: any) {
    lastErr = `${lastErr} | cloud-http-tts: ${err?.message || err}`;
  }

  throw new Error(`No se pudo generar narración TTS: ${lastErr}`);
}
