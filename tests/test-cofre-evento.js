// LOS COFRES DE EVENTO y el modal en carrusel (2026-10-23).
//
// Con Halloween Kick añadió un segundo cofre, «Trick or Treat»: 180 minutos al día en vez
// de 60, del 24 de octubre al 1 de noviembre. En `/gamification/challenges` llega como un
// reto MÁS, también `daily` y también de minutos vistos —lo único que lo separa del diario
// es `active_period` (y `featured`)—, y el modal del cofre pasó a ser un carrusel: una
// diapositiva por cofre, la del evento primero, y debajo un pie con su «Reclamar» por cada
// una, en el mismo orden, con los de las diapositivas no activas dentro de un `<div hidden>`.
//
// Las formas de abajo son las del volcado del 2026-10-23 (el modal) y de la respuesta de la
// API de ese mismo día, recortadas. Los `aria-label` de los dos «Reclamar» NO son de Kick
// —los dos dicen «Reclamar» y nada más—: se ponen para que el arnés pueda decir cuál se
// pulsó. El script no los lee.
//
// Lo que se comprueba, y por qué cada caso:
//
//   · el reto del EVENTO va primero en el array a propósito. La API de ese día devolvía el
//     diario primero y así el script acertaba de rebote; con el orden al revés, la racha
//     medía los minutos del evento.
//   · la banda del evento en la pestaña 🔔: el nombre que da Kick y sus minutos, que salen
//     de la API y no del código, así que un evento que el script no conoce sale igual.
//   · el AUTOMÁTICO con el diario listo y el evento no. Es el fallo que trajo el carrusel:
//     el script miraba solo el primer «Reclamar» —el del evento, deshabilitado—, cerraba el
//     modal sin cobrar y volvía a abrirlo en el siguiente ciclo, sin cobrar nunca el diario.
//   · el clic en la banda deja delante la diapositiva de SU cofre.
//
// Hasta el 2026-12-17 los cofres tenían además su baldosa en la rejilla propia de
// Reclamados, con su video, su contador y un botón que reclamaba el suyo. Kick retiró esa
// pestaña y el script su rejilla (nota 256), y con ella los casos de la baldosa.
const { run, readFixture } = require('./harness');

const panel = readFixture('fixture-claimed-panel.html');

const progress = [{
    name: 'Kick + Rust Wallpaper Pack', progress_units: 180,
    rewards: [
        { id: 'r1', name: 'Kick + Rust Wallpaper Logo', image_url: 'drops/reward-image/a.png', claimed: true, required_units: 60 },
        { id: 'r2', name: 'Kick + Rust Wallpaper Pattern', image_url: 'drops/reward-image/b.png', claimed: true, required_units: 120 }
    ]
}];

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ventana = () => ({ starts_at: iso(Date.now() - 6 * hora), ends_at: iso(Date.now() + 6 * hora) });

const diario = (extra = {}) => ({
    id: '019f1234-3dc2-71f4-a53e-7c4055ce5b12',
    name: 'Daily Reward', recurrence: 'daily', featured: false, status: 'in_progress',
    animations: {
        idle_url: 'https://static.kick.com/rewards/daily-rewards/idle',
        unbox_url: 'https://static.kick.com/rewards/daily-rewards/unbox'
    },
    condition: { type: 'watch_time_minutes', progress: 4, threshold: 60 },
    window: ventana(),
    ...extra
});

const evento = (extra = {}) => ({
    id: '019f1234-aaaa-7bbb-cccc-000000002610',
    name: 'Trick or Treat', recurrence: 'daily', featured: true, status: 'in_progress',
    active_period: { starts_at: iso(Date.now() - 24 * hora), ends_at: iso(Date.now() + 7 * 24 * hora) },
    animations: {
        idle_url: 'https://static.kick.com/rewards/halloween-2610/idle',
        unbox_url: 'https://static.kick.com/rewards/halloween-2610/unbox'
    },
    condition: { type: 'watch_time_minutes', progress: 4, threshold: 180 },
    window: ventana(),
    ...extra
});

// El modal del volcado, recortado a lo que decide: las dos diapositivas con su video y los
// dos pies, el del evento visible y el del diario dentro de `hidden`.
const boton = (etiqueta, habilitado) =>
    `<button class="bg-primary-base w-full" aria-label="${etiqueta}"${habilitado ? '' : ' aria-disabled="true" disabled=""'}><div class="contents">Reclamar</div></button>`;
const carrusel = ({ eventoListo, diarioListo, activa = 0 }) => `
<div class="relative -mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto"><div class="flex w-full flex-1 flex-col gap-4">
  <div class="relative"><section aria-roledescription="carousel" aria-label="Reclamá tu recompensa" class="flex w-full snap-x snap-mandatory overflow-x-auto">
    <div data-carousel-slide=""${activa === 0 ? ' data-active="true"' : ''} class="flex shrink-0 snap-start"><section class="flex w-full flex-col">
      <h3>Trick or Treat</h3>
      <div class="relative aspect-1200/952 w-full"><div class="absolute inset-0 z-10 bg-black"><video src="https://static.kick.com/rewards/halloween-2610/idle.webm" autoplay="" loop="" playsinline=""></video></div></div>
    </section></div>
    <div data-carousel-slide=""${activa === 1 ? ' data-active="true"' : ''} class="flex shrink-0 snap-start"><section class="flex w-full flex-col">
      <h3>Daily Reward</h3>
      <div class="flex flex-col gap-3"><div class="h-9 w-[42px] shrink-0"><video src="https://static.kick.com/rewards/streaks-battery.webm" autoplay="" loop="" playsinline=""></video></div></div>
      <div class="relative aspect-1200/952 w-full"><div class="absolute inset-0 z-10 bg-black"><video src="https://static.kick.com/rewards/daily-rewards/idle.webm" autoplay="" loop="" playsinline=""></video></div></div>
    </section></div>
  </section><button type="button" aria-label="Recompensa anterior" aria-keyshortcuts="ArrowLeft"></button><button type="button" aria-label="Siguiente recompensa" aria-keyshortcuts="ArrowRight"></button></div>
  <div class="flex w-full flex-col gap-4 px-4">
    <div${activa === 0 ? '' : ' hidden=""'} class="flex w-full flex-col gap-4"><div class="flex w-full flex-col items-center gap-2">${boton('Reclamar evento', eventoListo)}<p>${eventoListo ? '' : 'Mira 176 minutos más para reclamar'}</p></div></div>
    <div${activa === 1 ? '' : ' hidden=""'} class="flex w-full flex-col gap-4"><div class="flex w-full flex-col items-center gap-2">${boton('Reclamar diario', diarioListo)}<p>${diarioListo ? '' : 'Mira 56 minutos más para reclamar'}</p></div></div>
  </div>
</div></div>`;

const listo = { status: 'claimable', condition: { type: 'watch_time_minutes', progress: 60, threshold: 60 } };

const base = {
    url: 'https://kick.com/drops/claimed',
    panels: [{ hidden: false, html: panel }],
    progress, waitMs: 26000,
    seed: { kick_show_hide_inventory_expired: true }
};

(async () => {
    const fallos = [];

    // --- El evento PRIMERO en la API -----------------------------------------------
    const dos = await run({ ...base, challenges: [evento(), diario()] });

    // La banda del evento en la pestaña 🔔, pegada al medidor de racha y solo
    // informativa: el nombre, lo visto de lo que pide y lo que falta.
    const banda = (dos.bandasEvento || [])[0];
    console.log(JSON.stringify({ caso: 'banda del evento', medidor: dos.medidor && dos.medidor.texto, bandas: dos.bandasEvento }));
    if (!banda) fallos.push('no se pintó la banda del evento en la pestaña 🔔');
    else {
        if (!/Trick or Treat/.test(banda.texto)) fallos.push(`la banda no dice el nombre del evento: "${banda.texto}"`);
        if (!/4\/180 min/.test(banda.texto)) fallos.push(`la banda no dice lo visto de lo que pide: "${banda.texto}"`);
        if (!/2h 56m/.test(banda.texto)) fallos.push(`la banda no dice lo que falta: "${banda.texto}"`);
        if (!banda.trasElMedidor) fallos.push('la banda no va pegada debajo del medidor de racha');
    }
    if (dos.medidor && /180/.test(dos.medidor.texto || '')) fallos.push(`el medidor de racha habla del evento: "${dos.medidor.texto}"`);

    // --- La API SIN `active_period` (2026-11-15) -----------------------------------
    // La respuesta real del «Sunset Reward Case», tal cual salvo la ventana, que se
    // corre a hoy para que el test no caduque. Ese día el campo desapareció y el cofre
    // de evento dejó de salir. Se corre en el orden de la API y al revés: en su orden
    // el diario acertaba de rebote y solo faltaba el evento; al revés, sin señal que
    // los separe, el diario se habría quedado con los minutos del evento.
    const fs = require('fs');
    const path = require('path');
    const real = JSON.parse(fs.readFileSync(
        path.join(__dirname, '..', 'docs', 'api-challenges-event-no-active-period-2026-11-15.json'), 'utf8')).data;
    if (real.some(c => 'active_period' in c)) fallos.push('el volcado del 2026-11-15 trae `active_period`: ya no prueba lo que dice');
    const deHoy = () => real.map(c => ({ ...c, window: ventana() }));
    for (const [orden, retos] of [['orden de la API', deHoy()], ['al revés', deHoy().reverse()]]) {
        const r = await run({ ...base, challenges: retos });
        console.log(JSON.stringify({ caso: `sin active_period, ${orden}`, bandas: r.bandasEvento, medidor: r.medidor && r.medidor.texto }));
        if (!(r.bandasEvento || []).some(b => /Sunset Reward Case/.test(b.texto) && /4\/180 min/.test(b.texto))) {
            fallos.push(`sin active_period (${orden}): no hay banda del evento en 🔔: ${JSON.stringify(r.bandasEvento)}`);
        }
        if (r.medidor && /180/.test(r.medidor.texto || '')) fallos.push(`sin active_period (${orden}): el medidor de racha habla del evento: "${r.medidor.texto}"`);
    }

    // --- Solo el diario, y marcado `featured` --------------------------------------
    // Una señal sola no lo convierte en evento: sin otro reto, sigue siendo el diario y
    // no sale ninguna banda de evento. Es lo que impide que `featured` decida solo.
    const soloDiario = await run({ ...base, challenges: [diario({ featured: true })] });
    console.log(JSON.stringify({ caso: 'solo el diario, featured', medidor: soloDiario.medidor && soloDiario.medidor.texto, bandas: soloDiario.bandasEvento }));
    if ((soloDiario.bandasEvento || []).length) fallos.push(`el diario marcado featured salió como evento: ${JSON.stringify(soloDiario.bandasEvento)}`);
    if (!soloDiario.medidor || !/4\/60/.test(soloDiario.medidor.texto || '')) fallos.push(`el diario marcado featured dejó de medir la racha: ${JSON.stringify(soloDiario.medidor)}`);

    // --- El automático, con el diario listo y el evento no -------------------------
    const auto = await run({
        ...base,
        challenges: [evento(), diario(listo)],
        cofre: 'disponible',
        cofreModal: carrusel({ eventoListo: false, diarioListo: true }),
        waitMs: 30000
    });
    console.log(JSON.stringify({ caso: 'automático, diario listo', botones: auto.botonesPulsados, diapositivas: auto.diapositivasTraidas }));
    const pulsAuto = auto.botonesPulsados || [];
    if (!pulsAuto.includes('Reclamar diario')) {
        fallos.push(`el automático no cobró el diario estando listo; se pulsaron: ${JSON.stringify(pulsAuto)}`);
    }
    if (pulsAuto.includes('Reclamar evento')) fallos.push('el automático pulsó el «Reclamar» deshabilitado del evento');
    if (!(auto.diapositivasTraidas || []).includes(1)) {
        fallos.push(`no trajo a la vista la diapositiva del diario: ${JSON.stringify(auto.diapositivasTraidas)}`);
    }

    // --- Clic en la banda del evento, con el carrusel parado en el diario ----------
    const enBanda = await run({
        ...base,
        url: 'https://kick.com/drops/campaigns',
        challenges: [evento(), diario()],
        cofre: 'cuenta',
        cofreModal: carrusel({ eventoListo: false, diarioListo: false, activa: 1 }),
        clickBanda: { at: 20000 },
        waitMs: 26000
    });
    console.log(JSON.stringify({ caso: 'clic en la banda del evento', botones: enBanda.botonesPulsados, diapositivas: enBanda.diapositivasTraidas }));
    const dBanda = enBanda.diapositivasTraidas || [];
    if (dBanda[dBanda.length - 1] !== 0) fallos.push(`la banda del evento no dejó delante su cofre: ${JSON.stringify(dBanda)}`);

    if (fallos.length) { console.log('\nFALLOS:'); fallos.forEach(f => console.log(' - ' + f)); process.exit(1); }
    console.log('\nTODO OK');
})().catch(e => { console.error('FALLO', e); process.exit(1); });
