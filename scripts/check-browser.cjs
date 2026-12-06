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

async function swipeAcross(session, box) {
  const startX = box.x + box.width * .8;
  const y = box.y + box.height / 2;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y }] });
  for (const fraction of [.12, .27, .42, .57]) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX - box.width * fraction, y }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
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
      if (label === 'desktop' || label === 'phone') {
        await page.screenshot({ path: path.join(artifacts, `projects-${label}.png`) });
      }
      if (label === 'desktop') {
        const scrubber = page.locator('.district-scrubber');
        const range = page.getByRole('slider', { name: 'Drag the divider to compare the maps' });
        const originalVoters = await scrubber.locator('.demo-voters').innerHTML();
        await range.press('Home');
        assert.equal(await page.locator('#district-preview-before rect').getAttribute('width'), '0');
        await range.press('End');
        assert.equal(await page.locator('#district-preview-after rect').getAttribute('width'), '0');
        await scrubber.scrollIntoViewIfNeeded();
        const board = await scrubber.boundingBox();
        await page.mouse.move(board.x + board.width * .7, board.y + board.height * .5);
        await page.mouse.down();
        await page.mouse.move(board.x + board.width * .26, board.y + board.height * .5, { steps: 8 });
        await page.mouse.up();
        assert(Math.abs(Number(await range.inputValue()) - 26) <= 1, 'Dragging does not move the comparison line');
        assert.equal(await scrubber.locator('.demo-voters').innerHTML(), originalVoters);

        const sensorPreview = page.getByRole('region', { name: 'Scrollable Blue Hill Avenue map preview' });
        await sensorPreview.scrollIntoViewIfNeeded();
        const view = await sensorPreview.boundingBox();
        const start = await sensorPreview.evaluate(map => map.scrollLeft);
        await page.mouse.move(view.x + view.width * .6, view.y + view.height / 2);
        await page.mouse.down();
        await page.mouse.move(view.x + view.width * .4, view.y + view.height / 2, { steps: 8 });
        await page.mouse.up();
        const afterDrag = await sensorPreview.evaluate(map => map.scrollLeft);
        assert(afterDrag > start, 'Dragging does not pan the Boston map preview');
        await sensorPreview.press('ArrowLeft');
        await page.waitForFunction(value => document.querySelector('.sensor-viewport').scrollLeft < value, afterDrag);
      }

      for (const id of projects) {
        await page.locator(`.project-entry a[href="projects/${id}/"]`).click();
        await page.waitForURL(new URL(`projects/${id}/`, url).href);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('h1').count(), 1);
        const brokenTitleWords = await page.locator('h1').evaluate(heading => {
          const text = heading.firstChild;
          const range = document.createRange();
          return [...text.textContent.matchAll(/\p{L}+/gu)].filter(word => {
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            return range.getClientRects().length > 1;
          }).map(word => word[0]);
        });
        assert.deepEqual(brokenTitleWords, [], `${id} breaks a title word at ${width}px`);
        assert(await page.locator('html').evaluate(element => element.scrollWidth) <= width, `${id} overflows at ${width}px`);
        assert.equal(await page.getByRole('link', { name: 'Résumé (PDF)', exact: true }).count(), 1);
        assert(!await page.locator('.street-canvas').count());
        const screens = page.locator(`#${id} .project-screen img`);
        for (const screen of await screens.all()) {
          await screen.scrollIntoViewIfNeeded();
          const element = await screen.elementHandle();
          await page.waitForFunction(image => image.complete && image.naturalWidth > 0, element, { timeout: 8000 });
        }
        if (label === 'desktop' || label === 'phone') {
          await page.evaluate(() => scrollTo(0, 0));
          await page.screenshot({ path: path.join(artifacts, `${id}-${label}.png`) });
        }
        if (id === 'common-senses' && label === 'desktop') {
          await page.keyboard.press('Tab');
          const mapLink = page.getByRole('link', { name: 'Open the Blue Hill Avenue demo map' });
          await mapLink.focus();
          const focus = await mapLink.evaluate(link => ({
            mapLeft: link.getBoundingClientRect().left,
            textRight: document.querySelector('.case-meta').getBoundingClientRect().right,
            captionOutline: getComputedStyle(link.querySelector('figcaption')).outlineStyle,
          }));
          assert(focus.mapLeft > focus.textRight, 'The map overlaps the case-study introduction');
          assert.equal(focus.captionOutline, 'solid');
        }
        await page.getByRole('navigation', { name: 'More projects' }).getByRole('link', { name: 'All projects' }).click();
        await page.waitForURL(new URL('#projects', url).href);
      }

      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'About' }).click();
      assert.equal(await page.getByRole('heading', { name: 'About', exact: true }).isVisible(), true);
      if (label === 'desktop' || label === 'phone') {
        const image = await page.locator('.about-photo img').elementHandle();
        await page.waitForFunction(photo => photo.complete && photo.naturalWidth > 0, image);
        await image.evaluate(photo => photo.decode());
        await page.screenshot({ path: path.join(artifacts, `about-${label}.png`) });
      }
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Photos' }).click();
      const cityPhoto = page.getByRole('link', { name: 'Open full photograph: City through leaves' });
      assert.equal(await cityPhoto.locator('.observation-data').textContent(), 'Boston');
      if (label === 'desktop' || label === 'phone') {
        const image = await page.locator('.gallery-grid img').first().elementHandle();
        await page.waitForFunction(photo => photo.complete && photo.naturalWidth > 0, image);
        await page.screenshot({ path: path.join(artifacts, `observations-${label}.png`) });
      }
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
    await keyboard.goto(new URL('#gerrymander-detector', url).href);
    await keyboard.waitForURL('**/projects/gerrymander-detector/');
    const example = keyboard.locator('.district-demo');
    const moveLines = example.getByRole('button', { name: 'Move the lines' });
    await moveLines.focus();
    const tokens = await example.locator('[data-group]').evaluateAll(voters => voters.map(voter => voter.outerHTML));
    assert.equal(tokens.length, 36);
    assert.equal(await example.locator('#vote-map').evaluate(map => getComputedStyle(map).transform), 'none');
    assert.equal(await example.getByRole('button').count(), 1);
    await keyboard.keyboard.press('Enter');
    await example.getByText('2 of 3 districts').waitFor();
    assert.equal(await example.locator('[data-layout="horizontal"]').isVisible(), true);
    assert.deepEqual(await example.locator('[data-group]').evaluateAll(voters => voters.map(voter => voter.outerHTML)), tokens);
    await example.getByRole('button', { name: 'Restore the original lines' }).press('Enter');
    await example.getByText('1 of 3 districts').waitFor();
    assert.equal(await example.locator('[data-layout="vertical"]').isVisible(), true);

    await keyboard.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Photos' }).click();
    await keyboard.waitForFunction(() => document.querySelector('a[href="#photos"][aria-current="location"]'));
    const photo = keyboard.locator('.gallery-grid a').first();
    await photo.focus();
    await keyboard.keyboard.press('Enter');
    const viewer = keyboard.locator('.photo-viewer');
    await viewer.locator('img').waitFor({ state: 'visible' });
    assert.equal(await viewer.getByRole('heading').textContent(), 'Riverside train');
    const frame = await viewer.locator('.viewer-picture').boundingBox();
    const photograph = await viewer.locator('img').boundingBox();
    assert.equal(photograph.height, frame.height);
    assert.equal(await viewer.locator('img').evaluate(image => getComputedStyle(image).objectFit), 'contain');
    await keyboard.keyboard.press('ArrowRight');
    await viewer.getByRole('heading', { name: 'Garden afternoon' }).waitFor();
    await viewer.locator('img').waitFor({ state: 'visible' });
    await keyboard.keyboard.press('ArrowLeft');
    await viewer.getByRole('heading', { name: 'Riverside train' }).waitFor();
    await keyboard.keyboard.press('Escape');
    await keyboard.waitForFunction(() => document.activeElement === document.querySelector('.gallery-grid a'));
    await keyboard.goto(new URL('#resume/product', url).href);
    await keyboard.waitForURL('**/projects/husky-marketplace/');
    await keyboard.getByRole('navigation', { name: 'More projects' }).getByRole('link', { name: /Next project/ }).click();
    await keyboard.waitForURL('**/projects/gerrymander-detector/');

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
    await touch.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Projects' }).tap();
    const touchScrubber = touch.locator('.district-scrubber');
    await touchScrubber.scrollIntoViewIfNeeded();
    const touchBoard = await touchScrubber.boundingBox();
    await swipeAcross(touchSession, touchBoard);
    const touchRange = touch.getByRole('slider', { name: 'Drag the divider to compare the maps' });
    const split = await touchRange.inputValue();
    assert(Number(split) < 35);
    const beforeScroll = await touch.evaluate(() => scrollY);
    const x = touchBoard.x + touchBoard.width * .75;
    const y = touchBoard.y + touchBoard.height * .7;
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const offset of [25, 60, 100]) {
      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - offset }] });
    }
    await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.waitForFunction(previous => scrollY > previous, beforeScroll);
    assert.equal(await touchRange.inputValue(), split, 'A vertical swipe moves the comparison line');
    const touchMap = touch.getByRole('region', { name: 'Scrollable Blue Hill Avenue map preview' });
    await touchMap.scrollIntoViewIfNeeded();
    const startScroll = await touchMap.evaluate(map => map.scrollLeft);
    await swipeAcross(touchSession, await touchMap.boundingBox());
    await touch.waitForFunction(value => document.querySelector('.sensor-viewport').scrollLeft > value, startScroll);
    await touch.goto(new URL('projects/gerrymander-detector/', url).href);
    await touch.getByRole('button', { name: 'Move the lines' }).tap();
    await touch.getByText('2 of 3 districts').waitFor();
    await touch.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Photos' }).tap();
    await touch.getByRole('link', { name: 'Open full photograph: Riverside train' }).tap();
    const touchViewer = touch.locator('.photo-viewer');
    await touchViewer.locator('img').waitFor({ state: 'visible' });
    await swipeAcross(touchSession, await touchViewer.locator('.viewer-picture').boundingBox());
    await touchViewer.getByRole('heading', { name: 'Garden afternoon' }).waitFor();
    await touch.close();

    const staticPage = await browser.newPage({ javaScriptEnabled: false });
    await openPortfolio(staticPage, errors);
    assert.equal(await staticPage.locator('.project-entry').count(), 4);
    assert.equal(await staticPage.locator('.street-source').isVisible(), true);
    assert.equal(await staticPage.locator('.street-canvas').isVisible(), false);
    assert.equal(await staticPage.getByRole('button', { name: 'Move the lines' }).count(), 0);
    assert.equal(await staticPage.locator('.gallery-grid a').first().getAttribute('href'), 'assets/photos/web/photo-13-riverside-train-880.webp');
    assert.equal(await staticPage.getByRole('link', { name: 'Résumé (PDF)', exact: true }).getAttribute('href'), 'assets/resume.pdf');
    const response = await staticPage.request.get(new URL('assets/resume.pdf', url).href);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /application\/pdf/);
    await staticPage.goto(new URL('#gerrymander-detector', url).href);
    await staticPage.locator('#gerrymander-detector a').click();
    await staticPage.waitForURL('**/projects/gerrymander-detector/');
    assert.equal(await staticPage.locator('.district-demo noscript p').isVisible(), true);
    assert.equal(await staticPage.getByRole('button', { name: 'Move the lines' }).count(), 0);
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
