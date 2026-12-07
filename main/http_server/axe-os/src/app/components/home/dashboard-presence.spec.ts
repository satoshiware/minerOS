import { HashSuffixPipe } from 'src/app/pipes/hash-suffix.pipe';
import {
  dashboardStatus,
  noteSessionBest,
  recordShareSample,
  sharesInLastMinute,
  ShareSample
} from './dashboard-presence';

describe('dashboardStatus', () => {
  const healthy = { hashRate: 1 };

  it('names a power fault ahead of heat', () => {
    const status = dashboardStatus({ ...healthy, powerFault: 'Low voltage', temp: 80 }, null);
    expect(status).toEqual({ tone: 'alert', text: 'Power fault. Check the power supply.' });
  });

  it('names a hardware fault', () => {
    const status = dashboardStatus({ ...healthy, hardwareFault: 'ASIC missing' }, null);
    expect(status).toEqual({ tone: 'alert', text: 'Hardware fault.' });
  });

  it('names the hotter ASIC once it reaches 70 °C', () => {
    const status = dashboardStatus({ ...healthy, temp: 61, temp2: 72.04 }, null);
    expect(status).toEqual({ tone: 'alert', text: 'ASIC is hot, 72 °C.' });
  });

  it('names overheat when the temperature is still under 70 °C', () => {
    const status = dashboardStatus({ ...healthy, overheatMode: 1, temp: 60 }, null);
    expect(status).toEqual({ tone: 'alert', text: 'The miner has overheated.' });
  });

  it('says mining is paused before a zero hashrate', () => {
    const status = dashboardStatus({ hashRate: 0, miningPaused: true }, null);
    expect(status).toEqual({ tone: 'busy', text: 'Mining is paused.' });
  });

  it('says the miner is not hashing', () => {
    const status = dashboardStatus({ hashRate: 0, usingFallback: true }, null);
    expect(status).toEqual({ tone: 'busy', text: 'Not hashing.' });
  });

  it('says the miner is on the fallback pool', () => {
    const status = dashboardStatus({ ...healthy, usingFallback: true }, null);
    expect(status).toEqual({ tone: 'busy', text: 'Mining on the fallback pool.' });
  });

  it('says pool 2 is down only while split is on and that pool is configured', () => {
    expect(dashboardStatus({
      ...healthy,
      splitMode: true,
      pool2Configured: true,
      pool2Connected: false
    }, null).text).toBe('Pool 2 is down.');

    expect(dashboardStatus({
      ...healthy,
      splitMode: false,
      pool2Configured: true,
      pool2Connected: false
    }, null).tone).toBe('ok');
  });

  it('says pool 3 is down when pool 2 is still up', () => {
    const status = dashboardStatus({
      ...healthy,
      splitMode: true,
      pool2Configured: true,
      pool2Connected: true,
      pool3Configured: true,
      pool3Connected: false
    }, null);
    expect(status).toEqual({ tone: 'busy', text: 'Pool 3 is down.' });
  });

  it('states the hashrate and omits the share count until a minute has passed', () => {
    const rate = new HashSuffixPipe().transform(1);
    expect(dashboardStatus(healthy, null)).toEqual({ tone: 'ok', text: `Mining. ${rate}.` });
  });

  it('adds the share count once the window is ready', () => {
    const rate = new HashSuffixPipe().transform(1);
    expect(dashboardStatus(healthy, 1).text).toBe(`Mining. ${rate}. 1 share in the last minute.`);
    expect(dashboardStatus(healthy, 2).text).toBe(`Mining. ${rate}. 2 shares in the last minute.`);
  });
});

describe('share window', () => {
  function roll(samples: ShareSample[], points: [number, number][]): ShareSample[] {
    return points.reduce((current, [at, shares]) => recordShareSample(current, at, shares), samples);
  }

  it('omits the count until the oldest sample is 60 seconds old', () => {
    const samples = roll([], [[0, 10], [30_000, 12]]);
    expect(sharesInLastMinute(samples, 30_000)).toBeNull();
  });

  it('counts accepted shares across the minute and keeps the sample at the window edge', () => {
    const firstMinute = roll([], [[0, 10], [30_000, 12], [60_000, 15]]);
    expect(sharesInLastMinute(firstMinute, 60_000)).toBe(5);

    const nextMinute = recordShareSample(firstMinute, 90_000, 20);
    expect(sharesInLastMinute(nextMinute, 90_000)).toBe(8);
  });

  it('starts a new window when the accepted-share counter goes backwards', () => {
    const samples = roll([], [[0, 10], [60_000, 15], [61_000, 1]]);
    expect(samples).toEqual([{ at: 61_000, sharesAccepted: 1 }]);
    expect(sharesInLastMinute(samples, 61_000)).toBeNull();
  });
});

describe('session best', () => {
  it('does not mark the first difficulty of a visit', () => {
    expect(noteSessionBest(null, 1_000_000)).toEqual({ bestSessionDiff: 1_000_000, isNewBest: false });
  });

  it('marks a later difficulty only when it is strictly higher', () => {
    const same = noteSessionBest(1_000_000, 1_000_000);
    expect(same.isNewBest).toBe(false);

    const beaten = noteSessionBest(same.bestSessionDiff, 2_000_000);
    expect(beaten).toEqual({ bestSessionDiff: 2_000_000, isNewBest: true });
  });

  it('does not mark a lower difficulty, and the next rise is compared with that lower value', () => {
    const dropped = noteSessionBest(2_000_000, 500);
    expect(dropped.isNewBest).toBe(false);

    const climbed = noteSessionBest(dropped.bestSessionDiff, 800);
    expect(climbed).toEqual({ bestSessionDiff: 800, isNewBest: true });
  });
});
