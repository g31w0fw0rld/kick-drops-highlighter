// LA SESION QUE LLEGA TARDE (2026-12-18, nota 259).
//
// En el Centro de recompensas la pagina ya no pide /drops/progress: lo pide el script con el
// Bearer que copia de las peticiones de Kick. Si ese token llegaba despues de que
// _ensureProgressData se rindiera (cinco intentos cada 2 s), nada volvia a pedirlo y el aviso
// de «sin inventario» se quedaba encendido. Visto ese dia con una segunda cuenta en el Resumen.
//
// Aqui la pagina hace una sola peticion autenticada, la de la racha (`racha.ms`), y el
// inventario lo sirve GM_xmlhttpRequest (`progresoGM`), que es la via del script. Se prueba en
// el Resumen (/rewards-hub), donde se vio.
//
//   A. Token a los 14 s, con el arranque ya rendido: a los 13 s el aviso esta encendido (el
//      caso es el que se vio), y despues se pide /drops/progress UNA vez, pasados los 14 s, y
//      el aviso se apaga.
//   B. Token al cargar: una sola peticion —la primera captura y el arranque no la duplican— y
//      sin aviso.
//   C. Sin token nunca: ninguna peticion y el aviso encendido. Es el control de que A no se
//      arregla por otro camino.
const { run, readFixture } = require('./harness');

const api = JSON.parse(readFixture('api-hub-2026-12-17.json')).data;
const KEYWORDS = JSON.stringify(['rust', 'counter-strike', 'return of the king']);
const URL_RACHA = 'https://web.kick.com/api/v1/gamification/streak?window_size=7';
const racha = ms => ({
	url: URL_RACHA, ms,
	cuerpo: { data: { current_streak: 0, recharge: { balance: 0, gap: null }, window: { start: 0, end: 6, cells: [], previous_cells: [] } }, message: 'success' }
});
const base = { url: 'https://kick.com/rewards-hub', hub: { grupos: [] }, apiCampaigns: api, progresoGM: [], seed: { kick_drop_keywords: KEYWORDS } };

(async () => {
	const fallos = [];

	// --- A ---------------------------------------------------------------------------
	const a = await run({ ...base, racha: racha(14000), waitMs: 20000, snapAt: { antes: 13000, fin: 19500 } });
	console.log('A', JSON.stringify({ pedidoEn: a.progresoPedidoEn, antes: a.snaps.antes.avisoInventario, fin: a.snaps.fin.avisoInventario }));
	if (a.snaps.antes.avisoInventario !== true) fallos.push(`A: a los 13 s el aviso deberia estar encendido —si no, el caso no reproduce lo visto— y esta ${a.snaps.antes.avisoInventario}`);
	if ((a.progresoPedidoEn || []).length !== 1) fallos.push(`A: /drops/progress deberia pedirse una vez y se pidio ${(a.progresoPedidoEn || []).length}: ${JSON.stringify(a.progresoPedidoEn)}`);
	else if (a.progresoPedidoEn[0] < 14000) fallos.push(`A: se pidio a los ${a.progresoPedidoEn[0]} ms, antes de que hubiera token`);
	if (a.snaps.fin.avisoInventario !== false) fallos.push(`A: con la sesion ya capturada el aviso sigue ${a.snaps.fin.avisoInventario ? 'encendido' : a.snaps.fin.avisoInventario}`);

	// --- B ---------------------------------------------------------------------------
	const b = await run({ ...base, racha: racha(0), waitMs: 12000, snapAt: { fin: 11500 } });
	console.log('B', JSON.stringify({ pedidoEn: b.progresoPedidoEn, fin: b.snaps.fin.avisoInventario }));
	if ((b.progresoPedidoEn || []).length !== 1) fallos.push(`B: con el token al cargar deberia haber una peticion y hubo ${(b.progresoPedidoEn || []).length}`);
	if (b.snaps.fin.avisoInventario !== false) fallos.push(`B: con el token al cargar el aviso esta ${b.snaps.fin.avisoInventario}`);

	// --- C ---------------------------------------------------------------------------
	const c = await run({ ...base, waitMs: 20000, snapAt: { fin: 19500 } });
	console.log('C', JSON.stringify({ pedidoEn: c.progresoPedidoEn, fin: c.snaps.fin.avisoInventario }));
	if ((c.progresoPedidoEn || []).length !== 0) fallos.push(`C: sin token no deberia pedirse nada y se pidio ${(c.progresoPedidoEn || []).length} veces`);
	if (c.snaps.fin.avisoInventario !== true) fallos.push(`C: sin token el aviso deberia seguir encendido y esta ${c.snaps.fin.avisoInventario}`);

	if (fallos.length) { console.log('FALLOS\n - ' + fallos.join('\n - ')); process.exit(1); }
	console.log('TODO OK');
	process.exit(0);
})();
