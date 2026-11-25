// LA RACHA CAMBIO DE RUTA Y DE CAMPO (2026-11-24).
//
// Reportado ese dia: «ya no lee el streak de Kick». El medidor de la pestaña 🔔 se quedaba
// sin numero. Kick dejo de pedir `/api/v1/gamification/users/<id>/streak` —que contestaba
// `{ data: { length_days } }`— y ahora pide `/api/v1/gamification/streak?window_size=7`,
// sin id en el camino y AL CARGAR la pagina, con otra forma:
//
//   { data: { current_streak: 64, recharge: {...}, window: {...} }, message: 'success' }
//
// (medido en la cache de React Query de la pagina, clave
// `["Gamification","getSelfStreakDetails",<id>,{window_size:7}]`). El interceptor del script
// solo reconocia la ruta vieja, asi que la nueva pasaba de largo.
//
// Lo que se comprueba, pasando por el interceptor de verdad (el arnes reproduce la
// peticion de la pagina, no inyecta el dato):
//   1. la ruta nueva AL CARGAR —antes de que exista el panel—: el numero sale y queda
//      GUARDADO, que es lo que lo lleva a las paginas que no la piden;
//   2. la ruta nueva con el panel ya montado;
//   3. una racha de 0 por la ruta nueva es un 0, no «sin dato»;
//   4. control: la ruta vieja sigue valiendo.
//
// Control negativo (tiene que salir en ROJO con el codigo publicado):
//   git show HEAD:kick-drops-highlighter.user.js > /tmp/kick-pub.js
//   KICK_SCRIPT=/tmp/kick-pub.js node tests/test-racha-ruta-nueva.js
const { run } = require('./harness');

const DIA = 24 * 60 * 60 * 1000;
const medianocheUTC = ms => new Date(ms).toISOString().slice(0, 10) + 'T00:00:00Z';
const AHORA = Date.now();
const VENTANA = { starts_at: medianocheUTC(AHORA), ends_at: medianocheUTC(AHORA + DIA) };

// El reto del dia ya cobrado: el medidor sale igual, y asi no entra el aviso de riesgo.
const reto = {
    id: '00000000-0000-7000-8000-000000000001',
    recurrence: 'daily', status: 'claimed',
    condition: { progress: 60, threshold: 60, type: 'watch_time_minutes' },
    window: VENTANA,
    drop_table: [{ rarity: 'common', weighting: 550000 }]
};

// La forma nueva, con los campos que trajo el volcado (los de la ventana recortados).
const nueva = (dias) => ({
    data: {
        current_streak: dias,
        recharge: { balance: 1, gap: null, unavailable_reason: 'already_claimed_today' },
        window: { start: dias, end: dias + 6, cells: [{ status: 'claimed', streak_number: dias }], previous_cells: [] }
    },
    message: 'success'
});
const URL_NUEVA = 'https://web.kick.com/api/v1/gamification/streak?window_size=7';
const URL_VIEJA = 'https://web.kick.com/api/v1/gamification/users/123/streak';

let fallos = 0;
const comprobar = (ok, msg, extra) => {
    console.log((ok ? '  ok    ' : '  FALLA ') + msg + (ok || extra === undefined ? '' : ` -> ${JSON.stringify(extra)}`));
    if (!ok) fallos++;
};

const mirar = (racha) => run({
    url: 'https://kick.com/drops/campaigns',
    panels: [{ hidden: false, html: '' }],
    waitMs: 9000,
    challenges: [reto],
    racha
});

const guardadoDe = (r) => {
    try { return JSON.parse(r.stored.kick_drops_streak || 'null'); } catch (e) { return null; }
};

(async () => {
    // 1. Ruta nueva al cargar.
    const alCargar = await mirar({ url: URL_NUEVA, cuerpo: nueva(64), ms: 0 });
    comprobar(/x64/.test(alCargar.medidor.texto || ''),
        'ruta nueva al cargar: el medidor dice los 64 dias', alCargar.medidor.texto);
    comprobar(alCargar.medidor.galones === 5,
        'y llena los cinco galones', alCargar.medidor.galones);
    comprobar(!alCargar.medidor.pide,
        'y la fila no se ofrece a abrir el cofre para leerla');
    const g = guardadoDe(alCargar);
    comprobar(!!g && g.dias === 64,
        'y queda guardada aunque llegara antes que el panel', g);

    // 2. Ruta nueva con el panel ya montado.
    const tarde = await mirar({ url: URL_NUEVA, cuerpo: nueva(12), ms: 4000 });
    comprobar(/x12/.test(tarde.medidor.texto || ''),
        'ruta nueva con el panel ya montado: dice 12', tarde.medidor.texto);

    // 3. Un 0 es un dato.
    const cero = await mirar({ url: URL_NUEVA, cuerpo: nueva(0), ms: 0 });
    comprobar(!cero.medidor.pide && /x0\b/.test(cero.medidor.texto || ''),
        'una racha de 0 se pinta como 0, no como «sin dato»', cero.medidor);

    // 4. Control: la ruta vieja.
    const vieja = await mirar({ url: URL_VIEJA, cuerpo: { data: { length_days: 5 }, message: 'success' }, ms: 0 });
    comprobar(/x5/.test(vieja.medidor.texto || ''),
        'control: la ruta vieja con length_days sigue valiendo', vieja.medidor.texto);

    console.log(fallos ? `\n  FALLOS: ${fallos}` : '\n  TODO OK');
    process.exit(fallos ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
