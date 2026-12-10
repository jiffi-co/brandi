import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, chmod, rm, utimes } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { runChrome } from '../scripts/preview.mjs';

// Chrome 156.0.8078.80 writes its output, then exits 2 with "Teardown watchdog expired".
// A fake browser stands in for it so each case is exact and fast: it writes the
// --screenshot file when WRITE=1, prints a DOM when DOM=1, and exits with EXIT,
// printing the watchdog line when WATCHDOG=1.
describe('runChrome and the teardown watchdog exit', () => {
  let dir;
  let fake;

  before(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'brandi-teardown-'));
    fake = path.join(dir, 'chrome');
    await writeFile(fake, `#!/bin/sh
for a in "$@"; do case "$a" in --screenshot=*) out="\${a#--screenshot=}";; esac; done
[ "$WRITE" = 1 ] && [ -n "$out" ] && printf png > "$out"
[ "$DOM" = 1 ] && printf '<html>ok</html>'
[ "$WATCHDOG" = 1 ] && echo 'Teardown watchdog expired; recording dump and terminating.' >&2
exit \${EXIT:-0}
`);
    await chmod(fake, 0o755);
  });
  after(() => rm(dir, { recursive: true, force: true }));

  const shoot = (name, env) => runChrome(fake, ['--headless=new', `--screenshot=${path.join(dir, name)}`, 'file:///x.html'],
    { retries: 0, env: { ...process.env, ...env } });

  test('exit 2 from the watchdog after writing the screenshot is success', async () => {
    await shoot('a.png', { WRITE: '1', WATCHDOG: '1', EXIT: '2' });
  });

  test('exit 2 from the watchdog with no screenshot written still fails', async () => {
    await assert.rejects(shoot('b.png', { WATCHDOG: '1', EXIT: '2' }));
  });

  test('a screenshot left by an earlier render does not count as this one', async () => {
    const stale = path.join(dir, 'c.png');
    await writeFile(stale, 'old');
    await utimes(stale, new Date(2020, 0, 1), new Date(2020, 0, 1));
    await assert.rejects(shoot('c.png', { WATCHDOG: '1', EXIT: '2' }));
  });

  test('exit 2 without the watchdog line still fails, even with the file written', async () => {
    await assert.rejects(shoot('d.png', { WRITE: '1', EXIT: '2' }));
  });

  test('another exit code with the watchdog line still fails', async () => {
    await assert.rejects(shoot('e.png', { WRITE: '1', WATCHDOG: '1', EXIT: '1' }));
  });

  test('a --dump-dom run passes its DOM through, and fails when it printed none', async () => {
    const dump = (env) => runChrome(fake, ['--headless=new', '--dump-dom', 'file:///x.html'], { retries: 0, env: { ...process.env, ...env } });
    const { stdout } = await dump({ DOM: '1', WATCHDOG: '1', EXIT: '2' });
    assert.equal(stdout, '<html>ok</html>');
    await assert.rejects(dump({ WATCHDOG: '1', EXIT: '2' }));
  });

  test('a clean exit is untouched', async () => {
    const { stdout } = await runChrome(fake, ['--dump-dom', 'file:///x.html'], { retries: 0, env: { ...process.env, DOM: '1' } });
    assert.equal(stdout, '<html>ok</html>');
  });
});
