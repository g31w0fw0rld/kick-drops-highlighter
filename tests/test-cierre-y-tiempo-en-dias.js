// DOS COSAS DEL 2026-11-29, LAS DOS SOBRE COMO SE DICE EL TIEMPO.
//
// A. A PARTIR DE 24 H, CON DIAS. El modal del drop en curso decia «Tiempo restante:
//    157h 22m» con la Sunset Drop (5558 de 15000 min), y el usuario pidio contarlo en
//    dias: «6d 13h 22m». Lo mismo el aviso al apuntar, que dice la misma cifra. Se usa
//    el fixture de `test-progreso-campanas` con el primer tramo cambiado a esas cifras:
//    el texto de Kick («157 h 22 min to unlock») y su barra (37%).
//
// B. EL 🎁 DEL AVISO DE CIERRE, SOLO DE LO QUE CIERRA EN ESE PLAZO. Kick ya media cada
//    recompensa contra su propio `ends_at` —a Twitch le faltaba eso, y es lo que se
//    reporto—, pero el 🎁 contaba lo ganado de TODA la tarjeta: con una campaña que
//    cierra en 63 h y otra del mismo juego que cierra en un mes, el aviso decia «🎁 1 sin
//    reclamar» de un premio que no se pierde en esas horas. Y de paso, el mismo aviso con
//    dias: «cierra en 2 d 15 h · te faltan 1d 11h».
//
// El control positivo de B es la tercera pasada: el premio ganado en la campaña que SI
// cierra pronto tiene que seguir contandose. Sin ella, un aviso que nunca dijera 🎁
// pasaria la segunda.
//
// Control negativo (tiene que salir en ROJO con el codigo publicado):
//   git show HEAD:kick-drops-highlighter.user.js > /tmp/pub.js
//   KICK_SCRIPT=/tmp/pub.js node tests/test-cierre-y-tiempo-en-dias.js
const { run, readFixture } = require('./harness');

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ahora = Date.now();

// ---- A. El fixture del drop en curso, con las cifras de la Sunset Drop ----
const FRAC = (5558 / 15000).toFixed(8);
const pane = readFixture('fixture-campaigns-progress.html')
    .replace(/0\.26666668/g, FRAC)
    .replace('scaleX(0.266667)', `scaleX(${(5558 / 15000).toFixed(6)})`)
    .replace('aria-valuetext="27%"', 'aria-valuetext="37%"')
    .replace(/>22\s+min to unlock</, '>157 h 22 min to unlock<');
const oculto = pane.replace(/PUBG: Battlegrounds/g, 'Rust').replace(/alt="PUBG[^"]*"/g, 'alt="Rust"');

const pubg = [{
    name: 'PGS 9 Drops', status: 'active', progress_units: 5558,
    starts_at: iso(ahora - 2 * hora), ends_at: iso(ahora + 32 * 24 * hora),
    category: { name: 'PUBG: Battlegrounds' }, organization: { name: 'KRAFTON' },
    rewards: [
        { id: 'pgs-1', name: 'PGS 9 Comic Boom (Spray)', required_units: 15000, image_url: 'a.png' },
        { id: 'pgs-2', name: 'PGS 9 Stay Focused (Emblem)', required_units: 5610, image_url: 'b.png' }
    ]
}];

// ---- B. Dos campañas del mismo juego y estudio: van a la misma tarjeta ----
const group = readFixture('fixture-group.html');
const rust = (finCorta, vistoCorta) => [
    {
        name: 'Rust Corta', status: 'active', progress_units: vistoCorta,
        starts_at: iso(ahora - 2 * hora), ends_at: iso(finCorta),
        category: { name: 'Rust' }, organization: { name: 'Facepunch Studios' },
        rewards: [
            { id: 'corta-1', name: 'Corta Barata', required_units: 30, image_url: 'c.png' },
            { id: 'corta-2', name: 'Corta Cara', required_units: 2100, image_url: 'd.png' }
        ]
    },
    {
        name: 'Rust Larga', status: 'active', progress_units: 120,
        starts_at: iso(ahora - 2 * hora), ends_at: iso(ahora + 30 * 24 * hora),
        category: { name: 'Rust' }, organization: { name: 'Facepunch Studios' },
        rewards: [{ id: 'larga-1', name: 'Larga Ganada', required_units: 60, image_url: 'e.png' }]
    }
];
const finCorta = ahora + 63 * hora + 30 * 60 * 1000;

(async () => {
    const fallos = [];

    // --- A ---
    const a = await run({
        url: 'https://kick.com/drops/campaigns',
        panels: [{ hidden: false, html: pane }, { hidden: true, html: oculto }],
        seed: { kick_drop_keywords: JSON.stringify(['pubg']) },
        waitMs: 17000,
        apiCampaigns: pubg, progress: pubg,
        hover: { sels: ['main li'], at: 11000 },
        clickDrop: { sel: 'main li', at: 14500 }
    });
    const tip = (a.tip.casos || [])[0];
    console.log(JSON.stringify({ aviso: tip && tip.texto, modal: a.modal.texto }, null, 2));
    if (!tip || !tip.visible) fallos.push('A: no salio el aviso al apuntar el drop en curso');
    else if (tip.texto !== 'Tiempo restante: 6d 13h 22m')
        fallos.push(`A: el aviso dice "${tip.texto}" (se esperaba "Tiempo restante: 6d 13h 22m")`);
    if (!a.modal.abierto) fallos.push('A: pulsar el drop no abrio el modal');
    else {
        const txt = a.modal.texto || '';
        ['Progreso: 5558 / 15000 min · 37%', 'Tiempo restante: 6d 13h 22m'].forEach(frag => {
            if (!txt.includes(frag)) fallos.push(`A: al modal le falta "${frag}" — dice: ${txt}`);
        });
    }

    // --- B: el 🎁 de la que cierra en un mes no entra en el aviso de la de 63 h ---
    const b = await run({
        url: 'https://kick.com/drops/campaigns',
        panels: [{ hidden: false, html: group }],
        waitMs: 16000,
        apiCampaigns: rust(finCorta, 0), progress: rust(finCorta, 0),
        seed: { kick_drop_keywords: JSON.stringify(['rust']) }
    });
    const tb = (b.active || []).find(c => /rust/i.test(c.title || ''));
    console.log(JSON.stringify({ B: tb ? { titulo: tb.title, badges: tb.badges, urgencia: tb.urgencia } : null }, null, 2));
    if (!tb) fallos.push('B: no hay tarjeta de Rust en abiertos');
    else {
        const badges = (tb.badges || []).join(' | ');
        if (!/Corta Cara/.test(badges) || !/Larga Ganada/.test(badges))
            fallos.push('B: la tarjeta no junta las dos campañas, asi que el caso no se reproduce: ' + badges);
        if (!tb.urgencia) fallos.push('B: sin linea de urgencia (la corta cierra en 63 h con todo pendiente)');
        else {
            if (!/2 d 15 h/.test(tb.urgencia)) fallos.push(`B: el cierre no va en dias: «${tb.urgencia}»`);
            if (!/1d 11h/.test(tb.urgencia)) fallos.push(`B: lo que falta no va en dias: «${tb.urgencia}»`);
            if (/🎁/.test(tb.urgencia))
                fallos.push(`B: cuenta el 🎁 de la campaña que cierra en un mes: «${tb.urgencia}»`);
        }
    }

    // --- C: control positivo, el 🎁 de la que SI cierra pronto sigue contando ---
    const c = await run({
        url: 'https://kick.com/drops/campaigns',
        panels: [{ hidden: false, html: group }],
        waitMs: 16000,
        apiCampaigns: rust(finCorta, 45), progress: rust(finCorta, 45),
        seed: { kick_drop_keywords: JSON.stringify(['rust']) }
    });
    const tc = (c.active || []).find(x => /rust/i.test(x.title || ''));
    console.log(JSON.stringify({ C: tc ? { urgencia: tc.urgencia } : null }, null, 2));
    if (!tc || !tc.urgencia) fallos.push('C: sin linea de urgencia');
    else if (!/🎁 1\b/.test(tc.urgencia))
        fallos.push(`C: el premio ganado en la que cierra pronto ya no se cuenta: «${tc.urgencia}»`);

    console.log(fallos.length ? 'FALLOS: ' + fallos.join(' | ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
