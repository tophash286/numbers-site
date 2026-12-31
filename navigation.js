"use strict";

// Barra inferior e menu Mais. Não altera os dados.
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
  document.getElementById("homeTab").onclick = () => { document.querySelector("main").scrollTop = 0; };
}
