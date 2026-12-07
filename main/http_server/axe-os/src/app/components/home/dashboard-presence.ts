import { HashSuffixPipe } from 'src/app/pipes/hash-suffix.pipe';

export type DashboardTone = 'alert' | 'busy' | 'ok';

export interface DashboardStatus {
  tone: DashboardTone;
  text: string;
}

export interface ShareSample {
  at: number;
  sharesAccepted: number;
}

export const SHARE_WINDOW_MS = 60_000;
export const NEW_BEST_MS = 4_000;
const HOT_ASIC_C = 70;

export interface DashboardStatusInput {
  powerFault?: string;
  hardwareFault?: string;
  overheatMode?: number;
  temp?: number;
  temp2?: number;
  miningPaused?: boolean;
  hashRate?: number;
  usingFallback?: boolean;
  splitMode?: boolean;
  pool2Configured?: boolean;
  pool2Connected?: boolean;
  pool3Configured?: boolean;
  pool3Connected?: boolean;
}

export function recordShareSample(
  samples: ShareSample[],
  at: number,
  sharesAccepted: number,
  windowMs = SHARE_WINDOW_MS
): ShareSample[] {
  const previous = samples[samples.length - 1];
  if (previous && sharesAccepted < previous.sharesAccepted) {
    return [{ at, sharesAccepted }];
  }

  const next = [...samples, { at, sharesAccepted }];
  const cutoff = at - windowMs;
  let start = 0;
  for (let i = 0; i < next.length; i++) {
    if (next[i].at <= cutoff) {
      start = i;
    } else {
      break;
    }
  }
  return next.slice(start);
}

export function sharesInLastMinute(
  samples: ShareSample[],
  now: number,
  windowMs = SHARE_WINDOW_MS
): number | null {
  if (samples.length < 2) {
    return null;
  }
  const oldest = samples[0];
  const newest = samples[samples.length - 1];
  if (now - oldest.at < windowMs || newest.sharesAccepted < oldest.sharesAccepted) {
    return null;
  }
  return newest.sharesAccepted - oldest.sharesAccepted;
}

export interface VisitSnapshot {
  sharesAccepted: number;
  bestSessionDiff: number;
  uptimeSeconds: number;
}

export function readVisitSnapshot(value: unknown): VisitSnapshot | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Partial<VisitSnapshot>;
  const sharesAccepted = record.sharesAccepted;
  const bestSessionDiff = record.bestSessionDiff;
  const uptimeSeconds = record.uptimeSeconds;
  if (!isFiniteNumber(sharesAccepted) || !isFiniteNumber(bestSessionDiff) || !isFiniteNumber(uptimeSeconds)) {
    return null;
  }
  return { sharesAccepted, bestSessionDiff, uptimeSeconds };
}

export function visitLine(saved: VisitSnapshot | null, current: VisitSnapshot): string {
  if (!saved) {
    return '';
  }
  if (current.sharesAccepted < saved.sharesAccepted || current.uptimeSeconds < saved.uptimeSeconds) {
    return '';
  }

  const parts: string[] = [];
  const shareDelta = current.sharesAccepted - saved.sharesAccepted;
  if (shareDelta > 0) {
    const noun = shareDelta === 1 ? 'share' : 'shares';
    parts.push(`${shareDelta} ${noun} since you were here.`);
  }
  if (current.bestSessionDiff > saved.bestSessionDiff) {
    parts.push('Session best was beaten.');
  }
  return parts.join(' ');
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function noteSessionBest(previous: number | null, bestSessionDiff: number): { bestSessionDiff: number; isNewBest: boolean } {
  if (previous == null) {
    return { bestSessionDiff, isNewBest: false };
  }
  return { bestSessionDiff, isNewBest: bestSessionDiff > previous };
}

export function dashboardStatus(info: DashboardStatusInput, sharesLastMinute: number | null): DashboardStatus {
  if (info.powerFault) {
    return { tone: 'alert', text: 'Power fault. Check the power supply.' };
  }
  if (info.hardwareFault) {
    return { tone: 'alert', text: 'Hardware fault.' };
  }

  const hot = hottestAsicTemp(info.temp, info.temp2);
  if (info.overheatMode || (hot != null && hot >= HOT_ASIC_C)) {
    if (hot != null && hot >= HOT_ASIC_C) {
      return { tone: 'alert', text: `ASIC is hot, ${formatTemp(hot)} °C.` };
    }
    return { tone: 'alert', text: 'The miner has overheated.' };
  }

  if (info.miningPaused) {
    return { tone: 'busy', text: 'Mining is paused.' };
  }
  if (!info.hashRate || info.hashRate <= 0) {
    return { tone: 'busy', text: 'Not hashing.' };
  }
  if (info.usingFallback) {
    return { tone: 'busy', text: 'Mining on the fallback pool.' };
  }
  if (info.splitMode && info.pool2Configured && !info.pool2Connected) {
    return { tone: 'busy', text: 'Pool 2 is down.' };
  }
  if (info.splitMode && info.pool3Configured && !info.pool3Connected) {
    return { tone: 'busy', text: 'Pool 3 is down.' };
  }

  const rate = HashSuffixPipe.transform(info.hashRate);
  let text = `Mining. ${rate}.`;
  if (sharesLastMinute != null) {
    const noun = sharesLastMinute === 1 ? 'share' : 'shares';
    text += ` ${sharesLastMinute} ${noun} in the last minute.`;
  }
  return { tone: 'ok', text };
}

function hottestAsicTemp(temp?: number, temp2?: number): number | null {
  const values = [temp, temp2].filter((value): value is number => value != null && value > 0);
  if (!values.length) {
    return null;
  }
  return Math.max(...values);
}

function formatTemp(temp: number): string {
  const rounded = Math.round(temp * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
