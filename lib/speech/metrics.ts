const FILLER_PATTERNS = [
  /\bum+\b/gi,
  /\buh+\b/gi,
  /\ber+\b/gi,
  /\bah+\b/gi,
  /\bbasically\b/gi,
  /\bactually\b/gi,
  /\byou know\b/gi,
  /\bsort of\b/gi,
  /\bkind of\b/gi,
  /\blike\b/gi,
];

export type SpeechMetricsEstimate = {
  wordCount: number;
  wpmEstimate: number;
  fillerCount: number;
};

export function estimateSpeechMetrics(
  transcript: string,
  elapsedSeconds: number
): SpeechMetricsEstimate {
  const words = transcript
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;

  const safeMinutes = Math.max(elapsedSeconds, 1) / 60;
  const wpmEstimate = wordCount === 0 ? 0 : Math.round(wordCount / safeMinutes);

  let fillerCount = 0;
  for (const pattern of FILLER_PATTERNS) {
    const matches = transcript.match(pattern);
    if (matches) {
      fillerCount += matches.length;
    }
  }

  return {
    wordCount,
    wpmEstimate,
    fillerCount,
  };
}
