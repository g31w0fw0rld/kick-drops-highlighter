// LAS RECARGAS DE RACHA JUNTO A LA RACHA, Y EL COFRE SEMANAL (2026-12-01).
//
// Dos cosas del mismo dia, y las dos salen de respuestas medidas ese dia en la cuenta del
// usuario:
//
//   · `/api/v1/gamification/streak?window_size=7` trae, junto a `current_streak`,
//       recharge: { balance: 1, gap: null, unavailable_reason: "already_claimed_today" }
//     y Kick pinta ese `balance` como un rayo azul al lado de la racha en el menu de la
//     cuenta («Rachas  x71  ⚡1»). Pedido: el mismo rayo en el medidor del panel.
//
//   · `/api/v1/gamification/challenges` trae un tercer reto, el «Weekly Reward»:
//       recurrence "weekly", 600 min, ventana 2026-11-30T00:00Z -> 2026-12-07T00:00Z,
//       featured false, sin active_period, cofre `rewards/weekly-rewards-2612/`,
//     y un campo nuevo en los tres, `contributes_to_streak` (true solo el diario).
//
// Lo que se comprueba:
//   1. el rayo sale con la cifra de `recharge.balance` y su aviso, y queda guardado con la
//      racha (lo lleva a las paginas que no piden la racha);
//   2. con saldo 0 sale igual —no tener ninguna es un dato—;
//   3. CONTROL: por la ruta vieja, que no trae recargas, no sale ningun rayo;
//   4. lo guardado HOY se pinta sin interceptar nada; lo de AYER no;
//   5. el semanal tiene su banda aunque su cofre fuera el del diario (no depende del video);
//   6. con el diario re-vestido (otra animacion) y un evento delante en la API, el diario
//      es el que dice `contributes_to_streak: true`, no el primero de la lista.
//
// Control negativo (tiene que salir en ROJO con el codigo publicado):
//   git show HEAD:kick-drops-highlighter.user.js > /tmp/kick-pub.js
//   KICK_SCRIPT=/tmp/kick-pub.js node tests/test-recargas-y-cofre-semanal.js
const { run } = require('./harness');

const DIA = 24 * 60 * 60 * 1000;
const medianocheUTC = ms => new Date(ms).toISOString().slice(0, 10) + 'T00:00:00Z';
const AHORA = Date.now();
const VENTANA = { starts_at: medianocheUTC(AHORA), ends_at: medianocheUTC(AHORA + DIA) };
const SEMANA = { starts_at: medianocheUTC(AHORA - DIA), ends_at: medianocheUTC(AHORA + 6 * DIA) };
const diaLocal = ms => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

const anim = (carpeta) => ({
    idle_url: `https://static.kick.com/rewards/${carpeta}/idle`,
    unbox_url: `https://static.kick.com/rewards/${carpeta}/unbox`
});

// Los tres retos del 2026-12-01, con las ventanas movidas a hoy.
const diario = (extra = {}) => Object.assign({
    id: '019f1234-3dc2-71f4-a53e-7c4055ce5b12', name: 'Daily Reward',
    recurrence: 'daily', status: 'claimed', contributes_to_streak: true, featured: false,
    condition: { progress: 60, threshold: 60, type: 'watch_time_minutes' },
    window: VENTANA, animations: anim('daily-rewards'),
    drop_table: [{ rarity: 'common', weighting: 35 }]
}, extra);
const sunset = (extra = {}) => Object.assign({
    id: '019e0000-0000-7000-8000-0000000000aa', name: 'Sunset Reward Case',
    recurrence: 'daily', status: 'in_progress', contributes_to_streak: false, featured: true,
    condition: { progress: 20, threshold: 180, type: 'watch_time_minutes' },
    window: VENTANA, animations: anim('gta-vi-2611'),
    drop_table: [{ rarity: 'common', weighting: 35 }]
}, extra);
const semanal = (extra = {}) => Object.assign({
    id: '01a22fa5-2152-7739-b9ff-2d5f3b4e02b6', name: 'Weekly Reward',
    recurrence: 'weekly', status: 'in_progress', contributes_to_streak: false, featured: false,
    condition: { progress: 372, threshold: 600, type: 'watch_time_minutes' },
    window: SEMANA, animations: anim('weekly-rewards-2612'),
    drop_table: [{ rarity: 'common', weighting: 35 }, { rarity: 'legendary', weighting: 1 }]
}, extra);

const URL_NUEVA = 'https://web.kick.com/api/v1/gamification/streak?window_size=7';
const URL_VIEJA = 'https://web.kick.com/api/v1/gamification/users/123/streak';
const rachaNueva = (dias, saldo) => ({
    data: {
        current_streak: dias,
        recharge: { balance: saldo, gap: null, unavailable_reason: 'already_claimed_today' },
        window: { start: dias, end: dias + 6, cells: [{ status: 'claimed', streak_number: dias }], previous_cells: [] }
    },
    message: 'success'
});

let fallos = 0;
const comprobar = (ok, msg, extra) => {
    console.log((ok ? '  ok    ' : '  FALLA ') + msg + (ok || extra === undefined ? '' : ` -> ${JSON.stringify(extra)}`));
    if (!ok) fallos++;
};

const mirar = (opts) => run(Object.assign({
    url: 'https://kick.com/drops/campaigns',
    panels: [{ hidden: false, html: '' }],
    waitMs: 9000,
    challenges: [diario()]
}, opts));

const guardadoDe = (r) => {
    try { return JSON.parse(r.stored.kick_drops_streak || 'null'); } catch (e) { return null; }
};

(async () => {
    console.log('\n=== 1. el rayo con la cifra de recharge.balance ===');
    {
        const r = await mirar({ racha: { url: URL_NUEVA, cuerpo: rachaNueva(71, 1), ms: 0 } });
        console.log('  medidor:', JSON.stringify(r.medidor.texto), '| rayo:', r.medidor.recargas);
        comprobar(/x71/.test(r.medidor.texto || ''), 'el medidor dice la racha (x71)', r.medidor.texto);
        comprobar(r.medidor.recargas === '1', 'y lleva el rayo con 1 recarga', r.medidor.recargas);
        comprobar(/x71 1\b/.test(r.medidor.texto || ''), 'pegado a la racha, no al final de la fila', r.medidor.texto);
        comprobar(/1/.test(r.medidor.recargasTitulo || '') && /(recharge|recarga)/i.test(r.medidor.recargasTitulo || ''),
            'con su aviso, que dice para que sirven', r.medidor.recargasTitulo);
        const g = guardadoDe(r);
        comprobar(!!g && g.dias === 71 && g.recargas === 1, 'y queda guardado con la racha', g);
    }

    console.log('\n=== 2. saldo 0 ===');
    {
        const r = await mirar({ racha: { url: URL_NUEVA, cuerpo: rachaNueva(5, 0), ms: 0 } });
        comprobar(r.medidor.recargas === '0', 'con 0 recargas el rayo sale igual, con un 0', r.medidor.recargas);
    }

    console.log('\n=== 3. CONTROL: la ruta vieja no trae recargas ===');
    {
        const r = await mirar({ racha: { url: URL_VIEJA, cuerpo: { data: { length_days: 5 }, message: 'success' }, ms: 0 } });
        comprobar(/x5/.test(r.medidor.texto || ''), 'la racha sale (x5)', r.medidor.texto);
        comprobar(r.medidor.recargas === null, 'y no se pinta ningun rayo', r.medidor.recargas);
    }

    console.log('\n=== 4. lo guardado ===');
    {
        const hoy = await mirar({ seed: { kick_drops_streak: JSON.stringify({ dias: 9, dia: diaLocal(AHORA), recargas: 2 }) } });
        comprobar(hoy.medidor.recargas === '2', 'lo guardado hoy se pinta sin interceptar nada', hoy.medidor.recargas);
        const ayer = await mirar({ seed: { kick_drops_streak: JSON.stringify({ dias: 9, dia: diaLocal(AHORA - DIA), recargas: 2 }) } });
        comprobar(ayer.medidor.recargas === null, 'y lo de ayer no: el saldo puede haber cambiado', ayer.medidor.recargas);
    }

    console.log('\n=== 5. el semanal, aunque su cofre fuera el del diario ===');
    {
        // Lo que se prueba es que no dependa del video: con la animacion del diario, el
        // semanal no daria ninguna de las señales de evento de antes.
        const r = await mirar({ challenges: [diario(), semanal({ animations: anim('daily-rewards'), contributes_to_streak: undefined })] });
        console.log('  bandas:', JSON.stringify(r.bandasEvento.map(b => b.texto)));
        const b = r.bandasEvento.find(x => x.id === semanal().id);
        comprobar(!!b, 'el semanal tiene su banda bajo el medidor');
        comprobar(!!b && /Weekly Reward/.test(b.texto) && /372\/600 min/.test(b.texto),
            'con su nombre y sus minutos (372/600)', b && b.texto);
        comprobar(!!b && /\d+\s*d\b/.test(b.texto), 'y el reinicio en dias, porque su ventana es de una semana', b && b.texto);
        comprobar(r.medidor.existe, 'CONTROL: el medidor sigue siendo el del diario');
    }

    console.log('\n=== 6. el diario es el que dice contributes_to_streak ===');
    {
        // El diario con otra animacion (un diario de Navidad, por ejemplo) y un evento SIN
        // destacar delante en la API: por señales empatan a una y ganaria el primero.
        const r = await mirar({ challenges: [
            sunset({ featured: false }),
            diario({ status: 'in_progress', condition: { progress: 14, threshold: 60, type: 'watch_time_minutes' },
                     animations: anim('daily-rewards-2612') }),
            semanal()
        ] });
        console.log('  medidor:', JSON.stringify(r.medidor.texto), '| bandas:', JSON.stringify(r.bandasEvento.map(b => b.texto)));
        comprobar(/14\/60 min/.test(r.medidor.texto || ''), 'el medidor mide el diario (14/60), no el evento', r.medidor.texto);
        comprobar(r.bandasEvento.some(b => /Sunset Reward Case/.test(b.texto)), 'el evento va en su banda');
        comprobar(r.bandasEvento.some(b => /Weekly Reward/.test(b.texto)), 'y el semanal en la suya');
        comprobar(!r.bandasEvento.some(b => /Daily Reward/.test(b.texto)), 'y el diario no sale como banda');
    }

    console.log(fallos ? `\n  FALLOS: ${fallos}` : '\n  TODO OK');
    process.exit(fallos ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
