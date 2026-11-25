// KICK RENUMERO LOS ENCABEZADOS DE LA TARJETA (visto el 2026-11-24).
//
// El juego sigue en <h2>, pero el nombre de la sub-campaña bajo de <h2 class="text-sm
// font-bold"> a <h3> y «Recompensas disponibles» de <h2 class="text-lg"> a <h4>. Medido en
// la pagina de campañas ese dia: tres <h2> en `main` (Just Chatting, Return Of The King,
// Grand Theft Auto VI) y los nombres de sub-campaña como <h3>.
//
// Sintoma reportado: «Return Of The King» salia DOS veces en Drops Abiertos. Es la unica
// campaña de ese dia cuyo ESTUDIO se llama igual que el JUEGO, y por eso la unica que
// dependia del cruce por sub-campaña:
//   · la fila se titula «Return Of The King» a secas —el estudio igual al juego se
//     descarta, ver _studioTextOf—;
//   · la API la titula «Return Of The King - Return Of The King»;
//   · el titulo no las cruza, y el nombre de la sub-campaña («ROTK X KICK November»), que
//     si las cruzaba, ya no se leia porque se buscaba en un <h2>.
//
// El fixture es `fixture-campaigns-nuevo-dom.html` (septiembre) con DOS retoques hechos
// aqui, a la vista, y no en el fichero:
//   1. las etiquetas de noviembre: <h2 text-sm> -> <h3>, <h2 text-lg> -> <h4>;
//   2. el grupo de Minecraft con el estudio «Minecraft» en vez de «KICK», que es la forma
//      de Return Of The King (estudio = juego). No hay volcado de noviembre: la extension
//      no deja sacar el outerHTML de la pagina (ver la memoria de los volcados).
//
// Lo que se comprueba:
//   A. con las etiquetas nuevas, la campaña de estudio = juego sale UNA vez;
//   B. con todo reclamado y la casilla puesta, «Recompensas disponibles» (<h4>) se esconde
//      con su fila en CS2 y el nombre de la sub-campaña (<h3>) se queda;
//   C. control: con las etiquetas de septiembre todo sigue igual (las dos generaciones).
//
// Control negativo (tiene que salir en ROJO con el codigo publicado):
//   git show HEAD:kick-drops-highlighter.user.js > /tmp/kick-pub.js
//   KICK_SCRIPT=/tmp/kick-pub.js node tests/test-encabezados-h3-h4.js
const { run, readFixture } = require('./harness');

const septiembre = readFixture('fixture-campaigns-nuevo-dom.html');

const aNoviembre = (html) => html
    .replace(/<h2 class="text-sm font-bold">([\s\S]*?)<\/h2>/g, '<h3 class="text-sm font-bold">$1</h3>')
    .replace(/<h2 (class="text-lg[^"]*")>([\s\S]*?)<\/h2>/g, '<h4 $1>$2</h4>');

// El estudio de Minecraft pasa a llamarse como el juego.
const estudioIgualAlJuego = (html) => html.replace(
    /(<h2 class="text-2xl font-bold lg:text-base">Minecraft<\/h2>\s*<p class="[^"]*\blg:hidden lg:text-sm">)\s*KICK(<\/p>)/,
    '$1Minecraft$2');

const noviembre = estudioIgualAlJuego(aNoviembre(septiembre));
const septiembreMismoEstudio = estudioIgualAlJuego(septiembre);

const hora = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();
const ahora = Date.now();
const tickets = Array.from({ length: 12 }, (_, i) => ({
    id: `lgpc-${i + 1}`, name: `LGPC - Ticket #${i + 1}`, required_units: (i + 1) * 30, image_url: 't.png'
}));
const api = [
    {
        name: 'Logitech G Play Connect', status: 'active', progress_units: 400,
        starts_at: iso(ahora - 12 * hora), ends_at: iso(ahora + 30 * hora),
        category: { name: 'Counter-Strike 2' }, organization: { name: 'Logitech' },
        rewards: tickets.map(t => ({ ...t, claimed: true }))
    },
    {
        name: 'World of Warcraft: Forever', status: 'active', progress_units: 6,
        starts_at: iso(ahora - 17 * hora), ends_at: iso(ahora + 900 * hora),
        category: { name: 'World of Warcraft: Forever' }, organization: { name: 'KICK' },
        rewards: [{ id: 'wow-1', name: 'MurlocJam Emote', required_units: 1500, image_url: 'a.png' }]
    },
    {
        // La forma de Return Of The King: organizacion = categoria, y la campaña con un
        // espacio al final, como «ROTK X KICK November » en la API real.
        name: 'DEDsafio 4 Minecraft ', status: 'active', progress_units: 1,
        starts_at: iso(ahora - 1 * hora), ends_at: iso(ahora + 700 * hora),
        category: { name: 'Minecraft' }, organization: { name: 'Minecraft' },
        rewards: [{ id: 'ded-1', name: 'DEDsafio Nutria', required_units: 1500, image_url: 'c.png' }]
    },
    {
        // Control: abierta que solo tiene la API. Tiene que seguir entrando.
        name: 'Rust Wallpaper Pack', status: 'active', progress_units: 0,
        starts_at: iso(ahora - 1 * hora), ends_at: iso(ahora + 100 * hora),
        category: { name: 'Rust' }, organization: { name: 'Facepunch Studios' },
        rewards: [{ id: 'rust-1', name: 'Wallpaper', required_units: 120, image_url: 'r.png' }]
    }
];

const KEYWORDS = JSON.stringify(['counter-strike', 'warcraft', 'minecraft', 'rust']);
const mirar = (html) => run({
    url: 'https://kick.com/drops/campaigns',
    panels: [{ hidden: false, html }],
    apiCampaigns: api, progress: api,
    waitMs: 15000,
    seed: { kick_drop_keywords: KEYWORDS, kick_show_hide_inventory_expired: true }
});

const fallos = [];
const revisar = (r, etiqueta) => {
    const titulos = (r.active || []).map(c => c.title);
    console.log(etiqueta, JSON.stringify({ abiertos: titulos, encabezados: r.encabezados }, null, 1));

    // A. Una sola tarjeta de Minecraft.
    const mc = titulos.filter(t => /^Minecraft/.test(t));
    if (mc.length !== 1) fallos.push(`${etiqueta}: Minecraft (estudio = juego) sale ${mc.length} veces: ${JSON.stringify(mc)}`);
    // Controles positivos: lo demas sigue.
    ['World of Warcraft: Forever - KICK', 'Counter-Strike 2 - Logitech G Play Connect'].forEach(t => {
        if (!titulos.includes(t)) fallos.push(`${etiqueta}: se perdio «${t}»`);
    });
    if (!titulos.some(t => /^Rust/.test(t))) fallos.push(`${etiqueta}: se perdio la abierta que solo tiene la API (Rust)`);

    // B. El encabezado de recompensas se va con su fila en CS2; el nombre de la
    //    sub-campaña se queda.
    const disp = (r.encabezados || []).filter(e => e.texto === 'Recompensas disponibles');
    if (disp.length !== 3) fallos.push(`${etiqueta}: se esperaban 3 «Recompensas disponibles» y hay ${disp.length}`);
    else if (disp[0].visible || !disp[1].visible || !disp[2].visible) {
        fallos.push(`${etiqueta}: «Recompensas disponibles» deberia esconderse SOLO en CS2: ${JSON.stringify(disp.map(e => e.visible))}`);
    }
    const sub = (r.encabezados || []).find(e => e.texto === 'Logitech G Play Connect');
    if (!sub) fallos.push(`${etiqueta}: no se encontro el nombre de la sub-campaña de CS2`);
    else if (!sub.visible) fallos.push(`${etiqueta}: se escondio de mas el nombre de la sub-campaña de CS2`);
};

(async () => {
    if (noviembre === septiembre || !/<h3 class="text-sm font-bold">/.test(noviembre) || !/<h4 /.test(noviembre)) {
        console.log('FALLO: el retoque del fixture no se aplico');
        process.exit(1);
    }
    if (!/lg:hidden lg:text-sm">Minecraft<\/p>/.test(noviembre)) {
        console.log('FALLO: el estudio de Minecraft no se cambio');
        process.exit(1);
    }
    revisar(await mirar(noviembre), 'NOVIEMBRE');
    revisar(await mirar(septiembreMismoEstudio), 'SEPTIEMBRE (control)');

    console.log(fallos.length ? 'FALLOS: ' + fallos.join(' | ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
