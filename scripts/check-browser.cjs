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
  const photo = await page.locator('.street-source').elementHandle();
  await page.waitForFunction(image => image.complete && image.naturalWidth > 0, photo, { timeout: 8000 });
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
      emailBottom: document.querySelector('.hero-contact').getBoundingClientRect().bottom,
      resumeBottom: document.querySelector('.header-resume').getBoundingClientRect().bottom,
    };
  });
  assert(layout.contentWidth <= width, `Page overflows horizontally at ${width}px`);
  assert(layout.nameRight <= layout.nameBlockRight + 2, `Name overflows its column at ${width}px`);
  assert(layout.emailBottom <= height, `Email hidden below fold at ${width}px`);
  assert(layout.resumeBottom <= height, `Résumé hidden below fold at ${width}px`);
}

(async () => {
  const options = { args: ['--enable-unsafe-swiftshader'] };
  if (process.env.CHROMIUM_EXECUTABLE) options.executablePath = process.env.CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(options);
  const errors = [];
  fs.mkdirSync(artifacts, { recursive: true });
  try {
    for (const { width, height, label } of viewports) {
      const page = await browser.newPage({ viewport: { width, height } });
      await openPortfolio(page, errors);
      await assertLayout(page, width, height);
      await page.locator('.street-canvas').waitFor({ state: 'visible' });
      await page.screenshot({ path: path.join(artifacts, `${label}.png`), animations: 'disabled' });
      if (label === 'small-phone') {
        const header = await page.locator('.site-header').boundingBox();
        assert(header.height < 110, 'Résumé wraps below the other navigation links');
      }
      if (label === 'phone') {
        assert.equal(await page.getByRole('link', { name: 'field observations', exact: true }).isVisible(), true);
      }
      if (label === 'desktop') {
        const hero = page.locator('.hero');
        const stage = hero.locator('canvas');
        assert.equal(await hero.getByRole('button').count(), 0);
        const nameAtRest = await hero.locator('h1').boundingBox();
        const box = await hero.boundingBox();
        const art = await stage.boundingBox();
        const clip = { x: art.x + 100, y: art.y + 100, width: 600, height: 400 };
        await page.mouse.move(box.x + box.width * .2, box.y + box.height * .65);
        await page.waitForTimeout(650);
        const first = await page.screenshot({ clip });
        await page.mouse.move(box.x + box.width * .87, box.y + box.height * .65);
        await page.waitForTimeout(650);
        const second = await page.screenshot({ clip, path: path.join(artifacts, 'street-pointer.png') });
        assert(!first.equals(second), 'The street view does not respond to pointer movement');
        assert.deepEqual(await hero.locator('h1').boundingBox(), nameAtRest);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(650);
        const streetFrame = { x: art.x + 180, y: art.y + 320, width: 450, height: 280, scale: 1 };
        const cdp = await page.context().newCDPSession(page);
        const streetBefore = await cdp.send('Page.captureScreenshot', { clip: streetFrame });
        await page.evaluate(() => scrollTo(0, 240));
        await page.waitForTimeout(650);
        const streetAfter = await cdp.send('Page.captureScreenshot', { clip: streetFrame });
        assert.notEqual(streetBefore.data, streetAfter.data, 'Scrolling does not advance the camera down the street');
        await page.evaluate(() => scrollTo(0, 0));
      }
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
        }
        await page.goBack();
      }

      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Photos' }).click();
      const photos = page.locator('.gallery-grid img');
      for (const photo of await photos.all()) {
        await photo.evaluate(image => image.scrollIntoView({ block: 'center' }));
        const element = await photo.elementHandle();
        try {
          await page.waitForFunction(image => image.complete && image.naturalWidth > 0, element, { timeout: 8000 });
        } catch (error) {
          const details = await photo.evaluate(image => ({
            source: image.currentSrc || image.src, complete: image.complete,
            size: image.naturalWidth, top: image.getBoundingClientRect().top,
          }));
          throw new Error(`Gallery image unavailable at ${width}px: ${JSON.stringify(details)}`, { cause: error });
        }
        const box = await photo.boundingBox();
        const aspectRatio = await photo.evaluate(image => image.naturalHeight / image.naturalWidth);
        assert(Math.abs(box.height - box.width * aspectRatio) < 2, `Gallery image is distorted at ${width}px`);
      }
      assert.equal(await photos.count(), 15);
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Contact' }).click();
      assert.equal(await page.locator('a[href="assets/resume.pdf"]').count(), 1);
      const resume = page.getByRole('link', { name: 'Résumé (PDF)', exact: true });
      assert.equal(await resume.getAttribute('href'), 'assets/resume.pdf');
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
    assert.equal(await keyboard.locator('.street-canvas').isVisible(), false);
    assert.equal(await keyboard.locator('.street-source').isVisible(), true);
    assert.equal(await keyboard.getByText('Move your cursor to look around').isVisible(), false);
    await keyboard.keyboard.press('Tab');
    assert.equal(await keyboard.locator(':focus').textContent(), 'Skip to content');
    await keyboard.keyboard.press('Enter');
    assert.equal(await keyboard.locator(':focus').getAttribute('id'), 'main');
    const example = keyboard.locator('.district-demo');
    const moveLines = example.getByRole('button', { name: 'Move the lines' });
    await moveLines.focus();
    const tokens = await example.locator('[data-group]').evaluateAll(voters => voters.map(voter => voter.outerHTML));
    assert.equal(tokens.length, 36);
    await keyboard.keyboard.press('Enter');
    await example.getByText('2 of 3 districts').waitFor();
    assert.equal(await example.locator('[data-layout="horizontal"]').isVisible(), true);
    assert.deepEqual(await example.locator('[data-group]').evaluateAll(voters => voters.map(voter => voter.outerHTML)), tokens);
    await example.getByRole('button', { name: 'Restore the original lines' }).press('Enter');
    await example.getByText('1 of 3 districts').waitFor();
    assert.equal(await example.locator('[data-layout="vertical"]').isVisible(), true);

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
    await keyboard.goto(new URL('#resume/product', url).href);
    await keyboard.waitForURL('**/#husky-marketplace');

    const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await openPortfolio(touch, errors);
    await touch.getByText('Drag sideways to look around').waitFor({ state: 'visible' });
    const touchClip = { x: 40, y: 440, width: 280, height: 260 };
    await touch.waitForTimeout(650);
    const touchBefore = await touch.screenshot({ clip: touchClip });
    const touchSession = await touch.context().newCDPSession(touch);
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 585 }] });
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120, y: 585 }] });
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.waitForTimeout(650);
    assert(!touchBefore.equals(await touch.screenshot({ clip: touchClip })), 'The street view does not respond to a horizontal swipe');
    assert.equal(await touch.evaluate(() => scrollY), 0);
    await touch.getByRole('button', { name: 'Move the lines' }).tap();
    await touch.getByText('2 of 3 districts').waitFor();
    await touch.getByRole('button', { name: 'Browse all 15 photos' }).tap();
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
    assert.equal(await staticPage.locator('.street-source').isVisible(), true);
    assert.equal(await staticPage.locator('.street-canvas').isVisible(), false);
    assert.equal(await staticPage.getByRole('button', { name: 'Move the lines' }).count(), 0);
    assert.equal(await staticPage.locator('.district-demo noscript p').isVisible(), true);
    assert.equal(await staticPage.locator('.gallery-grid a').first().getAttribute('href'), 'assets/photos/web/photo-11-campus-light-880.webp');
    assert.equal(await staticPage.getByRole('link', { name: 'Résumé (PDF)', exact: true }).getAttribute('href'), 'assets/resume.pdf');
    const response = await staticPage.request.get(new URL('assets/resume.pdf', url).href);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /application\/pdf/);
    assert.deepEqual(errors, []);
    console.log(`Passed layout, navigation, photos and résumé access at ${viewports.length} widths. Keyboard, reduced motion and no-JavaScript checks passed.`);
    console.log(`Screenshots: ${artifacts}`);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
