// Optional Chromium browser checks. The website itself has no runtime dependencies.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
const artifacts = process.env.REVIEW_ARTIFACTS || path.join(os.tmpdir(), 'binabak-browser-review');
const viewports = [
  { width: 1440, height: 1000, label: 'desktop' },
  { width: 1024, height: 768, label: 'laptop' },
  { width: 820, height: 1180, label: 'tablet' },
  { width: 768, height: 1024, label: 'small-tablet' },
  { width: 390, height: 844, label: 'phone' },
  { width: 320, height: 740, label: 'small-phone' },
];
const projects = ['gerrymander-detector', 'common-senses', 'tbca', 'husky-marketplace'];

async function openPortfolio(page, errors) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().startsWith(url) && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.map-still').evaluate(photo => photo.decode());
}

async function assertLayout(page, width, height) {
  const layout = await page.evaluate(() => {
    const name = document.querySelector('h1');
    const text = document.createRange();
    text.selectNodeContents(name);
    return {
      contentWidth: document.documentElement.scrollWidth,
      nameRight: text.getBoundingClientRect().right,
      nameBlockRight: name.getBoundingClientRect().right,
      actionsBottom: document.querySelector('.hero-actions').getBoundingClientRect().bottom,
    };
  });
  assert(layout.contentWidth <= width, `Page overflows horizontally at ${width}px`);
  assert(layout.nameRight <= layout.nameBlockRight + 2, `Name overflows its column at ${width}px`);
  assert(layout.actionsBottom <= height, `Résumé or email hidden below fold at ${width}px`);
}

(async () => {
  const options = process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {};
  const browser = await chromium.launch(options);
  const errors = [];
  fs.mkdirSync(artifacts, { recursive: true });
  try {
    for (const { width, height, label } of viewports) {
      const page = await browser.newPage({ viewport: { width, height } });
      await openPortfolio(page, errors);
      await assertLayout(page, width, height);
      await page.screenshot({ path: path.join(artifacts, `${label}.png`) });
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Projects' }).click();

      for (const id of projects) {
        await page.locator(`.project-jumps a[href="#${id}"]`).click();
        const target = await page.locator(`#${id}`).boundingBox();
        const header = await page.locator('.site-header').boundingBox();
        assert(target.y >= header.height - 1, `Sticky header covers ${id}`);
        const screens = page.locator(`#${id} .project-screen img`);
        for (const screen of await screens.all()) {
          await screen.scrollIntoViewIfNeeded();
          const element = await screen.elementHandle();
          await page.waitForFunction(image => image.complete && image.naturalWidth > 0, element, { timeout: 8000 });
          await screen.evaluate(image => image.decode());
        }
        await page.goBack();
      }

      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Photos' }).click();
      const photos = page.locator('.gallery-grid img');
      for (const photo of await photos.all()) {
        await photo.scrollIntoViewIfNeeded();
        await photo.evaluate(image => image.decode());
        const box = await photo.boundingBox();
        const aspectRatio = await photo.evaluate(image => image.naturalHeight / image.naturalWidth);
        assert(Math.abs(box.height - box.width * aspectRatio) < 2, `Gallery image is distorted at ${width}px`);
      }
      assert.equal(await photos.count(), 15);
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Contact' }).click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name: 'Download résumé' }).click(),
      ]);
      assert.equal(download.suggestedFilename(), 'Binafsha-Bakhramova-Resume.pdf');
      await page.close();
    }

    for (const width of [390, 320]) {
      const enlarged = await browser.newPage({ viewport: { width, height: 844 } });
      await openPortfolio(enlarged, errors);
      await enlarged.evaluate(() => document.documentElement.style.fontSize = '200%');
      assert.equal(await enlarged.locator('html').evaluate(html => html.scrollWidth), width);
      await enlarged.close();
    }

    const keyboard = await browser.newPage({ reducedMotion: 'reduce' });
    await openPortfolio(keyboard, errors);
    await keyboard.keyboard.press('Tab');
    assert.equal(await keyboard.locator(':focus').textContent(), 'Skip to content');
    await keyboard.keyboard.press('Enter');
    assert.equal(await keyboard.locator(':focus').getAttribute('id'), 'main');
    const keyboardMap = keyboard.locator('#district-map');
    assert.equal(await keyboardMap.isVisible(), true);
    await keyboardMap.focus();
    await keyboard.keyboard.press('ArrowRight');
    assert.match(await keyboard.locator('#map-status').textContent(), /column 2/);
    await keyboard.keyboard.press('Enter');
    await keyboard.waitForFunction(() => document.getElementById('map-count').value === 'Map 2 of 2');
    assert.equal(await keyboardMap.evaluate(map => map.getAnimations({ subtree: true }).length), 0);

    await keyboard.locator('#photos').evaluate(section => section.scrollIntoView());
    await keyboard.waitForFunction(() => document.querySelector('a[href="#photos"][aria-current="location"]'));
    const photo = keyboard.locator('.gallery-grid a').first();
    await photo.focus();
    await keyboard.keyboard.press('Enter');
    const viewer = keyboard.locator('.photo-viewer');
    await viewer.locator('img').waitFor({ state: 'visible' });
    assert.equal(await viewer.getByRole('heading').textContent(), 'Campus light');
    const frame = await viewer.locator('.viewer-picture').boundingBox();
    const photograph = await viewer.locator('img').boundingBox();
    assert.equal(photograph.height, frame.height);
    assert.equal(await viewer.locator('img').evaluate(image => getComputedStyle(image).objectFit), 'contain');
    await keyboard.keyboard.press('ArrowRight');
    await viewer.getByRole('heading', { name: 'Riverside train' }).waitFor();
    await viewer.locator('img').waitFor({ state: 'visible' });
    await keyboard.keyboard.press('ArrowLeft');
    await viewer.getByRole('heading', { name: 'Campus light' }).waitFor();
    await keyboard.keyboard.press('Escape');
    await keyboard.waitForFunction(() => document.activeElement === document.querySelector('.gallery-grid a'));
    await keyboard.getByRole('button', { name: 'Surprise me' }).click();
    await viewer.locator('img').waitFor({ state: 'visible' });
    assert.notEqual(await viewer.getByRole('heading').textContent(), 'Campus light');
    await viewer.getByRole('button', { name: 'Close' }).click();
    await keyboard.goto(new URL('#resume/product', url).href);
    await keyboard.waitForURL('**/#husky-marketplace');

    const interactive = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await openPortfolio(interactive, errors);
    const map = interactive.locator('#district-map');
    const cell = map.locator('[data-cell="45"]');
    const boundary = map.locator('.map-border');
    const initialBoundary = await boundary.getAttribute('d');
    await cell.hover();
    assert.equal(await interactive.locator('#map-count').textContent(), 'Map 1 of 1');
    assert.equal(await boundary.getAttribute('d'), initialBoundary);
    assert.match(await interactive.locator('#map-detail').textContent(), /36 precincts/);
    await cell.click();
    await interactive.waitForFunction(() => document.getElementById('map-count').value === 'Map 2 of 2');
    const newBoundary = await boundary.getAttribute('d');
    assert.notEqual(newBoundary, initialBoundary);
    await interactive.getByRole('button', { name: 'Show changes' }).click();
    assert((await map.locator('.precinct-changed').count()) > 0);
    await interactive.getByRole('button', { name: 'Undo' }).click();
    assert.equal(await boundary.getAttribute('d'), initialBoundary);
    await interactive.getByRole('button', { name: 'Redo' }).click();
    assert.equal(await boundary.getAttribute('d'), newBoundary);
    await interactive.getByRole('button', { name: 'Reset' }).click();
    assert.equal(await boundary.getAttribute('d'), initialBoundary);
    assert.equal(await interactive.getByRole('button', { name: 'Redo' }).isDisabled(), true);
    await interactive.close();

    const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await openPortfolio(touch, errors);
    await touch.locator('#district-map [data-cell="45"]').tap();
    await touch.waitForFunction(() => document.getElementById('map-count').value === 'Map 2 of 2');
    await touch.getByRole('button', { name: 'Browse photos' }).tap();
    const touchViewer = touch.locator('.photo-viewer');
    await touchViewer.locator('img').waitFor({ state: 'visible' });
    await touchViewer.locator('.viewer-picture').evaluate(picture => {
      const gesture = (event, x) => {
        const touch = new Touch({ identifier: 1, target: picture, clientX: x, clientY: 180 });
        picture.dispatchEvent(new TouchEvent(event, {
          bubbles: true, touches: event === 'touchstart' ? [touch] : [], changedTouches: [touch],
        }));
      };
      gesture('touchstart', 270);
      gesture('touchend', 130);
    });
    await touchViewer.getByRole('heading', { name: 'Riverside train' }).waitFor();
    await touch.close();

    const staticPage = await browser.newPage({ javaScriptEnabled: false });
    await openPortfolio(staticPage, errors);
    assert.equal(await staticPage.locator('.case-study').count(), 4);
    assert.equal(await staticPage.locator('.map-still').isVisible(), true);
    assert.equal(await staticPage.getByRole('button', { name: 'Draw a map' }).count(), 0);
    assert.equal(await staticPage.locator('.gallery-grid a').first().getAttribute('href'), 'assets/photos/web/photo-11-campus-light-880.webp');
    assert.equal(await staticPage.locator('.hero-actions').getByRole('link', { name: 'View résumé (PDF)', exact: true }).getAttribute('href'), 'assets/resume.pdf');
    const response = await staticPage.request.get(new URL('assets/resume.pdf', url).href);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /application\/pdf/);
    assert.deepEqual(errors, []);
    console.log(`Passed layout, navigation, photos and downloads at ${viewports.length} widths. Keyboard, reduced motion and no-JavaScript checks passed.`);
    console.log(`Screenshots: ${artifacts}`);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
