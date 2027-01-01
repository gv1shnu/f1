import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { VERSION } from '../../public/js/wire.js';
import { createGameServer } from '../../server.js';
async function start(port = 0) {
  const game = createGameServer();
  game.server.listen(port, '127.0.0.1');
  await once(game.server, 'listening');
  return game;
}
const url = (g) => `http://127.0.0.1:${g.server.address().port}`;
async function enter(page, address, name) {
  await page.goto(address + '/?quality=low#debug');
  await expect(
    page.getByRole('button', { name: 'ENTER THE GRID' }),
  ).toBeEnabled();
  await page.getByRole('textbox', { name: 'Driver name' }).fill('');
  await page
    .getByRole('textbox', { name: 'Driver name' })
    .pressSequentially(name);
  await expect(page.getByRole('textbox')).toHaveValue(name);
  await page.getByRole('button', { name: 'ENTER THE GRID' }).click();
  await expect(page.getByRole('status')).toContainText('Online');
}
test('boot, names, driving, cameras, respawn, join/leave, disconnect and reconnect', async ({
  browser,
}) => {
  let game = await start();
  const address = url(game),
    port = game.server.address().port;
  const context = await browser.newContext();
  try {
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const began = Date.now();
    await enter(page, address, 'wasd racer');
    // Software-only virtual display includes loading and socket handshake; keep a bounded budget.
    expect(Date.now() - began).toBeLessThan(20000);
    await expect.poll(async () => {
      try { return JSON.parse(await page.locator('#diagnostics').textContent()).spectators; }
      catch { return 0; }
    }).toBeGreaterThan(5000);
    // Validate real assets are decoded, not just a working procedural fallback.
    await expect.poll(() => page.evaluate(() => window.__realism?.assetState.car), { timeout: 30000 }).toBe(true);
    // The actual loaded car must place the camera inside its modeled helmet.
    await expect.poll(async () => {
      try {
        const d = JSON.parse(await page.locator('#diagnostics').textContent());
        return d.mode === 'cockpit' && d.eye && d.eye.y > .78 && d.eye.y < .86 &&
          d.eye.z > .32 && d.eye.z < .42 &&
          Math.abs(d.camera.y - d.eye.y) < .008 &&
          Math.abs(Math.hypot(d.camera.x - d.x, d.camera.z - d.z) - d.eye.z) < .01;
      } catch { return false; }
    }, { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__realism?.surfaceStatus.loaded), { timeout: 30000 }).toBe(9);
    await expect.poll(() => page.evaluate(() => window.__realism?.assetState.sky), { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__realism?.assetState.trees), { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__audio?.assets.crowd && window.__audio.assets.engine >= 1), { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__audio?.crowds.size), { timeout: 30000 }).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__audio.crowds.size)).toBeLessThanOrEqual(4);
    await expect(page.locator('#offtrack')).toBeHidden();
    await expect(page.locator('#lapTime')).toHaveText('CROSS START LINE');
    await page.keyboard.down('w');
    await expect
      .poll(async () => Number(await page.locator('#speed').textContent()))
      .toBeGreaterThan(10);
    await page.keyboard.up('w');
    await page.keyboard.press('c');
    await expect(page.locator('#diagnostics')).toContainText('"mode":"hood"');
    await page.keyboard.press('c');
    await expect(page.locator('#diagnostics')).toContainText('"mode":"chase"');
    await page.keyboard.press('r');
    await expect(page.locator('#speed')).toHaveText('0');
    await expect(page.locator('#lapTime')).toHaveText('CROSS START LINE');
    await page.keyboard.press('m');
    await expect(page.locator('#flash')).toHaveText('🔇 MUTED');
    expect(await page.evaluate(() => window.__audio.muted)).toBe(true);
    const other = await context.newPage();
    await other.goto(address+'/?quality=low');
    expect(game.wss.clients.size).toBe(1);
    await other.getByRole('textbox').fill('Second');
    await other.getByRole('button', { name: 'ENTER THE GRID' }).click();
    await expect(other.locator('#onlineCount')).toHaveText('2', { timeout: 20000 });
    await other.close();
    await page.bringToFront();
    await expect(page.locator('#onlineCount')).toHaveText('1', { timeout: 15000 });
    await game.close();
    await expect(page.getByRole('status')).toContainText(
      /Offline|Reconnecting/,
    );
    game = await start(port);
    await expect(page.getByRole('status')).toContainText('Online', {
      timeout: 15000,
    });
    await expect(page.locator('#onlineCount')).toHaveText('1', { timeout: 15000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('status')).toBeVisible();
    await expect(page.locator('#speed')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await game.close();
  }
});
test('GPU resources plateau after 100 join/rename/leave cycles', async ({
  page,
}) => {
  // 100 actual GPU-rendered cycles at 2.5 FPS can take over three minutes on software GPUs.
  test.setTimeout(360000);
  const game = await start();
  let bot;
  try {
    await enter(page, url(game), 'Soak');
    // Resource counts don't depend on the canvas size, and a small canvas keeps
    // software rendering fast enough on machines without a GPU.
    await page.setViewportSize({ width: 480, height: 270 });
    await page.keyboard.press('r');
    const stats = async () =>
      JSON.parse(await page.locator('#diagnostics').textContent());
    await expect(page.locator('#diagnostics')).toContainText('geometries');
    const pose = await stats();
    async function cycle(i) {
      bot = new WebSocket(url(game).replace('http', 'ws') + '/ws?v=' + VERSION);
      await once(bot, 'open');
      // Test fixture places the authoritative bot ahead of the camera;
      // the actual network client cannot set positions.
      const serverBot=[...game.wss.clients].find(ws=>ws.player.name!=='Soak');
      serverBot.player.car.pos.set(pose.x + Math.sin(pose.heading)*12, 0, pose.z + Math.cos(pose.heading)*12);
      serverBot.player.car.heading=pose.heading;
      serverBot.player.car.trackIndex=serverBot.player.car.track.nearest(serverBot.player.car.pos).index;
      bot.send(JSON.stringify({ type: 'name', name: `First${i}` }));
      await expect(page.locator('#leaderboard')).toContainText(`First${i}`);
      // Do not let decoupled HUD updates bypass actual GPU rendering during churn.
      await page.waitForFunction(name => window.__renderedPeerNames?.includes(name), `First${i}`, { timeout: 10000 });
      bot.send(JSON.stringify({ type: 'name', name: `Renamed${i}` }));
      await expect(page.locator('#leaderboard')).toContainText(`Renamed${i}`);
      await page.waitForFunction(name => window.__renderedPeerNames?.includes(name), `Renamed${i}`, { timeout: 10000 });
      bot.close();
      await expect(page.locator('#onlineCount')).toHaveText('1', { timeout: 15000 });
    }
    await cycle(0);
    await expect.poll(async () => (await stats()).remotes).toBe(0);
    await page.waitForTimeout(1200);
    const baseline = await stats();
    for (let i = 1; i <= 100; i++) await cycle(i);
    await page.waitForTimeout(1200);
    const after = await stats();
    expect(after.geometries).toBeLessThanOrEqual(baseline.geometries);
    expect(after.textures).toBeLessThanOrEqual(baseline.textures);
  } finally {
    bot?.terminate();
    await game.close();
  }
});
