"use strict";

// Cada aba aponta para seu painel via aria-controls. A navegação não altera os dados.
function setupTabs(tabList, scroller) {
  const tabs = [...tabList.querySelectorAll('[role="tab"]:enabled')];
  const positions = new Map();
  let active = tabs.find(tab => tab.getAttribute("aria-selected") === "true");

  function selectTab(selected) {
    if (selected === active) {
      scroller.scrollTop = 0;
      return;
    }
    positions.set(active, scroller.scrollTop);
    for (const tab of tabs) {
      const current = tab === selected;
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !current;
    }
    active = selected;
    const view = document.getElementById(active.getAttribute("aria-controls"));
    const title = active.textContent.trim();
    document.querySelector(".header h1").textContent = active.dataset.heading || title;
    document.title = title + " · AC Sistema";
    for (const action of document.querySelectorAll("[data-view]")) {
      action.hidden = action.dataset.view !== view.id;
    }
    scroller.scrollTop = positions.get(active) ?? 0;
  }

  for (const [index, tab] of tabs.entries()) {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = event => {
      const targets = {
        ArrowRight: tabs[(index + 1) % tabs.length],
        ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length],
        Home: tabs[0],
        End: tabs[tabs.length - 1]
      };
      const target = targets[event.key];
      if (!target) return;
      event.preventDefault();
      target.focus();
      selectTab(target);
    };
  }
}

setupTabs(document.querySelector('[role="tablist"]'), document.querySelector("main"));
