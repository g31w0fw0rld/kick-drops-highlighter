// EL CENTRO DE RECOMPENSAS: EL DIALOGO DE CANALES Y EL COFRE (2026-12-17).
//
// Dos cosas que el Centro rompio sin que se viera, porque en las dos el script seguia
// haciendo algo, solo que donde no debia:
//
//   · EL DIRECTO EN EL DIALOGO «DETALLES». Desde el 2026-10-05 se consulta quien emite
//     solo en las campañas abiertas (nota 230), y eso se sabia por la pestaña. En el
//     Centro, Drops trae abiertas, proximas y cerradas en la misma lista, asi que la
//     pestaña decia «campañas» para todas y el directo se consultaba tambien en las
//     cerradas. Ahora se pregunta al grupo cuyo «Detalles» abrio el dialogo: Radix le
//     pone al dialogo el `id` que el boton lleva en `aria-controls` (visto ese dia en la
//     pagina, "radix-_r_5k_" en los dos), y el estado del grupo sale como su color
//     (nota 257).
//   · EL COFRE. Kick lo saco de la barra y del menu de la cuenta. En escritorio el
//     automatico ya no encontraba nada, pero en movil el camino del menu pulsaba el
//     avatar, esperaba una fila que no se ha visto que exista y dejaba el menu abierto,
//     en cada vuelta. En el Centro el automatico no corre y ese camino ya no se toma, y
//     el clic en la banda de un cofre lleva al Resumen, donde Kick enseña ahora los
//     cofres (nota 258).
//
// Los casos:
//   A. Con API, el dialogo de Counter-Strike 2 (cerrada) no consulta ni marca nada, y el
//      de Rust (abierta) si: los dos en la misma pagina, que es lo que antes no se
//      distinguia. Un dialogo sin `id` tampoco consulta: no se sabe de que campaña es.
//   B. Sin API: Rust, con «Participar», consulta; CS2, sin el, no.
//   C. El automatico, con el reto del dia listo y el avatar de movil montado: no pulsa
//      el avatar, ni la fila del cofre, ni abre nada.
//   D. El clic en la banda del cofre de evento pulsa la pestaña Resumen.
//   E. Sin numero de racha, el medidor no ofrece el ↻: abria el modal del cofre, que en
//      el Centro no existe.
//
// CONTROL NEGATIVO: `KICK_SCRIPT=<copia sin el arreglo> node test-centro-dialogo-y-cofre.js`
// tiene que fallar en A (el dialogo de CS2 consulta), en C (el avatar se pulsa), en D (no
// se va al Resumen) y en E (el ↻ sigue ahi).
const { run, gruposDeFixture, readFixture } = require('./harness');

const grupos = gruposDeFixture('fixture-hub-drops-2026-12-17.html');
const estados = { 'Rust': 'active', 'Return Of The King': 'active', 'Counter-Strike 2': 'expired' };
const hub = { grupos: grupos.map(g => ({ ...g, estado: estados[g.titulo] })), filtro: ['active', 'expired'] };
const api = JSON.parse(readFixture('api-hub-2026-12-17.json')).data;
const KEYWORDS = JSON.stringify(['rust', 'counter-strike', 'return of the king']);

// El `aria-controls` del «Detalles» de cada grupo, leido del fixture y no copiado a mano:
// si el fixture cambia, el test sigue apuntando al boton de verdad.
const controlDe = (titulo) => {
    const g = grupos.find(x => x.titulo === titulo);
    const m = g && g.html.match(/aria-haspopup="dialog"[^>]*aria-controls="([^"]+)"/);
    return m ? m[1] : null;
};

// El dialogo como se vio en la pagina ese dia: role="dialog" con el id del boton, el
// titulo en un h2, las dos pestañas como botones (sin role="tab") y una fila por canal,
// con su enlace y su boton de seguir.
const SLUGS = ['osydd', 'cuvey', 'ogl', 'sappyp'];
const fila = (slug) => `
      <div class="flex items-center justify-between" data-fila-canal="${slug}">
        <a href="/${slug}" class="flex items-center gap-3 py-3"><img src="https://files.kick.com/${slug}.webp" alt=""><span>${slug}</span></a>
        <button aria-label="FollowButton.follow"><svg viewBox="0 0 24 24"></svg></button>
      </div>`;
const dialogo = (id, titulo) => `
<div role="dialog" ${id ? `id="${id}" ` : ''}data-state="open" aria-labelledby="t-dlg">
  <h2 id="t-dlg">${titulo}</h2>
  <div><button type="button">Canales participantes</button><button type="button">Cómo conseguirlas</button></div>
  <div class="overflow-y-auto" data-lista-canales>
    <p data-frase>Mira cualquiera de los canales seleccionados a continuación para ganar recompensas.</p>
    ${SLUGS.map(fila).join('')}
  </div>
  <button aria-label="Close">×</button>
</div>`;
const vivo = (n) => ({ data: { id: 1, slug: 'x', viewers: n, category: { id: 13, slug: 'rust' } } });
const canalesApi = { osydd: vivo(300), cuvey: { data: null }, ogl: vivo(40), sappyp: { data: null } };

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ventana = () => ({ starts_at: iso(Date.now() - 6 * hora), ends_at: iso(Date.now() + 6 * hora) });
const diario = (extra = {}) => ({
    id: '019f1234-3dc2-71f4-a53e-7c4055ce5b12',
    name: 'Daily Reward', recurrence: 'daily', featured: false, status: 'in_progress',
    condition: { type: 'watch_time_minutes', progress: 4, threshold: 60 },
    window: ventana(), ...extra
});
const evento = () => ({
    id: '019f1234-aaaa-7bbb-cccc-000000002612',
    name: 'Christmas reward case', recurrence: 'daily', featured: true, status: 'in_progress',
    active_period: { starts_at: iso(Date.now() - 24 * hora), ends_at: iso(Date.now() + 7 * 24 * hora) },
    condition: { type: 'watch_time_minutes', progress: 20, threshold: 120 },
    window: ventana()
});

const URL_DROPS = 'https://kick.com/rewards-hub/drops';

(async () => {
    const fallos = [];
    const rust = controlDe('Rust'), cs2 = controlDe('Counter-Strike 2');
    if (!rust || !cs2 || rust === cs2) {
        console.log('FALLOS\n - el fixture no trae el «Detalles» de Rust y de CS2:', rust, cs2);
        process.exit(1);
    }

    // Sin API el script espera 5 s a que llegue antes de ir canal a canal
    // (LIVE_ESPERA_API_MS), asi que ahi la espera es mas larga.
    const conDialogo = (id, titulo, apiCampaigns) => run({
        url: URL_DROPS, hub, apiCampaigns, seed: { kick_drop_keywords: KEYWORDS },
        dialogo: dialogo(id, titulo), dialogoMs: 2500, canalesApi, waitMs: apiCampaigns ? 8000 : 12000, dejarAbierta: true
    });
    const resumen = (r) => {
        const c = r.canales;
        return { pedidas: c ? c.pedidas : null, marcas: c ? c.marcas() : null };
    };

    // --- A: con API -------------------------------------------------------------------
    for (const [caso, id, titulo, consulta] of [
        ['A cerrada', cs2, 'CS2 MAJOR 2026', false],
        ['A abierta', rust, 'Rustmas 2026', true],
        ['A sin id', null, 'Rustmas 2026', false]
    ]) {
        const r = await conDialogo(id, titulo, api);
        const x = resumen(r);
        console.log(caso, JSON.stringify(x));
        if (!r.canales) { fallos.push(`${caso}: el dialogo no esta montado`); continue; }
        if (consulta) {
            if (!x.pedidas.length) fallos.push(`${caso}: el dialogo de una abierta no consulto el directo`);
            if (!x.marcas.length) fallos.push(`${caso}: el dialogo de una abierta no marco ningun canal`);
        } else {
            if (x.pedidas.length) fallos.push(`${caso}: consulto el directo (${JSON.stringify(x.pedidas)})`);
            if (x.marcas.length) fallos.push(`${caso}: marco canales (${JSON.stringify(x.marcas)})`);
        }
    }

    // --- B: sin API ---------------------------------------------------------------------
    for (const [caso, id, titulo, consulta] of [
        ['B abierta, «Participar»', rust, 'Rustmas 2026', true],
        ['B cerrada, sin «Participar»', cs2, 'CS2 MAJOR 2026', false]
    ]) {
        const r = await conDialogo(id, titulo, null);
        const x = resumen(r);
        console.log(caso, JSON.stringify(x));
        if (!r.canales) { fallos.push(`${caso}: el dialogo no esta montado`); continue; }
        if (consulta && !x.pedidas.length) fallos.push(`${caso}: no consulto el directo`);
        if (!consulta && x.pedidas.length) fallos.push(`${caso}: consulto el directo (${JSON.stringify(x.pedidas)})`);
    }

    // --- C: el automatico no abre el menu de la cuenta -----------------------------------
    const c = await run({
        url: URL_DROPS, hub, apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS, kick_show_hide_inventory_expired: true },
        cofre: 'movil-cerrado',
        challenges: [diario({ status: 'claimable', condition: { type: 'watch_time_minutes', progress: 60, threshold: 60 } })],
        waitMs: 30000
    });
    console.log('C', JSON.stringify({ cuenta: c.cuentaPulsada, botones: c.botonesPulsados, dialogo: c.dialogoAbierto }));
    if (c.cuentaPulsada) fallos.push(`C: el automatico pulso el avatar de la cuenta ${c.cuentaPulsada} vez/veces`);
    if ((c.botonesPulsados || []).some(b => /Recompensas diarias|claim daily reward/i.test(b))) {
        fallos.push(`C: el automatico llego al cofre por el menu: ${JSON.stringify(c.botonesPulsados)}`);
    }
    if (c.dialogoAbierto) fallos.push('C: quedo un dialogo de Kick abierto');

    // --- D: la banda lleva al Resumen ----------------------------------------------------
    const d = await run({
        url: URL_DROPS, hub, apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS },
        challenges: [evento(), diario()], clickBanda: { at: 9000 }, waitMs: 11000
    });
    console.log('D', JSON.stringify({ pestañas: d.tabClicks, bandas: d.bandasEvento }));
    if (!(d.bandasEvento || []).length) fallos.push('D: no hay banda del cofre de evento que pulsar');
    if (!(d.tabClicks || []).includes('/rewards-hub')) fallos.push(`D: el clic en la banda no fue al Resumen: ${JSON.stringify(d.tabClicks)}`);

    // --- E: sin numero de racha, el medidor no ofrece el ↻ ------------------------------
    // El ↻ abria el modal del cofre para que la pagina pidiera la racha; en el Centro no
    // hay modal, asi que ahi seria un boton que no hace nada. El control de que el medidor
    // SI lo ofrece fuera del Centro es test-racha-medidor y compañia, en /drops.
    const e = await run({
        url: URL_DROPS, hub, apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS },
        challenges: [diario()], waitMs: 8000
    });
    console.log('E', JSON.stringify({ existe: e.racha && e.racha.existe, pide: e.racha && e.racha.pide, texto: e.racha && e.racha.texto }));
    if (!e.racha || !e.racha.existe) fallos.push('E: no hay medidor de racha que mirar');
    else if (e.racha.pide) fallos.push('E: en el Centro el medidor sin numero sigue ofreciendo el ↻, que no puede hacer nada');

    if (fallos.length) { console.log('\nFALLOS:\n - ' + fallos.join('\n - ')); process.exit(1); }
    console.log('\nTODO OK');
    process.exit(0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
