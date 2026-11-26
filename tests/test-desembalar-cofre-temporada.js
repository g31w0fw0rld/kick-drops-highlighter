// LO QUE SUELTA UN COFRE DE TEMPORADA, DADO POR VISTO (2026-11-26).
//
// Al cobrar un cofre, lo que toca queda «en caja» en Kick (`GET /v1/rewards/boxed`) hasta
// que entras en /drops/rewards: alli la pagina lo desembala con su animacion y llama a
// `POST /v1/rewards/mark-unboxed` con `{ ids }`. El usuario pidio que, al cobrarse un cofre
// de temporada, se mirara alli para que su premio quedara visto. El script lo hace sin ir a
// la pestaña: pide las cajas y marca las del cofre.
//
// Las formas son las del 2026-11-26, leidas en la pagina: el reto «Sunset Reward Case»
// cobrado trae `winner: { id, thumbnail_url, card_url: "" }`, y en la lista de recompensas
// lo que solto ese cofre lleva `source: "gamification_reward_chest"`, `source_label` con
// el nombre del cofre y `reward_id` igual al `winner.id` («Palm Retro»). Una caja LLENA no
// se ha visto —ese dia estaba vacia—: por eso se prueban las tres señales por separado.
//
// Casos:
//   A. cofre de temporada cobrado, una caja suya y otra de un drop: se marca SOLO la suya,
//      con POST y JSON, y el cobro queda apuntado;
//   B. el mismo cobro ya apuntado: ni se piden las cajas;
//   C. sin la casilla: no se toca nada (es una escritura en tu cuenta);
//   D. el que se cobro es el DIARIO y el evento sigue en curso: nada;
//   E. una caja sin `source` pero con el `reward_id` del ganador: se marca; otra sin
//      ninguna señal, no;
//   F. una caja que solo casa por la miniatura: se marca;
//   G. caja vacia con un cobro de hace una hora: se lee una vez y se apunta, sin reintento;
//   H. cobro de hace un momento y la caja aun vacia: se reintenta UNA vez y entonces se marca;
//   I. Kick rechaza el POST: el cobro NO se apunta, para intentarlo con los retos siguientes.
//
// Control negativo (tiene que salir en ROJO con el codigo publicado):
//   git show HEAD:kick-drops-highlighter.user.js > /tmp/pub.js
//   KICK_SCRIPT=/tmp/pub.js node tests/test-desembalar-cofre-temporada.js
const { run, readFixture } = require('./harness');

const panel = readFixture('fixture-claimed-panel.html');
const progress = [{
    name: 'Kick + Rust Wallpaper Pack', progress_units: 180,
    rewards: [{ id: 'r1', name: 'Kick + Rust Wallpaper Logo', image_url: 'drops/reward-image/a.png', claimed: true, required_units: 60 }]
}];

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ventana = () => ({ starts_at: iso(Date.now() - 6 * hora), ends_at: iso(Date.now() + 6 * hora) });

const MINIATURA = 'https://files.kick.com/public/rewards/thumbnails/01a1bf07-a6e1-7c05-98b5-248e05e3dd3e.webp';
const GANADOR = '01a1bf07-c241-7823-b177-9a55864dac18';

const diario = (extra = {}) => ({
    id: '019f1226-diario', name: 'Daily Reward', recurrence: 'daily', featured: false, status: 'in_progress',
    animations: { idle_url: 'https://static.kick.com/rewards/daily-rewards/idle', unbox_url: 'https://static.kick.com/rewards/daily-rewards/unbox' },
    condition: { type: 'watch_time_minutes', progress: 4, threshold: 60 },
    window: ventana(), ...extra
});
const sunset = (extra = {}) => ({
    id: '019f9999-sunset', name: 'Sunset Reward Case', recurrence: 'daily', featured: true, status: 'in_progress',
    animations: { idle_url: 'https://static.kick.com/rewards/gta-vi-2611/idle', unbox_url: 'https://static.kick.com/rewards/gta-vi-2611/unbox' },
    condition: { type: 'watch_time_minutes', progress: 30, threshold: 180 },
    window: ventana(), ...extra
});
const cobrado = (haceMs) => ({
    status: 'claimed', claimed_at: iso(Date.now() - haceMs),
    condition: { type: 'watch_time_minutes', progress: 180, threshold: 180 },
    winner: { id: GANADOR, rarity: 'uncommon', card_url: '', thumbnail_url: MINIATURA }
});

const cajaDelCofre = { id: 'caja-palm', reward_id: GANADOR, source: 'gamification_reward_chest', source_label: 'Sunset Reward Case', display_label: 'Palm Retro', type: 'emote', thumbnail_url: MINIATURA };
const cajaDeDrop = { id: 'caja-drop', reward_id: 'otro', source: 'drops', source_label: 'Daily Drop', display_label: 'Side Quest', type: 'emote', thumbnail_url: 'https://files.kick.com/public/rewards/thumbnails/side-quest.webp' };

const base = { url: 'https://kick.com/drops/claimed', panels: [{ hidden: false, html: panel }], progress, waitMs: 12000,
    seed: { kick_show_hide_inventory_expired: true } };

let fallos = 0;
const comprobar = (ok, msg, extra) => {
    console.log((ok ? '  ok    ' : '  FALLA ') + msg + (ok || extra === undefined ? '' : ` -> ${JSON.stringify(extra)}`));
    if (!ok) fallos++;
};
const apuntados = (r) => { try { return JSON.parse(r.stored.kick_drops_unboxed_claims || '[]'); } catch (e) { return []; } };

(async () => {
    // A.
    console.log('\n=== A. cofre cobrado, una caja suya y otra de un drop ===');
    const evA = sunset(cobrado(hora));
    const a = await run({ ...base, challenges: [diario(), evA], cajas: { boxed: [cajaDelCofre, cajaDeDrop] } });
    comprobar(a.cajasPedidas === 1, 'se piden las cajas una vez', a.cajasPedidas);
    comprobar(a.desembalados.length === 1, 'y se marca una vez', a.desembalados);
    const postA = a.desembalados[0] || {};
    comprobar(postA.metodo === 'POST' && /application\/json/.test(postA.tipo), 'con POST y cuerpo JSON', postA);
    comprobar(JSON.stringify((postA.cuerpo || {}).ids) === '["caja-palm"]', 'solo la caja del cofre, no la del drop', postA.cuerpo);
    comprobar(apuntados(a).includes(evA.id + '|' + evA.claimed_at), 'el cobro queda apuntado', apuntados(a));

    // B.
    console.log('\n=== B. el mismo cobro, ya apuntado ===');
    const evB = sunset(cobrado(hora));
    const b = await run({ ...base, challenges: [diario(), evB], cajas: { boxed: [cajaDelCofre] },
        seed: { ...base.seed, kick_drops_unboxed_claims: JSON.stringify([evB.id + '|' + evB.claimed_at]) } });
    comprobar(b.cajasPedidas === 0 && b.desembalados.length === 0, 'ni se piden las cajas', { pedidas: b.cajasPedidas, post: b.desembalados });

    // C.
    console.log('\n=== C. sin la casilla ===');
    const c = await run({ ...base, challenges: [diario(), sunset(cobrado(hora))], cajas: { boxed: [cajaDelCofre] },
        seed: { kick_show_hide_inventory_expired: false } });
    comprobar(c.cajasPedidas === 0 && c.desembalados.length === 0, 'no se toca nada', { pedidas: c.cajasPedidas, post: c.desembalados });

    // D.
    console.log('\n=== D. cobrado el diario, el evento en curso ===');
    const d = await run({ ...base, challenges: [diario({ status: 'claimed', claimed_at: iso(Date.now() - hora),
        winner: { id: 'card', card_url: 'https://files.kick.com/chat/emotes/cards/x.png', thumbnail_url: 'https://files.kick.com/chat/emotes/shields/x.png' } }), sunset()],
        cajas: { boxed: [cajaDelCofre] } });
    comprobar(d.cajasPedidas === 0 && d.desembalados.length === 0, 'el diario no cuenta: nada', { pedidas: d.cajasPedidas, post: d.desembalados });

    // E.
    console.log('\n=== E. sin `source`: manda el reward_id del ganador ===');
    const sinFuente = { id: 'caja-sin-fuente', reward_id: GANADOR, display_label: 'Palm Retro', type: 'emote', thumbnail_url: 'https://files.kick.com/otra/ruta.webp' };
    const ajena = { id: 'caja-ajena', reward_id: 'nada', display_label: 'Otra', type: 'emote', thumbnail_url: 'https://files.kick.com/public/rewards/thumbnails/otra.webp' };
    const e = await run({ ...base, challenges: [diario(), sunset(cobrado(hora))], cajas: { boxed: [sinFuente, ajena] } });
    comprobar(JSON.stringify(((e.desembalados[0] || {}).cuerpo || {}).ids) === '["caja-sin-fuente"]', 'se marca la del ganador y no la ajena', e.desembalados);

    // F.
    console.log('\n=== F. solo casa la miniatura ===');
    const porImagen = { id: 'caja-imagen', display_label: 'Palm Retro', type: 'emote', thumbnail_url: MINIATURA + '?v=2' };
    const f = await run({ ...base, challenges: [diario(), sunset(cobrado(hora))], cajas: { boxed: [porImagen] } });
    comprobar(JSON.stringify(((f.desembalados[0] || {}).cuerpo || {}).ids) === '["caja-imagen"]', 'se marca por la miniatura', f.desembalados);

    // G.
    console.log('\n=== G. caja vacia, cobro de hace una hora ===');
    const evG = sunset(cobrado(hora));
    const g = await run({ ...base, challenges: [diario(), evG], cajas: { boxed: [] } });
    comprobar(g.cajasPedidas === 1 && g.desembalados.length === 0, 'se lee una vez y no se marca nada', { pedidas: g.cajasPedidas, post: g.desembalados });
    comprobar(apuntados(g).includes(evG.id + '|' + evG.claimed_at), 'y el cobro se apunta para no volver a preguntar', apuntados(g));

    // H.
    console.log('\n=== H. recien cobrado, la caja llega tarde ===');
    const h = await run({ ...base, waitMs: 30000, challenges: [diario(), sunset(cobrado(60 * 1000))],
        cajas: { boxed: (n) => (n === 1 ? [] : [cajaDelCofre]) } });
    comprobar(h.cajasPedidas === 2, 'se reintenta una vez', h.cajasPedidas);
    comprobar(JSON.stringify(((h.desembalados[0] || {}).cuerpo || {}).ids) === '["caja-palm"]', 'y a la segunda se marca', h.desembalados);

    // I.
    console.log('\n=== I. Kick rechaza el POST ===');
    const evI = sunset(cobrado(hora));
    const i = await run({ ...base, challenges: [diario(), evI], cajas: { boxed: [cajaDelCofre], marcar: 500 } });
    comprobar(i.desembalados.length === 1, 'se intenta', i.desembalados.length);
    comprobar(!apuntados(i).includes(evI.id + '|' + evI.claimed_at), 'pero el cobro NO se apunta', apuntados(i));

    console.log(fallos ? `\n  ${fallos} FALLAN` : '\n  todo en verde');
    process.exit(fallos ? 1 : 0);
})();
