// LA API DE CAMPAÑAS SE REINTENTA, Y SI NO CONTESTA EL PANEL LO DICE (2026-12-13).
//
// Se pide una vez por carga, y las pestañas de Kick ya no recargan: un 503 suelto dejaba
// el panel sin proximas, sin cerradas y sin lo que pide cada recompensa hasta la recarga
// de los 15 minutos, y sin decir nada. Ahora se reintenta tres veces con espera creciente
// (2, 5 y 12 s) y, si sigue sin contestar, sale un aviso en el panel como el del
// inventario.
//
//   A. La API no contesta nunca: cuatro peticiones, tres «reintento» en la consola, y el
//      aviso escondido mientras se reintenta y a la vista al rendirse.
//   B. La API falla dos veces y vuelve: la proxima de Rust —que en la pestaña de
//      campañas solo puede salir de la API— llega al panel, y no hay aviso.
//   C. Control: la API contesta a la primera. Una peticion, ni un reintento, sin aviso.
//      Sin este caso, un script que pidiera de mas o avisara siempre pasaria A.
//
// Las campañas son las dos de Rust del extracto real de docs/, con las fechas corridas.
const fs = require('fs');
const path = require('path');
const { run } = require('./harness');

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ahora = Date.now();
const extracto = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'docs', 'api-drops-campaigns-extracto-2026-09.json'), 'utf8'));
const lista = Array.isArray(extracto) ? extracto : (extracto.data || []);
const deRust = n => JSON.parse(JSON.stringify(lista.find(c => c.name === n)));
const API = [
    Object.assign(deRust('Kick + Rust Wallpaper Pack'),
        { status: 'active', starts_at: iso(ahora - 2 * hora), ends_at: iso(ahora + 80 * hora) }),
    Object.assign(deRust('Team Willjum + Sinks Crossbow'),
        { status: 'upcoming', starts_at: iso(ahora + 48 * hora), ends_at: iso(ahora + 300 * hora) })
];

const reintentos = r => r.logs.filter(l => /\/drops\/campaigns no contesto .*reintento \d de 3/.test(l)).length;
const rendido = r => r.logs.some(l => /\/drops\/campaigns no contesto .*tras 3 reintentos/.test(l));
const avisoFinal = r => (r.snaps.final || {}).avisoApi;

(async () => {
    const fallos = [];
    // La pestaña de campañas VACIA: si la fixture trae el grupo de Rust, la proxima no
    // entra en el panel —es una sub-campaña de un grupo que ya esta delante—, y entonces
    // no hay manera de ver si la API llego.
    const base = { url: 'https://kick.com/drops/campaigns', panels: [{ hidden: false, html: '' }] };

    // A. Nunca contesta.
    const a = await run(Object.assign({}, base, {
        apiCampaigns: null, snapAt: { reintentando: 12000, final: 23000 }, waitMs: 24000 }));
    console.log(JSON.stringify({ caso: 'A nunca contesta', pedidas: a.campanasPedidasEn,
        reintentos: reintentos(a), rendido: rendido(a),
        avisoReintentando: a.snaps.reintentando.avisoApi, avisoFinal: avisoFinal(a) }));
    if (a.campanasPedidasEn.length !== 4) fallos.push(`A: ${a.campanasPedidasEn.length} peticiones, se esperaban 4 (una y tres reintentos)`);
    if (reintentos(a) !== 3) fallos.push(`A: ${reintentos(a)} avisos de reintento en la consola, se esperaban 3`);
    if (!rendido(a)) fallos.push('A: la consola no dice que se rindio');
    // Las esperas crecen: cada hueco mayor que el anterior.
    const huecos = a.campanasPedidasEn.slice(1).map((t, i) => t - a.campanasPedidasEn[i]);
    if (!(huecos.length === 3 && huecos[0] < huecos[1] && huecos[1] < huecos[2]))
        fallos.push('A: la espera entre reintentos no crece: ' + JSON.stringify(huecos));
    if (a.snaps.reintentando.avisoApi) fallos.push('A: el aviso salio mientras aun se reintentaba');
    if (!avisoFinal(a)) fallos.push('A: al rendirse no hay aviso en el panel');
    else if (!/API de campañas no contestó/.test(avisoFinal(a))) fallos.push('A: el aviso no dice lo que es: ' + avisoFinal(a));

    // B. Falla dos veces y vuelve.
    const b = await run(Object.assign({}, base, {
        apiCampaigns: API, apiFallos: 2, snapAt: { final: 15000 }, waitMs: 16000 }));
    const proximas = b.upcoming.map(c => c.title);
    console.log(JSON.stringify({ caso: 'B vuelve al tercer intento', pedidas: b.campanasPedidasEn,
        reintentos: reintentos(b), proximas, avisoFinal: avisoFinal(b) }));
    if (b.campanasPedidasEn.length !== 3) fallos.push(`B: ${b.campanasPedidasEn.length} peticiones, se esperaban 3`);
    if (!proximas.some(t => /Rust/.test(t))) fallos.push('B: la proxima de Rust no llego al panel tras volver la API');
    if (avisoFinal(b)) fallos.push('B: queda el aviso con la API ya de vuelta');

    // C. Control: contesta a la primera.
    const c = await run(Object.assign({}, base, {
        apiCampaigns: API, snapAt: { final: 11000 }, waitMs: 12000 }));
    console.log(JSON.stringify({ caso: 'C control', pedidas: c.campanasPedidasEn,
        reintentos: reintentos(c), proximas: c.upcoming.map(x => x.title), avisoFinal: avisoFinal(c) }));
    if (c.campanasPedidasEn.length !== 1) fallos.push(`C: ${c.campanasPedidasEn.length} peticiones con la API sana`);
    if (reintentos(c)) fallos.push('C: hubo reintentos con la API sana');
    if (avisoFinal(c)) fallos.push('C: aviso de API caida con la API sana');
    if (!c.upcoming.some(x => /Rust/.test(x.title))) fallos.push('C: la proxima de Rust no llego: el caso no vale');

    console.log(fallos.length ? 'FALLOS:\n- ' + fallos.join('\n- ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
