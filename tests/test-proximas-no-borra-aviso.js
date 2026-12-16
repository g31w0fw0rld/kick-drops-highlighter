// Pasar por PROXIMAS no puede borrar el aviso de un juego que tambien tiene una campaña
// ABIERTA (2026-12-13).
//
// El aviso es del JUEGO —su titulo es «Rust - Facepunch Studios»—, no de la campaña, y un
// juego con una abierta y una proxima a la vez escribe ese mismo titulo en las dos
// pestañas (lo cuenta el README). El escaneo de proximas borraba los avisos con ese
// titulo, asi que el de la abierta, ya visto, desaparecia; y al volver a abiertas se
// creaba de nuevo como NUEVO: 🔔 (1) y el pitido cada 5 s por algo que ya habias visto.
//
//   A. Sin API: el aviso visto sobrevive a abiertas → proximas → abiertas. El control es
//      el mismo viaje por CERRADAS, que nunca tocaba los avisos: si el A falla y el
//      control no, lo que lo rompe es proximas.
//   B. Con API (las dos campañas de Rust del extracto real de docs/, con las fechas
//      corridas a hoy): la abierta y la proxima del mismo juego; el aviso visto sigue
//      visto.
//   C. El proposito del borrado sigue en pie: un juego que SOLO tiene proxima, con un
//      aviso viejo sin ver, lo pierde al pasar por proximas. Sin esto, un arreglo que
//      dejara de borrar nada pasaria A y B.
const fs = require('fs');
const path = require('path');
const { run, readFixture } = require('./harness');
const group = readFixture('fixture-group.html');

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ahora = Date.now();
const TITULO = 'Rust - Facepunch Studios';

// Las dos de Rust del volcado real de /drops/campaigns.
const extracto = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'docs', 'api-drops-campaigns-extracto-2026-09.json'), 'utf8'));
const lista = Array.isArray(extracto) ? extracto : (extracto.data || []);
const deRust = n => JSON.parse(JSON.stringify(lista.find(c => c.name === n)));
const abierta = Object.assign(deRust('Kick + Rust Wallpaper Pack'),
    { status: 'active', starts_at: iso(ahora - 2 * hora), ends_at: iso(ahora + 80 * hora) });
const proxima = Object.assign(deRust('Team Willjum + Sinks Crossbow'),
    { status: 'upcoming', starts_at: iso(ahora + 48 * hora), ends_at: iso(ahora + 300 * hora) });

// El dataSnapshot que el script calcula para la abierta (ver buildDataSnapshot): sus
// recompensas por nombre, con minutos y las fechas de la campaña. Sembrado tal cual, el
// aviso arranca visto y SIN cambios; cualquier otra cosa lo encenderia al cargar.
const snapshotDe = (c) => JSON.stringify({
    drops: c.rewards.map(r => ({ name: r.name, minutes: r.required_units,
        starts_at: c.starts_at, ends_at: c.ends_at }))
        .sort((a, b) => a.name.localeCompare(b.name))
});
const aviso = (extra) => [Object.assign({ id: 'drop-match-0-active', title: TITULO,
    key: TITULO + '|drop-match-0-active', status: 'active',
    seen: true, changed: false, createdAt: ahora, updatedAt: ahora }, extra)];

const viaje = (por) => [
    { url: 'https://kick.com/drops/' + por, html: por === 'coming-soon' ? group : '', at: 7000 },
    { url: 'https://kick.com/drops/campaigns', html: group, at: 14000 }
];
const avisosDe = r => JSON.parse(r.stored.kick_drop_notifications || '[]')
    .filter(n => n.title === TITULO);

(async () => {
    const base = { url: 'https://kick.com/drops/campaigns', panels: [{ hidden: false, html: group }],
        waitMs: 22000 };
    const sinApi = await run({ ...base, navigateTo: viaje('coming-soon'),
        seed: { kick_drop_keywords: JSON.stringify(['rust']),
                kick_drop_notifications: JSON.stringify(aviso({ dataSnapshot: '' })) } });
    const control = await run({ ...base, navigateTo: viaje('expired'),
        seed: { kick_drop_keywords: JSON.stringify(['rust']),
                kick_drop_notifications: JSON.stringify(aviso({ dataSnapshot: '' })) } });
    const conApi = await run({ ...base, navigateTo: viaje('coming-soon'),
        apiCampaigns: [abierta, proxima],
        seed: { kick_drop_keywords: JSON.stringify(['rust']),
                kick_drop_notifications: JSON.stringify(aviso({ dataSnapshot: snapshotDe(abierta) })) } });
    // C: solo la proxima, y el aviso viejo SIN ver. Se arranca ya en proximas.
    const soloProxima = await run({ url: 'https://kick.com/drops/coming-soon',
        panels: [{ hidden: false, html: group }], waitMs: 12000,
        apiCampaigns: [proxima],
        seed: { kick_drop_keywords: JSON.stringify(['rust']),
                kick_drop_notifications: JSON.stringify(aviso({ seen: false, changed: true, dataSnapshot: '' })) } });

    const resumen = (r) => ({ solapa: r.tabLabels.notifs,
        avisos: avisosDe(r).map(n => ({ visto: !!n.seen, cambio: !!n.changed, recreado: n.createdAt > ahora })) });
    console.log(JSON.stringify({ sinApi: resumen(sinApi), control: resumen(control),
        conApi: resumen(conApi), soloProxima: resumen(soloProxima) }, null, 2));

    const fallos = [];
    const sigueVisto = (r, caso) => {
        const a = avisosDe(r);
        if (a.length !== 1) fallos.push(caso + ': ' + a.length + ' avisos de Rust (se esperaba 1)');
        else if (!a[0].seen || a[0].createdAt > ahora)
            fallos.push(caso + ': el aviso visto volvio como nuevo (visto=' + a[0].seen + ')');
        if (!/\(0\)/.test(r.tabLabels.notifs || '')) fallos.push(caso + ': la solapa dice ' + r.tabLabels.notifs);
    };
    sigueVisto(control, 'control por cerradas');
    sigueVisto(sinApi, 'A sin API por proximas');
    sigueVisto(conApi, 'B con API por proximas');
    if (avisosDe(soloProxima).length !== 0)
        fallos.push('C: el aviso viejo de un juego solo en proximas no se borro');

    console.log(fallos.length ? 'FALLOS: ' + fallos.join(' | ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
