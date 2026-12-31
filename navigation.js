"use strict";

// Barra inferior, menu Mais, janela Sobre e troca de mês pelo gesto. Não altera os dados.
{
  const more = document.getElementById("more");
  const menu = document.getElementById("moreMenu");
  function toggleMenu(open) {
    menu.hidden = !open;
    more.setAttribute("aria-expanded", String(open));
  }
  more.onclick = () => toggleMenu(menu.hidden);
  document.addEventListener("click", event => {
    if (!more.contains(event.target)) toggleMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || menu.hidden) return;
    toggleMenu(false);
    more.focus();
  });
  const about = document.getElementById("aboutModal");
  document.getElementById("openAbout").onclick = () => about.showModal();
  document.getElementById("closeAbout").onclick = () => about.close();
  // O item do menu já está oculto, então o foco volta ao botão que abriu o menu.
  about.addEventListener("close", () => more.focus());
  // Com o teclado aberto, o iPhone encolhe ou desloca só a parte visível.
  // As janelas acompanham essa parte, e o campo em uso continua à vista.
  const view = window.visualViewport;
  function fitDialogs() {
    // Com a tela ampliada pelos dedos, a parte visível não diz nada sobre o teclado.
    if (view.scale > 1.01) return;
    const {style} = document.documentElement;
    style.setProperty("--view-top", Math.max(0, view.offsetTop) + "px");
    style.setProperty("--view-height", view.height + "px");
  }
  view?.addEventListener("scroll", fitDialogs);
  view?.addEventListener("resize", () => {
    fitDialogs();
    const field = document.activeElement;
    if (field?.matches("dialog input")) field.scrollIntoView({block: "nearest"});
  });

  document.getElementById("homeTab").onclick = () => { document.querySelector("main").scrollTop = 0; };

  // Deslizar para a esquerda abre o próximo mês. Para a direita, o anterior.
  // Só o topo e a lista escutam o gesto. Os diálogos e a barra inferior ficam de fora.
  const edge = 30; // O iPhone usa a borda da tela para voltar.
  let start = null;
  function begin(event) {
    const [touch] = event.touches;
    const free = event.touches.length === 1 && menu.hidden && !(window.visualViewport?.scale > 1.01) &&
      touch.clientX > edge && touch.clientX < window.innerWidth - edge;
    start = free ? {x: touch.clientX, y: touch.clientY, time: event.timeStamp, sideways: false} : null;
  }
  // O primeiro movimento decide. Se for vertical, é rolagem até o dedo sair da tela.
  function follow(event) {
    if (!start) return;
    if (!start.sideways) {
      const x = Math.abs(event.touches[0].clientX - start.x);
      const y = Math.abs(event.touches[0].clientY - start.y);
      if (Math.max(x, y) < 10) return;
      if (x <= y * 1.5) {
        start = null;
        return;
      }
      start.sideways = true;
    }
    // Sem isto, o navegador poderia rolar a lista ou voltar de página no mesmo gesto.
    if (event.cancelable) event.preventDefault();
  }
  function end(event) {
    const from = start;
    start = null;
    if (!from?.sideways) return;
    // Sem isto, soltar o dedo sobre uma despesa poderia contar como toque e pagá-la.
    if (event.cancelable) event.preventDefault();
    if (event.timeStamp - from.time > 1000) return;
    const x = event.changedTouches[0].clientX - from.x;
    const y = event.changedTouches[0].clientY - from.y;
    if (Math.abs(x) < 60 || Math.abs(x) < Math.abs(y) * 2) return;
    document.getElementById(x < 0 ? "next" : "prev").click();
  }
  for (const area of document.querySelectorAll(".top, #dashboard")) {
    area.addEventListener("touchstart", begin, {passive: true});
    area.addEventListener("touchmove", follow, {passive: false});
    area.addEventListener("touchend", end);
    area.addEventListener("touchcancel", () => { start = null; });
  }
}
