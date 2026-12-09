document.getElementById('year').textContent = String(new Date().getFullYear());

const poster = document.getElementById('demoEmbed');
const desktop = matchMedia('(min-width: 900px) and (pointer: fine)');
if (poster && desktop.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    const frame = document.createElement('iframe');
    frame.src = '/demo?tf=15m';
    frame.title = 'BTC/USD Terminal practice chart';
    frame.loading = 'lazy';
    const container = document.createElement('div');
    container.className = poster.className;
    container.append(frame);
    poster.replaceWith(container);
  }, {rootMargin:'300px'});
  observer.observe(poster);
}
