"use strict";

// Procura uma versão nova no próprio site. Não lê nem altera os dados gravados.
{
  const notice = byId("updateNotice");
  const button = byId("updateApp");
  const readVersion = text => text.match(/Versão (\d+(?:\.\d+)+)/)?.[1];
  const current = readVersion(byId("version").textContent);
  const interval = 10 * 60000;
  let lastCheck = -Infinity;

  // "reload" ignora a cópia guardada pelo navegador e a substitui. A próxima abertura já usa a nova.
  // Os endereços dos arquivos levam a versão, então um index.html novo nunca usa um .js antigo guardado.
  async function findUpdate() {
    lastCheck = Date.now();
    const response = await fetch(location.pathname, {cache: "reload", signal: AbortSignal.timeout(10000)});
    const version = response.ok && readVersion(await response.text());
    if (!version) throw Error("Versão não encontrada");
    const newer = version.localeCompare(current, "en", {numeric: true}) > 0;
    notice.hidden = !newer;
    notice.textContent = newer ? "Versão " + version + " disponível · Toque para atualizar" : "";
    return newer;
  }

  async function update() {
    button.disabled = notice.disabled = true;
    notify("Procurando versão nova…");
    try {
      if (await findUpdate()) location.reload();
      else notify("Nenhuma versão nova. Você usa a " + current + ".");
    } catch {
      notify("Não foi possível verificar. Confira a conexão.");
    } finally {
      button.disabled = notice.disabled = false;
    }
  }

  // Sem conexão, a verificação automática não avisa. O aplicativo continua funcionando.
  function checkQuietly() {
    if (document.visibilityState === "visible" && Date.now() - lastCheck >= interval) findUpdate().catch(() => {});
  }

  button.onclick = notice.onclick = update;
  button.disabled = demo;
  if (!demo) {
    // No iPhone, voltar ao aplicativo pode não recarregar a página.
    document.addEventListener("visibilitychange", checkQuietly);
    checkQuietly();
  }
}
