const legacyRoutes = new Map([
  ['#resume', '#contact'],
  ['#resume/overview', '#contact'],
  ['#resume/research', '#projects'],
  ['#resume/product', '#husky-marketplace'],
  ['#resume/leadership', '#about'],
  ['#resume/education', '#about'],
  ['#resume/skills', '#about'],
  ['#calendar', '#projects'],
  ['#mail', '#contact'],
]);

const projectRoutes = new Map(Array.from(document.querySelectorAll('.project-entry'), entry => [
  `#${entry.id}`, entry.querySelector('.project-entry-link').href,
]));

const header = document.querySelector('.site-header');
const navigation = Array.from(document.querySelectorAll('.section-links a'), link => ({
  link,
  section: document.querySelector(link.hash),
}));
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--anchor-offset', `${header.offsetHeight + 16}px`);
}).observe(header);

function updateHash() {
  const hash = location.hash;
  const previousRoute = legacyRoutes.get(hash)
    ?? (hash.startsWith('#photos/') ? '#photos' : null)
    ?? (hash.startsWith('#mail/') ? '#contact' : null);
  const project = projectRoutes.get(previousRoute ?? hash);
  if (project) {
    location.replace(project);
    return;
  }
  if (previousRoute) {
    history.replaceState(null, '', previousRoute);
    document.getElementById(previousRoute.slice(1))?.scrollIntoView();
  }
}

let scrollFrame;
function updateLocation() {
  scrollFrame = undefined;
  const marker = header.offsetHeight + 34;
  const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1;
  const current = atEnd ? navigation.at(-1) : navigation.findLast(item => item.section.getBoundingClientRect().top <= marker);
  for (const item of navigation) {
    if (item === current) {
      item.link.setAttribute('aria-current', 'location');
    } else {
      item.link.removeAttribute('aria-current');
    }
  }
}

function queueLocationUpdate() {
  scrollFrame ??= requestAnimationFrame(updateLocation);
}

window.addEventListener('scroll', queueLocationUpdate, { passive: true });
window.addEventListener('resize', queueLocationUpdate);
window.addEventListener('hashchange', () => {
  updateHash();
  queueLocationUpdate();
});
updateHash();
queueLocationUpdate();
