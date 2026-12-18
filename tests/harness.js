// Arranca el userscript dentro de jsdom sobre un DOM de Kick y devuelve lo que
// dejo pintado. Se comprueban EFECTOS observables (ids drop-match-*, bordes,
// tarjetas del panel), no funciones internas: son las que ve el usuario.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

// `KICK_SCRIPT` apunta a OTRO fichero. Es para las comprobaciones de sensibilidad:
// correr el mismo test contra una copia sin el arreglo y ver que falla. Sin eso, un
// test nuevo puede estar en verde por no comprobar nada.
const SCRIPT = fs.readFileSync(process.env.KICK_SCRIPT ||
    __dirname + '/../kick-drops-highlighter.user.js', 'utf8');
const HERE = __dirname;

const readFixture = f => fs.readFileSync(path.join(HERE, f), 'utf8');

// LOS PANELES DE UN VOLCADO DE docs/, tal cual los dejo Kick. Los volcados son el <main>
// de la pagina, y dentro van las pestañas montadas UNA TRAS OTRA: la de delante y las que
// Kick deja escondidas con `display: none !important` (el de campañas del 2026-09-26
// trae reclamados y cerradas asi). Se devuelven en el formato de `panels` —oculto o no,
// y el contenido del `div.flex.flex-col.gap-5` que `page()` vuelve a envolver— para que
// el volcado sea la fixture y no haya una copia recortada que se quede atras.
function panelesDeVolcado(nombre) {
    const html = fs.readFileSync(path.join(HERE, '..', 'docs', nombre), 'utf8');
    const d = new JSDOM(html).window.document;
    const cont = d.querySelector('div.flex.flex-col.gap-4.rounded-lg.py-3');
    if (!cont) throw new Error('volcado sin el contenedor de pestañas: ' + nombre);
    return Array.from(cont.children).slice(1).map(c => {
        const dentro = c.querySelector(':scope > div > div.flex.flex-col.gap-5');
        if (!dentro) throw new Error('panel sin div.gap-5 en ' + nombre);
        return { hidden: /display:\s*none/.test(c.getAttribute('style') || ''), html: dentro.innerHTML };
    });
}

// LOS GRUPOS DE UN FIXTURE DEL CENTRO DE RECOMPENSAS (2026-12-17), en el orden de la
// pagina: [{ titulo, html }]. El fixture es el outerHTML de cada grupo tal cual.
function gruposDeFixture(nombre) {
    const d = new JSDOM(readFixture(nombre)).window.document;
    return Array.from(d.querySelectorAll('.rounded-2xl.bg-surface-bg-default')).map(g => ({
        titulo: (g.querySelector('h2') || {}).textContent, html: g.outerHTML }));
}

// EL CENTRO DE RECOMPENSAS (kick.com/rewards-hub, 2026-12-17). El armazon es el que se leyo
// ese dia en la pagina: titulo, barra de pestañas de Ark UI (la activa con aria-current),
// la fila de busqueda, orden y filtro, y la lista de grupos. `hub.grupos` lleva el estado
// de cada grupo ('active' | 'upcoming' | 'expired') y `hub.filtro` las casillas marcadas
// al arrancar: la lista solo trae los grupos de esos estados, como Kick.
const ESTADOS_HUB = ['active', 'upcoming', 'expired'];
// El avatar de la barra con su data-testid, el de `fixture-navbar-account` (ver el cofre,
// mas abajo). En el Centro solo lo monta 'movil-cerrado': en escritorio el avatar ya no
// lleva ese data-testid (visto el 2026-12-17) y el de movil no se ha visto, asi que es la
// hipotesis desfavorable —que el menu de movil siga ahi— y la que prueba que el script
// no lo abre (nota 258).
const avatarDeCuenta = () => `<div class="fixed top-0 flex w-full" id="kick-barra-falsa">${readFixture('fixture-navbar-account.html')}</div>`;
function listaHub(hub, marcadas) {
    return hub.grupos.filter(g => marcadas.includes(g.estado)).map(g => g.html).join('\n');
}
function paginaHub({ url, hub, cofre }) {
    const ruta = new URL(url).pathname.replace(/\/$/, '');
    const pestana = (href, texto) => `<a data-scope="tabs" data-part="nav-link" data-slot="tabs-nav-link" href="${href}"${ruta === href ? ' aria-current="page"' : ''}>${texto}<span hidden=""></span></a>`;
    const marcadas = hub.filtro || ['active'];
    const enDrops = ruta === '/rewards-hub/drops' || /^\/drops\//.test(ruta);
    return `<!doctype html><html lang="es"><head><title>Drops</title></head><body>
    ${cofre === 'movil-cerrado' ? avatarDeCuenta() : ''}
    <a href="/drops" class="font-semibold" id="kick-sidebar-falsa">Drops</a>
    <a href="/rewards-hub" aria-label="Centro de recompensas" id="kick-cabecera-falsa"></a>
    <main>
      <div class="mx-auto flex w-full max-w-[2024px] flex-col px-4 lg:px-6">
        <h1 class="text-2xl leading-9 font-bold text-surface-fg-default max-lg:sr-only lg:mb-2">Centro de recompensas</h1>
        <div class="group/tab-area flex flex-col lg:gap-y-6 gap-y-6">
          <div>
            <div><div><nav data-scope="tabs" data-part="nav" aria-label="Centro de recompensas" data-variant="line">
              ${pestana('/rewards-hub', 'Resumen')}${pestana('/rewards-hub/inventory', 'Inventario')}${pestana('/rewards-hub/drops', 'Drops')}<span data-tabs-line="true"></span>
            </nav></div></div>
            ${enDrops ? `<div><div><div data-scope="input-group" data-part="root"><input aria-label="Buscar Drops" type="search"></div></div>
              <div>
                <button data-scope="button" data-part="root" aria-label="Ordenar por Tu progreso" aria-haspopup="menu" aria-expanded="false" data-state="closed" type="button"><span data-part="adornment" aria-hidden="true"><svg data-ds-icon="SortDescending"></svg></span><span data-part="label"><span>Tu progreso</span></span></button>
                <button data-scope="button" data-part="root" aria-label="Filtrar, ${marcadas.length} activo" aria-haspopup="dialog" aria-expanded="false" aria-controls="radix-filtro-hub" data-state="closed" type="button"><span data-part="adornment" aria-hidden="true"><svg data-ds-icon="Filter"></svg></span><span data-part="label"><span>Filtrar</span></span></button>
              </div></div>` : ''}
          </div>
          <section class="w-full"><div class="empty:hidden"><div class="flex flex-1 flex-col gap-y-[inherit]"><div class="flex flex-col gap-3">${enDrops ? listaHub(hub, marcadas) : ''}</div></div></div></section>
        </div>
      </div>
    </main></body></html>`;
}

function page({ url, panels, cofre, hub }) {
    if (hub) return paginaHub({ url, hub, cofre });
    // `panels`: [{ hidden: bool, html }] en orden. Kick deja montadas las
    // pestañas inactivas con display:none !important.
    const body = panels.map(p =>
        `<div class="flex w-full flex-col"${p.hidden ? ' style="display: none !important;"' : ' style=""'}>
            <div class="h-full flex-1"><div class="flex flex-col gap-5">${p.html}</div></div>
        </div>`).join('\n');

    // Son CINCO pestañas desde septiembre de 2026: Kick añadio /drops/rewards, que no es
    // una seccion de campañas sino un escaparate de badges, emotes y KICKs. Va en la barra
    // de todos los tests porque esta en la pagina de verdad, y porque el script tiene que
    // seguir sin clasificarla (ver _kindOfPath y test-pestana-desconocida).

    // La barra lateral de Kick, FUERA del <main>. Va en todos los tests a proposito:
    // es lo que hay de verdad en la pagina, y lo que se coló en el panel el 2026-08-07
    // —una tarjeta "AverageAden" y un borde verde sobre un canal recomendado— cuando
    // la pestaña de campañas estaba vacia. Reproduce las dos formas que enganchaban:
    //   - el item "Drops" del menu, que lleva el MISMO data-state que la pestaña activa
    //     (ya estaba documentado en el script, ver _kindOfPath).
    //   - una tarjeta de canal con `bg-surface-base` y un nombre en `font-bold`, que es
    //     todo lo que processCampaignNode necesita para darla por campaña. Y el nombre
    //     casa con la keyword `rage` por dentro ("Ave-rage-Aden"), asi que si se lee,
    //     se ve.
    const sidebar = `
    <div class="fixed left-0 flex w-60 flex-col gap-2" id="kick-sidebar-falsa">
      <a href="/" class="font-semibold">Inicio</a>
      <a href="/drops" data-state="active" class="font-semibold">Drops</a>
      <p class="text-xs">Recomendado</p>
      <a href="/averageaden" data-state="closed" class="bg-surface-base flex items-center gap-2">
        <img alt="AverageAden" src="https://files.kick.com/images/user/1/avatar.webp">
        <span class="text-sm font-bold">AverageAden</span>
        <span class="text-xs">Slots &amp; Casino</span>
      </a>
      <a href="/guishorro" data-state="closed" class="bg-surface-base flex items-center gap-2">
        <img alt="Guishorro" src="https://files.kick.com/images/user/2/avatar.webp">
        <span class="text-sm font-bold">Guishorro</span>
        <span class="text-xs">Counter-Strike 2</span>
      </a>
    </div>`;

    // EL COFRE, QUE NO ESTA EN EL MISMO SITIO SEGUN EL ANCHO. Fuera del <main>, asi que
    // solo lo montan los tests que lo piden: en los volcados de `docs/` de escritorio no
    // sale. Cuatro variantes, y las diferencias son las que deciden quien puede reclamar:
    //   'disponible'    el video `reward-available-CTA` en el boton del navbar. Es la
    //                   unica señal que mira el automatico en escritorio.
    //   'cuenta'        el mismo boton en cuenta atras. El automatico se abstiene y el
    //                   boton de la tarjeta NO, que es justo lo que hay que distinguir.
    //   'movil'         no hay boton en la barra: Kick baja el cofre a una fila del menu
    //                   de la cuenta, un <button> pelado —sin aria-haspopup y sin video—
    //                   con el mismo icono en SVG. Aqui el menu ya esta ABIERTO.
    //   'movil-cerrado' el caso de verdad, el que se encuentra cualquiera: solo esta el
    //                   avatar de la barra, y la fila NO EXISTE en el DOM hasta que se
    //                   pulsa. Verificado en `docs/mobile-mode.mhtml`: con el menu cerrado
    //                   no hay ni una ocurrencia del icono del cofre.
    // El marcado de las dos de movil es el del volcado, recortado a `fixture-menu-movil`
    // y `fixture-navbar-account` y saneado de la cuenta (avatar por defecto). Se usa el
    // real y no uno a mano porque el menu trae DIEZ filas mas —ajustes, idioma, cerrar
    // sesion— y la fila del cofre no es la primera: si el buscador se agarrara a la
    // posicion, con un menu inventado de dos filas no se notaria.
    const menuMovil = () => readFixture('fixture-menu-movil.html');
    const avatar = avatarDeCuenta;
    //   'movil-real'    lo que hay de verdad en un movil (2026-10-15, Galaxy A55 simulado):
    //                   el avatar Y el boton del cofre de escritorio, montado pero oculto.
    //                   Pulsar el oculto abre el dialogo de ESCRITORIO; el bueno es el menu.
    //                   Que se vea uno y no el otro lo fija `getClientRects`, mas abajo.
    // El video del boton oculto dice lo mismo que el reto: Kick lo mantiene al dia aunque
    // no se vea, y el script le cree a el antes que al reto (ver _dailyRewardAvailable).
    const botonEscritorio = (disponible) => `<button aria-haspopup="dialog" aria-label="Daily reward" id="kick-cofre-escritorio">
        <video src="https://static.kick.com/rewards/${disponible ? 'reward-available-CTA' : 'reward-countdown'}.webm"></video></button>`;
    const barra = !cofre ? '' :
        cofre === 'movil' ? avatar() + menuMovil() :
        cofre === 'movil-cerrado' ? avatar() :
        (cofre === 'movil-real' || cofre === 'movil-real-disponible')
            ? avatar() + `<div class="hidden lg:flex">${botonEscritorio(cofre === 'movil-real-disponible')}</div>` : `
    <div class="fixed top-0 flex w-full" id="kick-barra-falsa">
      <button aria-haspopup="dialog" aria-label="Daily reward">
        <video src="https://static.kick.com/rewards/${cofre === 'disponible' ? 'reward-available-CTA' : 'reward-countdown'}.webm"></video>
      </button>
    </div>`;

    return `<!doctype html><html lang="es"><head><title>Drops</title></head><body>
    ${barra}
    ${sidebar}
    <main>
      <div><h2 class="text-white font-bold lg:text-2xl text-2xl">Drops y recompensas</h2>
        <div class="flex flex-col gap-4 rounded-lg py-3">
          <div class="relative flex flex-nowrap bg-surface-lowest">
            <a class="font-semibold h-12 text-base" href="/drops/campaigns"${url.includes('/campaigns') ? ' data-state="active"' : ''}>Campaigns</a>
            <a class="font-semibold h-12 text-base" href="/drops/coming-soon"${url.includes('coming-soon') ? ' data-state="active"' : ''}>Coming soon</a>
            <a class="font-semibold h-12 text-base" href="/drops/claimed"${url.includes('claimed') ? ' data-state="active"' : ''}>Claimed</a>
            <a class="font-semibold h-12 text-base" href="/drops/expired"${url.includes('expired') ? ' data-state="active"' : ''}>Expired</a>
            <a class="font-semibold h-12 text-base" href="/drops/rewards"${url.includes('rewards') ? ' data-state="active"' : ''}>Rewards</a>
          </div>
          ${body}
        </div>
      </div>
    </main></body></html>`;
}

// `lateHtml` monta el panel de Kick DESPUES de arrancar, a los `lateMs`. Reproduce lo
// que se ve al volver a reclamados: el script ya corrio y el panel todavia no estaba, asi
// que la rejilla no tenia de donde colgarse. Sin esto no hay forma de distinguir "no se
// pinta nunca" de "se pinta cuando puede".
async function run({ url, panels, waitMs = 6000, apiCampaigns = null, progress = null, progressMs = 0, challenges = null, challengesRefetch = null, seed = {}, lateHtml = null, lateMs = 4000, snapAt = {}, clickPaneCard = null, clickPaneCards = null, navigateTo = null, addKeyword = null, hover = null, clickDrop = null, casilla = null, cofre = null, clickMedidor = null, dejarAbierta = false, dialogo = null, dialogoMs = 3000, dialogoFueraMs = null, dialogoRadix = false, dialogoEn = null, quitar = null, canalesApi = null, canalesApiCompleto = null, listados = null, intervaloManual = null, cofreModal = null, clickBanda = null, racha = null, cajas = null, alScroll = null, apiFallos = 0, dispararIntervalos = null, quitarKeyword = null, arrastrar = null, hub = null, progresoGM = null }) {
    // El reloj de `botonesPulsadosEn` y `retosPedidosEn`.
    const t0 = Date.now();
    const vc = new VirtualConsole();
    const logs = [];
    vc.on('jsdomError', e => logs.push('jsdomError: ' + e.message));
    vc.on('error', (...a) => logs.push('error: ' + a.join(' ')));
    vc.on('warn', (...a) => logs.push('warn: ' + a.join(' ')));
    // Tambien los `console.log`. Hacia falta para poder CONTAR cuantas veces hace algo el
    // script y no solo si lo hizo: sin esto, un test que buscara un log del script en
    // `logs` encontraba 0 siempre y se leia como «no paso nunca», que es indistinguible de
    // «paso y no lo estoy viendo». Es lo que me dio un falso 0 midiendo si el observer del
    // repintado entraba en bucle.
    vc.on('log', (...a) => logs.push('log: ' + a.join(' ')));

    const dom = new JSDOM(page({ url, panels, cofre, hub }), {
        url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc
    });
    const w = dom.window;

    const store = new Map(Object.entries(seed));
    w.GM_getValue = (k, d) => (store.has(k) ? store.get(k) : d);
    w.GM_setValue = (k, v) => store.set(k, v);
    w.GM_deleteValue = k => store.delete(k);
    w.GM_notification = () => { };
    // GM_xmlhttpRequest responde al endpoint de retos (y a /drops/progress solo con
    // `progresoGM`, mas abajo), y es a proposito: es el unico
    // que el script pide por esta via cuando necesita refrescarlo —el relevo de ventana de
    // las 18:00—. Implementarlo tambien para /drops/progress cambiaria el camino de los
    // tests de reclamados, que hoy entran por el interceptor de fetch.
    //
    // Devuelve `challengesRefetch` si el test lo da: por aqui solo se pasa cuando el reto
    // guardado ya no vale, asi que servir el mismo de antes no probaria nada.
    // Cuando se pide, en ms desde el arranque (ver `botonesPulsadosEn`).
    const retosPedidosEn = [];
    // `progresoGM`: el inventario servido por la peticion PROPIA del script, que es como
    // llega en el Centro de recompensas (2026-12-17): alli la pagina ya no pide
    // /drops/progress, asi que `progress` —que reproduce la peticion de la pagina— no
    // sirve para probarlo. Cuando se pide, en ms desde el arranque, va a `progresoPedidoEn`.
    const progresoPedidoEn = [];
    // `cajas` contesta a las dos rutas de las recompensas «en caja» (2026-11-26): lo que
    // suelta un cofre queda en `/v1/rewards/boxed` hasta que alguien lo da por visto con
    // `POST /v1/rewards/mark-unboxed`, que es lo que hace /drops/rewards al desembalarlo.
    // { boxed: [ … ] | (n) => [ … ], marcar: 200 } — `boxed` como funcion recibe cuantas
    // veces se ha pedido ya (empezando en 1), para simular la caja que llega tarde.
    // Lo que el script pide se apunta en `cajasPedidas` (cuantas lecturas) y
    // `desembalados` (el cuerpo de cada POST, ya parseado).
    let cajasPedidas = 0;
    const desembalados = [];
    w.GM_xmlhttpRequest = (opts) => {
        const u = String((opts && opts.url) || '');
        if (cajas && u.includes('/api/v1/rewards/boxed')) {
            cajasPedidas++;
            const lista = typeof cajas.boxed === 'function' ? cajas.boxed(cajasPedidas) : (cajas.boxed || []);
            setTimeout(() => { if (opts.onload) opts.onload({ status: 200, responseText: JSON.stringify({ data: { rewards: lista }, message: 'success' }) }); }, 10);
            return;
        }
        if (cajas && u.includes('/api/v1/rewards/mark-unboxed')) {
            let cuerpo = null;
            try { cuerpo = JSON.parse(opts.data); } catch (e) { cuerpo = { crudo: String(opts.data) }; }
            desembalados.push({ metodo: opts.method, cuerpo, tipo: (opts.headers || {})['Content-Type'] || '' });
            const status = cajas.marcar || 200;
            setTimeout(() => { if (opts.onload) opts.onload({ status, responseText: '{"message":"success"}' }); }, 10);
            return;
        }
        if (progresoGM && u.includes('/api/v1/drops/progress')) {
            progresoPedidoEn.push(Date.now() - t0);
            setTimeout(() => { if (opts.onload) opts.onload({ status: 200, responseText: JSON.stringify({ data: progresoGM }) }); }, 10);
            return;
        }
        if (!u.includes('/api/v1/gamification/challenges')) return;
        retosPedidosEn.push(Date.now() - t0);
        const payload = challengesRefetch || challenges;
        setTimeout(() => {
            if (!payload) { if (opts.onerror) opts.onerror(new Error('sin datos')); return; }
            if (opts.onload) opts.onload({ status: 200, responseText: JSON.stringify({ data: payload }) });
        }, 10);
    };
    // Se cuentan los pitidos. Hace falta para poder distinguir "suena" de "suena en
    // bucle": el aviso de drops repite cada 5 s y el de la racha tiene que sonar UNA vez,
    // y sin contarlos las dos cosas se ven igual.
    const beeps = [];
    w.Audio = function () { return { play() { beeps.push(Date.now()); }, pause() { }, volume: 0 }; };
    w.AudioContext = function () { return { createOscillator: () => ({ connect() { }, start() { }, stop() { } }), createGain: () => ({ connect() { }, gain: { value: 0 } }), destination: {}, currentTime: 0 }; };
    // Un solo stub para las dos rutas: cada una devuelve su payload. El
    // interceptor del script distingue por pathname, igual que en el navegador.
    // `canalesApi` contesta a `kick.com/api/v2/channels/<slug>/livestream`, la consulta
    // de quien esta en vivo del dialogo de canales: `{ slug: cuerpo }` con el JSON tal
    // cual lo da Kick (`{ data: null }` o `{ data: { viewers, … } }`), o un NUMERO para
    // contestar con ese status. `canalesApiCompleto` hace lo mismo con la ruta completa
    // (`/channels/<slug>`, con `livestream.viewer_count`), que es el respaldo del script.
    // Un slug que no este responde 404. Las de la ruta completa se anotan como
    // `<slug>#completo`. Cada peticion tarda 50 ms y se anota, junto con
    // cuantas habia en vuelo a la vez: es lo unico que deja ver el tope de concurrencia
    // y un reintento en bucle.
    const pedidasCanales = [];
    const tiemposCanales = [];
    let canalesEnVuelo = 0, canalesMaxEnVuelo = 0;
    // `listados` contesta a `web.kick.com/api/v1/livestreams?category_id=<id>…`, el
    // listado de directos de un juego: `{ <id>: [pagina0, pagina1, …] }`, cada pagina una
    // lista de `{ s: slug, v: espectadores }`, o un NUMERO para contestar con ese status.
    // El cursor es `p<n>` y la ultima pagina no lo trae, como Kick. Se anotan en las
    // mismas peticiones como `listado:<id>:<n>`.
    // `apiFallos` hace que las N primeras peticiones a la API de campañas contesten 503,
    // y despues ya `apiCampaigns`: es la API que se cae un momento y vuelve. Cada
    // peticion se apunta en `campanasPedidasEn` (ms desde el arranque), que es lo que deja
    // ver los reintentos y su espera.
    const campanasPedidasEn = [];
    const fetchKick = async (u) => {
        const href = String(u && u.url ? u.url : u);
        if (href.includes('/api/v1/drops/campaigns')) {
            campanasPedidasEn.push(Date.now() - t0);
            if (campanasPedidasEn.length <= apiFallos)
                return { ok: false, status: 503, clone() { return this; }, json: async () => ({}) };
        }
        if (href.includes('/api/v1/livestreams')) {
            const q = new URL(href).searchParams;
            const cat = q.get('category_id');
            const n = q.get('after') ? Number(q.get('after').slice(1)) : 0;
            pedidasCanales.push('listado:' + cat + ':' + n);
            tiemposCanales.push(Date.now());
            await new Promise(r => setTimeout(r, 50));
            const paginas = listados && cat in listados ? listados[cat] : 404;
            if (typeof paginas === 'number') return { ok: false, status: paginas, clone() { return this; }, json: async () => ({}) };
            const pagina = paginas[n] || [];
            const cuerpo = { data: {
                livestreams: pagina.map((x, i) => ({ id: cat + '-' + n + '-' + i, viewer_count: x.v, channel: { id: i, slug: x.s, username: x.s } })),
                pagination: n + 1 < paginas.length ? { next_cursor: 'p' + (n + 1) } : {} }, message: 'Success' };
            return { ok: true, status: 200, clone() { return this; }, json: async () => cuerpo };
        }
        const mc = href.match(/\/api\/v2\/channels\/([^/?#]+)(\/livestream)?/);
        if (mc) {
            const slug = decodeURIComponent(mc[1]);
            const ligera = !!mc[2];
            pedidasCanales.push(ligera ? slug : slug + '#completo');
            tiemposCanales.push(Date.now());
            canalesEnVuelo++;
            canalesMaxEnVuelo = Math.max(canalesMaxEnVuelo, canalesEnVuelo);
            await new Promise(r => setTimeout(r, 50));
            canalesEnVuelo--;
            const tabla = ligera ? canalesApi : canalesApiCompleto;
            const resp = tabla && slug in tabla ? tabla[slug] : 404;
            const ok = typeof resp !== 'number';
            return { ok, status: ok ? 200 : resp, clone() { return this; }, json: async () => resp };
        }
        // La racha, con el cuerpo TAL CUAL lo da Kick —no envuelto en `{ data }` como el
        // resto, porque sus dos formas (la vieja con `length_days` y la de 2026-11 con
        // `current_streak`) se distinguen justo ahi dentro—. Ver `racha` mas abajo.
        if (racha && /\/api\/v1\/gamification\/(?:users\/[^/]+\/)?streak(?:\?|$)/.test(href)) {
            return { ok: true, status: 200, clone() { return this; }, json: async () => racha.cuerpo };
        }
        const isProgress = href.includes('/api/v1/drops/progress');
        const isChallenges = href.includes('/api/v1/gamification/challenges');
        const payload = isChallenges ? (challenges || [])
            : isProgress ? (progress || []) : (apiCampaigns || []);
        const ok = isChallenges ? !!challenges
            : isProgress ? !!progress : !!apiCampaigns;
        return {
            ok, status: ok ? 200 : 404,
            clone() { return this; },
            json: async () => ({ data: payload })
        };
    };
    w.fetch = fetchKick;

    // jsdom no implementa scrollIntoView. Se define para anotar A QUE se hizo scroll.
    //
    // Se registra el texto del ELEMENTO, sin subir a su contenedor. Subiendo al grupo
    // marcado —que fue el primer intento— una sub-campaña y su juego dan exactamente el
    // mismo texto, asi que un test que quiera distinguirlos no puede: pasaria igual
    // enfocando la tarjeta correcta que el bloque entero.
    const scrolls = [];
    // Y aparte, COMO se hizo el scroll. Solo con el texto no se distingue un titulo
    // puesto arriba de un titulo centrado, y centrarlo es lo que lo mandaba a la mitad
    // de la pantalla —o fuera de ella, si el bloque es alto—. El margen tambien cuenta:
    // la cabecera de Kick es fija y sin el, "arriba del todo" queda debajo de ella.
    const scrollDetalles = [];
    w.Element.prototype.scrollIntoView = function (opts) {
        scrolls.push((this.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60));
        scrollDetalles.push({
            etiqueta: this.tagName,
            block: (opts && opts.block) || '(por defecto)',
            margenArriba: this.style.scrollMarginTop || ''
        });
        // `alScroll(w, el, n)` deja al test mover la pagina DESPUES de un scroll, que es
        // lo que hace Kick al asentarse (2026-12-12). jsdom no hace layout, asi que el
        // test lo finge cambiando el getBoundingClientRect del elemento.
        if (alScroll) alScroll(w, this, scrolls.length - 1);
    };

    // Los enlaces de pestaña se pulsan de verdad (link.click()); jsdom no navega, asi
    // que se anota el destino para poder comprobar A QUE pestaña te manda.
    const tabClicks = [];
    // Y los BOTONES pulsados, por su aria-label. Es lo unico con lo que se puede
    // comprobar la reclamacion automatica: el script pulsa el boton de Kick y en jsdom
    // eso no tiene ningun efecto visible, asi que sin anotarlo el caso pasa igual
    // reclamando que sin reclamar.
    const botonesPulsados = [];
    // Con su hora, en ms desde el arranque: hace falta para afirmar un ORDEN entre un
    // clic y otra cosa —que los retos se relean DESPUES de cobrar, 2026-11-17—.
    const botonesPulsadosEn = [];
    // Las veces que se pulsa el avatar de la cuenta, que no tiene etiqueta que anotar.
    let cuentaPulsada = 0;
    w.document.addEventListener('click', e => {
        const a = e.target && e.target.closest && e.target.closest('a[href]');
        if (a) tabClicks.push(a.getAttribute('href'));
        const b = e.target && e.target.closest && e.target.closest('button');
        if (b) {
            const etiqueta = b.getAttribute('aria-label') || (b.textContent || '').trim();
            botonesPulsados.push(etiqueta);
            botonesPulsadosEn.push({ etiqueta, ms: Date.now() - t0 });
            if (b.getAttribute('data-testid') === 'navbar-account') cuentaPulsada++;
        }
    }, true);

    // jsdom no trae portapapeles. Se captura lo copiado para poder comprobar el
    // TEXTO que se comparte, no solo que el boton exista.
    const copied = [];
    Object.defineProperty(w.navigator, 'clipboard', {
        value: { writeText: async (txt) => { copied.push(txt); } },
        configurable: true
    });

    // ARRANCAR EL SCRIPT UNA SOLA VEZ, y de forma determinista.
    //
    // TODO el script vive dentro de un `addEventListener("load", ...)`. jsdom lanza su
    // propio `load`, asi que el arnes tenia dos fuentes para el mismo evento y el script
    // arrancaba DOS VECES, con dos juegos completos de variables. No se notaba —el panel
    // no se duplica, porque se busca por id— hasta que un contador propio de cada arranque
    // (los pitidos de la racha) empezo a contar el doble.
    //
    // Quitar el sintetico y esperar al de jsdom tampoco vale: cuando el bucle de eventos
    // lleva encima los temporizadores de los casos anteriores, ese `load` puede llegar
    // despues de que el test ya haya mirado, y entonces el caso sale vacio sin que nada
    // este roto. Se vio corriendo los 13 seguidos: el primero pasaba y el resto no.
    //
    // Asi que se espera a que jsdom TERMINE de cargar —con nadie escuchando todavia—, y
    // solo entonces se evalua el script y se dispara un unico `load`. El orden lo decide
    // el arnes y no el bucle de eventos.
    await new Promise(res => {
        if (w.document.readyState === 'complete') return res();
        w.addEventListener('load', () => res(), { once: true });
    });

    // `intervaloManual` captura los setInterval de ESE retardo en vez de programarlos
    // (`canales.intervalos`, cada uno con disparar() y `vivo`, que pasa a false al
    // cancelarlo el script). Para el refresco del dialogo de canales, de 60 s.
    const intervalos = [];
    if (intervaloManual !== null) {
        const realSet = w.setInterval.bind(w), realClear = w.clearInterval.bind(w);
        w.setInterval = (fn, ms, ...rest) => {
            if (ms !== intervaloManual) return realSet(fn, ms, ...rest);
            const it = { id: 'manual-' + intervalos.length, vivo: true, disparar: () => fn(...rest) };
            intervalos.push(it);
            return it.id;
        };
        w.clearInterval = (id) => {
            const it = intervalos.find(x => x.id === id);
            if (it) it.vivo = false; else realClear(id);
        };
    }
    try { w.eval(SCRIPT); } catch (e) { logs.push('THROW en eval: ' + e.stack); }
    // La propia pagina de Kick pide /drops/progress con su Bearer; asi es como el
    // script se enterra de lo reclamado. Se reproduce ese fetch para ejercitar el
    // interceptor de verdad y no un atajo.
    // `progressMs` retrasa esa peticion. Por defecto va a 0 —o sea como estaba— porque
    // el token en el instante cero es el caso comodo; el que no estaba cubierto es el
    // otro: en el navegador, entrando directo a /drops/claimed, el script arranca en
    // document-start y pide la rejilla ANTES de que Kick haya hecho ninguna peticion
    // autenticada, asi que no hay token que interceptar todavia.
    if (progress) {
        const pedir = () => w.fetch('https://web.kick.com/api/v1/drops/progress',
            { headers: { Authorization: 'Bearer test' } });
        if (progressMs > 0) setTimeout(pedir, progressMs); else pedir();
    }
    // Igual con el reto diario: la pagina de Kick pide este endpoint para su modal del
    // cofre, y el script lo aprovecha por el interceptor en vez de pedirlo aparte. Se
    // reproduce esa peticion —no se inyecta el dato— para que el test pase por el mismo
    // camino que el navegador.
    if (challenges) {
        w.fetch('https://web.kick.com/api/v1/gamification/challenges',
            { headers: { Authorization: 'Bearer test' } });
    }
    // Y la racha, que la pagina pide sola desde el 2026-11 (al cargar, con
    // `?window_size=7`); antes solo al abrir el cofre y por `/users/<id>/streak`.
    // `racha`: { url, cuerpo, ms } — `ms` 0 es «antes de que exista el panel», que es lo
    // que pasa en el navegador al cargar; un `ms` mayor la hace llegar con el panel ya
    // montado. Se reproduce la peticion, no se inyecta el dato: lo que se prueba es el
    // interceptor.
    if (racha) {
        const pedirRacha = () => w.fetch(racha.url, { headers: { Authorization: 'Bearer test' } });
        if (racha.ms > 0) setTimeout(pedirRacha, racha.ms); else pedirRacha();
    }
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    // El unico `load` que ve el script (ver el comentario largo de arriba): el de jsdom
    // ya paso mientras nadie escuchaba.
    w.dispatchEvent(new w.Event('load'));

    // EL FILTRO DE KICK EN DROPS DEL CENTRO DE RECOMPENSAS (2026-12-17). El boton abre un
    // popover de Radix colgado de <body> con el id de su aria-controls, y dentro dos grupos
    // de casillas de Ark UI: el de estado (activas, proximas, caducadas, en ese orden) y el
    // de categorias. Pulsar una casilla cambia su data-state y rehace la lista en el cliente,
    // sin tocar la URL. La lista conserva los nodos de los grupos que siguen y solo añade o
    // quita los que cambian, como React con claves: borrarlo todo haria por el script el
    // trabajo de volver a marcar. `filtroLog` apunta lo que se pulso.
    const filtroLog = [];
    const marcadasHub = hub ? (hub.filtro || ['active']).slice() : [];
    if (hub) {
        const TEXTOS = ['Campañas activas', 'Muy pronto', 'Caducado'];
        const casilla = (texto, marcada) => `<label data-scope="checkbox" data-part="root" data-state="${marcada ? 'checked' : 'unchecked'}" dir="ltr"><div data-scope="checkbox" data-part="control" aria-hidden="true"></div><span data-scope="checkbox" data-part="label"><span><span>${texto}</span></span></span><input type="checkbox" value="on"${marcada ? ' checked' : ''}></label>`;
        const lista = () => w.document.querySelector('main section .flex.flex-col.gap-3');
        // Los nodos de cada grupo, por su indice en hub.grupos, para reutilizarlos.
        const nodos = new Map();
        const l0 = lista();
        if (l0) {
            const vivos = hub.grupos.map((g, i) => i).filter(i => marcadasHub.includes(hub.grupos[i].estado));
            Array.from(l0.children).forEach((n, k) => nodos.set(vivos[k], n));
        }
        const rehacer = () => {
            const l = lista();
            if (!l) return;
            let ancla = null;
            hub.grupos.forEach((g, i) => {
                const quiere = marcadasHub.includes(g.estado);
                let n = nodos.get(i);
                if (!quiere) { if (n && n.parentElement) n.remove(); return; }
                if (!n) {
                    const t = w.document.createElement('template');
                    t.innerHTML = g.html;
                    n = t.content.firstElementChild;
                    nodos.set(i, n);
                }
                if (n.parentElement !== l || n.previousElementSibling !== ancla) {
                    if (ancla) ancla.after(n); else l.prepend(n);
                }
                ancla = n;
            });
        };
        w.document.addEventListener('click', (e) => {
            const t = e.target;
            if (!t || !t.closest) return;
            const boton = t.closest('button[aria-controls="radix-filtro-hub"]');
            if (boton) {
                const abierto = w.document.getElementById('radix-filtro-hub');
                if (abierto || boton.getAttribute('aria-expanded') === 'true') {
                    if (abierto) abierto.remove();
                    boton.setAttribute('aria-expanded', 'false'); boton.setAttribute('data-state', 'closed');
                    filtroLog.push('cerrar');
                    return;
                }
                boton.setAttribute('aria-expanded', 'true'); boton.setAttribute('data-state', 'open');
                filtroLog.push('abrir');
                // El portal llega un fotograma despues, como el de Radix.
                setTimeout(() => {
                    if (boton.getAttribute('aria-expanded') !== 'true') return;
                    const pop = w.document.createElement('div');
                    pop.id = 'radix-filtro-hub';
                    pop.setAttribute('role', 'dialog'); pop.setAttribute('data-state', 'open');
                    pop.innerHTML = '<div role="region" data-orientation="vertical"><fieldset>' +
                        ESTADOS_HUB.map((st, i) => casilla(TEXTOS[i], marcadasHub.includes(st))).join('') +
                        '</fieldset></div><div role="region" data-orientation="vertical"><fieldset>' +
                        casilla('Rust', false) + casilla('Counter-Strike 2', false) + '</fieldset></div>';
                    w.document.body.appendChild(pop);
                }, 16);
                return;
            }
            // La activacion de la etiqueta manda otro clic al <input>: ese no cuenta.
            if (t.tagName === 'INPUT') return;
            const label = t.closest('#radix-filtro-hub label[data-scope="checkbox"]');
            if (!label) return;
            const fs = label.closest('fieldset');
            const i = Array.from(fs.querySelectorAll('label')).indexOf(label);
            if (fs !== w.document.querySelector('#radix-filtro-hub fieldset')) { filtroLog.push('categoria:' + i); return; }
            const st = ESTADOS_HUB[i];
            const marcar = label.getAttribute('data-state') !== 'checked';
            label.setAttribute('data-state', marcar ? 'checked' : 'unchecked');
            if (marcar) marcadasHub.push(st); else marcadasHub.splice(marcadasHub.indexOf(st), 1);
            filtroLog.push((marcar ? 'marcar:' : 'desmarcar:') + st);
            // Kick rehace la lista un instante despues.
            setTimeout(rehacer, 30);
        }, true);
    }

    // `dialogo` cuelga del <body> el HTML de un dialogo de Kick a los `dialogoMs`, como
    // lo monta Radix (portal fuera del <main>). Es el de «Más detalles» con su pestaña de
    // canales participantes.
    //
    // `dialogoFueraMs` lo quita a esa hora, que es lo que hace Radix al cerrarlo: el
    // portal sale del <body>. Lo usa el test de la capa del panel, que tiene que ver el
    // antes, el durante y el despues.
    // `quitar` desmonta lo que case con `sel` a los `ms`: es lo que hace Kick con su barra
    // al abrir la busqueda en movil, que la cambia por otra.
    if (quitar) setTimeout(() => w.document.querySelectorAll(quitar.sel).forEach(n => n.remove()), quitar.ms);
    const clicsDialogo = [];
    if (dialogo) {
        let montados = [];
        setTimeout(() => {
            // `dialogoEn` lo monta DENTRO de un contenedor que ya existia, y no colgado de
            // <body>: es lo que se sospecha del portal de pantalla completa de Kick en movil
            // (2026-10-15), donde a <body> no se le añade nada.
            const host = (dialogoEn && w.document.querySelector(dialogoEn)) || w.document.body;
            const antes = new Set(host.children);
            host.insertAdjacentHTML('beforeend', dialogo);
            montados = Array.from(host.children).filter(n => !antes.has(n));
            // `dialogoRadix` hace lo que Radix al pulsar un boton del dialogo: lo cierra
            // y saca el portal. Y apunta el clic, que es lo que el test quiere saber —el
            // arnes no ejecuta `onclick` del HTML (runScripts: 'outside-only')—.
            if (dialogoRadix) {
                montados.forEach(n => n.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
                    clicsDialogo.push(b.getAttribute('aria-label') || b.textContent.trim());
                    montados.forEach(m => m.remove());
                })));
            }
        }, dialogoMs);
        if (dialogoFueraMs != null) setTimeout(() => montados.forEach(n => n.remove()), dialogoFueraMs);
    }

    if (lateHtml) {
        setTimeout(() => {
            const host = w.document.querySelector('.flex.flex-col.gap-5');
            if (host) host.innerHTML = lateHtml;
        }, lateMs);
    }

    // Fotos del panel a mitad de vuelo. Sin esto solo se puede comprobar el estado
    // final, y hay cosas —un cartel de "estoy trabajando"— cuyo fallo es justamente
    // no haber existido nunca: al final no se ven ni cuando funcionan.
    const snaps = {};
    const banner = () => {
        const el = w.document.getElementById('kick-drops-api-loading');
        if (!el) return { existe: false };
        const label = el.querySelector('.kick-api-loading-text');
        return {
            existe: true,
            visible: el.style.display !== 'none',
            texto: label ? label.textContent : null
        };
    };
    // La foto lleva el cartel Y el estado de la rejilla de reclamados. Lo segundo es
    // lo unico con lo que se puede ver un fallo que solo existe A MITAD de camino: la
    // rejilla colandose en OTRA pestaña vive hasta que se vuelve a reclamados, y para
    // entonces el informe final ya la ve donde tiene que estar.
    const foto = () => Object.assign(banner(), {
        // El `z-index` del panel, para ver que se mete debajo de un modal de Kick
        // abierto y que vuelve a su sitio al cerrarse.
        panelZ: (w.document.getElementById('kick-drops-panel') || { style: {} }).style.zIndex || null,
        rejillas: w.document.querySelectorAll('#kick-claimed-inventory').length,
        // Los filtros por juego de Kick (All / Rust / PUBG…). Se cuentan los que se ven,
        // porque el arreglo es esconderlos SOLO en reclamados: en cerradas siguen
        // sirviendo y tienen que quedarse.
        filtros: Array.from(w.document.querySelectorAll('main [role="group"]'))
            .filter(g => g.querySelector('[role="radio"]'))
            .filter(g => {
                for (let e = g; e && e !== w.document.body; e = e.parentElement) {
                    if (e.style && e.style.display === 'none') return false;
                }
                return true;
            }).length,
        // El `display` inline de cada grupo de Kick, en orden. Es la huella de lo que
        // escondimos nosotros, y lo que dice si una pestaña se quedo en blanco.
        // Con las DOS generaciones de clases, como el script (ver CLS_SURFACE): con solo
        // la vieja, sobre un fixture de septiembre esto daba [] y cualquier comprobacion
        // de «ningun grupo escondido» pasaba sin haber mirado nada.
        grupos: Array.from(w.document.querySelectorAll('.bg-surface-base.rounded-2xl, .bg-surface-bg-default.rounded-2xl'))
            .map(n => n.style.display || ''),
        ruta: w.location.pathname,
        // Si el panel se ve (fuera de /drops se esconde), si se ve el aviso de API
        // caida, y cuantos pitidos van: con eso se ve que fuera de /drops se calla.
        panelVisible: (() => {
            const p = w.document.getElementById('kick-drops-panel');
            return p ? p.style.display !== 'none' : null;
        })(),
        // El aviso de «sin inventario»: encendido es que /drops/progress no llego. Sirve de
        // control en los casos que dependen de lo cobrado (test-centro-de-recompensas, G).
        avisoInventario: (() => {
            const a = w.document.getElementById('kick-drops-inventory-warning');
            return a ? a.style.display !== 'none' : null;
        })(),
        avisoApi: (() => {
            const a = w.document.getElementById('kick-drops-api-warning');
            return a ? (a.style.display !== 'none' ? a.textContent : '') : null;
        })(),
        pitidos: beeps.length,
        // Donde esta el panel: `left`/`top` solo los pone el arrastre (ver `arrastrar`).
        posPanel: (() => {
            const p = w.document.getElementById('kick-drops-panel');
            return p ? { left: p.style.left, top: p.style.top, right: p.style.right } : null;
        })()
    });
    for (const [nombre, ms] of Object.entries(snapAt)) {
        setTimeout(() => { snaps[nombre] = foto(); }, ms);
    }

    // Cambia de pestaña SIN recargar, que es lo que hace Kick: pushState + el DOM nuevo
    // en su sitio. Es la unica forma de probar lo que solo se rompe navegando; entrando
    // por la URL directa el arranque hace lo correcto y tapa el fallo.
    //
    // Acepta un paso o una lista de pasos, para poder hacer el viaje de ida y vuelta:
    // hay fallos que solo aparecen al VOLVER, y con un solo salto no se ven.
    //
    // `reactSwap` es la diferencia importante. Con `innerHTML` se borra el contenedor
    // entero, y eso se lleva por delante tambien lo que inyecta el script, asi que el
    // arnes limpiaba solito el desorden que venia a buscar. React no hace eso: solo
    // reemplaza LOS HIJOS QUE MONTO EL, y los ajenos se quedan donde estaban. De ahi el
    // fallo del 2026-08-22 —la rejilla de reclamados colgando bajo el contenido de
    // cerradas—, que con el modo viejo pasaba en verde.
    if (navigateTo) {
        const pasos = Array.isArray(navigateTo) ? navigateTo : [navigateTo];
        pasos.forEach((paso, i) => {
            setTimeout(() => {
                const host = w.document.querySelector('.flex.flex-col.gap-5');
                // Sin `html` no se toca el contenido: es el salto del Centro de recompensas,
                // donde la redireccion de /drops/* solo cambia la URL (ver `replace`).
                if (host && paso.html !== undefined) {
                    if (paso.reactSwap) {
                        // El modelo: React REUTILIZA los nodos que coinciden en tipo y
                        // posicion, asi que los envoltorios de Kick sobreviven al cambio
                        // de pestaña y lo que hayamos inyectado dentro de uno se queda
                        // con el. Se reproduce sacando lo nuestro, cambiando el contenido
                        // de Kick y volviendo a colgarlo.
                        //
                        // Es un MODELO y no una grabacion: borrar el envoltorio —el
                        // primer intento— hacia el trabajo de limpieza que se venia a
                        // comprobar, y el test pasaba igual con el fallo dentro. Lo que
                        // NO reproduce es el `display:none` que se queda en un nodo de
                        // Kick reutilizado; aqui esos nodos son nuevos.
                        const mios = Array.from(host.querySelectorAll('[id^="kick-"]'));
                        host.innerHTML = paso.html || '';
                        mios.forEach(n => host.appendChild(n));
                    } else {
                        host.innerHTML = paso.html || '';
                    }
                }
                // La barra de pestañas se mueve con el contenido, que es lo que hace
                // Kick: el subrayado no espera a la URL. Sin esto no se puede ejercitar
                // la comprobacion que mira la barra ademas de la ruta.
                //
                // Y con `barraTarda` se mueve DESPUES de la URL, que es la rendija de
                // verdad: Kick cambia la ruta y el `data-state` la sigue un instante mas
                // tarde. Hace falta poder ponerlo en ese orden porque es el unico en el
                // que la barra y la URL se contradicen, y de eso colgaba que la rejilla de
                // reclamados no volviera a pintarse nunca. Sin esta opcion el arnés las
                // movia siempre juntas, o sea que nunca ejercitaba el desacuerdo: un test
                // sobre esto habria salido verde con el fallo dentro.
                const moverBarra = () => {
                    const destino = paso.url.replace(/^https?:\/\/[^/]+/, '');
                    for (const a of w.document.querySelectorAll('main a[data-part="nav-link"]')) {
                        if (a.getAttribute('href') === destino) a.setAttribute('aria-current', 'page');
                        else a.removeAttribute('aria-current');
                    }
                    for (const a of w.document.querySelectorAll('main a[href^="/drops/"]')) {
                        if (a.getAttribute('href') === paso.url.replace(/^https?:\/\/[^/]+/, '')) {
                            a.setAttribute('data-state', 'active');
                        } else {
                            a.removeAttribute('data-state');
                        }
                    }
                };
                // `replace` es el NEXT_REDIRECT de Kick (2026-12-17): /drops/* llega a la
                // pagina y el cliente la cambia por /rewards-hub/drops con replaceState.
                const cambiar = () => paso.replace ? w.history.replaceState({}, '', paso.url) : w.history.pushState({}, '', paso.url);
                if (paso.barraTarda) {
                    cambiar();
                    setTimeout(moverBarra, paso.barraTarda);
                } else {
                    moverBarra();
                    cambiar();
                }
            }, paso.at || (6000 + i * 6000));
        });
    }

    // `dispararIntervalos` dispara, a cada uno de esos ms, todos los intervalos que haya
    // capturado `intervaloManual` y sigan vivos. Es para la recarga de los 15 minutos:
    // se apunta en `disparos` la ruta y cuantas navegaciones pidio jsdom en ese disparo
    // («Not implemented: navigation to another Document», que es lo que deja
    // `location.reload()` aqui). Asi se ve que fuera de /drops ya no recarga.
    const disparos = [];
    if (dispararIntervalos) {
        for (const ms of dispararIntervalos) {
            setTimeout(() => {
                const antes = logs.length;
                intervalos.filter(it => it.vivo).forEach(it => it.disparar());
                disparos.push({ at: ms, ruta: w.location.pathname,
                    recargas: logs.slice(antes).filter(l => /navigation to another Document/.test(l)).length });
            }, ms);
        }
    }

    // Borra una keyword como el usuario: clic en su chip y «Sí» en la confirmacion. Es la
    // puerta a la purga de avisos al borrar, que antes se llevaba los que otra keyword
    // seguia cubriendo. Como en `addKeyword`, el `location.reload()` de despues solo deja
    // un «Not implemented» en los logs.
    if (quitarKeyword) {
        setTimeout(() => {
            const chip = Array.from(w.document.querySelectorAll('#kick-drops-panel span'))
                .find(s => (s.textContent || '').trim() === quitarKeyword.kw && s.onclick);
            if (!chip) { logs.push('arnes: no hay chip «' + quitarKeyword.kw + '»'); return; }
            chip.onclick(new w.Event('click'));
            setTimeout(() => {
                const si = Array.from(w.document.querySelectorAll('button'))
                    .find(b => /^(sí|si|yes)$/i.test((b.textContent || '').trim()));
                // La pregunta tal cual sale: el boton esta en la fila de acciones, y el
                // mensaje es el primer hijo de la caja del modal.
                const caja = si && si.parentElement && si.parentElement.parentElement;
                if (caja && caja.firstElementChild) logs.push('arnes: pregunta «' + caja.firstElementChild.textContent + '»');
                if (si && si.onclick) si.onclick(new w.Event('click'));
                else logs.push('arnes: no hay boton «Sí» en la confirmacion');
            }, 200);
        }, quitarKeyword.at || 8000);
    }

    // Arrastra el panel por su cabecera como el raton: mousedown en ella, mousemove y
    // mouseup en el documento. jsdom no hace layout —getBoundingClientRect da ceros—, asi
    // que el panel acaba con `left`/`top` iguales a `hasta` menos `desde`.
    if (arrastrar) {
        setTimeout(() => {
            const panel = w.document.getElementById('kick-drops-panel');
            const cabecera = panel && panel.firstElementChild;
            if (!cabecera) { logs.push('arnes: no hay cabecera que arrastrar'); return; }
            const raton = (tipo, [x, y]) => new w.MouseEvent(tipo, { clientX: x, clientY: y, bubbles: true, cancelable: true });
            cabecera.dispatchEvent(raton('mousedown', arrastrar.desde));
            w.document.dispatchEvent(raton('mousemove', arrastrar.hasta));
            w.document.dispatchEvent(raton('mouseup', arrastrar.hasta));
        }, arrastrar.at || 6000);
    }

    // Pulsa VARIAS tarjetas por su titulo, una detras de otra. Hace falta para poder
    // comparar a donde lleva cada una: con una sola no se distingue "enfoco lo suyo"
    // de "enfoca siempre lo mismo".
    if (clickPaneCards) {
        setTimeout(() => {
            for (const titulo of (clickPaneCards.titles || [])) {
                const card = w.document.querySelector(
                    `#kick-drops-${clickPaneCards.pane}-pane [data-notif-title="${titulo}"]`);
                if (card && card.onclick) card.onclick(new w.Event('click'));
            }
        }, clickPaneCards.at || 4000);
    }

    // Añade una keyword como lo haria el usuario: el «+» del panel, escribir en el modal
    // y aceptar. Es la unica puerta a removeNotificationsNotInKeywords, que se llama en
    // cada alta —tambien de una keyword que no tiene nada que ver— y decide que avisos
    // sobreviven. Sin poder pulsarla, ese camino solo se puede revisar leyendolo.
    //
    // El `location.reload()` que viene despues deja un "Not implemented: navigation" en
    // los logs de jsdom; es ruido esperado y no afecta a lo que se comprueba, que ya
    // esta guardado para entonces.
    if (addKeyword) {
        setTimeout(() => {
            // El «+» es un <span>, no un <button>: la fila de keywords se pinta con chips.
            // (Hubo un getAddKeyword() que construia un <button> «+» sin que lo llamara
            // nadie; se borro el 2026-12-13, pero se buscan los dos por si vuelve.)
            const mas = Array.from(w.document.querySelectorAll('#kick-drops-panel span, #kick-drops-panel button'))
                .find(b => (b.textContent || '').trim() === '+');
            if (!mas) return;
            mas.onclick ? mas.onclick(new w.Event('click')) : mas.click();
            setTimeout(() => {
                const input = w.document.querySelector('input[type="text"]');
                if (!input) return;
                input.value = addKeyword.value || '';
                const ok = Array.from(w.document.querySelectorAll('button'))
                    .find(b => /aceptar|accept/i.test((b.textContent || '').trim()));
                if (ok && ok.onclick) ok.onclick(new w.Event('click'));
            }, 200);
        }, addKeyword.at || 8000);
    }

    // Pulsa una tarjeta del panel como lo haria el usuario, ya con todo pintado.
    // ---------------------------------------------
    // APUNTAR A UN CONTROL Y MIRAR SU AVISO
    // ---------------------------------------------
    // La caja del script tiene un cuarto de segundo de retardo a proposito, asi que
    // no se lee en el mismo tick que el mouseover. Y se cierra ENTRANDO EN OTRO
    // elemento sin aviso, que es como lo hace el motor (no usa mouseout), asi el test
    // recorre el mismo camino que un raton de verdad.
    //
    // Lo que se mira de cada caso es lo observable: si la caja se ve, con que texto y
    // con que peso, y que el `title` del control se guarde mientras esta arriba y
    // vuelva al salir — porque ese atributo es el respaldo y el nombre accesible.
    const tip = { casos: [] };
    if (hover) {
        const sels = hover.sels || [hover.sel];
        sels.forEach((sel, i) => {
            setTimeout(() => {
                const el = w.document.querySelector(sel);
                if (!el) { tip.casos.push({ sel, error: 'no existe' }); return; }
                el.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
                setTimeout(() => {
                    const box = w.document.getElementById('kick-drops-tip');
                    const caso = {
                        sel,
                        visible: !!box && box.style.opacity === '1',
                        texto: box ? box.textContent.replace(/\s+/g, ' ').trim() : null,
                        peso: box ? box.style.fontWeight : null,
                        anclada: box ? { left: box.style.left, top: box.style.top } : null,
                        tituloMientras: el.getAttribute('title'),
                        guardado: el.getAttribute('data-kick-tip')
                    };
                    // Salir del control: el <body> no lleva aviso, asi que cierra.
                    w.document.body.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
                    setTimeout(() => {
                        caso.visibleDespues = !!box && box.style.opacity === '1';
                        caso.tituloDespues = el.getAttribute('title');
                        caso.guardadoDespues = el.getAttribute('data-kick-tip');
                        tip.casos.push(caso);
                    }, 60);
                }, 400);
            }, (hover.at || 12000) + i * 800);
        });
    }

    // LO QUE HACE KICK CUANDO SE PULSA. Dos gestos, y los dos por DELEGACION en
    // `document` y no enganchados al nodo: en movil el menu no existe al montar la
    // pagina, asi que su fila no se puede enganchar todavia.
    //
    //   · el AVATAR de la barra monta el menu de la cuenta. Con retardo a proposito
    //     (120 ms): React no lo pinta en el mismo turno del clic, y preguntar por la
    //     fila justo despues de pulsar devuelve null siempre. Sin ese retardo el test
    //     pasaria con un script que no sondeara.
    //   · el COFRE —el boton del navbar o la fila del menu— abre el modal, con el boton
    //     primario de reclamar dentro. Se reproduce porque la secuencia de reclamo son
    //     DOS clics y sin el segundo no hay forma de ver si se llego a reclamar. Tarda
    //     150 ms por lo mismo.
    //
    // En movil el modal NO es el dialogo Radix de escritorio, es un drawer de vaul, y se
    // monta como tal (`data-vaul-drawer-direction`). Lleva dentro el icono del cofre, que
    // es como lo reconoce el script sin depender del idioma. Y el menu se queda ABIERTO
    // debajo, como lo deja Kick.
    if (cofre) {
        const esMovil = cofre === 'movil' || cofre === 'movil-cerrado' || /^movil-real/.test(cofre);
        // En 'movil-real' el avatar se ve y el boton de escritorio no. jsdom no hace layout
        // y `getClientRects` devuelve vacio para todo, asi que se le dice: es la afirmacion
        // sobre el navegador que este modo prueba, y nada mas.
        if (/^movil-real/.test(cofre)) {
            const av = w.document.querySelector('button[data-testid="navbar-account"]');
            if (av) av.getClientRects = () => [{ width: 32, height: 32 }];
        }
        const ICONO_COFRE = 'M6 7.33301H8.63965V9.33301L11 10.666L13.333 9.33301V7.33301H16V14.666H6V7.33301Z' +
            'M15.1201 2.41602L16 3.33301V5.33301H6V3.33301L5.12012 2.41602L4.08008 1.33301H14L15.1201 2.41602Z';
        w.document.addEventListener('click', (e) => {
            const b = e.target && e.target.closest && e.target.closest('button');
            if (!b) return;

            if (b.getAttribute('data-testid') === 'navbar-account') {
                if (w.document.querySelector('.z-modal')) return;
                setTimeout(() => {
                    const cont = w.document.createElement('div');
                    cont.innerHTML = readFixture('fixture-menu-movil.html');
                    while (cont.firstChild) w.document.body.appendChild(cont.firstChild);
                }, 120);
                return;
            }

            // El cofre, este donde este. Lo nuestro no cuenta: la baldosa lleva el mismo
            // cofre como imagen y su boton propio ya tiene su camino.
            if (b.closest('#kick-drops-panel, #kick-claimed-inventory')) return;
            const svg = b.querySelector('svg path[d^="M6 7.33301"]');
            const video = b.querySelector('video[src*="static.kick.com/rewards"]');
            if (!svg && !video) return;
            if (w.document.querySelector('div[role="dialog"]')) return;
            setTimeout(() => {
                const dlg = w.document.createElement('div');
                dlg.setAttribute('role', 'dialog');
                dlg.setAttribute('data-state', 'open');
                // El boton de escritorio abre el dialogo de escritorio aunque se este en
                // movil: es lo que se vio en 'movil-real'. Solo la fila del menu abre el drawer.
                if (esMovil && b.getAttribute('aria-haspopup') !== 'dialog') dlg.setAttribute('data-vaul-drawer-direction', 'bottom');
                // `cofreModal` cambia el contenido por otro, con la cabecera y la X de
                // siempre: es como entra el carrusel de varios cofres (2026-10-23).
                // Si `cofreModal` trae su propia X —la del sistema de diseño, con el icono
                // `Cross`, la del modal del 2026-11-17— no se le añade la de antes: con las
                // dos, un script que no conociera la nueva cerraria por la vieja y el test
                // no lo veria.
                const xPropia = !!cofreModal && cofreModal.includes('data-ds-icon="Cross"');
                dlg.innerHTML =
                    '<svg viewBox="0 0 16 16"><path d="' + ICONO_COFRE + '"></path></svg>' +
                    (cofreModal || '<button class="bg-primary-base" aria-label="Claim daily reward">Claim</button>') +
                    (xPropia ? '' : '<button aria-label="Close reward dialog"><span class="sr-only">Close</span></button>');
                // El dialogo se CIERRA de verdad, por sus dos vias (la X y Escape). Hace
                // falta para que «el modal se queda abierto» sea una afirmacion: con un
                // dialogo que no se puede cerrar, el reclamo a mano y el automatico se
                // verian igual.
                const x = xPropia
                    ? dlg.querySelector('svg[data-ds-icon="Cross"]').closest('button')
                    : dlg.querySelector('button[aria-label^="Close"]');
                x.addEventListener('click', () => dlg.remove());
                w.document.addEventListener('keydown', ev => { if (ev.key === 'Escape') dlg.remove(); });
                // El carrusel de Kick, en lo que el script toca: las flechas
                // (`aria-keyshortcuts`) mueven `data-active` a la diapositiva vecina y
                // dejan a la vista SU pie, escondiendo los demas. jsdom no desplaza, asi
                // que desplazar el contenedor no mueve nada: solo las flechas.
                const slides = () => Array.from(dlg.querySelectorAll('[data-carousel-slide]'));
                // Los pies, por su «Reclamar» en cualquiera de las dos marcas del boton
                // primario de Kick (la clase y, desde el 2026-11-17, `data-variant`). El
                // pie es el ancestro del boton que cuelga del contenedor comun a todos: en
                // el modal del 2026-10-23 es el abuelo y en el del 2026-11-17 el bisabuelo
                // (alli el `hidden` va un nivel mas arriba, por la fila de rarezas).
                const pies = () => {
                    const bs = Array.from(dlg.querySelectorAll('button.bg-primary-base, button[data-variant="primary"]'));
                    return bs.map(b => {
                        let p = b;
                        while (p.parentElement && !bs.every(x => p.parentElement.contains(x))) p = p.parentElement;
                        return p;
                    });
                };
                const activar = (i) => {
                    slides().forEach((sl, j) => { if (j === i) sl.setAttribute('data-active', 'true'); else sl.removeAttribute('data-active'); });
                    pies().forEach((pie, j) => { if (pie) { if (j === i) pie.removeAttribute('hidden'); else pie.setAttribute('hidden', ''); } });
                    diapositivasTraidas.push(i);
                };
                // Lo que hace Kick al cobrar un cofre: su pie se va del modal (visto el
                // 2026-11-17: tras cobrar el evento quedaba un solo «Reclamar», el del
                // diario). Un «Reclamar» deshabilitado no hace nada. Sin esto el boton
                // pulsado seguiria ahi, habilitado, y no habria forma de ver al script
                // esperar a que Kick lo de por cobrado antes de ir a por el siguiente.
                dlg.addEventListener('click', (ev) => {
                    const b = ev.target && ev.target.closest && ev.target.closest('button');
                    if (!b || b.disabled || !b.matches('.bg-primary-base, [data-variant="primary"]')) return;
                    const pie = pies()[Array.from(dlg.querySelectorAll('button.bg-primary-base, button[data-variant="primary"]')).indexOf(b)];
                    setTimeout(() => {
                        (pie || b).remove();
                        // Y deja delante el pie que quede: ese dia, cobrado el evento, el
                        // carrusel paso a abrir por el diario con su «Reclamar» a la vista.
                        const quedan = pies();
                        if (quedan.length && quedan.every(p => p.hasAttribute('hidden'))) quedan[0].removeAttribute('hidden');
                    }, 300);
                });
                dlg.querySelectorAll('button[aria-keyshortcuts]').forEach(fl => fl.addEventListener('click', () => {
                    const ahora = slides().findIndex(sl => sl.getAttribute('data-active') === 'true');
                    const sig = ahora + (fl.getAttribute('aria-keyshortcuts') === 'ArrowRight' ? 1 : -1);
                    if (sig >= 0 && sig < slides().length) activar(sig);
                }));
                w.document.body.appendChild(dlg);
            }, 150);
        }, true);
    }

    // Las diapositivas del carrusel que el script trae a la vista, por su posicion. jsdom
    // no desplaza nada, asi que se anota la llamada: es lo unico que dice si el script
    // fue a la diapositiva del cofre que cobra.
    // (Las anota el carrusel simulado del dialogo, mas arriba, cada vez que cambia.)
    const diapositivasTraidas = [];

    // Pulsa la banda de un cofre de evento en la pestaña 🔔, como haria el usuario.
    if (clickBanda) {
        setTimeout(() => {
            const b = w.document.querySelector('[data-event-meter]');
            if (b) b.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        }, clickBanda.at || 10000);
    }

    // Pulsa el MEDIDOR DE RACHA de la pestaña 🔔 —la fila entera, no su 👁️—. Con el
    // numero de dias ya sabido tiene que abrir el modal del cofre igual que la baldosa;
    // sin el, lo abre para leer la racha y lo cierra (ver `_pedirRacha`).
    if (clickMedidor) {
        setTimeout(() => {
            const m = w.document.querySelector('[data-streak-meter]');
            if (m) m.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
        }, clickMedidor.at || 10000);
    }

    // Marca (o desmarca) una casilla del panel a mitad de sesion, como haria el usuario.
    // `el.click()` y no un `change` sintetico: en jsdom el click de un checkbox cambia
    // `checked` y dispara `change` el solo, que es exactamente el camino del navegador.
    if (casilla) {
        setTimeout(() => {
            const el = w.document.getElementById(casilla.id || 'cb-hide-expired');
            if (el) el.click();
        }, casilla.at || 10000);
    }

    // Un clic sobre un <li> de recompensa de Kick abre el modal de progreso del script.
    // Se dispara un MouseEvent de verdad y no `el.onclick`, porque el manejador se engancha
    // con addEventListener y ademas mira `e.target.closest('a, button, input')`: un evento
    // sintetico sin target real se saldria por ahi.
    //
    // El modal no tiene id —lo monta createKickModal a pelo—, asi que se reconoce por lo
    // que si es estable: hijo directo de <body>, sin id (la caja del tooltip si lo tiene) y
    // con el z-index que le pone el script.
    const modal = { abierto: false };
    if (clickDrop) {
        setTimeout(() => {
            const el = w.document.querySelector(clickDrop.sel);
            if (!el) { modal.error = 'no existe: ' + clickDrop.sel; return; }
            el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
            setTimeout(() => {
                // `z` porque no todos los modales van a la misma altura: el del drop va a
                // 999999 y los de createModalContainer —la ficha del ℹ️— a 99999.
                const ov = Array.from(w.document.body.children).find(nodo =>
                    nodo.tagName === 'DIV' && !nodo.id && nodo.style && nodo.style.zIndex === (clickDrop.z || '999999'));
                modal.abierto = !!ov;
                if (ov) {
                    modal.texto = (ov.textContent || '').replace(/\s+/g, ' ').trim();
                    modal.imagenes = ov.querySelectorAll('img').length;
                }
            }, 250);
        }, clickDrop.at || 13000);
    }

    if (clickPaneCard) {
        setTimeout(() => {
            const card = w.document.querySelector(
                `#kick-drops-${clickPaneCard.pane}-pane [data-notif-title]`);
            if (card && card.onclick) card.onclick(new w.Event('click'));
        }, clickPaneCard.at || 4000);
    }

    return new Promise(resolve => {
        setTimeout(() => {
            const d = w.document;
            const matches = Array.from(d.querySelectorAll('[id^="drop-match-"]')).map(n => ({
                id: n.id,
                hidden: (() => { for (let e = n; e && e !== d.body; e = e.parentElement) if (e.style && e.style.display === 'none') return true; return false; })(),
                isGroup: n.classList.contains('rounded-2xl'),
                // Las DOS generaciones de la clase: Kick la renombro en septiembre de
                // 2026 y el script acepta ambas, asi que el informe tambien tiene que
                // hacerlo o dice «no es tarjeta» de una tarjeta del DOM nuevo.
                isCard: n.classList.contains('border-outline-decorative') ||
                    n.classList.contains('border-surface-fg-decorative'),
                styled: /border: 4px solid/.test(n.getAttribute('style') || '') ||
                    /border: 4px solid/.test((n.querySelector('[style*="border: 4px solid"]') ? 'x' : '')),
                borderColor: ((n.getAttribute('style') || '').match(/border: 4px solid (#\w+)/) || [])[1] || null,
                title: (n.querySelector('h2.font-bold') || {}).textContent
            }));
            const paneCards = pane => Array.from(d.querySelectorAll(`#kick-drops-${pane}-pane [data-notif-title]`))
                .map(c => {
                    const shareBtn = c.querySelector('.drop-share-btn');
                    const img = c.querySelector('img');
                    return {
                        title: c.getAttribute('data-notif-title'),
                        text: c.textContent.replace(/\s+/g, ' ').trim().slice(0, 160),
                        // La imagen de la tarjeta tal cual la escribio el script. Hace falta
                        // para la caida a la imagen de la recompensa cuando la categoria no
                        // trae la suya (test-panel-vacio): sin esto ese caso no se media.
                        imagen: img ? (img.getAttribute('src') || '') : null,
                        // La ventana de fechas. Se lee aparte del texto porque hay DOS
                        // formatos y no significan lo mismo: el del DOM lleva la hora
                        // («21 ago 2026, 4:00 - …») y el que compone la API no («21 ago
                        // 2026 - …»), asi que esto tambien dice de que fuente salio la
                        // tarjeta. Es el tercer hijo de la cabecera, detras del titulo y
                        // del estudio; sin fecha no existe, y entonces vale ''.
                        fecha: (() => {
                            // Se busca la HOJA que parece una fecha, no una posicion: la
                            // cabecera de la tarjeta mete la imagen y los iconos como
                            // hermanos del bloque de texto, asi que contar hijos rompe en
                            // cuanto falta la imagen o sobra un 🔔.
                            const f = Array.from(c.querySelectorAll('div'))
                                .filter(d => d.children.length === 0)
                                .find(d => /\d{1,2}\s+\S+\s+\d{4}|\d{4}-\d{2}-\d{2}/.test(d.textContent || ''));
                            return f ? f.textContent.replace(/\s+/g, ' ').trim() : '';
                        })(),
                        // Las etiquetas de keyword no llevan marca propia en el DOM, asi
                        // que se localizan por su forma. El badge de recompensas se pinta
                        // con el MISMO redondeo y tamaño, y se distingue porque siempre
                        // lleva `title` (el tiempo que pide, o "Reclamados"); la etiqueta
                        // de keyword nunca lo lleva.
                        chips: Array.from(c.querySelectorAll('span[style*="border-radius: 8px"]:not([title])'))
                            .map(s => s.textContent),
                        // Y los badges de recompensa son los del MISMO redondeo que SI
                        // llevan `title`. Se leen aparte de las etiquetas porque dicen
                        // otra cosa: la etiqueta explica por que la tarjeta esta ahi, el
                        // badge dice que reparte la campaña y cuanto pide cada tramo.
                        badges: Array.from(c.querySelectorAll('span[style*="border-radius: 8px"][title]'))
                            .map(s => s.textContent.replace(/\s+/g, ' ').trim()),
                        // La linea de urgencia, para poder comprobar que NO sale donde no
                        // debe: en una campaña que todavia no ha abierto, «cierra en …»
                        // seria una prisa inventada.
                        urgencia: (() => {
                            const u = c.querySelector('.drop-urgency');
                            return u ? u.textContent.replace(/\s+/g, ' ').trim() : null;
                        })(),
                        share: !!shareBtn,
                        shareText: shareBtn ? shareBtn.title : null,
                        // Pulsa el 🔗 de ESTA tarjeta y devuelve lo que quedo en el
                        // portapapeles. Se llama desde el test, ya con el panel pintado.
                        clickShare: () => {
                            if (!shareBtn) return null;
                            shareBtn.onclick(new w.Event('click'));
                            return copied[copied.length - 1] || null;
                        }
                    };
                });
            const tabLabel = id => {
                const el = d.getElementById('kick-drops-tab-' + id);
                return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
            };
            // Todo lo que el script tocó FUERA del <main> de drops: ids drop-match-*,
            // marcas de pagina, bordes de colores y bloques escondidos. Lo nuestro
            // (el panel flotante) no cuenta: vive colgado del body a proposito.
            const fueraDelMain = (() => {
                const main = d.querySelector('main');
                const tocados = Array.from(d.querySelectorAll(
                    '[id^="drop-match-"], .kick-drop-page-mark, [style*="border: 4px solid"], [data-kick-hidden]'));
                return tocados
                    .filter(n => !main || !main.contains(n))
                    .filter(n => !n.closest('#kick-drops-panel'))
                    .map(n => ({
                        id: n.id || null,
                        texto: (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)
                    }));
            })();

            // EL AVISO DEL RETO DEL DIA. Desde el 2026-08-27 ya no es una tira propia
            // encima del panel con su ✕: es una fila mas de la pestaña 🔔, con la misma
            // cuenta, el mismo pitido en bucle y el mismo 👁️ que las de campaña nueva.
            //
            // Se busca por `data-notif-kind="daily"` y no por su texto: el texto va
            // traducido a 16 idiomas y ademas cambia con los minutos vistos, asi que
            // apuntarlo seria apuntar a la prosa en vez de a la fila.
            // EL AVISO DEL RETO DEL DIA. Desde el 2026-09-22 ya NO es una fila del
            // almacen: la fila se fue y lo que se pinta es el medidor de racha, que dice
            // lo mismo y ademas los dias encadenados y cuando se reinicia.
            //
            // Por eso «existe» y «suena» dejaron de ser la misma cosa, y hay que mirarlas
            // por separado:
            //   existe  el medidor esta ahi. Lo esta siempre que haya reto del dia,
            //           tambien con la racha ya a salvo —es el unico estado en el que dice
            //           algo bueno—.
            //   visible el aviso sigue ACTIVO, o sea sin silenciar. Se reconoce por el 👁️
            //           que solo sale mientras suena; pulsarlo calla el pitido y la
            //           cuenta, y deja el medidor exactamente igual.
            // Se señalan por sus `data-` y no por su prosa: el texto va en 16 idiomas y
            // cambia con los minutos vistos y con las horas que queden.
            const racha = (() => {
                const el = d.querySelector('#kick-drops-notifs-pane [data-streak-meter]');
                if (!el) return { existe: false, visible: false, enAlertas: false, texto: null };
                const callar = el.querySelector('[data-streak-silence]');
                return {
                    existe: true,
                    visible: !!callar,
                    enAlertas: true,
                    // Si la fila es el boton ↻ que pide la racha (sin numero todavia).
                    pide: el.hasAttribute('data-streak-ask'),
                    texto: (el.textContent || '').trim(),
                    // Pulsa el 👁️ y devuelve como quedo todo. Lo que tiene que cambiar es
                    // el RUIDO —titulo y solapa— y lo que NO tiene que cambiar es el
                    // medidor: sigue ahi y sigue diciendo que la racha esta en riesgo.
                    marcarVista: () => new Promise(res => {
                        if (callar) callar.click();
                        setTimeout(() => {
                            const tras = d.querySelector('#kick-drops-notifs-pane [data-streak-meter]');
                            res({
                                visible: !!(tras && tras.querySelector('[data-streak-silence]')),
                                medidorSigue: !!tras,
                                texto: tras ? (tras.textContent || '').trim() : null,
                                titulo: w.document.title,
                                solapa: tabLabel('notifs'),
                                guardado: (() => {
                                    try { return JSON.parse(store.get('kick_drop_notifications') || '[]'); }
                                    catch (e) { return []; }
                                })()
                            });
                        }, 1300);
                    })
                };
            })();

            // EL MEDIDOR DE RACHA, que es otra cosa que el aviso de mas arriba y por eso
            // se mira aparte: el aviso solo existe mientras el reto esta PENDIENTE, y el
            // medidor se pinta igual cuando ya esta a salvo —que es justo cuando dice
            // algo bueno—. Se busca por `data-streak-meter` por el mismo motivo que el
            // aviso por su `kind`: su texto va en 16 idiomas y cambia con las horas que
            // queden, asi que apuntarlo seria apuntar a la prosa.
            const medidor = (() => {
                const el = d.querySelector('#kick-drops-notifs-pane [data-streak-meter]');
                if (!el) return { existe: false, texto: null, bateria: null, bateriaSrc: null, pide: false, recargas: null, recargasTitulo: null };
                // La bateria de Kick (2026-12-08), que sustituye a los cinco galones: si va
                // encendida ('on') o apagada ('off'), y de donde sale el video.
                const bat = el.querySelector('[data-streak-battery]');
                const batVideo = bat && bat.querySelector('video');
                // El rayo de las recargas (2026-12-01): la cifra que lleva y su aviso. `null`
                // es «no se pinta», que no es lo mismo que un 0.
                const rayo = el.querySelector('[data-streak-recharges]');
                return {
                    recargas: rayo ? rayo.getAttribute('data-streak-recharges') : null,
                    recargasTitulo: rayo ? (rayo.getAttribute('title') || '') : null,
                    existe: true,
                    texto: (el.textContent || '').trim(),
                    bateria: bat ? bat.getAttribute('data-streak-battery') : null,
                    bateriaSrc: batVideo ? batVideo.getAttribute('src') : null,
                    // Si la fila se ofrece a leer la racha, que es como se ve que NO la
                    // tiene: sin numero, la fila es un boton (ver _streakMeterRow).
                    pide: el.getAttribute('data-streak-ask') === '1'
                };
            })();

            // LAS BANDAS DE LOS COFRES DE EVENTO, debajo del medidor (2026-10-23).
            const bandasEvento = Array.from(d.querySelectorAll('#kick-drops-notifs-pane [data-event-meter]')).map(el => ({
                id: el.getAttribute('data-event-meter'),
                texto: (el.textContent || '').trim(),
                trasElMedidor: !!(el.previousElementSibling &&
                    (el.previousElementSibling.hasAttribute('data-streak-meter') ||
                     el.previousElementSibling.hasAttribute('data-event-meter')))
            }));

            // QUE SOLAPA ESTA DELANTE. Es lo unico que dice si el panel se planto en 🔔,
            // que desde el 2026-09-22 depende de la casilla de cerrados/completados: la
            // racha solo la abre con esa casilla puesta. Sin esto, «se enfoca» y «no se
            // enfoca» se ven igual desde fuera.
            const solapaDelante = (() => {
                const panes = { active: 'kick-drops-active-pane', upcoming: 'kick-drops-upcoming-pane',
                    expired: 'kick-drops-expired-pane', notifs: 'kick-drops-notifs-pane' };
                for (const [nombre, id] of Object.entries(panes)) {
                    const el = d.getElementById(id);
                    if (el && el.style.display !== 'none') return nombre;
                }
                return null;
            })();

            const informe = {
                logs,
                snaps,
                clicsDialogo,
                dialogoAbiertoAlFinal: !!w.document.querySelector('[role="dialog"][data-state="open"]'),
                medidor,
                bandasEvento,
                solapaDelante,
                // Para diagnosticar los ganchos que pulsan cosas: que botones hay de
                // verdad en el panel y que campos de texto quedaron abiertos.
                botonesPanel: Array.from(d.querySelectorAll('#kick-drops-panel button'))
                    .map(b => (b.textContent || '').trim()).filter(Boolean).slice(0, 20),
                inputsEnPagina: d.querySelectorAll('input[type="text"]').length,
                racha,
                tip,
                modal,
                beeps: beeps.length,
                titulo: d.title,
                campanasPedidasEn,
                disparos,
                fueraDelMain,
                banner: banner(),
                scrolls,
                scrollDetalles,
                tabClicks,
                botonesPulsados,
                botonesPulsadosEn,
                cuentaPulsada,
                retosPedidosEn,
                progresoPedidoEn,
                cajasPedidas,
                desembalados,
                paneles: d.querySelectorAll("#kick-drops-panel").length,
                // El foco del panel al llegar desde una tarjeta (2026-10-02): que tarjetas
                // quedaron marcadas y que solapa se ve. El desplazamiento no se puede
                // medir —jsdom no hace layout—, asi que se mira lo que lo decide.
                focoPanel: {
                    marcadas: Array.from(d.querySelectorAll('[data-panel-focus]')).map(c => c.getAttribute('data-notif-title')),
                    solapaVisible: ['active', 'upcoming', 'expired', 'notifs']
                        .find(k => { const p = d.getElementById('kick-drops-' + k + '-pane'); return p && p.style.display !== 'none'; }) || null,
                    // Y COMO SE VE (2026-12-11): el atributo solo no basta, porque la marca
                    // de antes lo ponia y no se distinguia de las demas tarjetas. Se lee el
                    // velo (`backgroundImage`) y el contorno de cada tarjeta que lo lleve.
                    veladas: Array.from(d.querySelectorAll('#kick-drops-panel [data-notif-title]'))
                        .filter(c => c.style.backgroundImage)
                        .map(c => ({ titulo: c.getAttribute('data-notif-title'), velo: c.style.backgroundImage,
                                     contorno: c.style.outline, desfase: c.style.outlineOffset }))
                },
                stored: Object.fromEntries(store),
                // GANCHO VIVO (pide `dejarAbierta`): pulsa un boton por su texto —del panel o
                // de fuera de el, que es donde cae el modal de confirmar— y relee el almacen
                // DESPUES, que `stored` es una foto de antes. Hizo falta para separar
                // «Recargar drops» de «Restablecer alertas» (2026-10-01): lo que hay que
                // comprobar es que un boton NO borra y el otro SI, y solo tras confirmar.
                botones: {
                    pulsar: (texto, { enPanel = true } = {}) => {
                        const b = Array.from(d.querySelectorAll('button'))
                            .filter(n => !!n.closest('#kick-drops-panel') === enPanel)
                            .find(n => (n.textContent || '').trim() === texto);
                        if (b) b.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
                        return new Promise(res => setTimeout(() => res(!!b), 1000));
                    },
                    almacen: (clave) => store.get(clave)
                },
                matches,
                copied,
                // El filtro del Centro de recompensas: lo pulsado, lo marcado al acabar, si
                // el popover se quedo abierto, y los grupos de la lista (h2 + estado del fixture).
                filtro: hub ? {
                    log: filtroLog.slice(), marcadas: marcadasHub.slice(),
                    abierto: !!d.getElementById('radix-filtro-hub'),
                    grupos: (() => {
                        const lista = d.querySelector('main section .flex.flex-col.gap-3');
                        return lista ? Array.from(lista.children).map(g => (g.querySelector('h2') || {}).textContent) : [];
                    })()
                } : null,
                tabLabels: {
                    active: tabLabel('active'),
                    upcoming: tabLabel('upcoming'),
                    expired: tabLabel('expired'),
                    // La solapa de alertas cuenta ahora tambien la racha del dia.
                    notifs: tabLabel('notifs')
                },
                // El texto de cada solapa del panel, entero. Es lo que dice si una solapa
                // sin tarjetas se quedo EN BLANCO o enseña su mensaje de «no hay nada».
                // La 🔔 tambien: su «no hay nada» es otro, el de alertas y no el de campañas.
                panelTexto: Object.fromEntries(['active', 'upcoming', 'expired', 'notifs'].map(id => {
                    const el = d.getElementById('kick-drops-' + id + '-pane');
                    return [id, el ? el.textContent.replace(/\s+/g, ' ').trim() : null];
                })),
                active: paneCards('active'),
                upcoming: paneCards('upcoming'),
                expired: paneCards('expired'),
                pageMarks: Array.from(d.querySelectorAll('.kick-drop-page-mark')).map(e => e.textContent),
                // Las baldosas de recompensa de la pagina y si se ven. Es lo unico que
                // dice si el «ocultar completados» hizo algo: esconder una baldosa no
                // deja ninguna otra huella. Se mira la cadena de padres porque tambien
                // se puede esconder la tarjeta de sub-campaña entera cuando se queda sin
                // ninguna baldosa a la vista.
                // Los encabezados de la pagina y si se ven. Distingue lo que se esconde de
                // lo que se queda: con todas las baldosas fuera desaparece «Available
                // rewards» —su titulo y su fila— pero el nombre del juego y el de la
                // sub-campaña siguen ahi, que es lo que se decidio el 2026-08-22.
                // Con `h3` y `h4` desde el 2026-11-24: Kick bajo la sub-campaña a <h3> y
                // «Recompensas disponibles» a <h4> (el juego sigue en <h2>).
                encabezados: Array.from(d.querySelectorAll('main h2, main h3, main h4')).map(h => {
                    let visible = true;
                    for (let e = h; e && e !== d.body; e = e.parentElement) {
                        if (e.style && e.style.display === 'none') { visible = false; break; }
                    }
                    return { texto: (h.textContent || '').replace(/\s+/g, ' ').trim(), visible };
                }),
                recompensas: Array.from(d.querySelectorAll('main li')).map(li => {
                    const n = li.querySelector('span.line-clamp-3, [class*="font-bold"]');
                    let visible = true;
                    for (let e = li; e && e !== d.body; e = e.parentElement) {
                        if (e.style && e.style.display === 'none') { visible = false; break; }
                    }
                    return {
                        nombre: n ? (n.textContent || '').replace(/\s+/g, ' ').trim() : '',
                        visible
                    };
                }),
                hideButtons: d.querySelectorAll('button[data-kick-injected], button[data-kickinjected]').length,
                xButtons: Array.from(d.querySelectorAll('button')).filter(b => b.textContent === '❌').length,
                diapositivasTraidas,
                // Si queda un dialogo de Kick abierto. Es lo que separa el reclamo a mano
                // del automatico: el automatico cierra el modal y el de la tarjeta lo deja,
                // que es el resultado que se ha pedido al pulsar.
                dialogoAbierto: !!d.querySelector('div[role="dialog"][data-state="open"]'),
                // Si lo abierto es el drawer de movil o el dialogo de escritorio.
                dialogoDrawer: !!d.querySelector('div[role="dialog"][data-state="open"][data-vaul-drawer-direction]'),
                filtrosKickVisibles: Array.from(d.querySelectorAll('main [role="group"]'))
                    .filter(g => g.querySelector('[role="radio"]'))
                    .filter(g => { for (let e = g; e && e !== d.body; e = e.parentElement) { if (e.style && e.style.display === 'none') return false; } return true; }).length,
                // El estado vacio de Kick («No claimed campaigns yet»), que solo esta en
                // la pestaña cuando no tienes ni un drop cobrado. null = no lo hay.
                estadoVacioVisible: (() => {
                    const v = d.querySelector('main [data-testid="empty-state-root"]');
                    if (!v) return null;
                    for (let e = v; e && e !== d.body; e = e.parentElement) {
                        if (e.style && e.style.display === 'none') return false;
                    }
                    return true;
                })(),
                // La rejilla propia de Reclamados, retirada el 2026-12-17 (nota 256): queda
                // para comprobar que NO se pinta.
                claimedGrid: !!d.getElementById('kick-claimed-inventory'),
                // LAS DOS GENERACIONES DE CLASES. Miraba solo `bg-surface-base`, que es la
                // vieja, asi que desde el renombre de septiembre de 2026 no veia ni un grupo
                // del DOM nuevo: un test que contara grupos escondidos ahi daba 0 siempre y
                // se leia como «no esconde nada».
                hiddenGroups: Array.from(d.querySelectorAll(
                        '.bg-surface-base.rounded-2xl, .bg-surface-bg-default.rounded-2xl'))
                    .map(n => ({ display: n.style.display, id: n.id || null })),
                // Las RECOMPENSAS escondidas de una en una, que es otra cosa que esconder el
                // grupo entero: el barrido puede tapar `<li>` sueltos (los que dicen
                // «Claimed») dejando el grupo a la vista, y contando solo grupos eso no se ve.
                hiddenLis: Array.from(d.querySelectorAll('li'))
                    .filter(li => li.style.display === 'none').length,
                totalLis: d.querySelectorAll('li').length,
                // LOS BOTONES DE CABECERA LLEVADOS AL PIE. Una entrada por "Más detalles":
                // lo que queda en su pie (texto, si es clon nuestro, clases de breakpoint)
                // y si la cabecera de su tarjeta quedo con `lg:hidden`. `repintarPie()`
                // es un gancho VIVO (pide `dejarAbierta`): borra los clones como haria
                // React al repintar y devuelve la foto de nuevo pasado el observer.
                botonesPie: (() => {
                    const foto = () => Array.from(d.querySelectorAll('button[aria-haspopup="dialog"]')).map(btn => {
                        const pie = btn.parentElement;
                        const hijos = Array.from(pie.children).map(el => ({
                            texto: (el.textContent || '').replace(/\s+/g, ' ').trim(),
                            href: el.getAttribute('href'),
                            clon: el.hasAttribute('data-kick-drops-footer-clone'),
                            lgHidden: el.classList.contains('lg:hidden'),
                            maxLgHidden: el.classList.contains('max-lg:hidden')
                        }));
                        let tarjeta = pie.parentElement;
                        while (tarjeta && tarjeta !== d.body && !tarjeta.querySelector('a.max-lg\\:hidden[href^="/category/"]')) tarjeta = tarjeta.parentElement;
                        const cab = tarjeta && tarjeta !== d.body ? tarjeta.querySelector('a.max-lg\\:hidden[href^="/category/"]').parentElement : null;
                        return { hijos, cabeceraLgHidden: !!(cab && cab.classList.contains('lg:hidden')),
                                 cabecera: cab ? Array.from(cab.children).map(el => (el.textContent || '').trim()) : null };
                    });
                    const r = foto();
                    r.repintarPie = () => {
                        d.querySelectorAll('[data-kick-drops-footer-clone]').forEach(c => c.remove());
                        return new Promise(res => setTimeout(() => res(foto()), 800));
                    };
                    return r;
                })(),
                // El dialogo de canales: cada fila con su marca y el `order` que le
                // puso el script, en el orden del DOM (que no se toca) y en el que se ve.
                canales: (() => {
                    const dlg = d.querySelector('[role="dialog"]');
                    if (!dlg) return null;
                    const filas = Array.from(dlg.querySelectorAll('[data-fila-canal]')).map(f => {
                        const b = f.querySelector('.kick-live-badge');
                        return {
                            slug: f.getAttribute('data-fila-canal'),
                            order: f.style.order,
                            marca: b ? b.textContent : null,
                            estado: b ? b.getAttribute('data-live') : null,
                            aviso: b ? (b.getAttribute('title') || '') : null,
                            marcas: f.querySelectorAll('.kick-live-badge').length
                        };
                    });
                    const lista = dlg.querySelector('[data-lista-canales]');
                    const visto = filas.slice().sort((a, b) => (+a.order || 0) - (+b.order || 0)).map(f => f.slug);
                    return {
                        filas, visto,
                        display: lista ? lista.style.display : null,
                        ordenFrase: (dlg.querySelector('[data-frase]') || { style: {} }).style.order || '',
                        pedidas: pedidasCanales.slice(), maxEnVuelo: canalesMaxEnVuelo,
                        cuantasPedidas: () => pedidasCanales.length,
                        tiempos: () => tiemposCanales.slice(),
                        marcas: () => Array.from(dlg.querySelectorAll('.kick-live-badge')).map(b => b.getAttribute('data-live')),
                        intervalos,
                        cerrar: () => dlg.remove(),
                        visto2: () => Array.from(dlg.querySelectorAll('[data-fila-canal]'))
                            .sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0))
                            .map(f => f.getAttribute('data-fila-canal')),
                        // Gancho vivo: hace lo que React al repintar una fila —le reescribe
                        // el contenido al enlace— y deja que el observer la vuelva a marcar.
                        repintarFila: (slug) => {
                            const a = dlg.querySelector('[data-fila-canal="' + slug + '"] a');
                            if (a) a.innerHTML = '<img src="x.png" alt=""><span>' + slug + '</span>';
                        },
                        releer: () => Array.from(dlg.querySelectorAll('[data-fila-canal]')).map(f =>
                            f.querySelectorAll('.kick-live-badge').length)
                    };
                })(),
                visibleClaimedCards: Array.from(d.querySelectorAll('.border-outline-decorative'))
                    .filter(n => { for (let e = n; e && e !== d.body; e = e.parentElement) if (e.style && e.style.display === 'none') return false; return true; }).length
            };
            resolve(informe);

            // Y SE CIERRA LA VENTANA. El informe ya esta hecho —son datos planos, nada
            // que siga colgando del DOM—, y sin esto el proceso no termina nunca: el
            // script deja intervalos puestos (el barrido de la rejilla, el relevo de la
            // ventana del reto) y jsdom los mantiene vivos, asi que un test que imprime
            // «TODO OK» se queda ahi corriendo. Se veia como lentitud y no como fallo:
            // el 2026-08-22 habia catorce procesos de tests de esta sesion a la vez,
            // el mas viejo de hora y media, peleandose por la CPU con el que se acababa
            // de lanzar. Los tests que llaman a run() varias veces tambien lo agradecen,
            // que cada caso soltaba su DOM entero al terminar.
            // `dejarAbierta` es para los informes que traen ganchos VIVOS: cerrar ahi les
            // quita el DOM y el test revienta con un TypeError, no con un FALLOS. Los
            // ganchos son exactamente CUATRO, y conviene tenerlos apuntados porque no se
            // distinguen del resto del informe mirandolo:
            //
            //   racha.marcarVista()       pulsa el 👁️ del aviso del reto del dia.
            //   <tarjeta>.clickShare()    pulsa el 🔗 de una tarjeta del panel.
            //   botones.pulsar(texto)     pulsa un boton por su texto (y botones.almacen
            //                             relee el GM_getValue de despues).
            //   canales.repintarFila(s)   reescribe una fila del dialogo de canales como
            //                             React (y canales.releer() cuenta sus marcas;
            //                             canales.cerrar() quita el dialogo).
            //
            // Quien pida `dejarAbierta` se queda con el proceso colgado, asi que tiene que
            // salir el mismo (`process.exit`).
            if (!dejarAbierta) { try { dom.window.close(); } catch (e) { /* ya cerrada */ } }
        }, waitMs);
    });
}

module.exports = { run, readFixture, panelesDeVolcado, gruposDeFixture };
