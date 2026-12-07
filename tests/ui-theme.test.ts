import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadThemePreference,
  applyThemePreference,
  nextThemePreference
} from '../src/ui/theme.js';

describe('UI Theme preference (System / Light / Dark)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('defaults to system when nothing is stored', () => {
    expect(loadThemePreference()).toBe('system');
  });

  it('cycles system -> light -> dark -> system', () => {
    expect(nextThemePreference('system')).toBe('light');
    expect(nextThemePreference('light')).toBe('dark');
    expect(nextThemePreference('dark')).toBe('system');
  });

  it('applies data-theme attribute and persists explicit choice, clearing it on system', () => {
    applyThemePreference('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(loadThemePreference()).toBe('dark');

    applyThemePreference('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(loadThemePreference()).toBe('light');

    applyThemePreference('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(loadThemePreference()).toBe('system');
  });
});
