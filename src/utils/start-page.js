export async function startPage(init) {
  const main = document.querySelector("main");
  const placeholder = document.querySelector(".loading-layout");
  try {
    await init();
    placeholder?.remove();
    main.removeAttribute("inert");
    main.removeAttribute("aria-busy");
  } catch (error) {
    console.error("Page initialization failed", error);
    if (!placeholder) throw error;
    placeholder.innerHTML = '<div class="card skeleton-card" role="alert">Could not load this page. Check your connection.<a href="">Retry</a></div>';
    main.removeAttribute("aria-busy");
    main.hidden = true;
  }
}
