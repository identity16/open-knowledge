import { describe, expect, test } from 'vitest';
import {
  agentToolDirs,
  augmentAgentSpawnPath,
  augmentGitSpawnPath,
  wellKnownToolDirs,
} from './git-spawn-path.ts';

const HOME = '/Users/tester';

function darwinOpts(existing: readonly string[]) {
  const set = new Set(existing);
  return {
    platform: 'darwin' as const,
    homeDir: HOME,
    isDir: (dir: string) => set.has(dir),
    delimiter: ':',
  };
}

describe('augmentGitSpawnPath', () => {
  test('appends existing well-known dirs to a minimal launchd PATH', () => {
    const out = augmentGitSpawnPath(
      '/usr/bin:/bin:/usr/sbin:/sbin',
      darwinOpts(['/opt/homebrew/bin']),
    );
    expect(out).toBe('/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin');
  });

  test('never prepends — existing entries keep resolution priority', () => {
    const out = augmentGitSpawnPath('/usr/bin', darwinOpts(['/opt/homebrew/bin']));
    expect(out.startsWith('/usr/bin')).toBe(true);
  });

  test('skips directories that do not exist on disk', () => {
    const out = augmentGitSpawnPath('/usr/bin', darwinOpts([]));
    expect(out).toBe('/usr/bin');
  });

  test('does not duplicate a well-known dir already on PATH', () => {
    const out = augmentGitSpawnPath(
      '/opt/homebrew/bin:/usr/bin',
      darwinOpts(['/opt/homebrew/bin']),
    );
    expect(out).toBe('/opt/homebrew/bin:/usr/bin');
  });

  test('is idempotent', () => {
    const opts = darwinOpts(['/opt/homebrew/bin', '/usr/local/bin']);
    const once = augmentGitSpawnPath('/usr/bin', opts);
    expect(augmentGitSpawnPath(once, opts)).toBe(once);
  });

  test('yields the well-known dirs alone when PATH is undefined or empty', () => {
    expect(augmentGitSpawnPath(undefined, darwinOpts(['/usr/local/bin']))).toBe('/usr/local/bin');
    expect(augmentGitSpawnPath('', darwinOpts(['/usr/local/bin']))).toBe('/usr/local/bin');
  });

  test('puts Apple Silicon Homebrew ahead of the Intel Homebrew prefix', () => {
    const opts = darwinOpts(['/opt/homebrew/bin', '/usr/local/bin']);
    expect(augmentGitSpawnPath('/usr/local/bin:/usr/bin', opts)).toBe(
      '/opt/homebrew/bin:/usr/local/bin:/usr/bin',
    );
    expect(augmentGitSpawnPath('/usr/bin:/usr/local/bin:/bin:/opt/homebrew/bin', opts)).toBe(
      '/usr/bin:/opt/homebrew/bin:/usr/local/bin:/bin',
    );
  });

  test('leaves the Intel Homebrew prefix alone when Apple Silicon Homebrew is absent', () => {
    const out = augmentGitSpawnPath('/usr/local/bin:/usr/bin', darwinOpts(['/usr/local/bin']));
    expect(out).toBe('/usr/local/bin:/usr/bin');
  });

  test('keeps PATH order on linux', () => {
    const out = augmentGitSpawnPath('/usr/local/bin:/usr/bin', {
      ...darwinOpts(['/opt/homebrew/bin', '/usr/local/bin']),
      platform: 'linux' as const,
    });
    expect(out).toBe('/usr/local/bin:/usr/bin');
  });

  test('darwin dir list covers both Homebrew prefixes and shim dirs', () => {
    const dirs = wellKnownToolDirs('darwin', HOME);
    expect(dirs).toContain('/opt/homebrew/bin');
    expect(dirs).toContain('/usr/local/bin');
    expect(dirs).toContain(`${HOME}/.asdf/shims`);
  });

  test('linux (default) dir list covers linuxbrew and shim dirs but not macOS prefixes', () => {
    const dirs = wellKnownToolDirs('linux', HOME);
    expect(dirs).toContain('/usr/local/bin');
    expect(dirs).toContain('/home/linuxbrew/.linuxbrew/bin');
    expect(dirs).toContain(`${HOME}/.asdf/shims`);
    expect(dirs).toContain(`${HOME}/.local/share/mise/shims`);
    expect(dirs).not.toContain('/opt/homebrew/bin');
    expect(dirs).not.toContain('/opt/local/bin');
  });
});

describe('augmentAgentSpawnPath', () => {
  test('appends package-manager global bins on top of the well-known dirs', () => {
    const out = augmentAgentSpawnPath(
      '/usr/bin:/bin',
      darwinOpts([`${HOME}/Library/pnpm`, '/opt/homebrew/bin']),
    );
    expect(out).toBe(`/usr/bin:/bin:/opt/homebrew/bin:${HOME}/Library/pnpm`);
  });

  test('resolves an agent CLI dir (~/Library/pnpm) that the git variant omits', () => {
    const opts = darwinOpts([`${HOME}/Library/pnpm`]);
    expect(augmentAgentSpawnPath('/usr/bin', opts).split(':')).toContain(`${HOME}/Library/pnpm`);
    expect(augmentGitSpawnPath('/usr/bin', opts).split(':')).not.toContain(`${HOME}/Library/pnpm`);
  });

  test('never prepends and is idempotent', () => {
    const opts = darwinOpts(['/opt/homebrew/bin', `${HOME}/.bun/bin`]);
    const once = augmentAgentSpawnPath('/usr/bin', opts);
    expect(once.startsWith('/usr/bin')).toBe(true);
    expect(augmentAgentSpawnPath(once, opts)).toBe(once);
  });

  test('skips dirs that do not exist on disk', () => {
    expect(augmentAgentSpawnPath('/usr/bin', darwinOpts([]))).toBe('/usr/bin');
  });
});

describe('agentToolDirs', () => {
  test('darwin lists every JS package-manager global bin', () => {
    expect(agentToolDirs('darwin', HOME)).toEqual([
      `${HOME}/Library/pnpm`,
      `${HOME}/.bun/bin`,
      `${HOME}/.volta/bin`,
      `${HOME}/.yarn/bin`,
      `${HOME}/.npm-global/bin`,
    ]);
  });

  test('linux uses the XDG pnpm dir, not the macOS Library path', () => {
    expect(agentToolDirs('linux', HOME)).toEqual([
      `${HOME}/.local/share/pnpm`,
      `${HOME}/.bun/bin`,
      `${HOME}/.volta/bin`,
      `${HOME}/.yarn/bin`,
      `${HOME}/.npm-global/bin`,
    ]);
    expect(agentToolDirs('linux', HOME)).not.toContain(`${HOME}/Library/pnpm`);
  });
});
