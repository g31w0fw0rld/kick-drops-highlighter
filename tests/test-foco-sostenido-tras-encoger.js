// AL LLEGAR DESDE OTRA PESTAÑA, EL TITULO SE SOSTIENE AUNQUE LA PAGINA ENCOJA.
//
// Reportado el 2026-12-12: pulsar «Special Events - KICK» en el panel estando en otra
// pestaña dejaba la pagina una sub-campaña mas abajo. Medido en el navegador: el scroll
// suave se llama con la pagina a 7301 px y un cuarto de segundo despues encoge a 6781
// —520 px menos POR ENCIMA del titulo, las baldosas reclamadas que escondemos al llegar
// /drops/progress—, y el scroll acaba donde estaba el titulo antes. Ahora, unos segundos
// despues del scroll, si el titulo se mueve dentro de la pagina se vuelve a apuntar a el.
//
// jsdom no hace layout, asi que el encogimiento se finge: despues del primer scroll, el
// getBoundingClientRect del titulo pasa de 0 a -520, que es lo que mide el navegador
// cuando lo de encima desaparece.
//
//   A. encoge a los 300 ms: hay un segundo scroll, al MISMO titulo, arriba y con margen;
//   B. control: sin encoger hay un scroll y solo uno —nada de reapuntar en bucle—;
//   C. si mueves la rueda antes de que encoja, se suelta: un scroll y solo uno;
//   D. si encoge pasada la ventana (8 s), tampoco se toca: ya no es el asentarse.
//
// CONTROL DE SENSIBILIDAD:
//     git show HEAD:kick-drops-highlighter.user.js > /tmp/pub.js
//     KICK_SCRIPT=/tmp/pub.js node tests/test-foco-sostenido-tras-encoger.js
// Con 1.3.42, A falla: un solo scroll, y el titulo se queda donde lo dejo el encogimiento.
const { run, readFixture } = require('./harness');
const panel = readFixture('fixture-expired-panel.html');

const ENCOGE = -520;
const encoger = (el) => {
    el.getBoundingClientRect = () => ({
        top: ENCOGE, bottom: ENCOGE + 20, left: 0, right: 0, width: 0, height: 20, x: 0, y: ENCOGE
    });
};

const llegar = ({ encogeMs = null, ruedaMs = null, waitMs = 9000 }) => run({
    url: 'https://kick.com/drops/expired',
    panels: [{ hidden: false, html: panel }],
    waitMs,
    seed: {
        kick_drop_keywords: JSON.stringify(['kick']),
        kick_drops_focus_target: JSON.stringify({
            title: 'KICK - 11 expired drops', status: 'expired', panel: true, ts: Date.now()
        })
    },
    alScroll: (w, el, n) => {
        if (n !== 0) return;
        if (ruedaMs !== null) setTimeout(() => w.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 40 })), ruedaMs);
        if (encogeMs !== null) setTimeout(() => encoger(el), encogeMs);
    }
});

(async () => {
    const fallos = [];

    const a = await llegar({ encogeMs: 300 });
    console.log(JSON.stringify({ caso: 'A encoge', scrolls: a.scrolls, detalles: a.scrollDetalles }));
    if (a.scrolls.length === 0) fallos.push('A: no hubo ni el primer scroll (el fixture no da para el caso)');
    else if (a.scrolls.length !== 2) fallos.push(`A: se esperaban 2 scrolls (llegar y reapuntar), hubo ${a.scrolls.length}`);
    else {
        if (a.scrolls[1] !== a.scrolls[0]) fallos.push(`A: el segundo scroll fue a otro sitio: «${a.scrolls[1]}» y no «${a.scrolls[0]}»`);
        const d = a.scrollDetalles[1];
        if (d.block !== 'start') fallos.push(`A: el segundo scroll centra el titulo (block=${d.block})`);
        if (!d.margenArriba) fallos.push('A: el segundo scroll va sin scroll-margin-top');
    }

    const b = await llegar({});
    console.log(JSON.stringify({ caso: 'B sin encoger', scrolls: b.scrolls }));
    if (b.scrolls.length !== 1) fallos.push(`B: sin encoger hubo ${b.scrolls.length} scrolls y tenia que haber 1`);

    const c = await llegar({ encogeMs: 300, ruedaMs: 100 });
    console.log(JSON.stringify({ caso: 'C rueda y despues encoge', scrolls: c.scrolls }));
    if (c.scrolls.length !== 1) fallos.push(`C: tras mover la rueda hubo ${c.scrolls.length} scrolls: se reapunto contra el usuario`);

    const d = await llegar({ encogeMs: 9000, waitMs: 12000 });
    console.log(JSON.stringify({ caso: 'D encoge pasada la ventana', scrolls: d.scrolls }));
    if (d.scrolls.length !== 1) fallos.push(`D: encogiendo a los 9 s hubo ${d.scrolls.length} scrolls y tenia que haber 1`);

    console.log(fallos.length ? '\nFALLOS:\n  ' + fallos.join('\n  ') : '\nTODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
