import { describe, expect, it } from 'vitest';
import { shouldShowInstallGuide, type Device } from '../src/platform';
import { parentOf, parseHash } from '../src/router';

const iphone: Device = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
  maxTouchPoints: 5,
  iosStandalone: false,
  displayModeStandalone: false,
};

describe('install guide', () => {
  it('shows in iPhone Safari', () => {
    expect(shouldShowInstallGuide(iphone)).toBe(true);
  });
  it('is hidden in the installed app', () => {
    expect(shouldShowInstallGuide({ ...iphone, iosStandalone: true })).toBe(false);
    expect(shouldShowInstallGuide({ ...iphone, displayModeStandalone: true })).toBe(false);
  });
  it('shows on iPadOS, which reports itself as a Mac', () => {
    const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1';
    expect(shouldShowInstallGuide({ ...iphone, userAgent })).toBe(true);
    expect(shouldShowInstallGuide({ ...iphone, userAgent, maxTouchPoints: 0 })).toBe(false);
  });
});

describe('router', () => {
  it('falls back to Nearby for unknown paths', () => {
    expect(parseHash('')).toBe('/');
    expect(parseHash('#/nope')).toBe('/');
    expect(parseHash('#/trips')).toBe('/trips');
    expect(parseHash('#/map/long-distance/tilt-train')).toBe('/map/long-distance/tilt-train');
    expect(parentOf('/map/long-distance/tilt-train')).toBe('/map/long-distance');
    expect(parentOf('/map/long-distance')).toBe('/map');
  });
  it('gives only inner screens a parent', () => {
    expect(parentOf('/about')).toBe('/');
    expect(parentOf('/map')).toBeNull();
  });
});
