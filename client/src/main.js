import { GAIA_API_URL, GAIA_DEMO_MODE, GAIA_SUPABASE } from "./config.js";
import { requestChat } from "./features/chatStream.js";
import {
  clearVisitorChatHistory,
  loadVisitorChatHistory,
  saveVisitorChatHistory,
} from "./features/chatHistory.js";
import { fetchSchedules, scheduleDayIndex } from "./features/scheduleApi.js";

window.GAIA_API_URL = window.GAIA_API_URL || GAIA_API_URL;
if (typeof window.GAIA_DEMO_MODE !== "boolean") {
  window.GAIA_DEMO_MODE = GAIA_DEMO_MODE;
}
window.GAIA_CHAT_TRANSPORT = { request: requestChat };
window.GAIA_CHAT_HISTORY = {
  clear: clearVisitorChatHistory,
  load: loadVisitorChatHistory,
  save: saveVisitorChatHistory,
};
window.GAIA_SCHEDULE_TRANSPORT = {
  list: () => fetchSchedules({ chatUrl: window.GAIA_API_URL }),
};
window.GAIA_SCHEDULE_DAY_INDEX = scheduleDayIndex;
window.GAIA_SUPABASE = window.GAIA_SUPABASE || GAIA_SUPABASE;

const modules = [
  "./platform/platform.js",
  "./data/appData.js",
  "./core/utils.js",
  "./core/storage.js",
  "./features/assistant.js",
  "./map/map2d.js",
  "./features/schedule.js",
  "./features/forms.js",
  "./features/supabaseAuth.js",
  "./features/auth.js",
  "./features/agenda.js",
  "./features/unit.js",
  "./map/map3d.js",
  "./map/maquete3d.js",
  "./bootstrap.js"

];

loadModules(modules).catch((error) => {
  console.error("Falha ao carregar os módulos do G.A.I.A.", error);
  document.body.innerHTML = `
    <main style="padding:2rem;font-family:system-ui">
      <h1>Não foi possível iniciar o G.A.I.A.</h1>
      <p>Recarregue a página. Se o problema continuar, consulte o console do navegador.</p>
    </main>
  `;
});

function loadModules(paths) {
  return paths.reduce(
    (chain, path) => chain.then(() => loadClassicScript(path)),
    Promise.resolve()
  );
}

function loadClassicScript(path) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL(path, import.meta.url).href;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Módulo não carregado: ${path}`));
    document.head.append(script);
  });
}
