const dialog = document.querySelector('.photo-viewer');
const options = document.querySelector('.gallery-actions');

if (typeof dialog.showModal === 'function') {
  const photos = Array.from(document.querySelectorAll('.gallery-grid a'), link => ({
    link,
    alt: link.querySelector('img').alt,
    title: link.querySelector('.gallery-name').textContent,
    details: link.querySelector('.observation-data').textContent,
  }));
  const picture = dialog.querySelector('.viewer-picture');
  const title = dialog.querySelector('#viewer-title');
  const details = dialog.querySelector('.viewer-details');
  const position = dialog.querySelector('.viewer-position');
  const source = dialog.querySelector('.viewer-source');
  const message = dialog.querySelector('.viewer-message');
  let index = 0;
  let image;
  let request = 0;
  let opener;
  let touchStart;

  async function view(next) {
    index = (next + photos.length) % photos.length;
    const update = ++request;
    const photo = photos[index];
    const nextImage = new Image();
    image?.remove();
    message.textContent = 'Loading photograph…';
    title.textContent = photo.title;
    details.textContent = photo.details;
    position.textContent = `${index + 1} of ${photos.length}`;
    source.href = photo.link.href;
    nextImage.src = photo.link.href;

    try {
      await nextImage.decode();
      if (update !== request) return;
      nextImage.alt = photo.alt;
      nextImage.draggable = false;
      picture.prepend(nextImage);
      image = nextImage;
      message.textContent = '';
    } catch {
      if (update !== request) return;
      message.textContent = 'This photograph could not load. Try Open image or another photograph.';
    }
  }

  function openAt(next, control) {
    opener = control;
    dialog.showModal();
    view(next);
  }

  photos.forEach(({ link }, photoIndex) => {
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openAt(photoIndex, link);
    });
  });
  options.hidden = false;
  options.querySelector('[data-gallery="browse"]').addEventListener('click', event => openAt(0, event.currentTarget));
  options.querySelector('[data-gallery="surprise"]').addEventListener('click', event => {
    const offset = 1 + Math.floor(Math.random() * (photos.length - 1));
    openAt(index + offset, event.currentTarget);
  });

  dialog.querySelector('[data-viewer="close"]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-viewer="prev"]').addEventListener('click', () => view(index - 1));
  dialog.querySelector('[data-viewer="next"]').addEventListener('click', () => view(index + 1));
  dialog.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    view(index + step);
  });
  dialog.addEventListener('close', () => {
    request++;
    touchStart = undefined;
    opener?.focus({ preventScroll: true });
  });

  picture.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) {
      touchStart = undefined;
      return;
    }
    const touch = event.changedTouches[0];
    touchStart = [touch.clientX, touch.clientY];
  }, { passive: true });
  picture.addEventListener('touchend', event => {
    if (!touchStart) return;
    const [x, y] = touchStart;
    const touch = event.changedTouches[0];
    const horizontal = touch.clientX - x;
    const vertical = touch.clientY - y;
    touchStart = undefined;
    if (Math.abs(horizontal) > 55 && Math.abs(horizontal) > Math.abs(vertical) * 1.5) {
      view(index + (horizontal < 0 ? 1 : -1));
    }
  }, { passive: true });
  picture.addEventListener('touchcancel', () => { touchStart = undefined; });
}
