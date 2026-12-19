import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  launch: vi.fn(),
  launchPersistentContext: vi.fn(),
}));

vi.mock('playwright', () => ({
  chromium: {
    launch: mocks.launch,
    launchPersistentContext: mocks.launchPersistentContext,
  },
}));

import {
  createPlaywrightMayniladSession,
  resolveMayniladProfileDir,
} from '@/lib/ingestion/maynilad-browser';

function fakePage() {
  return {
    title: vi.fn().mockResolvedValue('Service Advisories'),
    goto: vi.fn().mockResolvedValue(undefined),
    waitForTimeout: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(''),
    content: vi.fn().mockResolvedValue('<html></html>'),
  };
}

function fakeContext() {
  const page = fakePage();
  return {
    page,
    pages: vi.fn(() => [page]),
    newPage: vi.fn().mockResolvedValue(page),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

describe('resolveMayniladProfileDir', () => {
  it('uses LOCALAPPDATA\\TubigWatch\\maynilad-profile on Windows by default', () => {
    const dir = resolveMayniladProfileDir(
      { LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
      'win32',
      'C:\\Users\\test',
    );

    expect(dir).toBe('C:\\Users\\test\\AppData\\Local\\TubigWatch\\maynilad-profile');
    expect(dir?.toLowerCase().startsWith('c:\\projects\\tubigwatch')).toBe(false);
  });

  it('respects MAYNILAD_BROWSER_PROFILE_DIR when set and non-empty', () => {
    const custom = join(tmpdir(), 'custom-maynilad-profile');
    const dir = resolveMayniladProfileDir(
      { MAYNILAD_BROWSER_PROFILE_DIR: ` ${custom} `, LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
      'win32',
      'C:\\Users\\test',
    );

    expect(dir).toBe(resolve(custom));
  });

  it('returns null when MAYNILAD_BROWSER_EPHEMERAL=1', () => {
    const dir = resolveMayniladProfileDir(
      {
        MAYNILAD_BROWSER_EPHEMERAL: '1',
        MAYNILAD_BROWSER_PROFILE_DIR: join(tmpdir(), 'ignored-profile'),
        LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
      },
      'win32',
      'C:\\Users\\test',
    );

    expect(dir).toBeNull();
  });

  it('falls back to ~/.cache on non-Windows and never lands inside the repo by default', () => {
    const dir = resolveMayniladProfileDir({}, 'linux', '/home/test');

    expect(dir).toBe('/home/test/.cache/tubigwatch/maynilad-profile');
    expect(dir?.startsWith(process.cwd())).toBe(false);
  });
});

describe('createPlaywrightMayniladSession persistent profile', () => {
  let profileDir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    profileDir = mkdtempSync(join(tmpdir(), 'maynilad-profile-test-'));
  });

  afterEach(() => {
    rmSync(profileDir, { recursive: true, force: true });
  });

  it('uses launchPersistentContext reusing the first page and closes the context on teardown', async () => {
    const context = fakeContext();
    mocks.launchPersistentContext.mockResolvedValue(context);

    const session = await createPlaywrightMayniladSession(undefined, {
      headless: true,
      profileDir,
    });

    expect(mocks.launchPersistentContext).toHaveBeenCalledTimes(1);
    expect(mocks.launchPersistentContext).toHaveBeenCalledWith(
      profileDir,
      expect.objectContaining({ headless: true }),
    );
    expect(mocks.launch).not.toHaveBeenCalled();
    expect(context.newPage).not.toHaveBeenCalled();

    await session.close();
    await session.close();
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('falls back to an ephemeral launch when the persistent profile is locked', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mocks.launchPersistentContext.mockRejectedValue(
      new Error(
        'Failed to create a ProcessSingleton for your profile directory. This usually means another instance is using it (SingletonLock).',
      ),
    );
    const context = fakeContext();
    const browser = {
      newContext: vi.fn().mockResolvedValue(context),
      close: vi.fn().mockResolvedValue(undefined),
    };
    mocks.launch.mockResolvedValue(browser);

    const session = await createPlaywrightMayniladSession(undefined, {
      headless: true,
      profileDir,
    });

    expect(mocks.launchPersistentContext).toHaveBeenCalledTimes(1);
    expect(mocks.launch).toHaveBeenCalledTimes(1);
    expect(browser.newContext).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);

    await session.close();
    expect(context.close).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('uses an ephemeral launch when profileDir is explicitly null', async () => {
    const context = fakeContext();
    const browser = {
      newContext: vi.fn().mockResolvedValue(context),
      close: vi.fn().mockResolvedValue(undefined),
    };
    mocks.launch.mockResolvedValue(browser);

    const session = await createPlaywrightMayniladSession(undefined, {
      headless: true,
      profileDir: null,
    });

    expect(mocks.launchPersistentContext).not.toHaveBeenCalled();
    expect(mocks.launch).toHaveBeenCalledTimes(1);
    await session.close();
  });
});
