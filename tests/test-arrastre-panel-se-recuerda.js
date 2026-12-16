// EL PANEL ARRASTRADO SE QUEDA DONDE LO DEJASTE AL CAMBIAR DE PESTAÑA (2026-12-13).
//
// Las pestañas de Kick ya no recargan, y cada cambio rehace el panel (buildPanel): antes
// volvia a su esquina —arriba a la derecha— aunque lo hubieras movido, y cada vuelta
// añadia al documento otro mousemove y otro mouseup que retenian el panel viejo. Ahora
// los dos listeners se enganchan una vez y la posicion se recuerda en memoria.
//
//   A. Se arrastra el panel a (200, 150) y se pasa de campañas a proximas: el panel
//      rehecho sigue en (200, 150).
//   B. Control: el mismo viaje sin arrastrar. El panel rehecho esta en su esquina, sin
//      `left`: lo que se ve en A es del arrastre y no de algo que pinte siempre ahi.
const { run, readFixture } = require('./harness');
const group = readFixture('fixture-group.html');

const base = {
    url: 'https://kick.com/drops/campaigns',
    panels: [{ hidden: false, html: group }],
    apiCampaigns: [],
    navigateTo: [{ url: 'https://kick.com/drops/coming-soon', html: '', at: 8000 }],
    snapAt: { arrastrado: 7000, rehecho: 13000 },
    waitMs: 14000
};

(async () => {
    const fallos = [];

    const a = await run(Object.assign({}, base, { arrastrar: { at: 6000, desde: [100, 50], hasta: [300, 200] } }));
    console.log(JSON.stringify({ caso: 'A arrastrado', antes: a.snaps.arrastrado.posPanel,
        despues: a.snaps.rehecho.posPanel, ruta: a.snaps.rehecho.ruta, arnes: a.logs.filter(l => /^arnes:/.test(l)) }));
    if ((a.snaps.arrastrado.posPanel || {}).left !== '200px' || (a.snaps.arrastrado.posPanel || {}).top !== '150px')
        fallos.push('A: el arrastre no movio el panel: el caso no vale (' + JSON.stringify(a.snaps.arrastrado.posPanel) + ')');
    if (a.snaps.rehecho.ruta !== '/drops/coming-soon') fallos.push('A: no se llego a cambiar de pestaña');
    const p = a.snaps.rehecho.posPanel || {};
    if (p.left !== '200px' || p.top !== '150px')
        fallos.push('A: al rehacerse en proximas el panel volvio a su sitio (' + JSON.stringify(p) + ')');

    const b = await run(base);
    console.log(JSON.stringify({ caso: 'B sin arrastrar', despues: b.snaps.rehecho.posPanel }));
    if ((b.snaps.rehecho.posPanel || {}).left) fallos.push('B: sin arrastrar el panel ya lleva `left`: A no prueba nada');

    console.log(fallos.length ? 'FALLOS:\n- ' + fallos.join('\n- ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
