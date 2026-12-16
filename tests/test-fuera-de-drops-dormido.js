// FUERA DE /drops EL SCRIPT SE QUEDA DORMIDO (2026-12-13).
//
// Kick navega sin recargar, asi que desde /drops se llega a un canal —la barra lateral,
// el inicio— con el script vivo. Y alli seguia haciendo lo suyo: el panel encima del
// directo, el pitido cada 5 s por un aviso de drops, y sobre todo la recarga de los 15
// minutos, que cortaba el directo que estabas viendo.
//
//   - Antes de salir, el caso tiene que valer: panel visible y el pitido sonando (el
//     escaneo de la fixture crea el aviso de Rust como nuevo).
//   - En /xqc: panel escondido, ni un pitido mas, y la recarga no navega.
//   - De vuelta en /drops/campaigns: panel visible, el pitido vuelve, y la recarga SI
//     navega. Lo ultimo es el control positivo: sin el, un disparo que no hiciera nada
//     pasaria por un arreglo.
const { run, readFixture } = require('./harness');
const group = readFixture('fixture-group.html');

const QUINCE_MIN = 15 * 60 * 1000;

(async () => {
    const r = await run({
        url: 'https://kick.com/drops/campaigns',
        panels: [{ hidden: false, html: group }],
        navigateTo: [
            { url: 'https://kick.com/xqc', html: '', at: 8000 },
            { url: 'https://kick.com/drops/campaigns', html: group, at: 22000 }
        ],
        intervaloManual: QUINCE_MIN,
        dispararIntervalos: [15000, 29000],
        snapAt: { antes: 7500, fuera: 9000, fueraTarde: 21000, vuelta: 24000 },
        waitMs: 32000
    });
    const s = r.snaps;
    console.log(JSON.stringify({
        fotos: Object.fromEntries(Object.entries(s).map(([k, v]) =>
            [k, { ruta: v.ruta, panel: v.panelVisible, pitidos: v.pitidos }])),
        disparos: r.disparos,
        pitidosAlFinal: r.beeps
    }));

    const fallos = [];
    // El caso tiene que valer antes de mirar nada.
    if (!s.antes || s.antes.panelVisible !== true) fallos.push('antes de salir el panel no se veia: el caso no vale');
    if (!s.antes || !(s.antes.pitidos > 0)) fallos.push('antes de salir no sonaba nada: el caso no vale');
    if (r.disparos.length !== 2) fallos.push('no se capturo la recarga de los 15 minutos (disparos: ' + r.disparos.length + ')');

    // Fuera.
    if (s.fuera && s.fuera.ruta !== '/xqc') fallos.push('la navegacion a /xqc no llego (ruta ' + (s.fuera && s.fuera.ruta) + ')');
    if (!s.fuera || s.fuera.panelVisible !== false) fallos.push('en /xqc el panel sigue a la vista');
    if (s.fuera && s.fueraTarde && s.fueraTarde.pitidos > s.fuera.pitidos)
        fallos.push(`en /xqc siguio pitando: ${s.fuera.pitidos} -> ${s.fueraTarde.pitidos} en 12 s`);
    const dFuera = r.disparos.find(d => d.ruta === '/xqc');
    if (!dFuera) fallos.push('no hubo disparo de la recarga estando en /xqc');
    else if (dFuera.recargas > 0) fallos.push('en /xqc la recarga de los 15 minutos navego: cortaria el directo');

    // De vuelta.
    if (!s.vuelta || s.vuelta.panelVisible !== true) fallos.push('de vuelta en /drops el panel no reaparecio');
    if (s.fueraTarde && !(r.beeps > s.fueraTarde.pitidos)) fallos.push('de vuelta en /drops el pitido no volvio con el aviso pendiente');
    const dVuelta = r.disparos.find(d => d.ruta === '/drops/campaigns');
    if (!dVuelta) fallos.push('no hubo disparo de la recarga de vuelta en /drops');
    else if (dVuelta.recargas !== 1) fallos.push('de vuelta en /drops la recarga no navego (control positivo)');

    console.log(fallos.length ? 'FALLOS:\n- ' + fallos.join('\n- ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
