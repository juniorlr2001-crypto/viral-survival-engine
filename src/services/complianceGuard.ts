import fs from 'fs';
import { ComplianceReport, DocumentaryScript, MediaTelemetry } from '../types.js';

const BANNED_SPAM_REGEX = /\b(apuestas?|apostar|casino|sorteo|regalo\s+por\s+dm|suscr[ií]bete\s+y\s+gana\s+dinero|dinero\s+f[áa]cil|100%\s+garantizado)\b/i;

export function auditDocumentaryCompliance(params: {
  script: DocumentaryScript;
  fullDescription: string;
  durationSec: number;
  thumbnailPath: string;
  mediaTelemetry?: MediaTelemetry;
  quickMode?: boolean;
}): ComplianceReport {
  const { script, fullDescription, durationSec, thumbnailPath, mediaTelemetry, quickMode } = params;
  const warnings: string[] = [];
  const checks: Record<string, boolean> = {};
  let score = 100;

  const allText = [
    script.youtubeTitle,
    fullDescription,
    script.pinnedComment,
    script.bridgeShort.youtubeTitle,
    script.bridgeShort.youtubeDescription,
  ].join('\n');

  checks.noBannedSpam = !BANNED_SPAM_REGEX.test(allText);
  if (!checks.noBannedSpam) {
    score -= 35;
    warnings.push('Contiene términos prohibidos por YouTube.');
  }

  checks.scientificMethodology = /literatura m[ée]dica|fisiolog[ií]a|registros|simulaci[óo]n/i.test(fullDescription);
  if (!checks.scientificMethodology) {
    score -= 10;
    warnings.push('Falta referencia a metodología y fuentes científicas.');
  }

  checks.durationOptimal = quickMode ? durationSec >= 30 : durationSec >= 230;
  if (!checks.durationOptimal) {
    score -= 10;
    warnings.push(`Duración (${(durationSec / 60).toFixed(1)} min) inferior a 3.8 min.`);
  }

  checks.fastPacing = !mediaTelemetry || mediaTelemetry.avgSecPerBeat <= 6.8;
  checks.thumbnailValid = fs.existsSync(thumbnailPath) && fs.statSync(thumbnailPath).size <= 2 * 1024 * 1024;
  if (!checks.thumbnailValid) {
    score -= 15;
    warnings.push('Miniatura 16:9 ausente o >2 MB.');
  }

  return {
    compliant: score >= 80,
    score: Math.max(0, Math.min(100, score)),
    checks,
    warnings,
  };
}
