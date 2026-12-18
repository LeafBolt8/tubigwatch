import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

function readWorkflow(name: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), '.github', 'workflows', name), 'utf8');
}

describe('GitHub workflow hardening', () => {
  test('scrape workflow uses the pinned tsx, sets least privilege, concurrency and a timeout', () => {
    const workflow = readWorkflow('scrape.yml');

    expect(workflow).not.toContain('npx --yes tsx');
    expect(workflow).toContain('npx --no-install tsx');
    expect(workflow).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(workflow).toMatch(/concurrency:/);
    expect(workflow).toMatch(/timeout-minutes:\s*15/);
  });

  test('ci workflow sets least privilege, concurrency and a timeout on its job', () => {
    const workflow = readWorkflow('ci.yml');

    expect(workflow).toMatch(/permissions:\s*\r?\n\s+contents:\s*read/);
    expect(workflow).toMatch(/concurrency:/);
    expect(workflow).toMatch(/timeout-minutes:/);
  });

  test('every third-party action is pinned to a full 40-character commit SHA', () => {
    for (const name of ['ci.yml', 'scrape.yml']) {
      const workflow = readWorkflow(name);
      const uses = [...workflow.matchAll(/uses:\s*([^\s#]+)/g)].map((match) => match[1] ?? '');
      expect(uses.length).toBeGreaterThan(0);
      for (const action of uses) {
        expect(action).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
    }
  });
});
