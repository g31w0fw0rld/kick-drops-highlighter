// LA 🔔 VACIA DICE QUE NO HAY ALERTAS, NO QUE NO HAY CAMPAÑAS (2026-12-13).
//
// Sin alertas pendientes, la solapa 🔔 enseñaba el mensaje de las solapas de campañas
// —«No se encontraron campañas relacionadas con tus keywords»—, que aqui es falso: puede
// haber campañas de sobra y simplemente ninguna con algo nuevo. Ahora tiene su propia
// clave, `noNotifications`, con el termino que ya usa la 🔔 en cada idioma
// («Restablecer alertas»).
//
//   A. Sin avisos guardados y una pagina sin nada: la 🔔 dice «✓ Sin alertas».
//   B. Control: con un aviso pendiente la 🔔 lo lista y no enseña el mensaje de vacia.
//      Sin esto, una solapa que dijera «Sin alertas» siempre pasaria A.
const { run } = require('./harness');

const ahora = Date.now();
const base = { url: 'https://kick.com/drops/campaigns', panels: [{ hidden: false, html: '' }],
    apiCampaigns: [], waitMs: 9000 };

(async () => {
    const fallos = [];

    const a = await run(base);
    console.log(JSON.stringify({ caso: 'A vacia', solapa: a.tabLabels.notifs, texto: a.panelTexto.notifs }));
    if (a.panelTexto.notifs !== '✓ Sin alertas')
        fallos.push(`A: la 🔔 vacia dice «${a.panelTexto.notifs}», se esperaba «✓ Sin alertas»`);

    const titulo = 'Rust - Facepunch Studios';
    const b = await run(Object.assign({}, base, { seed: {
        kick_drop_keywords: JSON.stringify(['rust']),
        kick_drop_notifications: JSON.stringify([{ id: 'drop-match-0-active', title: titulo,
            key: titulo + '|drop-match-0-active', status: 'active', seen: false, changed: true,
            createdAt: ahora, updatedAt: ahora }]) } }));
    console.log(JSON.stringify({ caso: 'B con aviso', solapa: b.tabLabels.notifs, texto: b.panelTexto.notifs }));
    if (!/Rust/.test(b.panelTexto.notifs || '')) fallos.push('B: el aviso pendiente no sale en la 🔔: el caso no vale');
    if (/Sin alertas|No se encontraron/.test(b.panelTexto.notifs || '')) fallos.push('B: con un aviso pendiente sale el mensaje de vacia');

    console.log(fallos.length ? 'FALLOS:\n- ' + fallos.join('\n- ') : 'TODO OK');
    process.exit(fallos.length ? 1 : 0);
})().catch(e => { console.error('FALLO', e); process.exit(1); });
