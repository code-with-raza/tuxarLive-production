// Allow the independent controls to paint first. Always boot even on inventory errors.
const app = document.querySelector<HTMLMetaElement>('meta[name="tuxar-app"]')?.content;
if (app && /^\/assets\/index-[\w-]+\.js$/.test(app)) {
  let started = false;
  const launch = () => {
    if (started) return;
    started = true;
    clearTimeout(deadline);
    document.removeEventListener("tuxar:controls-ready", paint);
    void import(/* @vite-ignore */ app);
  };
  const paint = () => requestAnimationFrame(() => requestAnimationFrame(launch));
  const deadline = window.setTimeout(launch, 1400);
  if (document.querySelector("button[data-buy]:enabled")) paint();
  else document.addEventListener("tuxar:controls-ready", paint, {once:true});
}
export {};
