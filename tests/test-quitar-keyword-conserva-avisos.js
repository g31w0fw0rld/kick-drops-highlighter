// BORRAR UNA KEYWORD NO SE LLEVA LOS AVISOS QUE OTRA SIGUE CUBRIENDO (2026-12-13).
//
// El chip de una keyword borraba todo aviso cuyo TITULO la contuviera. Con «rust» y
// «facepunch», quitar «rust» se llevaba el aviso de «Rust - Facepunch Studios», que
// «facepunch» sigue cubriendo; al siguiente escaneo volvia a nacer como NUEVO, con su
// 🔔 y su pitido. Ahora la purga es la de la edicion en bloque: se queda lo que casa con
// la lista que QUEDA.
//
//   A. Se quita «rust»: el aviso de Rust - Facepunch se queda (lo cubre «facepunch»), y
//      el de Rust Console - Double Eleven se va (no lo cubre nada). Lo segundo es el
//      control de que la purga sigue haciendo su trabajo: un arreglo que no borrara
//      nada pasaria la primera mitad.
//   B. Control: el mismo arranque sin tocar las keywords. Los dos avisos siguen ahi, o
//      sea que lo que se ve en A es del borrado y no del escaneo.
//
// Pagina de campañas vacia y API sin campañas, para que ningun escaneo cree ni borre
// avisos por su cuenta: lo unico que los toca es el chip.
const { run } = require('./harness');

const ahora = Date.now();
const aviso = (title) => ({ id: 'drop-match-0-active', title, key: title + '|drop-match-0-active',
    status: 'active', seen: false, changed: true, createdAt: ahora, updatedAt: ahora });
const CUBIERTO = 'Rust - Facepunch Studios';
const HUERFANO = 'Rust Console Edition - Double Eleven';

const base = {
    url: 'https://kick.com/drops/campaigns',
    panels: [{ hidden: false, html: '' }],
    apiCampaigns: [],
    seed: {
        kick_drop_keywords: JSON.stringify(['rust', 'facepunch']),
        kick_drop_notifications: JSON.stringify([aviso(CUBIERTO), aviso(HUERFANO)])
    },
    waitMs: 11000
};
const titulos = r => JSON.parse(r.stored.kick_drop_notifications || '[]').map(n => n.title);
const keywords = r => JSON.parse(r.stored.kick_drop_keywords || '[]');

(async () => {
    const fallos = [];

    const a = await run(Object.assign({}, base, { quitarKeyword: { kw: 'rust', at: 8000 } }));
    console.log(JSON.stringify({ caso: 'A quitar rust', keywords: keywords(a), avisos: titulos(a),
        arnes: a.logs.filter(l => /^arnes:/.test(l)) }));
    if (JSON.stringify(keywords(a)) !== '["facepunch"]')
        fallos.push('A: la keyword no se borro (' + JSON.stringify(keywords(a)) + '): el caso no probo nada');
    // La pregunta sale con la keyword dentro: desde el 2026-12-14 va entera en el i18n
    // con {kw}, y un hueco sin rellenar se veria aqui tal cual.
    const PREGUNTA = 'arnes: pregunta «¿Eliminar la keyword "rust"?»';
    if (!a.logs.includes(PREGUNTA))
        fallos.push('A: la pregunta no sale como se espera: ' + JSON.stringify(a.logs.filter(l => /^arnes: pregunta/.test(l))));
    if (!titulos(a).includes(CUBIERTO)) fallos.push('A: se borro el aviso que «facepunch» sigue cubriendo');
    if (titulos(a).includes(HUERFANO)) fallos.push('A: el aviso que ya no cubre ninguna keyword no se borro');

    const b = await run(base);
    console.log(JSON.stringify({ caso: 'B control sin tocar', keywords: keywords(b), avisos: titulos(b) }));
    if (!titulos(b).includes(CUBIERTO) || !titulos(b).includes(HUERFANO))
        fallos.push('B: sin tocar las keywords ya falta un aviso: el escaneo los borra y A no prueba el chip');

    console.log(fallos.length ? 'FALLOS:\n- ' + fallos.join('\n- ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
