// DROPS EN EL CENTRO DE RECOMPENSAS (kick.com/rewards-hub/drops, 2026-12-17).
//
// Ese dia Kick movio todo a /rewards-hub y las rutas de /drops pasaron a redirigir alli
// desde el cliente (un NEXT_REDIRECT, no un 3xx). El script no arrancaba en las paginas
// nuevas y, entrando por una ruta vieja, se dormia al ver el salto («fuera de /drops»).
// Ademas Drops trae ahora abiertas, proximas y cerradas en UNA lista, detras de un filtro
// de Kick, asi que la ruta ya no dice de que color se marca cada grupo.
//
// El fixture son tres grupos reales de ese dia (`fixture-hub-drops-2026-12-17.html`): Rust y
// Return Of The King abiertos, con «Participar» y «Conectar», y Counter-Strike 2 cerrado. La
// API son esas mismas tres campañas (`api-hub-2026-12-17.json`).
//
//   A. Directo a Drops, con la API y el filtro en activas + caducadas: Rust y ROTK en verde,
//      CS2 en rojo, cada uno en su solapa del panel, el estudio leido del DOM nuevo
//      («Rust - Facepunch Studios») y «Conectar» clonado al pie.
//   B. Sin API: lo abierto se reconoce por «Participar» y va en verde; CS2, sin «Participar»,
//      no se marca —ni verde ni rojo—, porque sin API no hay con que saber su estado.
//   C. Entrando por /drops/campaigns y saltando a /rewards-hub/drops con replaceState: el
//      panel sigue a la vista y la pagina se marca.
//   D. El filtro: con solo «Campañas activas», pulsar en el panel la tarjeta de CS2 (cerrada)
//      abre el filtro de Kick, marca «Caducado», lo cierra, y al rehacerse la lista CS2 sale
//      marcada en rojo y con el scroll puesto en ella.
//   E. Lo mismo con CS2 ya a la vista: el clic va directo y el filtro no se toca.
//   F. Con la casilla puesta, el «Pedir» de una recompensa de una campaña cerrada se
//      pulsa, como antes en /drops/expired; y con la casilla quitada, no.
//   G. Una cerrada con todo cobrado sigue en cerradas: aqui Kick no la pasa a Reclamados.
//   H. Desde Inventario, el clic en una tarjeta pulsa la pestaña Drops y deja el destino.
const { run, gruposDeFixture, readFixture } = require('./harness');

const grupos = gruposDeFixture('fixture-hub-drops-2026-12-17.html');
const estados = { 'Rust': 'active', 'Return Of The King': 'active', 'Counter-Strike 2': 'expired' };
const hubCon = filtro => ({ grupos: grupos.map(g => ({ ...g, estado: estados[g.titulo] })), filtro });
const api = JSON.parse(readFixture('api-hub-2026-12-17.json')).data;
const KEYWORDS = JSON.stringify(['rust', 'counter-strike', 'return of the king']);
const VERDE = '#3ad900', ROJO = '#971311';

const color = (r, titulo) => {
	const m = (r.matches || []).find(x => x.title === titulo && x.isGroup);
	return m ? m.borderColor : null;
};

(async () => {
	const fallos = [];
	if (grupos.length !== 3 || Object.keys(estados).some(t => !grupos.find(g => g.titulo === t))) {
		console.log('FALLOS\n - el fixture no trae los tres grupos esperados:', grupos.map(g => g.titulo));
		process.exit(1);
	}

	// --- 0: el @match -----------------------------------------------------------------
	// El arnes ejecuta el script sea cual sea la URL, asi que solo esto dice si Tampermonkey
	// lo arranca en las paginas nuevas. Se traducen los `@match` a regex como hace el motor
	// (`*` casa cualquier cosa, barras incluidas) y se prueban las tres pestañas.
	const SCRIPT = require('fs').readFileSync(process.env.KICK_SCRIPT || __dirname + '/../kick-drops-highlighter.user.js', 'utf8');
	const matches = (SCRIPT.match(/^\/\/ @match\s+(\S+)/gm) || []).map(l => l.replace(/^\/\/ @match\s+/, ''))
		.map(m => new RegExp('^' + m.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'));
	for (const u of ['https://kick.com/rewards-hub', 'https://kick.com/rewards-hub/drops', 'https://kick.com/rewards-hub/inventory']) {
		if (!matches.some(r => r.test(u))) fallos.push(`0: ningun @match cubre ${u}`);
	}

	// --- A ---------------------------------------------------------------------------
	const a = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: hubCon(['active', 'expired']),
		apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 12000, snapAt: { fin: 11000 }
	});
	a.ruta = a.snaps.fin.ruta; a.panelVisible = a.snaps.fin.panelVisible;
	console.log('A', JSON.stringify({ matches: a.matches, active: (a.active || []).map(c => c.title), expired: (a.expired || []).map(c => c.title), ruta: a.ruta, panel: a.panelVisible }, null, 1));
	if (a.panelVisible !== true) fallos.push(`A: el panel no esta a la vista en /rewards-hub/drops (${a.panelVisible})`);
	if (color(a, 'Rust') !== VERDE) fallos.push(`A: Rust deberia ir en verde y va ${color(a, 'Rust')}`);
	if (color(a, 'Return Of The King') !== VERDE) fallos.push(`A: ROTK deberia ir en verde y va ${color(a, 'Return Of The King')}`);
	if (color(a, 'Counter-Strike 2') !== ROJO) fallos.push(`A: CS2 deberia ir en rojo y va ${color(a, 'Counter-Strike 2')}`);
	if (!(a.active || []).some(c => c.title === 'Rust - Facepunch Studios')) {
		fallos.push(`A: falta «Rust - Facepunch Studios» en abiertas (el estudio del DOM nuevo): ${JSON.stringify((a.active || []).map(c => c.title))}`);
	}
	if (!(a.expired || []).some(c => /^Counter-Strike 2/.test(c.title))) fallos.push('A: CS2 no esta en la solapa de cerradas');
	if ((a.active || []).some(c => /^Counter-Strike 2/.test(c.title))) fallos.push('A: CS2 se colo en abiertas');

	// --- B ---------------------------------------------------------------------------
	const b = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: hubCon(['active', 'expired']),
		apiCampaigns: null, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 9000
	});
	console.log('B', JSON.stringify(b.matches));
	if (color(b, 'Rust') !== VERDE) fallos.push(`B: sin API, Rust (con «Participar») deberia ir en verde y va ${color(b, 'Rust')}`);
	if ((b.matches || []).some(m => m.title === 'Counter-Strike 2')) fallos.push('B: sin API, CS2 se marco igual, y no hay con que saber su estado');

	// --- C ---------------------------------------------------------------------------
	const c = await run({
		url: 'https://kick.com/drops/campaigns', hub: hubCon(['active']),
		apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 9000,
		navigateTo: { at: 300, url: 'https://kick.com/rewards-hub/drops', replace: true }, snapAt: { fin: 8500 }
	});
	c.ruta = c.snaps.fin.ruta; c.panelVisible = c.snaps.fin.panelVisible;
	console.log('C', JSON.stringify({ ruta: c.ruta, panel: c.panelVisible, matches: c.matches }));
	if (c.ruta !== '/rewards-hub/drops') fallos.push(`C: el arnes no hizo el salto (${c.ruta})`);
	if (c.panelVisible !== true) fallos.push(`C: tras la redireccion el panel quedo escondido (${c.panelVisible})`);
	if (color(c, 'Rust') !== VERDE) fallos.push(`C: tras la redireccion Rust no se marco (${color(c, 'Rust')})`);

	// --- D ---------------------------------------------------------------------------
	const d = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: hubCon(['active']),
		apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 14000,
		clickPaneCard: { pane: 'expired', at: 8000 }
	});
	console.log('D', JSON.stringify({ filtro: d.filtro, scrolls: d.scrolls, matches: d.matches }, null, 1));
	const log = (d.filtro && d.filtro.log) || [];
	if (!log.includes('marcar:expired')) fallos.push(`D: no se marco «Caducado» en el filtro: ${JSON.stringify(log)}`);
	if (log.some(x => /^(marcar|desmarcar):(active|upcoming)$/.test(x) || /^categoria/.test(x))) fallos.push(`D: se toco otra casilla: ${JSON.stringify(log)}`);
	if (d.filtro && d.filtro.abierto) fallos.push('D: el filtro de Kick se quedo abierto');
	if (color(d, 'Counter-Strike 2') !== ROJO) fallos.push(`D: CS2 no salio marcada en rojo tras el filtro (${color(d, 'Counter-Strike 2')})`);
	if (!(d.scrolls || []).some(t => /^Counter-Strike 2/.test(t))) fallos.push(`D: no se hizo scroll a CS2: ${JSON.stringify(d.scrolls)}`);

	// --- E ---------------------------------------------------------------------------
	const e = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: hubCon(['active', 'expired']),
		apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 12000,
		clickPaneCard: { pane: 'expired', at: 8000 }
	});
	console.log('E', JSON.stringify({ filtro: e.filtro && e.filtro.log, scrolls: e.scrolls }));
	if (e.filtro && e.filtro.log.length) fallos.push(`E: con CS2 a la vista se toco el filtro: ${JSON.stringify(e.filtro.log)}`);
	if (!(e.scrolls || []).some(t => /^Counter-Strike 2/.test(t))) fallos.push(`E: no se hizo scroll a CS2: ${JSON.stringify(e.scrolls)}`);

	// --- F: reclamar en una cerrada ----------------------------------------------------
	// Lo que caduca con la campaña es el progreso, no lo ganado: en /drops/expired el
	// barrido pulsaba el boton de una recompensa sin barra (nota 241). En el Centro de
	// recompensas no hay pestaña de cerradas, asi que el grupo cerrado se reconoce por la API.
	// El pie con «Pedir» es el de una baldosa real de VALORANT (VCT 26 Champs Shanghai,
	// cerrada, 2026-12-17), copiado atributo a atributo e injertado en la primera baldosa
	// de CS2, que en el fixture dice «Pedido».
	const PIE_PEDIDO = '<div class="flex flex-col gap-1 h-10 items-start justify-start"><span class="text-sm font-normal break-normal text-surface-fg-subtle">Pedido</span></div>';
	const PIE_PEDIR = '<div class="flex flex-col gap-1 h-10 items-start justify-start"><button data-scope="button" data-part="root" dir="ltr" class="self-center" aria-label="Reclamar recompensa de &quot;Prepared&quot; Title" type="button" data-slot="button" data-variant="primary" data-size="sm"><span data-scope="button" data-part="label" data-slot="button-label">Pedir</span></button></div>';
	const ETIQUETA = 'Reclamar recompensa de "Prepared" Title';
	const conPedir = filtro => ({ grupos: grupos.map(g => ({
		...g, estado: estados[g.titulo],
		html: g.titulo === 'Counter-Strike 2' ? g.html.replace(PIE_PEDIDO, PIE_PEDIR) : g.html
	})), filtro });
	if (!conPedir(['expired']).grupos.find(g => g.titulo === 'Counter-Strike 2').html.includes('data-variant="primary" data-size="sm"><span data-scope="button" data-part="label" data-slot="button-label">Pedir')) {
		fallos.push('F: el injerto no entro en la baldosa de CS2 (el fixture cambio)');
	}
	const f = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: conPedir(['active', 'expired']),
		apiCampaigns: api, waitMs: 14000,
		seed: { kick_drop_keywords: KEYWORDS, kick_show_hide_inventory_expired: true }
	});
	console.log('F', JSON.stringify(f.botonesPulsados));
	if (!(f.botonesPulsados || []).includes(ETIQUETA)) fallos.push(`F: con la casilla puesta no se reclamo la cerrada: ${JSON.stringify(f.botonesPulsados)}`);
	// Y el control: con la casilla quitada no se pulsa nada.
	const f2 = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: conPedir(['active', 'expired']),
		apiCampaigns: api, waitMs: 14000,
		seed: { kick_drop_keywords: KEYWORDS, kick_show_hide_inventory_expired: false }
	});
	console.log('F2', JSON.stringify(f2.botonesPulsados));
	if ((f2.botonesPulsados || []).includes(ETIQUETA)) fallos.push('F2: con la casilla quitada se reclamo igual');

	// --- G: la cerrada cobrada entera sigue en cerradas ---------------------------------
	// En /drops no salia: Kick la pasaba a Reclamados, y el panel no lista lo que la pagina
	// no tiene (nota 67). En el Centro de recompensas no hay Reclamados y la lista con
	// «Caducado» la trae: CS2 MAJOR 2026 llevaba sus tres baldosas en «Pedido» ese dia.
	// Va con el filtro SOLO en activas a proposito: con «Caducado» marcado CS2 entra al
	// panel como tarjeta de la pagina, y la regla solo filtraba lo que llega de la API, asi
	// que el caso pasaria igual con ella puesta (visto: pasaba contra el script de antes).
	const progresoCs2 = [{
		name: 'CS2 MAJOR 2026', progress_units: 420,
		rewards: api.find(c => c.name === 'CS2 MAJOR 2026').rewards
			.map(r => ({ id: r.id, name: r.name, claimed: true, required_units: r.required_units }))
	}];
	const rg = await run({
		url: 'https://kick.com/rewards-hub/drops', hub: hubCon(['active']),
		apiCampaigns: api, progress: progresoCs2, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 12000,
		snapAt: { fin: 11500 }
	});
	const cs2 = (rg.expired || []).find(c => /^Counter-Strike 2/.test(c.title));
	console.log('G', JSON.stringify({ expired: (rg.expired || []).map(c => c.title), cs2 }));
	if (!cs2) fallos.push('G: con todo cobrado, CS2 desaparecio de cerradas, y en el Centro de recompensas la pagina la lista');
	// Control: que el progreso llego, o el caso pasaria sin haber puesto la regla a prueba
	// (sin /drops/progress la regla no se aplica). Lo dice el aviso de «sin inventario»,
	// que se enciende a los 8 s si no llego.
	if (rg.snaps.fin.avisoInventario !== false) fallos.push(`G: no llego el progreso (aviso de inventario: ${rg.snaps.fin.avisoInventario}), el caso no prueba nada`);

	// --- H: desde Inventario, el clic lleva a Drops -----------------------------------
	// Inventario y Resumen no listan campañas, asi que el clic de una tarjeta no puede
	// resolverse en la propia pagina: tiene que pulsar la pestaña Drops y dejar el destino
	// apuntado para enfocarlo al llegar (y alli marcar la casilla, caso D). Fija el CAMINO,
	// no la guarda de _pageShowsCampaign (nota 60): este marco de Inventario no trae grupos
	// con nombre, asi que sin la guarda tambien acaba en Drops (visto el 2026-12-17). La
	// guarda la discrimina test-foco-mismo-juego, desde /drops/claimed.
	const h = await run({
		url: 'https://kick.com/rewards-hub/inventory', hub: hubCon(['active']),
		apiCampaigns: api, seed: { kick_drop_keywords: KEYWORDS }, waitMs: 10000,
		clickPaneCard: { pane: 'expired', at: 8000 }
	});
	console.log('H', JSON.stringify({ expired: (h.expired || []).map(c => c.title), tabClicks: h.tabClicks, scrolls: h.scrolls }));
	if (!(h.expired || []).some(c => /^Counter-Strike 2/.test(c.title))) fallos.push('H: CS2 no esta en cerradas, el clic no prueba nada');
	if (!(h.tabClicks || []).includes('/rewards-hub/drops')) fallos.push(`H: el clic no pulso la pestaña Drops: ${JSON.stringify(h.tabClicks)}`);
	if ((h.scrolls || []).length) fallos.push(`H: se quedo enfocando en Inventario: ${JSON.stringify(h.scrolls)}`);
	const destinoH = h.stored.kick_drops_focus_target ? JSON.parse(h.stored.kick_drops_focus_target) : null;
	if (!destinoH || destinoH.status !== 'expired') fallos.push(`H: no dejo apuntado el destino cerrado: ${JSON.stringify(destinoH)}`);

	if (fallos.length) { console.log('FALLOS\n - ' + fallos.join('\n - ')); process.exit(1); }
	console.log('TODO OK');
})();
