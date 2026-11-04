'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function unusedPort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve)); return port;
}
(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lisp-lab-browser-'));
  const port = await unusedPort(), origin = `http://127.0.0.1:${port}`;
  const setup = process.env.LISP_SETUP || process.env.QUICKLISP_SETUP || path.join(root, '.deps/setup.lisp');
  const env = {...process.env, LISP_PORT: String(port), LISP_AUTH_USER: 'test', LISP_AUTH_PASS: 'test-password-123',
    LISP_SESSION_SECRET: '0123456789abcdef0123456789abcdef', LISP_PUBLIC_ORIGIN: origin,
    LISP_DATA_FILE: path.join(temp, 'functions.json'), LISP_LOG_DIR: temp};
  delete env.LISP_APP_NO_AUTOSTART;
  const server = spawn('sbcl', ['--dynamic-space-size','192','--no-userinit','--non-interactive','--load',setup,'--load',path.join(root,'lisp-app/src/app.lisp')], {cwd:root,env,stdio:['ignore','pipe','pipe']});
  let logs = '', browser;
  server.stdout.on('data', chunk => { logs = (logs + chunk).slice(-15000); });
  server.stderr.on('data', chunk => { logs = (logs + chunk).slice(-15000); });
  try {
    let ready = false;
    for (let i = 0; i < 200; i++) {
      try { if ((await fetch(origin + '/healthz')).ok) { ready = true; break; } } catch {}
      if (server.exitCode !== null) throw Error('Test server exited:\n' + logs);
      await delay(100);
    }
    if (!ready) throw Error('Test server did not start:\n' + logs);
    browser = await chromium.launch({headless:true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
    const context = await browser.newContext({viewport:{width:1440,height:1050},acceptDownloads:true});
    const page = await context.newPage(); const errors = [];
    page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(origin); await page.locator('.example-button').first().waitFor();
    await page.locator('#run-btn').click(); await page.waitForFunction(() => document.querySelector('#result').textContent.includes('Hello, Lisp'));
    // Server catalog examples really load and evaluate through the browser editor.
    await page.getByRole('button',{name:'Think in lists'}).click();
    await page.locator('#code-editor').press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#result').textContent === '(1 4 9 16 25 36)');
    await page.locator('#inspect-btn').click(); await page.locator('#structure-panel[open]').waitFor();
    assert.ok(await page.locator('.tree-node').count() > 2);
    await page.locator('[data-view=learn]').first().click(); await page.locator('#lessons-list button').first().click();
    await page.locator('#run-btn').click(); await page.waitForFunction(() => document.querySelector('#result').textContent === '30');
    await page.locator('[data-view=challenges]').first().click(); await page.locator('#challenges-list button').first().click();
    await page.locator('#code-editor').fill('(* 6 7)'); await page.locator('#run-btn').click();
    await page.waitForFunction(() => document.querySelector('#output-feedback').textContent.includes('You got it'));
    await page.locator('#leave-challenge').click();
    page.once('dialog', dialog => dialog.accept('A safe snippet <script>'));
    await page.locator('#save-snippet').click();
    await page.locator('[data-view=snippets]').first().click();
    await page.getByRole('heading',{name:'A safe snippet <script>'}).waitFor();
    assert.equal(await page.locator('#snippets-list script').count(), 0);
    const downloadPromise = page.waitForEvent('download'); await page.locator('#export-snippets').click();
    assert.equal((await downloadPromise).suggestedFilename(), 'lisp-lab-snippets.json');
    await page.locator('#import-snippets').setInputFiles({name:'import.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,snippets:[{name:'Imported',code:'(+ 4 5)'}]}))});
    await page.getByRole('heading',{name:'Imported',exact:true}).waitFor();
    await page.goto(origin + '/#code=' + Buffer.from('(princ "λ")').toString('base64url'));
    assert.equal(await page.locator('#code-editor').inputValue(), '(princ "λ")');
    assert.equal(await page.locator('#result').textContent(), 'Ready. Run this expression to see the result.');
    await page.locator('#theme-btn').click(); assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.reload(); assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.goto(origin + '/login'); await page.locator('#username').fill('test'); await page.locator('#password').fill('test-password-123');
    await page.locator('.login-submit').click(); await page.waitForURL('**/workspace');
    await page.locator('#function-name').fill('square'); await page.locator('#function-parameters').fill('x');
    await page.locator('#define-btn').click(); await page.waitForFunction(() => document.querySelector('#definition-status').textContent.includes('Saved square'));
    await page.locator('#code-editor').fill('(square 9)'); await page.locator('#run-btn').click();
    await page.waitForFunction(() => document.querySelector('#result').textContent === '81');
    const cookie = (await context.cookies()).find(item => item.name === '__Host-lisp-session');
    assert.ok(cookie.secure && cookie.httpOnly && cookie.sameSite === 'Strict');
    if (process.env.SCREENSHOT_DIR) fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});
    for (const width of [320,375,390,768,1440]) {
      await page.setViewportSize({width,height:900});
      for (const route of ['/', '/workspace', '/login', '/learn']) {
        await page.goto(origin + route);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Horizontal overflow at ${width}px on ${route}`);
      }
      await page.goto(origin);
      await page.locator('.example-button').first().waitFor();
      if (process.env.SCREENSHOT_DIR && [390,1440].includes(width)) await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR, `lisp-lab-${width}.png`),fullPage:true});
    }
    await page.goto(origin + '/workspace'); await page.getByRole('button',{name:'Sign out',exact:true}).click(); await page.waitForURL(origin + '/');
    await page.goto(origin + '/workspace'); await page.waitForURL('**/login');
    assert.deepEqual(errors, []);
    console.log('Browser checks passed: learning, challenges, AST, snippets, sharing, themes, private functions, logout and 5 responsive widths.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await Promise.race([new Promise(resolve => server.once('exit',resolve)),delay(3000)]);
    if (server.exitCode === null) server.kill('SIGKILL');
    fs.rmSync(temp,{recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
