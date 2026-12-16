// ==UserScript==
// @name         Kick Drops Highlighter + Keywords (Full + i18n)
// @namespace    http://tampermonkey.net/
// @version      1.3.44
// @description  Drops panel for Kick. Kick hands you a wall of campaigns with no way to say which games you care about, and never tells you how much watch time a drop still needs — only a bar that says it is in progress. This outlines the ones your keywords match on the page itself and puts the exact time left on every card, daily chest included. It only reads unless you turn on claiming, which ships off. The rest is in "Script Information" and in the repository. 37 languages.
// @icon         data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAMKADAAQAAAABAAAAMAAAAADbN2wMAAACDklEQVRoBWNkYGD4D8RDFjANWZdDHT7qgYGOQRZcDuBRZWZg5SUtgj7f/MPw5yvuLMXCzcjAq47TSqxO+f7iL8OPZ/+wyoEEGYEYq4022wUZxF3ZcWrEJnHA9i3D2+O/sUmBxYTMWRkcjwrjlMcmcb3lC8O1hi/YpMBipAUxTmMGTmLIe4C0BEliQDOxAtMoMyiVQgATG4INE6OUpqkHDKbwMygmc1LqRrz6h3wSGvUA3vilgyRV84BmLQ/DzzeISkfInI3mXqCqB8TdSKv4qOG70TxAjVCkxAyqJiFKHALT+2zjD4bP1//CuAxvDv+Cs7ExBp0HHq/8wfBk1Q9sbsUqNpoHsAYLHQUHNgkBeyLI9QbI3/9+kub7AfXAny//GbZIviLNxWiqR/MAWoDQnTvkY2BA8wALDyODz3MxlFg7l/GJAVSZEQsG1AOgMRF2UdREwERiexBVN7HeHkTqhrwHBjYJYYlJ2XAOBgE94HAGFLza/5Ph1V7cDbpB5wEpfw4GBn+Y84E185//eD0w5JPQkPcAVZPQy10/URpnoE49jzIzIj3QgEVVD1xv/oIyOm00kx/ogdGRObzxNuTzwJD3AFXzAHpcX8j5yHAx/xNcWNCUlcF+vxCcTw0GTT3wDzTb9Bsxg/XvF4JNDceDzBjySWjIewDnLOWQn2alVhqltTlDPgmNeoDWSYSQ+QBtb3EIrd4ykAAAAABJRU5ErkJggg==
// @match        https://kick.com/drops/*
// @author       g31w0fw0rld
// @license      MIT
// @downloadURL  https://github.com/g31w0fw0rld/kick-drops-highlighter/raw/main/kick-drops-highlighter.user.js
// @updateURL    https://github.com/g31w0fw0rld/kick-drops-highlighter/raw/main/kick-drops-highlighter.user.js
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @connect      web.kick.com
// @run-at       document-start
// ==/UserScript==

(function () {
	"use strict";
	const SCRIPT_VERSION = "1.3.44";
	console.log("Kick Drops Highlighter cargado (document-start). Version:", SCRIPT_VERSION);

	// ==== =========================================
	// CLAIMED DROPS DATA (shared between interceptor and explicit fetch)
	// =============================================
	let _interceptedClaimedCampaigns = [];
	let _interceptedAllCampaigns = []; // full /drops/progress response (claimed + in progress)
	let _claimedInventoryReady = false;
	let _progressInventoryReady = false;
	let _kickAuthToken = null;
	let _onClaimedDataReady = null; // callback set from inside load listener
	let _onProgressDataReady = null;
	let _onChallengesReady = null;
	const KICK_DROPS_PROGRESS_URL = 'https://web.kick.com/api/v1/drops/progress';

	// El reto diario del cofre (la "racha").
	// Más en NOTAS-DEL-CODIGO.md, nota 1.
	const KICK_CHALLENGES_URL = 'https://web.kick.com/api/v1/gamification/challenges';
	let _kickChallenges = null;

	// LAS RECOMPENSAS «EN CAJA» (ver _desembalarPremiosDeCofre). Son las dos rutas que usa
	// la propia pestaña /drops/rewards, leidas de su codigo el 2026-11-26: la lista de lo
	// que aun no se ha desembalado y el aviso de que ya se vio, con `{ ids }`.
	const KICK_BOXED_URL = 'https://web.kick.com/api/v1/rewards/boxed';
	const KICK_UNBOX_URL = 'https://web.kick.com/api/v1/rewards/mark-unboxed';

	// LA RACHA, Y SOLO EL NUMERO DE DIAS.
	// Más en NOTAS-DEL-CODIGO.md, nota 2.
	let _kickStreakDays = null;
	let _onStreakReady = null;

	// LAS RECARGAS DE RACHA, el rayo azul que Kick pinta junto a la racha en el menu de la
	// cuenta («Rachas x71 ⚡1»).
	// Más en NOTAS-DEL-CODIGO.md, nota 3.
	let _kickStreakRecharges = null;

	// Solo tratamos como "de Kick" las URLs que resuelven a kick.com.
	// Más en NOTAS-DEL-CODIGO.md, nota 125.
	function _isKickUrl(url) {
		if (!url) return false;
		try {
			const h = new URL(url, location.href).hostname;
			return h === 'kick.com' || h.endsWith('.kick.com');
		} catch (e) { return false; }
	}

	// fetch acepta string, URL o Request. Con un URL, .url es undefined, asi que
	// hay que caer a String(input) para no perder el href.
	function _urlOf(input) {
		if (typeof input === 'string') return input;
		if (input == null) return '';
		return input.url || String(input);
	}

	// =============================================
	// RUTAS DE /drops (Kick rehizo la seccion en agosto de 2026)
	// =============================================
	// Más en NOTAS-DEL-CODIGO.md, nota 4.
	const DROPS_ROUTES = {
		campaigns: ['/drops/campaigns', '/drops/all-campaigns'],
		comingSoon: ['/drops/coming-soon'],
		claimed: ['/drops/claimed', '/drops/inventory'],
		// Kick la estreno despues del rediseño: al principio las cerradas no tenian
		// pagina y solo salian en el panel, sacadas de la API.
		expired: ['/drops/expired']
	};

	// ---------------------------------------------
	// LAS DOS GENERACIONES DE CLASES DE KICK
	// ---------------------------------------------
	// Más en NOTAS-DEL-CODIGO.md, nota 5.
	const CLS_SURFACE = ['bg-surface-base', 'bg-surface-bg-default'];
	const CLS_SURFACE_HIGH = ['bg-surface-highest', 'bg-surface-bg-highest'];
	const CLS_CARD_BORDER = ['border-outline-decorative', 'border-surface-fg-decorative'];
	const CLS_TEXT_SUBTLE = ['text-surface-onSurfaceSecondary', 'text-surface-fg-subtle'];
	const CLS_SEPARATOR = ['bg-outline-decorative', 'bg-surface-fg-decorative'];

	// `.a, .b` para querySelector. El sufijo permite selectores compuestos sin
	// escribir el producto a mano: _anyOf(CLS_SURFACE, '.rounded-2xl') da
	// '.bg-surface-base.rounded-2xl, .bg-surface-bg-default.rounded-2xl'.
	function _anyOf(clases, sufijo = '', prefijo = '') {
		return clases.map(c => prefijo + '.' + c + sufijo).join(', ');
	}

	function _hasAnyClass(node, clases) {
		return !!node && !!node.classList && clases.some(c => node.classList.contains(c));
	}

	// Lo que ESCRIBIMOS en nuestras propias tarjetas lleva los dos nombres a la vez:
	// la que no exista en el CSS de Kick es inerte, y asi la rejilla se ve igual de
	// integrada en las dos versiones. Sin esto, arreglar solo los selectores dejaba
	// la rejilla saliendo sin fondo.
	const W_SURFACE = CLS_SURFACE.join(' ');
	const W_SURFACE_HIGH = CLS_SURFACE_HIGH.join(' ');
	const W_TEXT_SUBTLE = CLS_TEXT_SUBTLE.join(' ');
	const W_SEPARATOR = CLS_SEPARATOR.join(' ');

	const SEL_GAME_GROUP = _anyOf(CLS_SURFACE, '.rounded-2xl');
	const SEL_SURFACE = _anyOf(CLS_SURFACE);
	const SEL_CARD_BORDER = _anyOf(CLS_CARD_BORDER);
	const SEL_TEXT_SUBTLE = _anyOf(CLS_TEXT_SUBTLE);
	// La ventana de fechas de una sub-campaña: <p> con el token de texto tenue.
	const SEL_DATE_P = _anyOf(CLS_TEXT_SUBTLE, '.text-sm', 'p');
	// El tiempo dentro de una recompensa. Ademas de los dos nombres exactos van sus
	// comodines, que es lo que ya habia: cubren una tercera variante del token sin
	// tener que conocerla.
	const SEL_TIME_SPAN = _anyOf(CLS_TEXT_SUBTLE, '', 'span')
		+ ', span[class*="onSurfaceSecondary"], span[class*="fg-subtle"]';

	// EL BOTON PRIMARIO DE KICK, EN SUS DOS GENERACIONES (2026-11-17).
	// Más en NOTAS-DEL-CODIGO.md, nota 6.
	const SEL_BOTON_PRIMARIO = '.bg-primary-base, [data-variant="primary"]';

	function _normalizePath(path) {
		const p = String(path || '').split('?')[0].split('#')[0];
		return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p;
	}

	// ¿SEGUIMOS EN /drops?
	// Más en NOTAS-DEL-CODIGO.md, nota 126.
	function _enDrops(path) {
		if (path == null) {
			try { path = location.pathname; } catch (e) { return false; }
		}
		return /^\/drops(\/|$)/.test(_normalizePath(path));
	}

	// ---------------------------------------------
	// QUE PESTAÑA ES ESTA
	// ---------------------------------------------
	// Más en NOTAS-DEL-CODIGO.md, nota 7.
	const TAB_SEGMENT_HINTS = {
		claimed: /claim|inventor|reclam/,
		comingSoon: /coming|soon|upcoming|proxim/,
		expired: /expir|ended|caduc|cerrad/,
		campaigns: /campaign|campan/
	};

	// Solo cuenta como ruta de pestaña la que tiene UN unico segmento despues de
	// /drops: asi el enlace a una campaña concreta (/drops/campaigns/<id>) o el
	// item "Drops" de la barra lateral no se cuelan como si fueran pestañas.
	function _dropsTabPath(path) {
		const p = _normalizePath(path);
		const parts = p.split('/');
		const i = parts.indexOf('drops');
		if (i < 0 || parts.length !== i + 2) return null;
		return p;
	}

	function _kindOfPath(path) {
		const p = _normalizePath(path || location.pathname);
		for (const kind of Object.keys(DROPS_ROUTES)) {
			if (DROPS_ROUTES[kind].includes(p)) return kind;
		}
		const tabPath = _dropsTabPath(p);
		if (!tabPath) return null;
		const seg = tabPath.split('/').pop().toLowerCase();
		for (const kind of Object.keys(TAB_SEGMENT_HINTS)) {
			if (TAB_SEGMENT_HINTS[kind].test(seg)) return kind;
		}
		return null;
	}

	// QUE PESTAÑA DICE LA PAGINA QUE ESTA DELANTE, leida de su propia barra.
	// Más en NOTAS-DEL-CODIGO.md, nota 127.
	function _kindOfActiveTab() {
		for (const a of _dropsQuery('a[href][data-state="active"]')) {
			let p;
			try { p = new URL(a.getAttribute('href'), location.href).pathname; }
			catch (e) { continue; }
			if (!_dropsTabPath(p)) continue;
			return _kindOfPath(p);
		}
		return null;
	}

	// Reclamados esta delante cuando lo dicen LAS DOS: la URL y la barra. Si la barra
	// todavia no esta montada no se puede preguntar, y entonces vale la URL sola —era
	// lo unico que habia hasta ahora, y sin esa salida la rejilla no se pintaria en el
	// arranque, que es justo cuando mas falta hace—.
	function _claimedTabIsFront() {
		if (!_isClaimedPage()) return false;
		const tab = _kindOfActiveTab();
		return tab === null || tab === 'claimed';
	}

	function _isCampaignsPage(path) { return _kindOfPath(path) === 'campaigns'; }
	function _isComingSoonPage(path) { return _kindOfPath(path) === 'comingSoon'; }
	function _isClaimedPage(path) { return _kindOfPath(path) === 'claimed'; }
	function _isExpiredPage(path) { return _kindOfPath(path) === 'expired'; }

	// La pestaña donde vive cada estado. Es la traduccion entre el vocabulario del
	// panel (active/upcoming/expired) y el de las rutas, y esta escrita una sola vez
	// para que no se pueda desincronizar: la usan el clic de la tarjeta, el 👁️ y el
	// enfoque despues de cambiar de pestaña.
	const TAB_OF_STATUS = {
		active: 'campaigns',
		upcoming: 'comingSoon',
		expired: 'expired'
	};

	// ---------------------------------------------
	// PESTAÑAS OCULTAS
	// ---------------------------------------------
	// Más en NOTAS-DEL-CODIGO.md, nota 8.
	function _isInHiddenPanel(node) {
		for (let el = node; el && el !== document.body; el = el.parentElement) {
			if (el.style && el.style.display === 'none') return true;
		}
		return false;
	}

	// ---------------------------------------------
	// AMBITO DEL ESCANEO
	// ---------------------------------------------
	// Más en NOTAS-DEL-CODIGO.md, nota 9.
	function _dropsRoot() {
		// Primero, el <main> que contiene la barra de pestañas de /drops: es la señal
		// que dice "este main es el de drops" sin depender de ninguna clase. Se pide
		// por el mismo criterio que clasifica la pagina, asi que el item "Drops" de la
		// barra lateral (que apunta a /drops, sin segundo segmento) no cuenta.
		for (const a of document.querySelectorAll('a[href]')) {
			let p;
			try { p = new URL(a.getAttribute('href'), location.href).pathname; }
			catch (e) { continue; }
			if (!_dropsTabPath(p)) continue;
			const main = a.closest && a.closest('main');
			if (main) return main;
		}
		// Y si la barra todavia no esta montada, el unico <main> de la pagina. Cuando
		// hay varios no se adivina: sin ambito seguro no se escanea, que es preferible
		// a volver a leer media pagina.
		const mains = document.querySelectorAll('main');
		return mains.length === 1 ? mains[0] : null;
	}

	// Los nodos que se pueden leer, ya acotados. Devuelve un array (no una NodeList)
	// para que se pueda filtrar sin convertirlo en cada sitio.
	function _dropsQuery(selector) {
		const root = _dropsRoot();
		return root ? Array.from(root.querySelectorAll(selector)) : [];
	}

	// Guarda de ultima hora para los nodos que llegan por otro camino. Es barato y
	// cierra el paso en el unico sitio por el que pasan todos.
	function _inDropsRoot(node) {
		const root = _dropsRoot();
		return !!root && !!node && root.contains(node);
	}

	// ---------------------------------------------
	// ENLACES DE LAS PESTAÑAS
	// ---------------------------------------------
	// Más en NOTAS-DEL-CODIGO.md, nota 10.
	function _tabLink(kind) {
		for (const a of document.querySelectorAll('a[href]')) {
			let p;
			try { p = new URL(a.getAttribute('href'), location.href).pathname; }
			catch (e) { continue; }
			if (!_dropsTabPath(p)) continue;
			if (_kindOfPath(p) === kind) return a;
		}
		return null;
	}

	const KICK_ORIGIN = 'https://kick.com';

	// La direccion de una pestaña.
	// Más en NOTAS-DEL-CODIGO.md, nota 128.
	function _tabHref(kind) {
		const link = _tabLink(kind);
		if (link) return link.href;
		const path = (DROPS_ROUTES[kind] || [])[0];
		return path ? KICK_ORIGIN + path : KICK_ORIGIN + DROPS_ROUTES.campaigns[0];
	}

	function _campaignsHref() { return _tabHref('campaigns'); }

	// Intercept the PAGE's fetch (unsafeWindow) to capture Kick's own API calls
	// Running at document-start ensures we're in place before Kick's JS loads
	const _pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
	const _originalFetch = _pageWindow.fetch;
	_pageWindow.fetch = async function (...args) {
		const [input, init] = args;
		const url = _urlOf(input);
		const isKick = _isKickUrl(url);

		// Capture Authorization token from Kick's own API requests only
		if (isKick && init?.headers) {
			const headers = init.headers;
			const authValue = headers instanceof Headers
				? headers.get('Authorization')
				: headers['Authorization'] || headers['authorization'];
			if (authValue && authValue.startsWith('Bearer ')) {
				_kickAuthToken = authValue;
			}
		}

		const response = await _originalFetch.apply(this, args);

		// Intercept drops progress response
		try {
			if (isKick && new URL(url, location.href).pathname === '/api/v1/drops/progress') {
				const clone = response.clone();
				clone.json().then(data => {
					if (data?.data && Array.isArray(data.data)) {
						_interceptedAllCampaigns = data.data;
						_interceptedClaimedCampaigns = data.data.filter(c =>
							c.rewards && c.rewards.some(r => r.claimed)
						);
						_claimedInventoryReady = true;
						_progressInventoryReady = true;
						if (_onClaimedDataReady && _isClaimedPage()) {
							setTimeout(() => _onClaimedDataReady(), 500);
						}
						// El progreso NO se limita al inventario: en /drops/campaigns es
						// lo que marca en los badges que drops ya estan reclamados.
						if (_onProgressDataReady) {
							setTimeout(() => _onProgressDataReady(), 500);
						}
					}
				}).catch(() => { });
			}
			// El reto diario, gratis: la pagina lo pide para su propio modal del cofre.
			if (isKick && new URL(url, location.href).pathname === '/api/v1/gamification/challenges') {
				response.clone().json().then(data => {
					if (data?.data && Array.isArray(data.data)) {
						_kickChallenges = data.data;
						if (_onChallengesReady) setTimeout(() => _onChallengesReady(), 0);
					}
				}).catch(() => { });
			}
			// La racha. La pide la propia pagina —al cargar desde el 2026-11-24; antes
			// solo al abrir el modal del cofre—, asi que aqui no se compone ninguna URL:
			// se reconoce la que pasa y se lee su cuerpo. Las dos rutas (ver arriba); el
			// `<id>` de la vieja se acepta como comodin y no se captura.
			if (isKick && /^\/api\/v1\/gamification\/(?:users\/[^/]+\/)?streak$/
					.test(new URL(url, location.href).pathname)) {
				response.clone().json().then(data => {
					const d = data && data.data;
					// Las recargas, antes que la racha y por su cuenta: van en la misma
					// respuesta (ver _kickStreakRecharges) y un 0 tambien es un dato —no
					// te queda ninguna—. La ruta vieja no las trae y entonces no se tocan.
					const saldo = d && d.recharge && d.recharge.balance;
					if (saldo !== undefined && saldo !== null && Number.isFinite(Number(saldo)) && Number(saldo) >= 0) {
						_kickStreakRecharges = Number(saldo);
					}
					// `current_streak` es el campo de hoy y `length_days` el de la ruta
					// vieja. Se pregunta por PRESENCIA y no con `||`: una racha de 0 es
					// un dato (la que se perdio) y no debe caer al otro campo.
					const bruto = d && (d.current_streak !== undefined ? d.current_streak : d.length_days);
					// Sin campo no hay dato: `Number(undefined)` y `Number(null)` no
					// pueden colarse como una racha de NaN o de 0.
					if (bruto === undefined || bruto === null) return;
					const dias = Number(bruto);
					// Un 0 es una racha de verdad —la que se perdio—, asi que la guarda
					// es por finitud y no por verdad.
					if (!Number.isFinite(dias) || dias < 0) return;
					_kickStreakDays = dias;
					if (_onStreakReady) setTimeout(() => _onStreakReady(), 0);
				}).catch(() => { });
			}
		} catch (e) { /* noop */ }
		return response;
	};

	// =============================================
	// LOS BOTONES DE LA CABECERA, AL PIE (solo escritorio)
	// =============================================
	// Más en NOTAS-DEL-CODIGO.md, nota 11.
	const JOIN_STYLE_ID = "kick-drops-join-style";
	const SEL_HEADER_JOIN = 'a.max-lg\\:hidden[href^="/category/"][href$="/drops"]';
	const SEL_DETAILS_BTN = 'button[aria-haspopup="dialog"]';
	const CLONE_ATTR = "data-kick-drops-footer-clone";

	function _injectJoinStyle() {
		if (document.getElementById(JOIN_STYLE_ID)) return;
		const style = document.createElement("style");
		style.id = JOIN_STYLE_ID;
		style.textContent =
			'button[aria-haspopup="dialog"] ~ a.lg\\:hidden[href^="/category/"][href$="/drops"]' +
			' { display: inline-flex !important; }';
		(document.head || document.documentElement).appendChild(style);
	}

	// El pie de una cabecera: el padre del unico "Más detalles" de su tarjeta. Se
	// sube hasta el primer ancestro que tenga alguno; si tiene mas de uno es que ya
	// estamos en el grupo del juego (varias sub-campañas) y no se sabe cual es el
	// suyo, asi que se deja la tarjeta como esta.
	function _footerOfHeader(header) {
		let n = header.parentElement;
		for (let i = 0; i < 10 && n && n !== document.body; i++, n = n.parentElement) {
			const btns = n.querySelectorAll(SEL_DETAILS_BTN);
			if (btns.length === 1) return btns[0].parentElement;
			if (btns.length > 1) return null;
		}
		return null;
	}

	function _moveHeaderButtons() {
		let changed = false;
		document.querySelectorAll(SEL_HEADER_JOIN).forEach((join) => {
			const header = join.parentElement;
			const footer = header && _footerOfHeader(header);
			if (!footer || footer.contains(join)) return;
			// Los gemelos que Kick ya pone en el pie, sin contar nuestros clones: si
			// contaran, el de "Conectar" pasaria por nativo en la vuelta siguiente, se
			// borraria, y a la otra se volveria a clonar.
			const nativeHrefs = new Set(Array.from(footer.querySelectorAll("a[href]:not([" + CLONE_ATTR + "])"))
				.map(a => a.getAttribute("href")));
			const footerJoin = Array.from(footer.querySelectorAll("a.lg\\:hidden"))
				.find(a => a.getAttribute("href") === join.getAttribute("href"));
			// Lo que hay que clonar: todo lo accionable de la cabecera salvo lo que ya
			// tiene gemelo en el pie (hoy, "Participar").
			const originals = Array.from(header.children).filter(el =>
				el.matches("a[href], button") &&
				!(el.matches("a[href]") && nativeHrefs.has(el.getAttribute("href"))));
			// Idempotente sin marcas en la cabecera: si React repinta el pie, los
			// clones desaparecen y se rehacen; si repinta la cabecera, cuadran igual.
			const clones = footer.querySelectorAll("[" + CLONE_ATTR + "]");
			if (clones.length !== originals.length ||
				originals.some((el, i) => clones[i].textContent !== el.textContent)) {
				clones.forEach(c => c.remove());
				let anchor = footerJoin || footer.lastElementChild;
				originals.forEach((el) => {
					const clone = el.cloneNode(true);
					clone.removeAttribute("id");
					clone.removeAttribute("aria-controls");
					clone.classList.remove("lg:hidden");
					clone.classList.add("max-lg:hidden");
					clone.setAttribute(CLONE_ATTR, "1");
					if (!el.matches("a[href]")) {
						clone.addEventListener("click", (e) => { e.preventDefault(); el.click(); });
					}
					if (anchor) anchor.after(clone); else footer.appendChild(clone);
					anchor = clone;
				});
				changed = true;
			}
			if (!header.classList.contains("lg:hidden")) {
				header.classList.add("lg:hidden");
				changed = true;
			}
		});
		return changed;
	}

	function _startFooterButtons() {
		_injectJoinStyle();
		_moveHeaderButtons();
		let timer = null;
		const obs = new MutationObserver(() => {
			// Fuera de /drops no hay tarjetas que tocar, y en un canal el chat muta sin parar.
			if (timer || !_enDrops()) return;
			timer = setTimeout(() => {
				timer = null;
				// Lo que escribe _moveHeaderButtons son nodos (los clones) y el
				// observer mira `childList`: sin tirar esos registros se veria a si
				// mismo y se volveria a programar.
				if (_moveHeaderButtons()) obs.takeRecords();
			}, 200);
		});
		obs.observe(document.body, { childList: true, subtree: true });
	}
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", _startFooterButtons, { once: true });
	} else {
		_startFooterButtons();
	}

	// =============================================
	// CANALES, CATEGORIA Y "PARTICIPAR": EN PESTAÑA NUEVA
	// =============================================
	// Más en NOTAS-DEL-CODIGO.md, nota 12.
	const RE_CHANNEL_PATH = /^\/[A-Za-z0-9_-]+\/?$/;
	const RE_CATEGORY_PATH = /^\/category\/[^/?#]+\/?$/;
	const RE_JOIN_PATH = /^\/category\/[^/?#]+\/drops\/?$/;
	function _newTabTarget(a) {
		const href = a.getAttribute("href") || "";
		if (a.target && a.target !== "_self") return null;
		if (RE_JOIN_PATH.test(href)) return href;
		if (a.closest('[role="dialog"]') && (RE_CHANNEL_PATH.test(href) || RE_CATEGORY_PATH.test(href))) return href;
		return null;
	}
	window.addEventListener("click", (e) => {
		if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		// Solo en /drops: un «Participar» o un canal fuera de aqui navega como siempre.
		if (!_enDrops()) return;
		const a = e.target && e.target.closest && e.target.closest("a[href]");
		const href = a && _newTabTarget(a);
		if (!href) return;
		e.preventDefault();
		e.stopPropagation();
		window.open(new URL(href, location.origin).href, "_blank", "noopener");
	}, true);

	window.addEventListener("load", () => {

		// =============================================
		// INTERNACIONALIZACION (i18n)
		// =============================================

		const userLang = document.documentElement.getAttribute("lang") || navigator.language || "en";
		// La region se cae (pt-BR lee portugues), salvo en dos casos: el chino tradicional
		// tiene su propio bloque —Kick lo sirve como zh-Hant, y zh-TW, zh-HK o zh-MO leen ese—,
		// y el noruego llega del navegador como nb o nn, que son el mismo bloque «no».
		const _langBase = userLang.split("-")[0].toLowerCase();
		const lang = /^zh-(tw|hk|mo|hant)\b/i.test(userLang) ? "zh-TW"
			: (_langBase === "nb" || _langBase === "nn") ? "no" : _langBase;
		// Fechas y numeros: Kick sirve el serbio en alfabeto latino, y Intl con «sr» a secas
		// escribe los meses en cirilico, en otro alfabeto que el texto que los rodea.
		const intlLang = lang === "sr" ? "sr-Latn" : lang;
		const i18n = {
			es: {

				addKeyword: "Añadir Keyword",
				deleteKeywordTooltip: "Haga click para eliminar keyword",
				deleteKeywordQuestion: "¿Eliminar la keyword \"{kw}\"?",
				editKeywords: "Editar Keywords",
				resetKeywords: "Restaurar Predeterminadas",
				confirmReset: "¿Restaurar las keywords por defecto?",
				keywordsRestored: "Keywords restauradas. Recargando...",
				keywordsModified: "Las keywords han sido modificadas, estas son las actuales: ",
				reloading: "Recargando...",
				currentKeywords: "Keywords actuales (haga clic en una para eliminar):",
				noResults: "No se encontraron campañas relacionadas con tus keywords.",
				dropsActive: "Drops Abiertos",
				dropsExpired: "Drops Cerrados",
				dropsUpcoming: "Drops Próximos",
				editPrompt: "Palabras clave separadas por coma:",
				searching: "Buscando",
				reload: "Recargar drops",
				resetAlerts: "Restablecer alertas",
				confirmResetAlerts: "¿Restablecer las alertas? Todas las campañas que casen con tus keywords volverán a salir como nuevas (🔔).",
				hideExpired: "Ocultar cerrados/completados del inventario, reclamación de drops automática",
				changes_detected: "Cambios detectados",
				viewed: "Mostrar",
				markAllAsViewed: "Marcar todas como vistas",
				noNotifications: "Sin alertas",
				accept: "Aceptar",
				cancel: "Cancelar",
				yes: "Sí",
				no: "No",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Información del script",
				scriptInfoName: "Nombre:",
				scriptInfoVersion: "Versión:",
				scriptInfoDescription: "Descripción:",
				scriptInfoDescriptionText: "Resalta en la propia página las campañas de drops que coinciden con tus keywords: verde en la pestaña de campañas, azul en la de próximas y rojo en la de cerradas. El panel las lista separadas en abiertos, próximos y cerrados —las tres a la vez, porque las saca de la API: cada pestaña de Kick enseña solo su lista, así que leyendo solo lo que hay delante nunca se verían juntas—, con la ventana de fechas, la keyword que la encontró y cada recompensa con las horas que pide. Una keyword casa en cualquier parte del texto, así que «rage» encuentra una campaña llamada «averageaden $5 Bonus»; la etiqueta de la tarjeta dice cuál fue, para que ninguna aparezca sin explicar por qué. Las recompensas que ya tienes van con ✓ y tachadas, una a una, y el badge que no tiene nada pendiente se queda sin su tiempo. Lo que ya te ganaste y no has recogido va aparte, con 🎁 y sin atenuar, porque solo le falta un clic, y el aviso de cierre también los cuenta. Lo que está por cerrar va primero: cuando a una recompensa que aún no tienes se le acaba el tiempo en menos de 72 h, su tarjeta dice cuánto queda y cuánto te falta por ver —rojo por debajo de 24 h— o que ya no da tiempo, y el mismo ⏳ cae en la tarjeta de la campaña en la página. Las próximas llevan también sus recompensas y lo que cuesta cada tramo, pero nunca un plazo: antes de que abra no corre prisa nada, y una cuenta atrás el día antes solo alarma. Y una cerrada que ya reclamaste entera no se lista, porque Kick la mueve a reclamados: el panel no enseña filas que la página no tiene. Keywords editables: clic en una para borrarla, + para añadir, editarlas en bloque o restaurar las predeterminadas. Una keyword que empieza por «-» descarta: «-console» deja fuera la campaña aunque otra keyword la hubiera encontrado, y se lleva con ella el resaltado, la tarjeta y el aviso. Y cuatro filtros de vista recortan la lista de abiertos sin tocar nada más —lo que aún te falta, lo que cierra pronto, lo que ya ganaste y no has recogido, y lo que se saca en una hora o menos—: se combinan, y una tarjeta tiene que pasarlos todos; se recuerdan, y la pestaña dice cuántas tarjetas se ven de cuántas hay. La lista de abiertos se ordena por lo que antes cierra o por lo que menos tiempo te pide, a elección. Y cada campaña abierta lleva en su propia tarjeta de la página el tiempo que te falta para llevarte todo lo que queda —su recompensa más cara, porque el tiempo visto es por campaña—, de modo que el coste se ve haciendo scroll. Las campañas abiertas y las próximas se copian como texto con el 🔗: título, fechas y recompensas, con el enlace a la pestaña donde viven —abiertas o próximas—, porque en Kick una campaña no tiene dirección propia. Si no llegan tus datos de reclamado y visto —sin ellos no se sabe qué tienes ni cuánto llevas—, el panel lo dice en vez de quedarse callado con las marcas apagadas. Y lo mismo si la API de campañas no contesta tras varios reintentos: sin ella faltan las próximas, las cerradas y lo que pide cada recompensa. Donde Kick pinte una barra de progreso, pasar el ratón dice cuánto tiempo de visualización te falta exactamente, y pulsar abre el detalle del drop. En la pestaña de reclamados se pinta una rejilla propia que además dice cuánto hace que conseguiste cada cosa, y sustituye a la lista de Kick para no enseñar lo mismo dos veces. La casilla oculta lo completado y activa la reclamación automática, tanto de los drops terminados como del cofre de recompensa diaria que Kick da por ver streams (que no es un drop): el cofre se abre solo cuando la recompensa está disponible, se detecta sin depender del idioma y se revisa siempre después de los drops, nunca en medio. Y reclama también en la pestaña de cerradas: lo que caduca con la campaña es el progreso, no lo que ya te ganaste, así que una recompensa que desbloqueaste antes del cierre se sigue cobrando desde ahí. Salvo que la campaña pida vincular la cuenta del juego y no lo esté: Kick deja el botón activo y solo da error al pulsarlo, así que ahí no lo pulsa, y la recompensa se queda a la vista hasta que la vincules. Y lo completado que oculta incluye la recompensa que ya reclamaste, que Kick deja en la página como una baldosa pelada: lo que decide que está reclamada son tus datos de reclamado, no la forma de la página. Y el cofre sale además como una baldosa más de esa rejilla, con la barra de progreso de Kick: los minutos de visualización que le faltan —el ratón encima los dice, y un clic abre el modal del cofre sin reclamar nada—, que se reclamará solo al llegar al final, y —en cuanto se pueda cobrar— un botón que lo cobra y deja abierto el resultado de Kick. Y solo la de hoy: cerrada la ventana del día, la baldosa desaparece hasta que llega el reto nuevo. Y si Kick lleva un cofre de evento además del diario —como el de Halloween—, sale como otra baldosa con su nombre, sus minutos y su propio cofre animado, sacado de Kick y no del script, así que uno nuevo aparece solo; el reclamo automático cobra todos los que estén listos, uno tras otro en la misma apertura del cofre, y estos no cuentan para la racha. Y con la casilla puesta, lo que suelta un cofre de temporada queda además visto en Recompensas, como si hubieras entrado en esa pestaña, así que Kick ya no te lo desembala allí. Y el cofre semanal de Kick —600 minutos a lo largo de la semana, de lunes a lunes— lleva lo mismo: su baldosa, su reclamo automático y su banda, y tampoco cuenta para la racha. En la pestaña 🔔, cada uno lleva además una banda bajo el medidor de racha, solo informativa: cuánto llevas, cuánto te falta y cuándo se reinicia. Pulsar la baldosa o la banda de un cofre abre el modal de Kick con ese cofre delante: el diario en el diario y el del evento en el suyo. Marca con 🔔 —en el panel y en la propia tarjeta— las campañas que cambiaron desde la última vez, con una cuenta de pendientes y un botón 👁️ que las da por vistas y te lleva a la pestaña de campañas. Y pulsar una tarjeta del panel te lleva a su campaña en la página —a la pestaña donde vive, si no es la que tienes delante—, y al llegar el panel vuelve a esa tarjeta y la resalta unos segundos con el color de su sección, para que no la pierdas de vista. Y la racha diaria ya no es una fila más: el panel pinta el medidor del cofre —días encadenados, minutos vistos, cuándo se reinicia y si está a salvo—, que no se descarta hasta salvarla; el 👁️ solo calla el pitido y la cuenta, suena una vez por día y por reto, y con la casilla puesta el panel se planta en esa pestaña hasta que la racha esté a salvo. Y con la racha ya leída, pulsar el medidor abre el modal del cofre, igual que su baldosa: solo abre, nunca reclama. Y junto a los días, el rayo azul de Kick con las recargas que te quedan: Kick te deja gastarlas para recuperar al instante una racha perdida, y el script nunca gasta ninguna. Y en la pestaña de campañas, en escritorio, los botones que Kick pone arriba en cada tarjeta —Participar, Conectar— bajan junto a «Más detalles», como ya los coloca Kick en el móvil. Y los canales y la categoría de la ventana de «Más detalles», y todos los «Participar», se abren en pestaña nueva, para que la lista de campañas siga donde la dejaste. En esa misma ventana, cada canal participante lleva una marca de si está en vivo —verde con sus espectadores, gris si no transmite el juego de la campaña, un signo de interrogación si no se pudo saber— y la lista se ordena sola: primero los que transmiten, de más a menos espectadores, y luego los demás por orden alfabético; se vuelve a consultar cada minuto mientras la ventana sigue abierta. Solo en la pestaña de campañas abiertas: en próximas y cerradas la ventana se queda como la pinta Kick, sin marcas y sin consultas.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Idiomas:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privacidad:",
				scriptInfoPrivacyText: "Tus keywords y ajustes se guardan solo en tu navegador. Las consultas de drops e inventario van únicamente a la API de Kick (web.kick.com, kick.com) reusando tu propia sesión; el token se mantiene en memoria, nunca se guarda en disco. No hay terceros involucrados y no se envía nada al autor del script.",
				liveBadgeOffline: "Desconectado",
				liveTipLive: "En vivo · {n} espectadores",
				liveTipOffline: "No está transmitiendo el juego de esta campaña",
				liveTipUnknown: "No se pudo saber si está en vivo",
				liveTipChecking: "Comprobando si está en vivo…",

				readingApiDrops: "Leyendo cambios en drops desde la API...",
				earnedUnclaimed: "ganado, falta reclamar",
				urgentUnclaimed: "sin reclamar",
				filterPending: "Algo pendiente",
				filterSoon: "Cierra pronto",
				filterUnclaimed: "Sin reclamar",
				filterQuick: "Tramo ≤ 1 h",
				filterBarHint: "Filtra solo la pestaña de abiertos. Los filtros se combinan: una tarjeta tiene que pasarlos todos.",
				noResultsFiltered: "Nada pasa los filtros activos.",
				clearFilters: "Quitar filtros",
				negativeKeywordHint: "escribe -palabra para descartar",
				sortLabel: "Orden:",
				sortUrgent: "Lo que antes cierra",
				sortCheapest: "Lo más barato",
				sortCheapestHint: "Ordena por lo que menos te pide para sacar algo. El ⏱ de la tarjeta es otra cuenta: lo que cuesta llevárselo todo.",
				remainingToFinish: "lo que te falta para llevártelo todo de aquí",
				noInventoryData: "Sin inventario: no se sabe qué tienes reclamado ni cuánto llevas visto.",
				noApiData: "La API de campañas no contestó: faltan las próximas, las cerradas y lo que pide cada recompensa.",
				dailyStreakReminder: "Recompensa diaria: llevas {done} de {total} min. No pierdas la racha de hoy.",
				streakLabel: "Racha",
				streakResetsIn: "se reinicia en {t}",
				streakSafe: "a salvo hoy",
				streakAtRisk: "en riesgo hoy",
				streakRead: "Pulsa para leer tu racha: abre y cierra el cofre de Kick, que es quien la trae",
				streakRecharges: "Recargas de racha: {n}. Si pierdes la racha, Kick te deja gastarlas para recuperarla al instante y seguir donde la dejaste",
				streakSilence: "Callar el aviso. El medidor se queda hasta que salves la racha, y volverá a sonar mañana si sigue sin hacerse",
				urgentClosesIn: "cierra en",
				urgentNeed: "te faltan",
				urgentMinimum: "lo mínimo",
				urgentNoTime: "no da tiempo",
				claimedInventoryTitle: "Reclamados",
				shareCopy: "Copiar para compartir",
				collapsePanel: "Ocultar el panel",
				expandPanel: "Mostrar el panel",
				dailyRewardTitle: "Recompensa diaria",
				dailyRewardAuto: "Se reclama solo al terminar el tiempo",
				dailyRewardClaim: "Reclamar",
				shareCopied: "Copiado",







				timeRemaining: "Tiempo restante",
				progress: "Progreso",
				rewards: "Recompensas",
				minutesShort: "min",
				dropDetails: "Detalle del drop"
			},
			en: {

				addKeyword: "Add Keyword",
				deleteKeywordTooltip: "Click to delete keyword",
				deleteKeywordQuestion: "Delete keyword \"{kw}\"?",
				editKeywords: "Edit Keywords",
				resetKeywords: "Reset to Default",
				confirmReset: "Reset keywords to default?",
				keywordsRestored: "Keywords restored. Reloading...",
				keywordsModified: "Keywords modified. These are the current keywords: ",
				reloading: "Reloading...",
				currentKeywords: "Current keywords (click on one to delete):",
				noResults: "No drops matched your keywords.",
				dropsActive: "Active Drops",
				dropsExpired: "Expired Drops",
				dropsUpcoming: "Upcoming Drops",
				editPrompt: "Comma-separated keywords:",
				searching: "Searching",
				reload: "Reload drops",
				resetAlerts: "Reset alerts",
				confirmResetAlerts: "Reset alerts? Every campaign matching your keywords will show up as new again (🔔).",
				hideExpired: "Hide expired/completed from inventory, automatic drops claiming",
				changes_detected: "Changes detected",
				viewed: "Shown",
				markAllAsViewed: "Mark all as viewed",
				noNotifications: "No alerts",
				accept: "Accept",
				cancel: "Cancel",
				yes: "Yes",
				no: "No",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Script Information",
				scriptInfoName: "Name:",
				scriptInfoVersion: "Version:",
				scriptInfoDescription: "Description:",
				scriptInfoDescriptionText: "Highlights the drop campaigns matching your keywords on the page: green on the campaigns tab, blue on coming soon, red on expired. The panel lists them split into active, upcoming and expired —all three at once, because it reads them from the API: each of Kick's tabs shows only its own list, so reading only what is in front of you they would never be seen together—, with the date window, the keyword that matched and each reward with the hours it needs. A keyword matches anywhere in the text, so \"rage\" finds a campaign called \"averageaden $5 Bonus\"; the card says which keyword it was, so none of them shows up without explaining why. Rewards you already own are ticked and struck through one by one, and a badge with nothing left to earn drops the watch time it asked for. What you already earned but have not collected is flagged apart with 🎁 —not dimmed— because it only needs a click, and the closing warning counts those too. What is about to close comes first: when a reward you do not own yet runs out of time within 72 hours, its card says how long is left and how much watch time you still need —red under 24 hours— or that it no longer fits, and the same ⏳ lands on the campaign's card on the page. Upcoming campaigns also carry their rewards and what each tier costs, but never a deadline: nothing is urgent before it opens, and a countdown the day before only alarms. And a closed campaign you already claimed in full is not listed, because Kick moves it to claimed: the panel does not show rows the page does not have. Keywords are editable: click one to delete it, + to add, edit them in bulk or reset to the defaults. A keyword starting with \"-\" excludes: \"-console\" drops the campaign even if another keyword had found it, and takes the highlight, the card and the alert with it. And four view filters trim the open list without touching anything else —what you still have left, what closes soon, what you already earned and have not collected, and what takes an hour or less—: they combine, so a card has to pass all of them; they are remembered, and the tab says how many cards are showing out of how many there are. The open list is sorted by whatever closes first or by whatever asks the least time, your choice. And every open campaign carries, on its own card on the page, the time you still need to take everything that is left —its most expensive reward, because the watch time is per campaign—, so the cost is visible while scrolling. Open and upcoming campaigns can be copied as text with the 🔗: title, dates and rewards, with a link to the tab they live in —campaigns or coming soon— because in Kick a campaign has no address of its own. If your claimed-and-watched data never arrives —without it there is no telling what you own or how much you have watched— the panel says so instead of going quiet with its marks switched off. The same goes for the campaigns API when it has still not answered after a few retries: without it, upcoming, closed and what each reward takes are missing. Wherever Kick draws a progress bar, hovering says exactly how much watch time you still need, and clicking opens the drop details. The claimed tab gets a grid of its own that also says how long ago you got each thing, and it replaces Kick's list so the same thing is not shown twice. The checkbox hides what is completed and turns on automatic claiming, both of finished drops and of the daily reward chest Kick gives for watching streams (which is not a drop): the chest is only opened when the reward is actually available, it is detected without relying on language, and it is always checked after the drops, never during. And it claims on the expired tab too: what ends with the campaign is the progress, not what you already earned, so a reward you unlocked before it closed is still collected from there. Except when the campaign asks you to link the game's account and it is not linked: Kick leaves the button enabled and only errors when it is pressed, so there it is not pressed, and the reward stays in view until you link it. And what it hides includes the reward you already claimed, which Kick leaves on the page as a bare tile: what decides it is claimed is your claimed-and-watched data, not the shape of the page. And that chest also shows up as one more tile in the grid, with Kick's own progress bar: the watch minutes it still needs —hovering says them, and a click opens the chest's modal without claiming anything—, that it will be claimed by itself once they are done, and —as soon as it can be claimed— a button that claims it and leaves Kick's result open. And only today's: once the day window closes the tile goes away until the new challenge arrives. And if Kick runs an event chest next to the daily one —like the Halloween one—, it shows up as one more tile with its name, its minutes and its own animated chest, taken from Kick and not from the script, so a new one appears by itself; the automatic claim collects every one that is ready, one after another in the same opening of the chest, and these do not count towards the streak. And with the checkbox on, whatever a seasonal chest drops is also marked as seen in Rewards, as if you had opened that tab, so Kick no longer unboxes it for you there. And Kick's weekly chest —600 minutes across the week, Monday to Monday— gets the same: its tile, its automatic claim and its band, and it does not count towards the streak either. On the 🔔 tab, each one also gets a band under the streak meter, purely informative: how much you have watched, how much is left and when it resets. Clicking a chest's tile or band opens Kick's modal with that chest in front: the daily one on the daily chest and an event's on its own. It flags campaigns that changed since you last looked with a 🔔 —in the panel and on the card itself— plus a pending count and an 👁️ button that marks them as seen and takes you to the campaigns tab. And clicking a panel card takes you to its campaign on the page —to the tab where it lives, if it is not the one in front of you—, and on arrival the panel goes back to that card and highlights it for a few seconds in its section's color, so you don't lose sight of it. And the daily streak is no longer one more row: the panel draws the chest's meter —days chained, minutes watched, when it resets and whether it is safe—, and it cannot be dismissed until you save it; the 👁️ only silences the beep and the count, it sounds once per day and per challenge, and with the checkbox ticked the panel plants itself on that tab until the streak is safe. And once the streak has been read, clicking the meter opens the chest's modal, just like its tile: it only opens, it never claims. And next to the days, Kick's blue bolt with the recharges you have left: Kick lets you spend them to get a lost streak back at once, and the script never spends one. And on the campaigns tab, on desktop, the buttons Kick puts at the top of each card —Participate, Connect— move down next to More details, the way Kick itself lays them out on phones. And the channels and the category in the More details window, and every Participate, open in a new tab, so the campaign list stays where you left it. In that same window, each participating channel carries a mark saying whether it is live —green with its viewer count, grey if it is not streaming the campaign's game, a question mark if it could not be found out— and the list sorts itself: those streaming first, from most to fewest viewers, then the rest alphabetically; it is checked again every minute while the window stays open. Only on the open-campaigns tab: on coming soon and expired the window stays as Kick draws it, with no marks and no queries.",
				scriptInfoAuthor: "Author:",
				scriptInfoLanguages: "Languages:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privacy:",
				scriptInfoPrivacyText: "Your keywords and settings stay in your browser only. Drop and inventory queries go exclusively to Kick's own API (web.kick.com, kick.com), reusing your existing session; the token is kept in memory and never written to disk. No third parties are involved and nothing is sent to the script author.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} viewers",
				liveTipOffline: "Not streaming this campaign's game",
				liveTipUnknown: "Could not tell whether it is live",
				liveTipChecking: "Checking whether it is live…",

				readingApiDrops: "Reading drop changes from API...",
				earnedUnclaimed: "earned, not claimed",
				urgentUnclaimed: "unclaimed",
				filterPending: "Something left",
				filterSoon: "Closing soon",
				filterUnclaimed: "Unclaimed",
				filterQuick: "Tier ≤ 1 h",
				filterBarHint: "Filters the active tab only. Filters combine: a card has to pass all of them.",
				noResultsFiltered: "Nothing matches the active filters.",
				clearFilters: "Clear filters",
				negativeKeywordHint: "type -word to exclude",
				sortLabel: "Sort:",
				sortUrgent: "Closing first",
				sortCheapest: "Cheapest first",
				sortCheapestHint: "Sorts by what asks the least to get something. The ⏱ on the card is a different figure: what it costs to take everything.",
				remainingToFinish: "what you still need to take everything from here",
				noInventoryData: "No inventory: what you own and how much you have watched are unknown.",
				noApiData: "The campaigns API did not answer: upcoming, closed and what each reward takes are missing.",
				dailyStreakReminder: "Daily reward: {done} of {total} min watched. Do not lose today's streak.",
				streakLabel: "Streak",
				streakResetsIn: "resets in {t}",
				streakSafe: "safe today",
				streakAtRisk: "at risk today",
				streakRead: "Click to read your streak: it opens and closes Kick's chest, which is what carries it",
				streakRecharges: "Streak recharges: {n}. If you lose your streak, Kick lets you spend them to restore it instantly and pick up where you left off",
				streakSilence: "Silence the alert. The meter stays until you save the streak, and it will sound again tomorrow if it is still undone",
				urgentClosesIn: "closes in",
				urgentNeed: "you still need",
				urgentMinimum: "minimum",
				urgentNoTime: "not enough time",
				claimedInventoryTitle: "Claimed",
				shareCopy: "Copy to share",
				collapsePanel: "Hide the panel",
				expandPanel: "Show the panel",
				dailyRewardTitle: "Daily reward",
				dailyRewardAuto: "Claimed automatically when the time is up",
				dailyRewardClaim: "Claim",
				shareCopied: "Copied",







				timeRemaining: "Time remaining",
				progress: "Progress",
				rewards: "Rewards",
				minutesShort: "min",
				dropDetails: "Drop details"
			},
			de: {
				scriptInfoPrivacyText: "Deine Schlüsselwörter und Einstellungen bleiben nur in deinem Browser. Abfragen zu Drops und Inventar gehen ausschließlich an die eigene API von Kick (web.kick.com, kick.com) und nutzen deine bestehende Sitzung; das Token bleibt im Speicher und wird nie auf die Festplatte geschrieben. Es sind keine Dritten beteiligt und an den Autor des Skripts wird nichts gesendet.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} Zuschauer",
				liveTipOffline: "Streamt das Spiel dieser Kampagne gerade nicht",
				liveTipUnknown: "Konnte nicht feststellen, ob live gestreamt wird",
				liveTipChecking: "Prüfe, ob live gestreamt wird…",
				minutesShort: "min",
				dropDetails: "Drop-Details",
				rewards: "Belohnungen",
				progress: "Fortschritt",
				timeRemaining: "Restzeit",
				urgentMinimum: "mindestens",
				remainingToFinish: "was dir noch fehlt, um hier alles mitzunehmen",
				scriptInfoPrivacy: "Datenschutz:",
				addKeyword: "Keyword hinzufügen",
				deleteKeywordTooltip: "Klicken um Keyword zu löschen", deleteKeywordQuestion: "Keyword löschen \"{kw}\"?",
				editKeywords: "Keywords bearbeiten", resetKeywords: "Standard wiederherstellen",
				confirmReset: "Keywords auf Standard zurücksetzen?",
				keywordsRestored: "Keywords wiederhergestellt. Neu laden...",
				keywordsModified: "Schlüsselwörter geändert. Das sind die aktuellen: ",
				reloading: "Neu laden...", currentKeywords: "Aktuelle Keywords (klicken zum Löschen):",
				noResults: "Keine Drops gefunden.", dropsActive: "Offene Drops",
				dropsExpired: "Geschlossene Drops", dropsUpcoming: "Kommende Drops",
				editPrompt: "Kommagetrennte Keywords:",
				searching: "Suche", reload: "Drops neu laden",
				resetAlerts: "Hinweise zurücksetzen",
				confirmResetAlerts: "Hinweise zurücksetzen? Jede Kampagne, die zu deinen Keywords passt, erscheint wieder als neu (🔔).",
				hideExpired: "Abgelaufene/erledigte aus dem Inventar ausblenden, Drops automatisch abholen",
				changes_detected: "Änderungen erkannt", viewed: "Anzeigen",
				markAllAsViewed: "Alle als gesehen markieren",
				noNotifications: "Keine Hinweise",
				accept: "Akzeptieren", cancel: "Abbrechen", yes: "Ja", no: "Nein",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Skript-Informationen", scriptInfoName: "Name:",
				scriptInfoVersion: "Version:", scriptInfoDescription: "Beschreibung:",
				scriptInfoDescriptionText: "Hebt die Drop-Kampagnen, die zu deinen Keywords passen, direkt auf der Seite hervor: grün im Tab Kampagnen, blau bei Demnächst, rot bei Beendet. Das Panel listet sie getrennt nach aktiv, demnächst und beendet auf —alle drei auf einmal, weil es sie aus der API liest: jeder Tab von Kick zeigt nur seine eigene Liste, und wer nur liest, was gerade vor ihm liegt, bekäme sie nie zusammen zu sehen—, mit dem Zeitraum, dem Keyword, das getroffen hat, und jeder Belohnung samt der Stunden, die sie verlangt. Ein Keyword trifft an jeder Stelle des Textes, deshalb findet „rage“ eine Kampagne namens „averageaden $5 Bonus“; die Karte sagt, welches Keyword es war, damit keine ohne Erklärung auftaucht. Belohnungen, die du schon hast, werden einzeln abgehakt und durchgestrichen, und einem Abzeichen, bei dem nichts mehr zu holen ist, fällt die Zeitangabe weg. Was du schon verdient, aber nicht abgeholt hast, steht mit 🎁 gesondert da —nicht abgeblendet—, weil nur noch ein Klick fehlt, und die Ablaufwarnung zählt es mit. Was bald endet, steht oben: Wenn einer Belohnung, die dir noch fehlt, innerhalb von 72 Stunden die Zeit ausgeht, sagt ihre Karte, wie lange noch bleibt und wie viel Sehzeit dir fehlt —rot unter 24 Stunden— oder dass es nicht mehr reicht, und dasselbe ⏳ landet auf der Karte der Kampagne auf der Seite. Kommende Kampagnen tragen ebenfalls ihre Belohnungen und den Preis jeder Stufe, aber niemals eine Frist: vor dem Start ist nichts dringend, und ein Countdown am Vortag beunruhigt nur. Und eine beendete Kampagne, die du schon vollständig abgeholt hast, wird nicht aufgeführt, weil Kick sie zu den Abgeholten verschiebt: das Panel zeigt keine Zeilen, die die Seite nicht hat. Keywords sind editierbar: klicke eines an, um es zu löschen, + zum Hinzufügen, alle auf einmal bearbeiten oder die Standardwerte wiederherstellen. Ein Keyword, das mit „-“ beginnt, schließt aus: „-console“ wirft die Kampagne hinaus, auch wenn ein anderes Keyword sie gefunden hatte, und nimmt Hervorhebung, Karte und Hinweis mit. Und vier Ansichtsfilter kürzen die Liste der offenen, ohne sonst etwas anzufassen —was dir noch fehlt, was bald endet, was du verdient und nicht abgeholt hast, und was in einer Stunde oder weniger drin ist—: Sie werden kombiniert, eine Karte muss also alle erfüllen; sie werden gemerkt, und der Tab sagt, wie viele Karten von wie vielen zu sehen sind. Die Liste der offenen wird danach sortiert, was zuerst endet, oder danach, was am wenigsten Zeit verlangt, ganz wie du willst. Und jede offene Kampagne trägt auf ihrer eigenen Karte auf der Seite die Zeit, die dir fehlt, um alles Übrige mitzunehmen —ihre teuerste Belohnung, denn die Sehzeit zählt pro Kampagne—, damit die Kosten beim Scrollen sichtbar sind. Offene und kommende Kampagnen lassen sich mit dem 🔗 als Text kopieren: Titel, Zeitraum und Belohnungen, mit einem Link auf den Tab, in dem sie leben —Kampagnen oder Demnächst—, denn bei Kick hat eine Kampagne keine eigene Adresse. Wenn deine Daten zu Abgeholtem und Gesehenem nie ankommen —ohne sie lässt sich nicht sagen, was du hast oder wie viel du gesehen hast—, sagt das Panel es, statt mit abgeschalteten Markierungen zu schweigen. Dasselbe gilt für die Kampagnen-API, wenn sie nach mehreren Versuchen nicht antwortet: Ohne sie fehlen kommende, geschlossene und was jede Belohnung verlangt. Überall, wo Kick einen Fortschrittsbalken zeichnet, sagt ein Zeigen mit der Maus genau, wie viel Sehzeit dir noch fehlt, und ein Klick öffnet die Details des Drops. Der Tab der abgeholten bekommt ein eigenes Raster, das außerdem sagt, wie lange es her ist, dass du jedes Stück bekommen hast, und es ersetzt Kicks Liste, damit dasselbe nicht zweimal dasteht. Das Kontrollkästchen blendet Erledigtes aus und schaltet das automatische Abholen ein, sowohl der fertigen Drops als auch der täglichen Belohnungstruhe, die Kick fürs Streams-Schauen gibt (die kein Drop ist): Die Truhe wird nur geöffnet, wenn die Belohnung wirklich verfügbar ist, sie wird ohne Sprachabhängigkeit erkannt, und sie wird immer nach den Drops geprüft, nie mittendrin. Und sie holt auch im Tab der beendeten Kampagnen ab: Mit der Kampagne endet der Fortschritt, nicht das, was du dir schon verdient hast, also wird eine vor dem Ende freigeschaltete Belohnung weiterhin von dort abgeholt. Außer die Kampagne verlangt, das Spielkonto zu verknüpfen, und es ist nicht verknüpft: Kick lässt die Schaltfläche aktiv und meldet erst beim Klick einen Fehler, also wird sie dort nicht gedrückt, und die Belohnung bleibt sichtbar, bis du es verknüpfst. Und zu dem Erledigten, das es ausblendet, gehört auch die schon abgeholte Belohnung, die Kick als kahle Kachel auf der Seite stehen lässt: worüber entschieden wird, sind deine Daten zu Abgeholtem, nicht die Form der Seite. Und die Truhe erscheint zusätzlich als weitere Kachel im Raster, mit Kicks Fortschrittsbalken: die noch fehlenden Zuschauminuten —der Mauszeiger nennt sie, und ein Klick öffnet ihr Fenster, ohne etwas abzuholen—, dass sie am Ende von selbst abgeholt wird, und —sobald es geht— eine Schaltfläche, die sie abholt und Kicks Ergebnis offen lässt. Und nur die von heute: ist das Tagesfenster zu, verschwindet die Kachel, bis die neue Aufgabe kommt. Und hat Kick neben der täglichen eine Event-Truhe —wie die zu Halloween—, erscheint sie als weitere Kachel mit ihrem Namen, ihren Minuten und ihrer eigenen animierten Truhe, die von Kick kommt und nicht aus dem Skript, sodass eine neue von selbst auftaucht; das automatische Abholen nimmt alle, die bereit sind, eine nach der anderen beim selben Öffnen der Truhe, und diese zählen nicht für die Serie. Und mit gesetztem Häkchen wird, was eine Saisontruhe abwirft, in Belohnungen auch als gesehen markiert, als hättest du diesen Tab geöffnet, sodass Kick es dort nicht mehr für dich auspackt. Und Kicks wöchentliche Truhe —600 Minuten über die Woche, von Montag bis Montag— bekommt dasselbe: ihre Kachel, ihr automatisches Abholen und ihre Leiste, und auch sie zählt nicht zur Serie. Im 🔔-Tab bekommt jede außerdem eine Leiste unter der Serienanzeige, rein informativ: wie viel du geschaut hast, wie viel fehlt und wann sie zurückgesetzt wird. Ein Klick auf die Kachel oder die Leiste einer Truhe öffnet Kicks Fenster mit genau dieser Truhe vorne: die tägliche bei der täglichen, die eines Events bei ihrer eigenen. Kampagnen, die sich seit deinem letzten Blick geändert haben, bekommen ein 🔔 —im Panel und auf der Karte selbst—, dazu einen Zähler der offenen und einen 👁️-Knopf, der sie als gesehen markiert und dich zum Tab Kampagnen bringt. Und ein Klick auf eine Karte im Panel bringt dich zu ihrer Kampagne auf der Seite —in den Tab, in dem sie steht, falls es nicht der ist, den du gerade siehst—, und nach der Ankunft kehrt das Panel zu dieser Karte zurück und hebt sie einige Sekunden in der Farbe ihres Bereichs hervor, damit du sie nicht aus den Augen verlierst. Und die tägliche Serie ist keine Zeile mehr: Das Panel zeichnet die Anzeige der Truhe —verkettete Tage, geschaute Minuten, wann sie zurückgesetzt wird und ob sie sicher ist— und sie lässt sich nicht wegklicken, bevor du die Serie rettest; das 👁️ schaltet nur den Ton und die Zählung stumm, es meldet sich einmal pro Tag und pro Fenster, und mit gesetztem Kästchen bleibt das Panel auf diesem Reiter, bis die Serie sicher ist. Und sobald die Serie gelesen ist, öffnet ein Klick auf die Anzeige das Fenster der Truhe, genau wie ihre Kachel: Es öffnet nur und holt nie etwas ab. Und neben den Tagen Kicks blauer Blitz mit den Aufladungen, die du noch hast: Kick lässt dich damit eine verlorene Serie sofort zurückholen, und das Skript verbraucht nie eine. Und im Kampagnen-Tab rücken am Desktop die Buttons, die Kick oben auf jede Karte setzt —Teilnehmen, Verbinden—, nach unten neben „Weitere Details“, so wie Kick sie auf dem Handy selbst anordnet. Und die Kanäle und die Kategorie im Fenster „Weitere Details“ sowie jedes „Teilnehmen“ öffnen sich in einem neuen Tab, damit die Kampagnenliste bleibt, wo du sie verlassen hast. Im selben Fenster trägt jeder teilnehmende Kanal eine Markierung, ob er live ist —grün mit seiner Zuschauerzahl, grau, wenn er das Spiel der Kampagne nicht streamt, ein Fragezeichen, wenn es sich nicht feststellen ließ—, und die Liste sortiert sich selbst: zuerst die, die streamen, von den meisten zu den wenigsten Zuschauern, dann der Rest alphabetisch; solange das Fenster offen ist, wird jede Minute neu nachgesehen. Nur im Tab der offenen Kampagnen: bei kommenden und abgelaufenen bleibt das Fenster, wie Kick es zeichnet, ohne Markierungen und ohne Abfragen.",
				scriptInfoAuthor: "Autor:", scriptInfoLanguages: "Sprachen:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Drop-Änderungen werden von der API gelesen...",
				earnedUnclaimed: "verdient, nicht abgeholt",
				urgentUnclaimed: "nicht abgeholt",
				filterPending: "Noch offen",
				filterSoon: "Endet bald",
				filterUnclaimed: "Nicht abgeholt",
				filterQuick: "Stufe ≤ 1 Std.",
				filterBarHint: "Filtert nur den Tab „Offene Drops“. Die Filter werden kombiniert: Eine Karte muss alle erfüllen.",
				noResultsFiltered: "Nichts entspricht den aktiven Filtern.",
				clearFilters: "Filter entfernen",
				negativeKeywordHint: "-wort schreiben zum Ausschließen",
				sortLabel: "Sortierung:",
				sortUrgent: "Endet zuerst",
				sortCheapest: "Günstigstes zuerst",
				sortCheapestHint: "Sortiert danach, was am wenigsten verlangt, um überhaupt etwas zu bekommen. Das ⏱ auf der Karte ist eine andere Rechnung: was es kostet, alles mitzunehmen.",
				noInventoryData: "Kein Inventar: unbekannt, was du hast und wie viel du geschaut hast.",
				noApiData: "Die Kampagnen-API hat nicht geantwortet: Es fehlen kommende, geschlossene und was jede Belohnung verlangt.",
				dailyStreakReminder: "Tägliche Belohnung: {done} von {total} Min. geschaut. Verliere heute nicht deine Serie.",
				streakLabel: "Serie",
				streakResetsIn: "Reset in {t}",
				streakSafe: "heute sicher",
				streakAtRisk: "heute in Gefahr",
				streakRead: "Klicken, um deine Serie zu lesen: öffnet und schließt Kicks Truhe, die sie liefert",
				streakRecharges: "Serien-Aufladungen: {n}. Wenn du deine Serie verlierst, kannst du sie bei Kick damit sofort wiederherstellen und dort weitermachen, wo du aufgehört hast",
				streakSilence: "Hinweis stummschalten. Die Anzeige bleibt, bis du die Serie rettest, und meldet sich morgen wieder, wenn sie offen bleibt",
				urgentClosesIn: "endet in",
				urgentNeed: "dir fehlen",
				urgentNoTime: "Zeit reicht nicht",
				claimedInventoryTitle: "Beansprucht",
				shareCopy: "Zum Teilen kopieren",
				collapsePanel: "Panel ausblenden",
				expandPanel: "Panel anzeigen",
				dailyRewardTitle: "Tägliche Belohnung",
				dailyRewardAuto: "Wird automatisch abgeholt, wenn die Zeit um ist",
				dailyRewardClaim: "Abholen",
				shareCopied: "Kopiert"



			},
			fr: {
				scriptInfoPrivacyText: "Tes mots-clés et tes réglages restent uniquement dans ton navigateur. Les requêtes de drops et d'inventaire vont exclusivement à l'API de Kick (web.kick.com, kick.com) en réutilisant ta propre session ; le jeton reste en mémoire et n'est jamais écrit sur le disque. Aucun tiers n'intervient et rien n'est envoyé à l'auteur du script.",
				liveBadgeOffline: "Hors ligne",
				liveTipLive: "En direct · {n} spectateurs",
				liveTipOffline: "Ne diffuse pas le jeu de cette campagne",
				liveTipUnknown: "Impossible de savoir si la chaîne est en direct",
				liveTipChecking: "Vérification du direct…",
				minutesShort: "min",
				dropDetails: "Détail du drop",
				rewards: "Récompenses",
				progress: "Progression",
				timeRemaining: "Temps restant",
				urgentMinimum: "au minimum",
				remainingToFinish: "ce qu'il te manque pour tout emporter d'ici",
				scriptInfoPrivacy: "Confidentialité :",
				addKeyword: "Ajouter un mot-clé",
				deleteKeywordTooltip: "Cliquez pour supprimer le mot-clé", deleteKeywordQuestion: "Supprimer le mot-clé \"{kw}\"?",
				editKeywords: "Modifier les mots-clés", resetKeywords: "Réinitialiser par défaut",
				confirmReset: "Réinitialiser les mots-clés par défaut ?",
				keywordsRestored: "Mots-clés restaurés. Rechargement...",
				keywordsModified: "Mots-clés modifiés. Voici les actuels : ",
				reloading: "Rechargement...", currentKeywords: "Mots-clés actuels (cliquez pour supprimer) :",
				noResults: "Aucun drop ne correspond à vos mots-clés.",
				dropsActive: "Drops ouverts", dropsExpired: "Drops fermés",
				dropsUpcoming: "Drops à venir",
				editPrompt: "Mots-clés séparés par des virgules :",
				searching: "Recherche", reload: "Recharger les drops",
				resetAlerts: "Réinitialiser les alertes",
				confirmResetAlerts: "Réinitialiser les alertes ? Chaque campagne qui correspond à tes mots-clés réapparaîtra comme nouvelle (🔔).",
				hideExpired: "Masquer les terminés/complétés de l'inventaire, réclamation automatique des drops",
				changes_detected: "Changements détectés", viewed: "Afficher",
				markAllAsViewed: "Tout marquer comme vu",
				noNotifications: "Aucune alerte",
				accept: "Accepter", cancel: "Annuler", yes: "Oui", no: "Non",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Informations du script", scriptInfoName: "Nom :",
				scriptInfoVersion: "Version :", scriptInfoDescription: "Description :",
				scriptInfoDescriptionText: "Met en évidence, sur la page elle-même, les campagnes de drops qui correspondent à tes mots-clés : vert dans l'onglet campagnes, bleu dans à venir, rouge dans terminées. Le panneau les liste séparées en actives, à venir et terminées —les trois à la fois, parce qu'il les lit depuis l'API : chaque onglet de Kick n'affiche que sa propre liste, donc en lisant seulement ce que tu as devant toi on ne les verrait jamais ensemble—, avec la fenêtre de dates, le mot-clé qui a correspondu et chaque récompense avec les heures qu'elle demande. Un mot-clé correspond n'importe où dans le texte, donc « rage » trouve une campagne appelée « averageaden $5 Bonus » ; la carte dit quel mot-clé c'était, pour qu'aucune n'apparaisse sans expliquer pourquoi. Les récompenses que tu possèdes déjà sont cochées et barrées une par une, et un badge où il ne reste plus rien à gagner perd le temps de visionnage qu'il demandait. Ce que tu as déjà gagné mais pas récupéré est signalé à part avec 🎁 —sans être atténué— parce qu'il ne manque qu'un clic, et l'alerte de fermeture les compte aussi. Ce qui est sur le point de fermer passe en premier : quand une récompense que tu n'as pas encore n'a plus que 72 heures, sa carte dit combien de temps il reste et combien de visionnage il te manque —rouge en dessous de 24 heures— ou que ça ne rentre plus, et le même ⏳ se pose sur la carte de la campagne dans la page. Les campagnes à venir portent aussi leurs récompenses et le coût de chaque palier, mais jamais d'échéance : avant l'ouverture rien n'est urgent, et un compte à rebours la veille ne fait qu'inquiéter. Et une campagne terminée que tu as déjà entièrement réclamée n'est pas listée, parce que Kick la déplace vers les réclamés : le panneau ne montre pas des lignes que la page n'a pas. Les mots-clés sont modifiables : clique sur l'un pour l'effacer, + pour ajouter, édite-les en bloc ou restaure ceux par défaut. Un mot-clé qui commence par « - » exclut : « -console » écarte la campagne même si un autre mot-clé l'avait trouvée, et emporte avec lui la surbrillance, la carte et l'alerte. Et quatre filtres d'affichage réduisent la liste des ouvertes sans toucher à rien d'autre —ce qu'il te reste, ce qui ferme bientôt, ce que tu as gagné sans le récupérer, et ce qui se prend en une heure ou moins— : ils se combinent, et une carte doit tous les satisfaire ; ils sont mémorisés, et l'onglet dit combien de cartes s'affichent sur combien il y en a. La liste des ouvertes se trie par ce qui ferme en premier ou par ce qui demande le moins de temps, à ton choix. Et chaque campagne ouverte porte, sur sa propre carte dans la page, le temps qu'il te faut pour tout emporter —sa récompense la plus chère, parce que le temps de visionnage se compte par campagne—, pour que le coût se voie en faisant défiler. Les campagnes ouvertes et à venir se copient comme texte avec le 🔗 : titre, dates et récompenses, avec un lien vers l'onglet où elles vivent —campagnes ou à venir— parce que chez Kick une campagne n'a pas d'adresse à elle. Si tes données de réclamé et de visionné n'arrivent jamais —sans elles impossible de savoir ce que tu as ni combien tu as regardé—, le panneau le dit au lieu de se taire avec ses marques éteintes. De même si l'API des campagnes ne répond pas après plusieurs essais : sans elle, il manque les prochaines, les fermées et ce que demande chaque récompense. Partout où Kick dessine une barre de progression, le survol dit exactement combien de visionnage il te manque, et le clic ouvre le détail du drop. L'onglet des réclamés reçoit sa propre grille, qui dit en plus depuis combien de temps tu as obtenu chaque chose, et elle remplace la liste de Kick pour ne pas montrer deux fois la même chose. La case masque ce qui est terminé et active la réclamation automatique, aussi bien des drops finis que du coffre de récompense quotidienne que Kick donne pour regarder des streams (qui n'est pas un drop) : le coffre ne s'ouvre que quand la récompense est vraiment disponible, il est détecté sans dépendre de la langue, et il est toujours vérifié après les drops, jamais au milieu. Et elle réclame aussi dans l'onglet des terminées : ce qui s'arrête avec la campagne, c'est la progression, pas ce que tu as déjà gagné, donc une récompense débloquée avant la fermeture se récupère encore là. Sauf si la campagne demande de lier le compte du jeu et qu'il ne l'est pas : Kick laisse le bouton actif et n'affiche une erreur qu'au clic, donc là il n'est pas pressé, et la récompense reste visible jusqu'à ce que tu le lies. Et ce qu'elle masque comprend la récompense que tu as déjà réclamée, que Kick laisse sur la page comme une tuile nue : ce qui décide qu'elle est réclamée, ce sont tes données de réclamé, pas la forme de la page. Et le coffre apparaît aussi comme une tuile de plus dans la grille, avec la barre de progression de Kick : les minutes de visionnage qui lui manquent —le survol les dit, et un clic ouvre sa fenêtre sans rien réclamer—, qu'il sera réclamé tout seul à la fin, et —dès que c'est possible— un bouton qui le réclame et laisse le résultat de Kick ouvert. Et seulement celui d'aujourd'hui : une fois la fenêtre du jour fermée, la tuile disparaît jusqu'à l'arrivée du nouveau défi. Et si Kick propose un coffre d'événement en plus du quotidien —comme celui d'Halloween—, il apparaît comme une tuile de plus avec son nom, ses minutes et son propre coffre animé, tiré de Kick et non du script, donc un nouveau apparaît tout seul ; la réclamation automatique prend tous ceux qui sont prêts, l'un après l'autre lors de la même ouverture du coffre, et ceux-ci ne comptent pas pour la série. Et avec la case cochée, ce que donne un coffre de saison est aussi marqué comme vu dans Récompenses, comme si tu avais ouvert cet onglet, donc Kick ne te le déballe plus là-bas. Et le coffre hebdomadaire de Kick —600 minutes sur la semaine, de lundi à lundi— a droit au même traitement : sa tuile, sa réclamation automatique et sa bande, et il ne compte pas non plus pour la série. Dans l'onglet 🔔, chacun a aussi une bande sous la jauge de série, purement informative : ce que tu as regardé, ce qu'il reste et quand il se réinitialise. Cliquer sur la tuile ou la bande d'un coffre ouvre la fenêtre de Kick avec ce coffre devant : le quotidien sur le coffre quotidien, celui d'un événement sur le sien. Les campagnes qui ont changé depuis ta dernière visite sont marquées d'un 🔔 —dans le panneau et sur la carte elle-même—, avec un compteur d'attente et un bouton 👁️ qui les donne pour vues et t'emmène à l'onglet campagnes. Et cliquer sur une carte du panneau t'emmène à sa campagne sur la page —dans l'onglet où elle se trouve, si ce n'est pas celui que tu as sous les yeux—, et à l'arrivée le panneau revient à cette carte et la met en évidence quelques secondes avec la couleur de sa section, pour que tu ne la perdes pas de vue. Et la série quotidienne n'est plus une ligne de plus : le panneau dessine la jauge du coffre —jours enchaînés, minutes regardées, quand elle se réinitialise et si elle est assurée— et elle ne se referme pas tant que tu n'as pas sauvé ta série ; le 👁️ ne coupe que le son et le compteur, cela sonne une fois par jour et par fenêtre, et avec la case cochée le panneau reste sur cet onglet jusqu'à ce que la série soit assurée. Et une fois la série lue, cliquer sur la jauge ouvre la fenêtre du coffre, comme sa tuile : elle ne fait qu'ouvrir, elle ne réclame jamais rien. Et à côté des jours, l'éclair bleu de Kick avec les recharges qu'il te reste : Kick te permet de les utiliser pour récupérer aussitôt une série perdue, et le script n'en dépense jamais. Et dans l'onglet des campagnes, sur ordinateur, les boutons que Kick place en haut de chaque carte —Participer, Connecter— descendent à côté de « Plus de détails », comme Kick les dispose déjà sur mobile. Et les chaînes et la catégorie de la fenêtre « Plus de détails », ainsi que chaque « Participer », s'ouvrent dans un nouvel onglet, pour que la liste des campagnes reste là où tu l'as laissée. Dans cette même fenêtre, chaque chaîne participante porte une marque indiquant si elle est en direct —verte avec son nombre de spectateurs, grise si elle ne diffuse pas le jeu de la campagne, un point d'interrogation si on n'a pas pu le savoir— et la liste se trie toute seule : d'abord celles qui diffusent, du plus au moins de spectateurs, puis les autres par ordre alphabétique ; tant que la fenêtre reste ouverte, c'est revérifié chaque minute. Seulement dans l'onglet des campagnes ouvertes : dans « à venir » et « expirées », la fenêtre reste telle que Kick la dessine, sans marques ni requêtes.",
				scriptInfoAuthor: "Auteur :", scriptInfoLanguages: "Langues :", scriptInfoGitHub: "GitHub :",
				readingApiDrops: "Lecture des changements de drops depuis l'API...",
				earnedUnclaimed: "gagné, non réclamé",
				urgentUnclaimed: "non réclamés",
				filterPending: "Reste à faire",
				filterSoon: "Se termine bientôt",
				filterUnclaimed: "Non réclamés",
				filterQuick: "Palier ≤ 1 h",
				filterBarHint: "Ne filtre que l’onglet « Drops ouverts ». Les filtres se combinent : une carte doit tous les satisfaire.",
				noResultsFiltered: "Rien ne passe les filtres actifs.",
				clearFilters: "Retirer les filtres",
				negativeKeywordHint: "écrivez -mot pour exclure",
				sortLabel: "Tri :",
				sortUrgent: "Ce qui ferme en premier",
				sortCheapest: "Le moins cher",
				sortCheapestHint: "Trie par ce qui demande le moins pour obtenir quelque chose. Le ⏱ de la carte est un autre calcul : ce que coûte tout emporter.",
				noInventoryData: "Sans inventaire : impossible de savoir ce que tu as ni combien tu as regardé.",
				noApiData: "L'API des campagnes n'a pas répondu : il manque les prochaines, les fermées et ce que demande chaque récompense.",
				dailyStreakReminder: "Récompense quotidienne : {done} min sur {total} regardées. Ne perds pas ta série aujourd'hui.",
				streakLabel: "Série",
				streakResetsIn: "réinitialisée dans {t}",
				streakSafe: "assurée aujourd'hui",
				streakAtRisk: "en danger aujourd'hui",
				streakRead: "Cliquez pour lire votre série : ouvre et referme le coffre de Kick, qui la fournit",
				streakRecharges: "Recharges de série : {n}. Si vous perdez votre série, Kick vous permet de les utiliser pour la récupérer aussitôt et reprendre là où vous en étiez",
				streakSilence: "Couper l'alerte. La jauge reste jusqu'à ce que tu sauves ta série, et elle resonnera demain si rien n'est fait",
				urgentClosesIn: "se termine dans",
				urgentNeed: "il te manque",
				urgentNoTime: "pas assez de temps",
				claimedInventoryTitle: "Réclamés",
				shareCopy: "Copier pour partager",
				collapsePanel: "Masquer le panneau",
				expandPanel: "Afficher le panneau",
				dailyRewardTitle: "Récompense quotidienne",
				dailyRewardAuto: "Réclamée automatiquement à la fin du temps",
				dailyRewardClaim: "Réclamer",
				shareCopied: "Copié"



			},
			pt: {
				scriptInfoPrivacyText: "As tuas palavras-chave e definições ficam apenas no teu navegador. As consultas de drops e de inventário vão exclusivamente para a API do Kick (web.kick.com, kick.com), reutilizando a tua própria sessão; o token fica em memória e nunca é gravado no disco. Não há terceiros envolvidos e nada é enviado ao autor do script.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Em direto · {n} espectadores",
				liveTipOffline: "Não está a transmitir o jogo desta campanha",
				liveTipUnknown: "Não foi possível saber se está em direto",
				liveTipChecking: "A verificar se está em direto…",
				minutesShort: "min",
				dropDetails: "Detalhe do drop",
				rewards: "Recompensas",
				progress: "Progresso",
				timeRemaining: "Tempo restante",
				urgentMinimum: "no mínimo",
				remainingToFinish: "o que te falta para levar tudo daqui",
				scriptInfoPrivacy: "Privacidade:",
				addKeyword: "Adicionar Keyword",
				deleteKeywordTooltip: "Clique para deletar keyword", deleteKeywordQuestion: "Deletar keyword \"{kw}\"?",
				editKeywords: "Editar Keywords", resetKeywords: "Restaurar Padrão",
				confirmReset: "Restaurar keywords padrão?",
				keywordsRestored: "Keywords restauradas. Recarregando...",
				keywordsModified: "Palavras-chave alteradas. Estas são as atuais: ",
				reloading: "Recarregando...", currentKeywords: "Keywords atuais (clique para deletar):",
				noResults: "Nenhum drop encontrado com suas keywords.",
				dropsActive: "Drops Abertos", dropsExpired: "Drops Fechados",
				dropsUpcoming: "Drops Próximos",
				editPrompt: "Keywords separadas por vírgula:",
				searching: "Buscando", reload: "Recarregar drops",
				resetAlerts: "Repor alertas",
				confirmResetAlerts: "Repor os alertas? Todas as campanhas que correspondem às tuas keywords voltam a aparecer como novas (🔔).",
				hideExpired: "Ocultar fechados/completos do inventário, resgate automático de drops",
				changes_detected: "Alterações detetadas", viewed: "Mostrar",
				markAllAsViewed: "Marcar todas como vistas",
				noNotifications: "Nenhum alerta",
				accept: "Aceitar", cancel: "Cancelar", yes: "Sim", no: "Não",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Informações do script", scriptInfoName: "Nome:",
				scriptInfoVersion: "Versão:", scriptInfoDescription: "Descrição:",
				scriptInfoDescriptionText: "Destaca na própria página as campanhas de drops que combinam com as tuas keywords: verde na aba de campanhas, azul na de em breve, vermelho na de encerradas. O painel lista-as separadas em ativas, próximas e encerradas —as três de uma vez, porque as lê da API: cada aba do Kick mostra só a sua lista, por isso lendo só o que está à tua frente nunca se veriam juntas—, com a janela de datas, a keyword que correspondeu e cada recompensa com as horas que pede. Uma keyword corresponde em qualquer parte do texto, por isso «rage» encontra uma campanha chamada «averageaden $5 Bonus»; o cartão diz qual keyword foi, para que nenhuma apareça sem explicar porquê. As recompensas que já tens ficam com ✓ e riscadas uma a uma, e um badge sem nada por ganhar perde o tempo que pedia. O que já ganhaste mas não recolheste fica à parte com 🎁 —sem esmaecer— porque só falta um clique, e o aviso de encerramento também os conta. O que está por fechar vai primeiro: quando a uma recompensa que ainda não tens acaba o tempo dentro de 72 horas, o seu cartão diz quanto falta e quanto tempo de visualização te falta —vermelho abaixo de 24 horas— ou que já não dá tempo, e o mesmo ⏳ cai no cartão da campanha na página. As próximas levam também as suas recompensas e o que custa cada nível, mas nunca um prazo: antes de abrir nada é urgente, e uma contagem decrescente no dia anterior só alarma. E uma campanha encerrada que já resgataste por completo não é listada, porque o Kick a move para os resgatados: o painel não mostra linhas que a página não tem. As keywords são editáveis: clica numa para apagá-la, + para adicionar, edita-as em bloco ou restaura as predefinidas. Uma keyword que comece por «-» exclui: «-console» deixa a campanha de fora mesmo que outra keyword a tivesse encontrado, e leva com ela o destaque, o cartão e o aviso. E quatro filtros de vista reduzem a lista das abertas sem tocar em mais nada —o que ainda te falta, o que fecha em breve, o que já ganhaste e não recolheste, e o que se tira numa hora ou menos—: combinam-se, e um cartão tem de passar em todos; são lembrados, e a aba diz quantos cartões se veem de quantos há. A lista das abertas ordena-se pelo que fecha primeiro ou pelo que pede menos tempo, à tua escolha. E cada campanha aberta leva, no seu próprio cartão na página, o tempo que te falta para levares tudo o que resta —a sua recompensa mais cara, porque o tempo de visualização é por campanha—, para que o custo se veja ao rolar. As campanhas abertas e as próximas copiam-se como texto com o 🔗: título, datas e recompensas, com a ligação para a aba onde vivem —abertas ou em breve— porque no Kick uma campanha não tem endereço próprio. Se os teus dados de resgatado e visto nunca chegarem —sem eles não se sabe o que tens nem quanto viste—, o painel di-lo em vez de ficar calado com as marcas apagadas. E o mesmo se a API de campanhas não responder após várias tentativas: sem ela faltam as próximas, as encerradas e o que cada recompensa pede. Onde quer que o Kick desenhe uma barra de progresso, passar o rato diz exatamente quanto tempo de visualização te falta, e clicar abre o detalhe do drop. A aba dos resgatados ganha uma grelha própria que diz ainda há quanto tempo conseguiste cada coisa, e substitui a lista do Kick para não mostrar o mesmo duas vezes. A caixa esconde o que está completo e ativa o resgate automático, tanto dos drops terminados como do baú de recompensa diária que o Kick dá por ver streams (que não é um drop): o baú só se abre quando a recompensa está mesmo disponível, deteta-se sem depender do idioma, e verifica-se sempre depois dos drops, nunca a meio. E também resgata no separador das encerradas: o que acaba com a campanha é o progresso, não o que já ganhaste, por isso uma recompensa que desbloqueaste antes do encerramento continua a recolher-se dali. Exceto se a campanha pedir para ligar a conta do jogo e ela não estiver ligada: o Kick deixa o botão ativo e só dá erro ao carregar nele, por isso aí não é carregado, e a recompensa fica à vista até a ligares. E o que esconde inclui a recompensa que já resgataste, que o Kick deixa na página como um mosaico pelado: o que decide que está resgatada são os teus dados de resgatado, não a forma da página. E o baú aparece também como mais um bloco dessa grelha, com a barra de progresso da Kick: os minutos de visualização que ainda faltam —o rato por cima di-los, e um clique abre a sua janela sem resgatar nada—, que será resgatado sozinho ao chegar ao fim, e —assim que der— um botão que o resgata e deixa o resultado da Kick aberto. E só o de hoje: fechada a janela do dia, o bloco desaparece até chegar o desafio novo. E se a Kick tiver um baú de evento além do diário —como o de Halloween—, ele aparece como mais um bloco com o seu nome, os seus minutos e o seu próprio baú animado, tirado da Kick e não do script, então um novo aparece sozinho; o resgate automático pega todos os que estiverem prontos, um após o outro na mesma abertura do baú, e estes não contam para a sequência. E com a caixa marcada, o que um baú de temporada dá fica também marcado como visto em Recompensas, como se tivesses aberto esse separador, por isso a Kick já não o abre para ti lá. E o baú semanal da Kick —600 minutos ao longo da semana, de segunda a segunda— tem o mesmo: o seu mosaico, a recolha automática e a sua faixa, e também não conta para a sequência. No separador 🔔, cada um tem ainda uma faixa sob o medidor da sequência, só informativa: quanto já viste, quanto falta e quando reinicia. Clicar no bloco ou na faixa de um baú abre a janela da Kick com esse baú à frente: o diário no baú diário e o de um evento no seu. Marca com 🔔 —no painel e no próprio cartão— as campanhas que mudaram desde a última vez, com uma contagem de pendentes e um botão 👁️ que as dá por vistas e te leva à aba de campanhas. E clicar num cartão do painel te leva à sua campanha na página —à aba onde ela está, se não for a que tens à frente—, e ao chegar o painel volta a esse cartão e destaca-o por alguns segundos com a cor da sua secção, para que não o percas de vista. E a sequência diária deixou de ser mais uma linha: o painel desenha o medidor do baú —dias encadeados, minutos vistos, quando reinicia e se está garantida— e não se descarta até a salvares; o 👁️ só cala o apito e a contagem, soa uma vez por dia e por janela, e com a caixa marcada o painel fica nesse separador até a sequência estar garantida. E com a sequência já lida, clicar no medidor abre a janela do baú, tal como o seu mosaico: só abre, nunca reclama. E junto aos dias, o raio azul da Kick com as recargas que te restam: a Kick deixa-te gastá-las para recuperar na hora uma sequência perdida, e o script nunca gasta nenhuma. E no separador das campanhas, no computador, os botões que o Kick põe no topo de cada cartão —Participate, Conectar— descem para junto de «More details», tal como o próprio Kick os dispõe no telemóvel. E os canais e a categoria da janela «More details», e cada «Participate», abrem num separador novo, para que a lista de campanhas fique onde a deixaste. Nessa mesma janela, cada canal participante leva uma marca que diz se está em direto —verde com o número de espectadores, cinzenta se não está a transmitir o jogo da campanha, um ponto de interrogação se não foi possível saber— e a lista ordena-se sozinha: primeiro os que estão a transmitir, de mais para menos espectadores, e depois os restantes por ordem alfabética; enquanto a janela estiver aberta, volta a ser consultado a cada minuto. Só no separador das campanhas abertas: nas próximas e nas encerradas, a janela fica como o Kick a desenha, sem marcas e sem consultas.",
				scriptInfoAuthor: "Autor:", scriptInfoLanguages: "Idiomas:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "A ler alterações de drops da API...",
				earnedUnclaimed: "ganho, falta resgatar",
				urgentUnclaimed: "sem resgatar",
				filterPending: "Falta algo",
				filterSoon: "Fecha em breve",
				filterUnclaimed: "Sem resgatar",
				filterQuick: "Nível ≤ 1 h",
				filterBarHint: "Filtra só a aba «Drops Abertos». Os filtros combinam-se: um cartão tem de passar em todos.",
				noResultsFiltered: "Nada passa nos filtros ativos.",
				clearFilters: "Remover filtros",
				negativeKeywordHint: "escreva -palavra para excluir",
				sortLabel: "Ordem:",
				sortUrgent: "O que fecha antes",
				sortCheapest: "O mais barato",
				sortCheapestHint: "Ordena pelo que menos pede para levar alguma coisa. O ⏱ do cartão é outra conta: o que custa levar tudo.",
				noInventoryData: "Sem inventário: não se sabe o que tens nem quanto já viste.",
				noApiData: "A API de campanhas não respondeu: faltam as próximas, as encerradas e o que cada recompensa pede.",
				dailyStreakReminder: "Recompensa diária: {done} de {total} min assistidos. Não perca a sua sequência hoje.",
				streakLabel: "Sequência",
				streakResetsIn: "reinicia em {t}",
				streakSafe: "garantida hoje",
				streakAtRisk: "em risco hoje",
				streakRead: "Clica para ler a tua sequência: abre e fecha o baú da Kick, que é quem a traz",
				streakRecharges: "Recargas de sequência: {n}. Se perderes a sequência, a Kick deixa-te gastá-las para a recuperar na hora e continuar onde paraste",
				streakSilence: "Silenciar o aviso. O medidor fica até salvares a sequência e voltará a soar amanhã se continuar por fazer",
				urgentClosesIn: "fecha em",
				urgentNeed: "faltam",
				urgentNoTime: "não dá tempo",
				claimedInventoryTitle: "Resgatados",
				shareCopy: "Copiar para compartilhar",
				collapsePanel: "Ocultar o painel",
				expandPanel: "Mostrar o painel",
				dailyRewardTitle: "Recompensa diária",
				dailyRewardAuto: "É resgatada sozinha ao terminar o tempo",
				dailyRewardClaim: "Resgatar",
				shareCopied: "Copiado"



			},
			ru: {
				scriptInfoPrivacyText: "Ваши ключевые слова и настройки хранятся только в браузере. Запросы о дропах и инвентаре идут исключительно в собственный API Kick (web.kick.com, kick.com) и используют вашу текущую сессию; токен держится в памяти и никогда не записывается на диск. Третьи лица не участвуют, автору скрипта ничего не отправляется.",
				liveBadgeOffline: "Не в сети",
				liveTipLive: "В эфире · зрителей: {n}",
				liveTipOffline: "Сейчас не транслирует игру этой кампании",
				liveTipUnknown: "Не удалось узнать, идёт ли эфир",
				liveTipChecking: "Проверяем, идёт ли эфир…",
				minutesShort: "мин",
				dropDetails: "Подробности дропа",
				rewards: "Награды",
				progress: "Прогресс",
				timeRemaining: "Осталось времени",
				urgentMinimum: "минимум",
				remainingToFinish: "сколько осталось, чтобы забрать здесь всё",
				scriptInfoPrivacy: "Конфиденциальность:",
				addKeyword: "Добавить ключевое слово",
				deleteKeywordTooltip: "Нажмите для удаления", deleteKeywordQuestion: "Удалить ключевое слово \"{kw}\"?",
				editKeywords: "Редактировать ключевые слова", resetKeywords: "Сбросить по умолчанию",
				confirmReset: "Сбросить ключевые слова по умолчанию?",
				keywordsRestored: "Ключевые слова восстановлены. Перезагрузка...",
				keywordsModified: "Ключевые слова изменены. Текущие: ",
				reloading: "Перезагрузка...", currentKeywords: "Текущие ключевые слова (нажмите для удаления):",
				noResults: "Дропы не найдены.", dropsActive: "Открытые дропы",
				dropsExpired: "Закрытые дропы", dropsUpcoming: "Предстоящие дропы",
				editPrompt: "Ключевые слова через запятую:",
				searching: "Поиск", reload: "Перезагрузить дропы",
				resetAlerts: "Сбросить оповещения",
				confirmResetAlerts: "Сбросить оповещения? Все кампании, подходящие под твои ключевые слова, снова появятся как новые (🔔).",
				hideExpired: "Скрывать закрытые/выполненные из инвентаря, автоматический сбор дропов",
				changes_detected: "Обнаружены изменения", viewed: "Показать",
				markAllAsViewed: "Отметить все как просмотренные",
				noNotifications: "Нет оповещений",
				accept: "Принять", cancel: "Отмена", yes: "Да", no: "Нет",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Информация о скрипте", scriptInfoName: "Имя:",
				scriptInfoVersion: "Версия:", scriptInfoDescription: "Описание:",
				scriptInfoDescriptionText: "Подсвечивает прямо на странице кампании дропов, которые совпали с твоими ключевыми словами: зелёным во вкладке кампаний, синим в предстоящих, красным в закрытых. Панель перечисляет их отдельно: открытые, предстоящие и закрытые —все три сразу, потому что читает их из API: каждая вкладка Kick показывает только свой список, так что, читая только то, что перед тобой, вместе их не увидеть—, с окном дат, ключевым словом, которое сработало, и каждой наградой с часами, которых она требует. Ключевое слово совпадает в любом месте текста, поэтому «rage» находит кампанию «averageaden $5 Bonus»; карточка говорит, какое это было слово, чтобы ни одна не появлялась без объяснения. Награды, которые у тебя уже есть, отмечаются галочкой и зачёркиваются по одной, а бейдж, в котором больше нечего получать, теряет своё время просмотра. То, что уже заработано, но не забрано, выделено отдельно значком 🎁 —без затемнения—, потому что не хватает лишь клика, и предупреждение о закрытии их тоже считает. То, что вот-вот закроется, идёт первым: когда у награды, которой у тебя ещё нет, остаётся меньше 72 часов, её карточка говорит, сколько времени осталось и сколько просмотра тебе не хватает —красным при менее чем 24 часах— или что уже не успеть, и тот же ⏳ появляется на карточке кампании на странице. Предстоящие кампании тоже несут свои награды и стоимость каждого уровня, но никогда срок: до открытия ничто не срочно, а обратный отсчёт за день до этого только пугает. И закрытая кампания, которую ты уже полностью забрал, не перечисляется, потому что Kick переносит её в забранные: панель не показывает строк, которых нет на странице. Ключевые слова редактируются: нажми на одно, чтобы удалить, + чтобы добавить, отредактируй их списком или верни значения по умолчанию. Ключевое слово, которое начинается с «-», исключает: «-console» убирает кампанию, даже если её нашло другое слово, и уносит с собой подсветку, карточку и уведомление. А четыре фильтра вида сокращают список открытых, не трогая ничего другого —что тебе ещё осталось, что скоро закроется, что заработано и не забрано, и что берётся за час или меньше—: они действуют вместе, и карточка должна пройти их все; они запоминаются, и вкладка говорит, сколько карточек показано из скольких есть. Список открытых сортируется по тому, что закроется раньше, или по тому, что требует меньше времени — как выберешь. И каждая открытая кампания несёт на своей карточке на странице время, которого тебе не хватает, чтобы забрать всё оставшееся —её самую дорогую награду, потому что время просмотра считается по кампании—, чтобы цена была видна при прокрутке. Открытые и предстоящие кампании копируются как текст по 🔗: название, даты и награды, со ссылкой на вкладку, где они живут —кампании или предстоящие—, потому что в Kick у кампании нет собственного адреса. Если твои данные о забранном и просмотренном так и не придут —без них не узнать, что у тебя есть и сколько ты посмотрел—, панель скажет об этом, вместо того чтобы молчать с погашенными отметками. То же самое, если API кампаний не ответит после нескольких попыток: без него нет предстоящих, закрытых и того, сколько требует каждая награда. Везде, где Kick рисует полосу прогресса, наведение мыши говорит, сколько именно просмотра тебе не хватает, а клик открывает подробности дропа. Вкладка забранного получает собственную сетку, которая вдобавок говорит, как давно ты получил каждую вещь, и заменяет список Kick, чтобы одно и то же не показывалось дважды. Галочка скрывает завершённое и включает автоматическое получение — и законченных дропов, и ежедневного сундука, который Kick даёт за просмотр стримов (и который не является дропом): сундук открывается, только когда награда действительно доступна, он определяется без опоры на язык, и проверяется всегда после дропов, никогда посреди них. И забирает также на вкладке закрытых: с кампанией заканчивается прогресс, а не то, что ты уже заработал, так что награда, открытая до закрытия, по-прежнему забирается оттуда. Кроме случая, когда кампания требует привязать игровой аккаунт, а он не привязан: Kick оставляет кнопку активной и выдаёт ошибку только при нажатии, поэтому там она не нажимается, а награда остаётся на виду, пока ты его не привяжешь. И среди завершённого, которое она скрывает, есть уже забранная награда, которую Kick оставляет на странице пустой плиткой: то, что она забрана, решают твои данные о забранном, а не форма страницы. И сундук появляется ещё и как плитка в этой сетке, с полосой прогресса Kick: сколько минут просмотра ему не хватает —наведение мыши это говорит, а клик открывает его окно, ничего не забирая—, что он заберётся сам по достижении цели, и —как только можно— кнопка, которая забирает его и оставляет результат Kick открытым. И только сегодняшний: когда окно дня закрывается, плитка исчезает до прихода нового задания. А если у Kick помимо ежедневного есть сундук события —как хеллоуинский—, он появляется ещё одной плиткой со своим названием, своими минутами и своим анимированным сундуком, взятым из Kick, а не из скрипта, так что новый появится сам; автоматическое получение забирает все готовые, один за другим за одно открытие сундука, и такие сундуки не идут в серию. А с включённым флажком то, что выпало из сезонного сундука, ещё и отмечается как просмотренное на вкладке «Вознаграждения», как будто ты её открыл, так что Kick больше не распаковывает его там. Еженедельный сундук Kick —600 минут за неделю, с понедельника по понедельник,— получает то же самое: свою плитку, автоматическое получение и свою полосу, и он тоже не учитывается в серии. Во вкладке 🔔 у каждого есть ещё полоса под индикатором серии, только для информации: сколько просмотрено, сколько осталось и когда сброс. Щелчок по плитке или полосе сундука открывает окно Kick сразу на этом сундуке: ежедневный — на ежедневном, сундук события — на своём. Отмечает значком 🔔 —в панели и на самой карточке— кампании, изменившиеся с прошлого раза, со счётчиком непросмотренных и кнопкой 👁️, которая помечает их как просмотренные и ведёт тебя во вкладку кампаний. А нажатие на карточку в панели переносит тебя к её кампании на странице —во вкладку, где она находится, если это не та, что перед тобой—, и по прибытии панель возвращается к этой карточке и на несколько секунд подсвечивает её цветом её раздела, чтобы ты не потерял её из виду. А ежедневная серия больше не просто строка: панель рисует индикатор сундука —сколько дней подряд, сколько минут просмотрено, когда сброс и в безопасности ли она— и его нельзя убрать, пока серия не спасена; 👁️ отключает только звук и счётчик, сигнал звучит раз в день и раз за окно, а с установленной галочкой панель остаётся на этой вкладке, пока серия не будет спасена. А когда серия уже прочитана, щелчок по индикатору открывает окно сундука, как и его плитка: он только открывает и никогда ничего не забирает. А рядом с днями — синяя молния Kick с оставшимися восстановлениями: Kick позволяет потратить их, чтобы сразу вернуть прерванную серию, а скрипт сам никогда их не тратит. А на вкладке кампаний на компьютере кнопки, которые Kick ставит вверху каждой карточки —«Участвовать», «Подключить»,— опускаются вниз рядом с «Подробнее», как Kick сам располагает их на телефоне. А каналы и категория в окне «Подробнее», как и каждая кнопка «Участвовать», открываются в новой вкладке, чтобы список кампаний оставался там, где ты его оставил. В том же окне у каждого канала-участника есть отметка, идёт ли эфир, —зелёная с числом зрителей, серая, если игра кампании не транслируется, вопросительный знак, если узнать не удалось,— и список сортируется сам: сначала те, кто в эфире, от большего числа зрителей к меньшему, затем остальные по алфавиту; пока окно открыто, данные обновляются каждую минуту. Только на вкладке открытых кампаний: на вкладках будущих и завершённых окно остаётся таким, как его рисует Kick, без меток и без запросов.",
				scriptInfoAuthor: "Автор:", scriptInfoLanguages: "Языки:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Читаем изменения дропов из API...",
				earnedUnclaimed: "получено, не забрано",
				urgentUnclaimed: "не забрано",
				filterPending: "Есть незавершённые",
				filterSoon: "Скоро закроется",
				filterUnclaimed: "Не забрано",
				filterQuick: "Уровень ≤ 1 ч",
				filterBarHint: "Фильтрует только вкладку «Открытые дропы». Фильтры действуют вместе: карточка должна пройти их все.",
				noResultsFiltered: "Ничего не проходит активные фильтры.",
				clearFilters: "Убрать фильтры",
				negativeKeywordHint: "напишите -слово, чтобы исключить",
				sortLabel: "Сортировка:",
				sortUrgent: "Скоро закрывается",
				sortCheapest: "Самое дешёвое",
				sortCheapestHint: "Сортирует по тому, что требует меньше всего, чтобы получить хоть что-то. ⏱ на карточке — другой расчёт: сколько стоит забрать всё.",
				noInventoryData: "Нет инвентаря: неизвестно, что получено и сколько просмотрено.",
				noApiData: "API кампаний не ответил: нет предстоящих, закрытых и того, сколько требует каждая награда.",
				dailyStreakReminder: "Ежедневная награда: просмотрено {done} из {total} мин. Не теряйте серию сегодня.",
				streakLabel: "Серия",
				streakResetsIn: "сбросится через {t}",
				streakSafe: "сегодня в безопасности",
				streakAtRisk: "сегодня под угрозой",
				streakRead: "Нажмите, чтобы узнать серию: откроется и закроется сундук Kick, который её присылает",
				streakRecharges: "Восстановления серии: {n}. Если серия прервётся, Kick позволяет потратить их, чтобы сразу вернуть её и продолжить с того же места",
				streakSilence: "Отключить звук. Индикатор останется, пока вы не спасёте серию, и завтра напомнит снова, если дело не сделано",
				urgentClosesIn: "закроется через",
				urgentNeed: "осталось",
				urgentNoTime: "не успеешь",
				claimedInventoryTitle: "Востребованные",
				shareCopy: "Скопировать, чтобы поделиться",
				collapsePanel: "Скрыть панель",
				expandPanel: "Показать панель",
				dailyRewardTitle: "Ежедневная награда",
				dailyRewardAuto: "Забирается сама, когда время выйдет",
				dailyRewardClaim: "Забрать",
				shareCopied: "Скопировано"



			},
			tr: {
				scriptInfoPrivacyText: "Anahtar kelimelerin ve ayarların yalnızca tarayıcında kalır. Drop ve envanter sorguları yalnızca Kick’in kendi API’sine (web.kick.com, kick.com) gider ve var olan oturumunu kullanır; token bellekte tutulur, diske hiç yazılmaz. Üçüncü taraf yoktur ve betiğin yazarına hiçbir şey gönderilmez.",
				liveBadgeOffline: "Çevrimdışı",
				liveTipLive: "Canlı · {n} izleyici",
				liveTipOffline: "Bu kampanyanın oyununu yayınlamıyor",
				liveTipUnknown: "Canlı olup olmadığı öğrenilemedi",
				liveTipChecking: "Canlı olup olmadığı kontrol ediliyor…",
				minutesShort: "dk",
				dropDetails: "Drop ayrıntısı",
				rewards: "Ödüller",
				progress: "İlerleme",
				timeRemaining: "Kalan süre",
				urgentMinimum: "en az",
				remainingToFinish: "buradaki her şeyi almak için kalan süre",
				scriptInfoPrivacy: "Gizlilik:",
				addKeyword: "Anahtar Kelime Ekle",
				deleteKeywordTooltip: "Silmek için tıklayın", deleteKeywordQuestion: "Anahtar kelimeyi sil \"{kw}\"?",
				editKeywords: "Anahtar Kelimeleri Düzenle", resetKeywords: "Varsayılana Sıfırla",
				confirmReset: "Anahtar kelimeleri varsayılana sıfırla?",
				keywordsRestored: "Anahtar kelimeler geri yüklendi. Yeniden yükleniyor...",
				keywordsModified: "Anahtar kelimeler değişti. Şu anki liste: ",
				reloading: "Yeniden yükleniyor...", currentKeywords: "Mevcut anahtar kelimeler (silmek için tıklayın):",
				noResults: "Anahtar kelimelerinize uygun drop bulunamadı.",
				dropsActive: "Açık Drops", dropsExpired: "Kapalı Drops",
				dropsUpcoming: "Yaklaşan Drops",
				editPrompt: "Virgülle ayrılmış anahtar kelimeler:",
				searching: "Aranıyor", reload: "Dropları yeniden yükle",
				resetAlerts: "Uyarıları sıfırla",
				confirmResetAlerts: "Uyarılar sıfırlansın mı? Anahtar kelimelerinle eşleşen her kampanya yeniden yeni olarak görünecek (🔔).",
				hideExpired: "Kapananları/tamamlananları envanterden gizle, dropları otomatik al",
				changes_detected: "Değişiklik bulundu", viewed: "Göster",
				markAllAsViewed: "Tümünü görüldü işaretle",
				noNotifications: "Uyarı yok",
				accept: "Kabul et", cancel: "İptal", yes: "Evet", no: "Hayır",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Script Bilgisi", scriptInfoName: "Ad:",
				scriptInfoVersion: "Sürüm:", scriptInfoDescription: "Açıklama:",
				scriptInfoDescriptionText: "Anahtar kelimelerinle eşleşen drop kampanyalarını sayfanın kendisinde vurgular: kampanyalar sekmesinde yeşil, yaklaşanlarda mavi, kapananlarda kırmızı. Panel bunları açık, yaklaşan ve kapanmış olarak ayrı ayrı listeler —üçünü birden, çünkü onları API'den okur: Kick'in her sekmesi yalnızca kendi listesini gösterir, dolayısıyla yalnızca önündekini okuyarak üçü bir arada asla görülmez—, tarih aralığı, eşleşen anahtar kelime ve her ödül ile istediği saatlerle birlikte. Bir anahtar kelime metnin herhangi bir yerinde eşleşir, bu yüzden «rage» «averageaden $5 Bonus» adlı bir kampanyayı bulur; kart hangi kelime olduğunu söyler, böylece hiçbiri nedenini açıklamadan ortaya çıkmaz. Zaten sahip olduğun ödüller tek tek işaretlenip üstü çizilir ve kazanılacak bir şeyi kalmayan rozet, istediği izleme süresini bırakır. Kazandığın ama henüz almadığın şey 🎁 ile ayrı işaretlenir —soluklaştırılmadan—, çünkü yalnızca bir tık kalmıştır, ve kapanış uyarısı onları da sayar. Kapanmak üzere olan öne geçer: henüz sahip olmadığın bir ödülün süresi 72 saatin içine girdiğinde, kartı ne kadar kaldığını ve daha ne kadar izlemen gerektiğini söyler —24 saatin altında kırmızı— ya da artık yetişmeyeceğini, ve aynı ⏳ sayfadaki kampanya kartına da düşer. Yaklaşan kampanyalar da ödüllerini ve her kademenin maliyetini taşır, ama asla bir süre sınırı taşımaz: açılmadan önce hiçbir şey acele değildir ve bir gün önceki geri sayım yalnızca telaş yaratır. Ve tamamını aldığın kapanmış bir kampanya listelenmez, çünkü Kick onu alınanlara taşır: panel, sayfada olmayan satırları göstermez. Anahtar kelimeler düzenlenebilir: silmek için birine tıkla, eklemek için +, topluca düzenle ya da varsayılanlara döndür. «-» ile başlayan bir anahtar kelime dışlar: «-console», başka bir kelime bulmuş olsa bile kampanyayı eler ve vurguyu, kartı ve uyarıyı da beraberinde götürür. Ve dört görünüm filtresi açıkların listesini başka hiçbir şeye dokunmadan kısaltır —hâlâ eksiğin olan, yakında kapanan, kazanıp almadığın ve bir saat veya daha kısa sürede alınan—: birlikte uygulanır, yani bir kartın hepsini geçmesi gerekir; hatırlanır, ve sekme kaç karttan kaçının göründüğünü söyler. Açıkların listesi önce kapanana ya da en az zaman isteyene göre sıralanır, senin seçimin. Ve her açık kampanya, sayfadaki kendi kartında, kalan her şeyi almak için sana gereken süreyi taşır —en pahalı ödülünü, çünkü izleme süresi kampanya başınadır—, böylece maliyet kaydırırken görünür. Açık ve yaklaşan kampanyalar 🔗 ile metin olarak kopyalanabilir: başlık, tarihler ve ödüller, yaşadıkları sekmeye bir bağlantıyla —kampanyalar ya da yaklaşanlar— çünkü Kick'te bir kampanyanın kendine ait adresi yoktur. Alınan ve izlenen verilerin hiç gelmezse —onlarsız neye sahip olduğun ve ne kadar izlediğin bilinemez— panel bunu söyler, işaretleri sönük bırakıp susmak yerine. Kampanya API'si birkaç denemeden sonra da yanıt vermezse aynısı olur: o olmadan yaklaşanlar, kapananlar ve her ödülün ne istediği eksik kalır. Kick'in ilerleme çubuğu çizdiği her yerde, üzerine gelmek tam olarak ne kadar izleme süresi kaldığını söyler ve tıklamak drop ayrıntısını açar. Alınanlar sekmesi kendi ızgarasını kazanır; bu ızgara ayrıca her şeyi ne kadar zaman önce aldığını söyler ve aynı şey iki kez görünmesin diye Kick'in listesinin yerine geçer. Onay kutusu tamamlananları gizler ve otomatik almayı açar: hem biten drop'ları hem de Kick'in yayın izlediğin için verdiği günlük ödül sandığını (ki bu bir drop değildir): sandık yalnızca ödül gerçekten kullanılabilir olduğunda açılır, dile bağlı olmadan algılanır ve her zaman drop'lardan sonra denetlenir, asla aralarında. Ve kapanmış sekmesinde de alır: kampanyayla biten ilerlemedir, zaten kazandığın şey değil, bu yüzden kapanmadan önce açtığın bir ödül oradan alınmaya devam eder. Kampanya oyun hesabını bağlamanı istiyor ve hesap bağlı değilse hariç: Kick düğmeyi etkin bırakır ve yalnızca basınca hata verir, bu yüzden orada basılmaz ve ödül, hesabı bağlayana kadar görünür kalır. Ve gizlediği tamamlananlar arasında zaten aldığın ödül de var; Kick onu sayfada çıplak bir karo olarak bırakır: alındığına karar veren şey senin alınan verilerindir, sayfanın biçimi değil. Ve sandık bu ızgarada bir kutu olarak da çıkar, Kick'in ilerleme çubuğuyla: kaç izleme dakikası kaldığını —fare üzerine gelince söyler, tıklamak ise hiçbir şey almadan penceresini açar—, süre dolunca kendiliğinden alınacağını ve —alınabildiği anda— onu alıp Kick'in sonucunu açık bırakan bir düğmeyi gösterir. Ve yalnızca bugünküyü: günün penceresi kapandığında kutu, yeni görev gelene kadar kaybolur. Kick günlük sandığın yanında bir etkinlik sandığı da sunarsa —Cadılar Bayramı'ndaki gibi—, bu da adı, dakikaları ve betikten değil Kick'ten alınan kendi hareketli sandığıyla bir kutu daha olarak görünür; yani yenisi kendiliğinden çıkar. Otomatik alma hazır olanların hepsini, sandık bir kez açılmışken birbiri ardına alır ve bunlar seriye sayılmaz. Ve kutucuk işaretliyken sezon sandığından çıkan şey Ödüller'de de görüldü olarak işaretlenir, sanki o sekmeyi açmışsın gibi; böylece Kick onu orada artık senin için açmaz. Kick'in haftalık sandığı da —haftaya yayılan 600 dakika, pazartesiden pazartesiye— aynısını alır: kendi kutusu, otomatik alımı ve şeridi; o da seriye sayılmaz. 🔔 sekmesinde her birinin seri göstergesinin altında yalnızca bilgi amaçlı bir şeridi de olur: ne kadar izlediğin, ne kadar kaldığı ve ne zaman sıfırlanacağı. Bir sandığın kutusuna ya da şeridine tıklamak Kick'in penceresini o sandık önde olacak şekilde açar: günlük olan günlükte, etkinliğinki kendi sandığında. Son baktığından beri değişen kampanyaları 🔔 ile işaretler —panelde ve kartın kendisinde—, bekleyen sayısı ve onları görüldü sayıp seni kampanyalar sekmesine götüren bir 👁️ düğmesiyle. Ve paneldeki bir karta tıklamak seni sayfadaki kampanyasına götürür —önündeki sekme değilse, kampanyanın bulunduğu sekmeye—; vardığında panel o karta döner ve gözden kaçırmaman için onu birkaç saniye bölümünün rengiyle vurgular. Ve günlük seri artık bir satır değil: panel sandığın göstergesini çizer —zincirlenen günler, izlenen dakikalar, ne zaman sıfırlanacağı ve güvende olup olmadığı— ve seriyi kurtarana kadar kapatılamaz; 👁️ yalnızca sesi ve sayacı susturur, günde bir ve pencere başına bir kez çalar, kutu işaretliyken panel seri güvende olana kadar o sekmede kalır. Seri okunduktan sonra göstergeye tıklamak, karosu gibi sandığın penceresini açar: yalnızca açar, asla talep etmez. Günlerin yanında da Kick'in mavi şimşeği, kalan yenileme haklarınla: Kick bunları harcayıp kaybedilen bir seriyi anında geri getirmene izin verir; betik hiçbirini harcamaz. Ve kampanyalar sekmesinde, masaüstünde, Kick'in her kartın üstüne koyduğu düğmeler —Katıl, Bağlan— Kick'in telefonda zaten dizdiği gibi aşağıya, «Daha fazla ayrıntı»nın yanına iner. «Daha fazla ayrıntı» penceresindeki kanallar ve kategori ile her «Katıl» yeni sekmede açılır; böylece kampanya listesi bıraktığın yerde kalır. Aynı pencerede her katılımcı kanalın canlı olup olmadığını gösteren bir işareti var —izleyici sayısıyla yeşil, kampanyanın oyununu yayınlamıyorsa gri, öğrenilemediyse bir soru işareti— ve liste kendiliğinden sıralanır: önce yayında olanlar, en çok izleyiciden en aza, sonra diğerleri alfabetik sırayla; pencere açık kaldığı sürece her dakika yeniden kontrol edilir. Yalnızca açık kampanyalar sekmesinde: yaklaşan ve süresi dolmuş sekmelerinde pencere Kick'in çizdiği gibi kalır, işaret ve sorgu olmadan.",
				scriptInfoAuthor: "Yazar:", scriptInfoLanguages: "Diller:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Drop değişiklikleri API’den okunuyor...",
				earnedUnclaimed: "kazanıldı, alınmadı",
				urgentUnclaimed: "alınmadı",
				filterPending: "Eksiği var",
				filterSoon: "Yakında kapanıyor",
				filterUnclaimed: "Alınmadı",
				filterQuick: "Kademe ≤ 1 sa.",
				filterBarHint: "Yalnızca «Açık Drops» sekmesini filtreler. Filtreler birlikte uygulanır: bir kartın hepsini geçmesi gerekir.",
				noResultsFiltered: "Etkin filtrelere uyan bir şey yok.",
				clearFilters: "Filtreleri kaldır",
				negativeKeywordHint: "hariç tutmak için -kelime yazın",
				sortLabel: "Sıralama:",
				sortUrgent: "Önce kapananlar",
				sortCheapest: "Önce en ucuz",
				sortCheapestHint: "Bir şey almak için en az isteyene göre sıralar. Karttaki ⏱ başka bir hesap: her şeyi almanın maliyeti.",
				noInventoryData: "Envanter yok: neye sahip olduğun ve ne kadar izlediğin bilinmiyor.",
				noApiData: "Kampanya API'si yanıt vermedi: yaklaşanlar, kapananlar ve her ödülün ne istediği eksik.",
				dailyStreakReminder: "Günlük ödül: {total} dakikanın {done} dakikası izlendi. Bugün serini kaybetme.",
				streakLabel: "Seri",
				streakResetsIn: "{t} sonra sıfırlanır",
				streakSafe: "bugün güvende",
				streakAtRisk: "bugün risk altında",
				streakRead: "Serini okumak için tıkla: onu getiren Kick sandığını açıp kapatır",
				streakRecharges: "Seri yenileme: {n}. Serini kaybedersen Kick bunları harcayıp serini anında geri getirmene ve kaldığın yerden devam etmene izin verir",
				streakSilence: "Uyarıyı sustur. Göstergeyi seriyi kurtarana kadar kalır ve yapılmadıysa yarın yine çalar",
				urgentClosesIn: "kapanışa",
				urgentNeed: "kalan",
				urgentNoTime: "zaman yetmiyor",
				claimedInventoryTitle: "Talep Edilenler",
				shareCopy: "Paylaşmak için kopyala",
				collapsePanel: "Paneli gizle",
				expandPanel: "Paneli göster",
				dailyRewardTitle: "Günlük ödül",
				dailyRewardAuto: "Süre dolduğunda kendiliğinden alınır",
				dailyRewardClaim: "Al",
				shareCopied: "Kopyalandı"



			},
			ja: {
				scriptInfoPrivacyText: "キーワードと設定はブラウザー内にのみ保存されます。ドロップとインベントリの問い合わせは Kick 自身の API (web.kick.com, kick.com) にのみ送られ、既存のセッションを再利用します。トークンはメモリー上に保持され、ディスクに書き込まれることはありません。第三者は関与せず、スクリプトの作者には何も送信されません。",
				liveBadgeOffline: "オフライン",
				liveTipLive: "配信中 · 視聴者 {n} 人",
				liveTipOffline: "このキャンペーンのゲームを配信していません",
				liveTipUnknown: "配信中かどうか確認できませんでした",
				liveTipChecking: "配信中か確認しています…",
				minutesShort: "分",
				dropDetails: "ドロップの詳細",
				rewards: "報酬",
				progress: "進捗",
				timeRemaining: "残り時間",
				urgentMinimum: "最低",
				remainingToFinish: "ここのすべてを受け取るのに足りない分",
				scriptInfoPrivacy: "プライバシー:",
				addKeyword: "キーワード追加",
				deleteKeywordTooltip: "クリックで削除", deleteKeywordQuestion: "キーワードを削除 \"{kw}\"？",
				editKeywords: "キーワード編集", resetKeywords: "デフォルトに戻す",
				confirmReset: "キーワードをデフォルトに戻しますか？",
				keywordsRestored: "キーワード復元。再読み込み中...",
				keywordsModified: "キーワードを変更しました。現在のキーワード: ",
				reloading: "再読み込み中...", currentKeywords: "現在のキーワード（クリックで削除）:",
				noResults: "キーワードに一致するドロップはありません。",
				dropsActive: "アクティブなドロップ", dropsExpired: "終了したドロップ",
				dropsUpcoming: "近日公開のドロップ",
				editPrompt: "カンマ区切りのキーワード:",
				searching: "検索中", reload: "ドロップを再読み込み",
				resetAlerts: "通知をリセット",
				confirmResetAlerts: "通知をリセットしますか？ キーワードに一致するすべてのキャンペーンが再び新着として表示されます (🔔)。",
				hideExpired: "終了・完了済みをインベントリから隠す、ドロップの自動受け取り",
				changes_detected: "変更を検出", viewed: "表示",
				markAllAsViewed: "すべて既読にする",
				noNotifications: "通知はありません",
				accept: "承認", cancel: "キャンセル", yes: "はい", no: "いいえ",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "スクリプト情報", scriptInfoName: "名前:",
				scriptInfoVersion: "バージョン:", scriptInfoDescription: "説明:",
				scriptInfoDescriptionText: "キーワードに一致するドロップキャンペーンをページ上で直接ハイライトします。キャンペーンのタブでは緑、近日公開では青、終了済みでは赤です。パネルは進行中・近日公開・終了済みに分けて一覧にします —三つを同時に。APIから読むからです。Kickのタブはそれぞれ自分の一覧しか表示しないので、目の前にあるものだけを読んでいては三つが揃うことはありません—。期間、一致したキーワード、そして各報酬と必要な時間も表示します。キーワードは文中のどこでも一致するので、「rage」は「averageaden $5 Bonus」というキャンペーンを見つけます。どのキーワードだったかはカードが示すので、理由の分からないまま出てくるものはありません。すでに持っている報酬は一つずつチェックが付いて取り消し線が引かれ、獲得するものが残っていないバッジからは必要時間の表示が消えます。獲得済みでまだ受け取っていないものは 🎁 を付けて別扱いにし、薄くはしません。あと一クリックで済むからです。終了間近の警告にも数えられます。閉じそうなものが先に来ます。まだ持っていない報酬の残り時間が72時間を切ると、そのカードは残り時間とあと何時間の視聴が必要かを示し —24時間未満は赤—、間に合わない場合はそう伝えます。同じ ⏳ がページ上のキャンペーンのカードにも付きます。近日公開のキャンペーンも、その報酬と各段階に必要な時間を表示しますが、期限は表示しません。始まる前に急ぐものは何もなく、前日のカウントダウンは不安をあおるだけです。そして、すでにすべて受け取った終了済みのキャンペーンは一覧に出ません。Kickがそれを受け取り済みに移すからです。ページにない行をパネルが見せることはありません。キーワードは編集できます。クリックで削除、+ で追加、まとめて編集、既定値に戻すこともできます。「-」で始まるキーワードは除外します。「-console」は他のキーワードが見つけていたとしてもそのキャンペーンを外し、ハイライトもカードも通知も一緒に消します。さらに四つの表示フィルターが、ほかに何も触れずに進行中の一覧だけを絞り込みます —まだ残っているもの、まもなく終了するもの、獲得済みで未受け取りのもの、一時間以内で取れるもの—。条件は組み合わせて効き（カードはそのすべてを満たす必要があります）、記憶され、タブには何件中何件が表示されているかが出ます。進行中の一覧は、先に終わる順か、必要時間が少ない順かを選べます。そして進行中の各キャンペーンは、ページ上の自分のカードに、残りをすべて取るのに必要な時間を表示します —その中で最も高い報酬の時間です。視聴時間はキャンペーン単位で数えられるためです—。スクロールしながら必要な時間が見えるようにするためです。進行中と近日公開のキャンペーンは 🔗 でテキストとしてコピーできます。タイトル、日付、報酬、そしてそれが置かれているタブへのリンク付きです —キャンペーンか近日公開か—。Kickではキャンペーンに固有のアドレスがないからです。受け取り済みと視聴時間のデータが届かない場合 —それがなければ何を持っていてどれだけ見たか分かりません— パネルはマークを消したまま黙るのではなく、そのことを伝えます。キャンペーンAPIが何度か再試行しても応答しない場合も同じです。それがないと、今後・終了済みのキャンペーンと各報酬の必要時間が欠けます。Kickが進捗バーを描く場所では、マウスを重ねるとあと何分の視聴が必要かが正確に分かり、クリックするとドロップの詳細が開きます。受け取り済みのタブには独自のグリッドが表示され、それぞれをいつ入手したかも分かります。同じものを二度見せないよう、Kickの一覧を置き換えます。チェックボックスは完了したものを隠し、自動受け取りを有効にします。終了したドロップだけでなく、Kickが配信の視聴に対して与える毎日の報酬の宝箱（これはドロップではありません）も対象です。宝箱は報酬が実際に利用できるときだけ開かれ、言語に依存せずに検出され、常にドロップのあとに確認されます。途中では決して行いません。そして終了したタブでも受け取ります。キャンペーンとともに終わるのは進捗であって、すでに獲得したものではありません。閉じる前に解除した報酬は、そこから受け取れます。ただし、キャンペーンがゲームアカウントの連携を求めていて未連携の場合は別です。Kick はボタンを有効なままにし、押したときにエラーを出すだけなので、そこでは押さず、連携するまで報酬は表示されたままです。隠される「完了したもの」には、すでに受け取った報酬も含まれます。Kick はそれをページ上に画像と名前だけのタイルとして残しますが、受け取り済みかどうかを決めるのはあなたの受け取りデータで、ページの形ではありません。さらにこの宝箱も一覧のタイルとして並びます: Kick の進捗バー付きで、残りの視聴分数—マウスを重ねると分かり、クリックすると何も受け取らずにその画面が開きます—、終わったら自動で受け取ること、そして受け取れるようになったら —Kick の結果を開いたまま残す— 受け取りボタンを表示します。出すのは今日の分だけで、その日の期限が過ぎるとタイルは消え、新しい挑戦が届くまで出ません。さらに Kick が毎日の宝箱とは別にイベントの宝箱 —ハロウィンのもののような— を出すと、それも名前と残り分数、そしてスクリプトではなく Kick から取得した動く宝箱付きのタイルとして並ぶので、新しいものも自動的に表示されます。自動受け取りは準備のできたものを、宝箱を一度開いたあいだに順番にすべて受け取り、イベントの宝箱は連続記録には数えません。さらにチェックボックスがオンなら、シーズン宝箱から出たものは「報酬」でも確認済みになります。そのタブを開いたのと同じなので、Kick がそこで改めて開封することはありません。Kick の週間宝箱（週を通して600分、月曜から月曜まで）も同じ扱いで、タイル、自動受け取り、帯が付き、これも連続記録には数えません。🔔 タブでは、それぞれ連続記録メーターの下に情報表示だけの帯も付き、視聴済みの分数、残り時間、リセットの時刻が分かります。宝箱のタイルや帯をクリックすると、その宝箱を前面にした Kick のウィンドウが開きます。毎日の宝箱なら毎日の宝箱、イベントならそのイベントの宝箱です。前回見たときから変わったキャンペーンには 🔔 を付け —パネルにもカード自体にも—、未確認の件数、そして既読にしてキャンペーンのタブへ移動する 👁️ ボタンも用意しています。さらに、パネルのカードをクリックするとページ上のそのキャンペーンへ移動し —今見ているタブになければ、そのキャンペーンがあるタブへ—、到着するとパネルもそのカードに戻り、見失わないよう数秒間そのセクションの色で強調します。そして毎日の連続記録はもう一行ではありません。パネルが宝箱のメーターを描き —連続日数、視聴した分数、リセットの時刻、そして安全かどうか— 連続記録を守るまで閉じられません。👁️ は音とカウントだけを消し、1日および時間枠ごとに1回鳴り、チェックを入れていればパネルは連続記録が安全になるまでそのタブに留まります。 連続記録を読み込んだ後は、メーターをクリックするとタイルと同じく宝箱のウィンドウが開きます。開くだけで、受け取りは一切しません。 日数の横には、残りのリチャージ数を示す Kick の青い稲妻も表示されます。途切れた連続記録は Kick でこれを使ってすぐ復活できますが、スクリプトが使うことはありません。 さらにキャンペーンタブでは、デスクトップの場合、Kick が各カードの上部に置くボタン（参加する、接続）が、Kick 自身がスマホで並べるのと同じように「詳細を見る」の横へ移ります。また「詳細を見る」ウィンドウのチャンネルとカテゴリ、そしてすべての「参加する」は新しいタブで開くので、キャンペーン一覧は離れたときのままです。同じウィンドウでは、参加チャンネルごとに配信中かどうかの印が付き（配信中は視聴者数付きの緑、キャンペーンのゲームを配信していなければ灰色、確認できなければ疑問符）、リストは自動で並び替わって、配信中のチャンネルが視聴者数の多い順に先頭に、残りはアルファベット順に続きます。ウィンドウを開いている間は1分ごとに再確認します。これは開催中キャンペーンのタブでのみ行います。開始前と終了済みのタブでは、ウィンドウはKickが表示したままで、印も問い合わせもありません。",
				scriptInfoAuthor: "作者:", scriptInfoLanguages: "言語:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "API からドロップの変更を読み込み中...",
				earnedUnclaimed: "獲得済み、未受け取り",
				urgentUnclaimed: "未受け取り",
				filterPending: "未完了あり",
				filterSoon: "まもなく終了",
				filterUnclaimed: "未受け取り",
				filterQuick: "1時間以内の枠",
				filterBarHint: "「アクティブなドロップ」タブのみを絞り込みます。フィルターは組み合わせて適用され、カードはそのすべてを満たす必要があります。",
				noResultsFiltered: "有効な絞り込みに合うものがありません。",
				clearFilters: "絞り込みを解除",
				negativeKeywordHint: "除外するには -単語 と入力",
				sortLabel: "並び順:",
				sortUrgent: "終了が近い順",
				sortCheapest: "安い順",
				sortCheapestHint: "何か一つ手に入れるのに一番時間がかからない順に並べます。カードの⏱は別の数字で、すべて手に入れるのにかかる時間です。",
				noInventoryData: "インベントリなし: 所持状況と視聴時間が不明です。",
				noApiData: "キャンペーンAPIが応答しませんでした: 今後・終了済みのキャンペーンと各報酬の必要時間がありません。",
				dailyStreakReminder: "デイリー報酬: {total} 分のうち {done} 分視聴。今日の連続記録を切らさないように。",
				streakLabel: "連続記録",
				streakResetsIn: "{t} でリセット",
				streakSafe: "今日は安全",
				streakAtRisk: "今日は危険",
				streakRead: "クリックで連続記録を読み込み: それを持つ Kick の宝箱を開いて閉じます",
				streakRecharges: "連続記録のリチャージ: {n}。連続記録が途切れても、Kick でこれを使えばすぐに復活させ、途切れたところから続けられます",
				streakSilence: "通知を消音します。メーターは連続記録を守るまで残り、未達成なら明日また鳴ります",
				urgentClosesIn: "終了まで",
				urgentNeed: "残り",
				urgentNoTime: "時間が足りません",
				claimedInventoryTitle: "受け取り済み",
				shareCopy: "共有用にコピー",
				collapsePanel: "パネルを隠す",
				expandPanel: "パネルを表示",
				dailyRewardTitle: "デイリー報酬",
				dailyRewardAuto: "時間が終わると自動で受け取ります",
				dailyRewardClaim: "受け取る",
				shareCopied: "コピーしました"



			},
			ko: {
				scriptInfoPrivacyText: "키워드와 설정은 브라우저에만 저장됩니다. 드롭과 인벤토리 조회는 Kick 자체 API(web.kick.com, kick.com)로만 가며 기존 세션을 재사용합니다. 토큰은 메모리에만 두고 디스크에 기록하지 않습니다. 제3자는 관여하지 않으며 스크립트 작성자에게 아무것도 전송되지 않습니다.",
				liveBadgeOffline: "오프라인",
				liveTipLive: "방송 중 · 시청자 {n}명",
				liveTipOffline: "이 캠페인의 게임을 방송하고 있지 않습니다",
				liveTipUnknown: "방송 중인지 확인할 수 없습니다",
				liveTipChecking: "방송 중인지 확인하는 중…",
				minutesShort: "분",
				dropDetails: "드롭 상세",
				rewards: "보상",
				progress: "진행도",
				timeRemaining: "남은 시간",
				urgentMinimum: "최소",
				remainingToFinish: "여기 있는 전부를 받으려면 남은 시간",
				scriptInfoPrivacy: "개인정보:",
				addKeyword: "키워드 추가",
				deleteKeywordTooltip: "클릭하여 삭제", deleteKeywordQuestion: "키워드 삭제 \"{kw}\"?",
				editKeywords: "키워드 편집", resetKeywords: "기본값 복원",
				confirmReset: "키워드를 기본값으로 복원하시겠습니까?",
				keywordsRestored: "키워드 복원됨. 새로고침 중...",
				keywordsModified: "키워드를 변경했습니다. 현재 키워드: ",
				reloading: "새로고침 중...", currentKeywords: "현재 키워드 (클릭하여 삭제):",
				noResults: "키워드와 일치하는 드롭이 없습니다.",
				dropsActive: "활성 드롭", dropsExpired: "종료된 드롭",
				dropsUpcoming: "예정된 드롭",
				editPrompt: "쉼표로 구분된 키워드:",
				searching: "검색 중", reload: "드롭 새로고침",
				resetAlerts: "알림 초기화",
				confirmResetAlerts: "알림을 초기화할까요? 키워드와 일치하는 모든 캠페인이 다시 새 항목으로 표시됩니다 (🔔).",
				hideExpired: "종료·완료된 항목을 인벤토리에서 숨기기, 드롭 자동 수령",
				changes_detected: "변경 사항 감지", viewed: "표시",
				markAllAsViewed: "모두 확인함으로 표시",
				noNotifications: "알림이 없습니다",
				accept: "수락", cancel: "취소", yes: "예", no: "아니오",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "스크립트 정보", scriptInfoName: "이름:",
				scriptInfoVersion: "버전:", scriptInfoDescription: "설명:",
				scriptInfoDescriptionText: "키워드와 일치하는 드롭 캠페인을 페이지에서 바로 강조합니다. 캠페인 탭에서는 초록색, 예정 탭에서는 파란색, 종료 탭에서는 빨간색입니다. 패널은 진행 중, 예정, 종료로 나누어 보여줍니다 —세 가지를 한꺼번에. API에서 읽어오기 때문입니다. Kick의 탭은 각자 자기 목록만 보여주므로 눈앞에 있는 것만 읽어서는 세 가지를 함께 볼 수 없습니다—. 기간, 일치한 키워드, 그리고 각 보상과 필요한 시간도 함께 표시합니다. 키워드는 텍스트의 어느 위치에서든 일치하므로 「rage」는 「averageaden $5 Bonus」라는 캠페인을 찾아냅니다. 어떤 키워드였는지는 카드가 알려주므로 이유 없이 나타나는 항목은 없습니다. 이미 보유한 보상은 하나씩 체크되고 취소선이 그어지며, 더 얻을 것이 없는 배지에서는 요구 시간 표시가 사라집니다. 이미 획득했지만 수령하지 않은 것은 🎁 로 따로 표시하고 흐리게 하지 않습니다. 클릭 한 번만 남았기 때문이며, 종료 경고도 이를 함께 셉니다. 곧 닫히는 것이 먼저 옵니다. 아직 없는 보상의 남은 시간이 72시간 이내로 들어오면, 그 카드는 얼마나 남았는지와 시청 시간이 얼마나 더 필요한지 알려주고 —24시간 미만이면 빨간색— 시간이 부족하면 그렇다고 말합니다. 같은 ⏳ 가 페이지의 캠페인 카드에도 붙습니다. 예정된 캠페인도 보상과 각 단계에 필요한 시간을 함께 보여주지만 기한은 보여주지 않습니다. 시작하기 전에는 급할 것이 없고, 하루 전 카운트다운은 불안만 줍니다. 그리고 이미 전부 수령한 종료된 캠페인은 목록에 나오지 않습니다. Kick이 그것을 수령함으로 옮기기 때문이며, 패널은 페이지에 없는 항목을 보여주지 않습니다. 키워드는 편집할 수 있습니다. 클릭하면 삭제, + 로 추가, 한꺼번에 편집하거나 기본값으로 되돌릴 수 있습니다. 「-」로 시작하는 키워드는 제외합니다. 「-console」은 다른 키워드가 찾았더라도 그 캠페인을 빼고, 강조와 카드와 알림까지 함께 없앱니다. 그리고 네 개의 보기 필터가 다른 것은 건드리지 않고 진행 중 목록만 추립니다 —아직 남은 것, 곧 끝나는 것, 획득했지만 수령하지 않은 것, 한 시간 이하로 얻을 수 있는 것—. 조건은 함께 적용되고(카드는 모든 조건을 통과해야 합니다) 기억되며, 탭에는 전체 중 몇 개가 보이는지 나옵니다. 진행 중 목록은 먼저 끝나는 순서나 시간이 가장 적게 드는 순서로 정렬할 수 있습니다. 그리고 진행 중인 각 캠페인은 페이지의 자기 카드에 남은 것을 모두 가져가는 데 필요한 시간을 표시합니다 —가장 비싼 보상 기준입니다. 시청 시간은 캠페인 단위로 세기 때문입니다—. 스크롤하면서 비용이 보이도록 하기 위해서입니다. 진행 중과 예정 캠페인은 🔗 로 텍스트로 복사할 수 있습니다. 제목, 날짜, 보상, 그리고 그것이 있는 탭 —캠페인 또는 예정— 으로의 링크가 함께 들어갑니다. Kick에서는 캠페인에 고유 주소가 없기 때문입니다. 수령 및 시청 데이터가 끝내 도착하지 않으면 —그것이 없으면 무엇을 가졌는지, 얼마나 봤는지 알 수 없습니다— 패널은 표시를 끈 채 침묵하는 대신 그 사실을 알려줍니다. 캠페인 API가 여러 번 다시 시도해도 응답하지 않을 때도 마찬가지입니다. 그것이 없으면 예정·종료된 캠페인과 각 보상에 필요한 시간이 빠집니다. Kick이 진행률 막대를 그리는 곳이면 어디든 마우스를 올리면 시청 시간이 정확히 얼마나 남았는지 알려주고, 클릭하면 드롭 상세가 열립니다. 수령 탭에는 자체 그리드가 생기며, 각각을 언제 얻었는지도 알려주고, 같은 것을 두 번 보여주지 않도록 Kick의 목록을 대체합니다. 체크박스는 완료된 것을 숨기고 자동 수령을 켭니다. 끝난 드롭뿐 아니라 Kick이 스트림 시청에 대해 주는 매일 보상 상자(이것은 드롭이 아닙니다)도 대상입니다. 상자는 보상이 실제로 이용 가능할 때만 열리고, 언어에 의존하지 않고 감지되며, 항상 드롭 다음에 확인되고 그 중간에는 하지 않습니다. 그리고 종료된 탭에서도 수령합니다. 캠페인과 함께 끝나는 것은 진행도이지 이미 획득한 것이 아니므로, 종료 전에 해제한 보상은 거기에서 계속 받을 수 있습니다. 단, 캠페인이 게임 계정 연동을 요구하는데 연동되어 있지 않으면 예외입니다. Kick은 버튼을 활성 상태로 두고 누를 때만 오류를 내므로 그곳에서는 누르지 않으며, 연동할 때까지 보상은 보이는 채로 남습니다. 숨기는 완료된 항목에는 이미 수령한 보상도 포함됩니다. Kick은 그것을 페이지에 이미지와 이름만 남은 타일로 남겨두지만, 수령 여부를 결정하는 것은 당신의 수령 데이터이며 페이지의 형태가 아닙니다. 그리고 이 상자도 그 격자의 타일로 함께 나옵니다: Kick의 진행 막대와 함께, 남은 시청 분수—마우스를 올리면 알려주고, 클릭하면 아무것도 수령하지 않은 채 그 창이 열립니다—, 다 되면 알아서 수령한다는 안내, 그리고 수령할 수 있게 되면 —Kick의 결과 창을 그대로 열어 두는— 수령 버튼을 보여줍니다. 그리고 오늘 것만: 하루 창이 닫히면 타일은 새 도전이 올 때까지 사라집니다. 그리고 Kick이 일일 상자 외에 이벤트 상자 —할로윈 상자처럼— 를 내놓으면, 그 이름과 남은 분수, 그리고 스크립트가 아닌 Kick에서 가져온 움직이는 상자와 함께 타일 하나로 더 나오므로 새 상자도 저절로 나타납니다. 자동 수령은 준비된 것을 모두, 상자 창을 한 번 열었을 때 차례로 수령하며, 이벤트 상자는 연속 기록에 포함되지 않습니다. 또한 체크박스가 켜져 있으면 시즌 상자에서 나온 보상은 '보상'에서도 확인한 것으로 표시됩니다. 그 탭을 연 것과 같아서, Kick이 거기서 다시 개봉하지 않습니다. Kick의 주간 상자(한 주 동안 600분, 월요일부터 월요일까지)도 똑같이 타일과 자동 수령, 띠를 받으며, 이것 역시 연속 기록에 포함되지 않습니다. 🔔 탭에서는 각 상자마다 연속 기록 미터 아래에 정보용 띠도 붙어, 본 시간과 남은 시간, 초기화 시각을 알려줍니다. 상자의 타일이나 띠를 클릭하면 그 상자가 앞에 놓인 채로 Kick 창이 열립니다: 일일 상자는 일일 상자에서, 이벤트 상자는 그 이벤트 상자에서. 지난번 이후 바뀐 캠페인은 🔔 로 표시하고 —패널과 카드 자체 모두— 대기 중인 개수, 그리고 확인 처리하고 캠페인 탭으로 이동시키는 👁️ 버튼도 제공합니다. 그리고 패널의 카드를 누르면 페이지에서 그 캠페인으로 이동하고 —지금 보고 있는 탭이 아니라면 그 캠페인이 있는 탭으로—, 도착하면 패널도 그 카드로 돌아가 놓치지 않도록 몇 초 동안 해당 섹션의 색으로 강조합니다. 그리고 일일 연속 기록은 더 이상 한 줄이 아닙니다. 패널이 상자의 미터를 그리고 —연속 일수, 시청한 분, 초기화 시각, 안전 여부— 연속 기록을 지킬 때까지 닫히지 않습니다. 👁️는 소리와 카운트만 끄고, 하루에 한 번·시간대마다 한 번 울리며, 체크박스를 켜 두면 패널은 연속 기록이 안전해질 때까지 그 탭에 머뭅니다. 연속 기록을 읽은 뒤에는 미터를 클릭하면 타일과 마찬가지로 상자 창이 열립니다. 열기만 하고 절대 수령하지 않습니다. 일수 옆에는 남은 충전 횟수를 보여 주는 Kick의 파란 번개도 표시됩니다. Kick에서 이것을 써서 끊긴 연속 기록을 즉시 되살릴 수 있으며, 스크립트는 절대 사용하지 않습니다. 그리고 캠페인 탭에서는 데스크톱일 때 Kick이 각 카드 위쪽에 두는 버튼(참여, 연결)이 Kick이 모바일에서 배치하는 것처럼 '자세히 보기' 옆으로 내려옵니다. 또 '자세히 보기' 창의 채널과 카테고리, 그리고 모든 '참여'는 새 탭에서 열리므로 캠페인 목록은 떠난 자리 그대로 남습니다. 같은 창에서 참여 채널마다 방송 중인지 알려 주는 표시가 붙고 —방송 중이면 시청자 수와 함께 초록색, 캠페인 게임을 방송하지 않으면 회색, 알 수 없으면 물음표— 목록은 저절로 정렬됩니다: 방송 중인 채널이 시청자 수가 많은 순으로 먼저, 나머지는 알파벳순으로 오며, 창이 열려 있는 동안 1분마다 다시 확인합니다. 진행 중인 캠페인 탭에서만 그렇습니다: 예정 탭과 종료 탭에서는 창이 Kick이 그린 그대로 남고, 표시도 조회도 없습니다.",
				scriptInfoAuthor: "작성자:", scriptInfoLanguages: "언어:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "API에서 드롭 변경 사항을 읽는 중...",
				earnedUnclaimed: "획득함, 미수령",
				urgentUnclaimed: "미수령",
				filterPending: "남은 항목",
				filterSoon: "곧 종료",
				filterUnclaimed: "미수령",
				filterQuick: "1시간 이하 단계",
				filterBarHint: "‘활성 드롭’ 탭만 걸러냅니다. 필터는 함께 적용되며, 카드는 모든 필터를 통과해야 합니다.",
				noResultsFiltered: "활성 필터에 맞는 항목이 없습니다.",
				clearFilters: "필터 해제",
				negativeKeywordHint: "제외하려면 -단어 입력",
				sortLabel: "정렬:",
				sortUrgent: "종료 임박순",
				sortCheapest: "저렴한 순",
				sortCheapestHint: "무언가 하나를 얻는 데 가장 적게 드는 순서로 정렬합니다. 카드의 ⏱는 다른 계산으로, 전부 받는 데 드는 시간입니다.",
				noInventoryData: "인벤토리 없음: 보유 여부와 시청 시간을 알 수 없습니다.",
				noApiData: "캠페인 API가 응답하지 않았습니다: 예정·종료된 캠페인과 각 보상에 필요한 시간이 없습니다.",
				dailyStreakReminder: "일일 보상: {total}분 중 {done}분 시청. 오늘 연속 기록을 놓치지 마세요.",
				streakLabel: "연속 기록",
				streakResetsIn: "{t} 후 초기화",
				streakSafe: "오늘은 안전",
				streakAtRisk: "오늘은 위험",
				streakRead: "클릭하면 연속 기록을 읽습니다: 그것을 가져오는 Kick 상자를 열었다 닫습니다",
				streakRecharges: "연속 기록 충전: {n}. 연속 기록이 끊기면 Kick에서 이것을 써서 즉시 되살리고 멈춘 곳부터 이어갈 수 있습니다",
				streakSilence: "알림을 음소거합니다. 미터는 연속 기록을 지킬 때까지 남고, 그대로면 내일 다시 울립니다",
				urgentClosesIn: "종료까지",
				urgentNeed: "남은 시간",
				urgentNoTime: "시간이 부족",
				claimedInventoryTitle: "수령 완료",
				shareCopy: "공유용으로 복사",
				collapsePanel: "패널 숨기기",
				expandPanel: "패널 표시",
				dailyRewardTitle: "일일 보상",
				dailyRewardAuto: "시간이 끝나면 자동으로 수령합니다",
				dailyRewardClaim: "수령",
				shareCopied: "복사됨"



			},
			pl: {
				scriptInfoPrivacyText: "Twoje słowa kluczowe i ustawienia zostają tylko w przeglądarce. Zapytania o dropy i ekwipunek idą wyłącznie do własnego API Kicka (web.kick.com, kick.com) i korzystają z twojej istniejącej sesji; token trzymany jest w pamięci i nigdy nie jest zapisywany na dysku. Nie ma żadnych osób trzecich i nic nie jest wysyłane do autora skryptu.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Na żywo · widzowie: {n}",
				liveTipOffline: "Nie nadaje gry z tej kampanii",
				liveTipUnknown: "Nie udało się sprawdzić, czy nadaje",
				liveTipChecking: "Sprawdzanie, czy nadaje…",
				minutesShort: "min",
				dropDetails: "Szczegóły dropu",
				rewards: "Nagrody",
				progress: "Postęp",
				timeRemaining: "Pozostały czas",
				urgentMinimum: "minimum",
				remainingToFinish: "ile brakuje, żeby zabrać stąd wszystko",
				scriptInfoPrivacy: "Prywatność:",
				addKeyword: "Dodaj słowo kluczowe",
				deleteKeywordTooltip: "Kliknij aby usunąć", deleteKeywordQuestion: "Usunąć słowo kluczowe \"{kw}\"?",
				editKeywords: "Edytuj słowa kluczowe", resetKeywords: "Przywróć domyślne",
				confirmReset: "Przywrócić domyślne słowa kluczowe?",
				keywordsRestored: "Słowa kluczowe przywrócone. Przeładowywanie...",
				keywordsModified: "Słowa kluczowe zmienione. Aktualne: ",
				reloading: "Przeładowywanie...", currentKeywords: "Aktualne słowa kluczowe (kliknij aby usunąć):",
				noResults: "Nie znaleziono dropów pasujących do słów kluczowych.",
				dropsActive: "Otwarte dropy", dropsExpired: "Zamknięte dropy",
				dropsUpcoming: "Nadchodzące dropy",
				editPrompt: "Słowa kluczowe oddzielone przecinkami:",
				searching: "Szukanie", reload: "Przeładuj dropy",
				resetAlerts: "Resetuj alerty",
				confirmResetAlerts: "Zresetować alerty? Każda kampania pasująca do twoich słów kluczowych znów pojawi się jako nowa (🔔).",
				hideExpired: "Ukryj zakończone/ukończone w ekwipunku, automatyczne odbieranie dropów",
				changes_detected: "Wykryto zmiany", viewed: "Pokaż",
				markAllAsViewed: "Oznacz wszystkie jako przejrzane",
				noNotifications: "Brak alertów",
				accept: "Akceptuj", cancel: "Anuluj", yes: "Tak", no: "Nie",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Informacje o skrypcie", scriptInfoName: "Nazwa:",
				scriptInfoVersion: "Wersja:", scriptInfoDescription: "Opis:",
				scriptInfoDescriptionText: "Podświetla na samej stronie kampanie dropów pasujące do twoich słów kluczowych: zielono w zakładce kampanii, niebiesko w nadchodzących, czerwono w zakończonych. Panel wypisuje je w podziale na otwarte, nadchodzące i zakończone —wszystkie trzy naraz, bo czyta je z API: każda zakładka Kicka pokazuje tylko własną listę, więc czytając tylko to, co masz przed sobą, nigdy nie zobaczyłbyś ich razem—, wraz z zakresem dat, słowem kluczowym, które trafiło, i każdą nagrodą z godzinami, których wymaga. Słowo kluczowe pasuje w dowolnym miejscu tekstu, więc „rage“ znajduje kampanię o nazwie „averageaden $5 Bonus“; karta mówi, które to było słowo, żeby żadna nie pojawiała się bez wyjaśnienia. Nagrody, które już masz, są odhaczane i przekreślane pojedynczo, a odznaka, w której nie ma już nic do zdobycia, traci swój czas oglądania. To, co już zdobyłeś, ale nie odebrałeś, jest oznaczone osobno przez 🎁 —bez przygaszania—, bo brakuje tylko kliknięcia, a ostrzeżenie o zamknięciu też je liczy. Najpierw idzie to, co zaraz się kończy: gdy nagrodzie, której jeszcze nie masz, zostaje mniej niż 72 godziny, jej karta mówi, ile zostało i ile oglądania ci brakuje —czerwono poniżej 24 godzin— albo że już się nie zmieści, a to samo ⏳ ląduje na karcie kampanii na stronie. Nadchodzące kampanie niosą także swoje nagrody i to, ile kosztuje każdy próg, ale nigdy terminu: przed startem nic nie jest pilne, a odliczanie dzień wcześniej tylko niepokoi. A zakończona kampania, którą już w całości odebrałeś, nie jest wypisywana, bo Kick przenosi ją do odebranych: panel nie pokazuje wierszy, których nie ma na stronie. Słowa kluczowe można edytować: kliknij, żeby usunąć, + żeby dodać, edytuj je hurtem albo przywróć domyślne. Słowo zaczynające się od „-“ wyklucza: „-console“ wyrzuca kampanię, nawet jeśli znalazło ją inne słowo, i zabiera ze sobą podświetlenie, kartę i powiadomienie. A cztery filtry widoku skracają listę otwartych, nie ruszając niczego innego —co ci jeszcze zostało, co niedługo się kończy, co zdobyłeś i nie odebrałeś, oraz co da się wziąć w godzinę lub krócej—: działają łącznie, więc karta musi spełniać je wszystkie; są zapamiętywane, a zakładka mówi, ile kart widać z ilu jest. Lista otwartych sortuje się według tego, co kończy się pierwsze, albo według tego, co wymaga najmniej czasu — jak wolisz. I każda otwarta kampania niesie na swojej karcie na stronie czas, którego ci brakuje, żeby zabrać wszystko, co zostało —swoją najdroższą nagrodę, bo czas oglądania liczy się per kampania—, żeby koszt było widać podczas przewijania. Kampanie otwarte i nadchodzące kopiuje się jako tekst przez 🔗: tytuł, daty i nagrody, z linkiem do zakładki, w której żyją —kampanie albo nadchodzące— bo w Kicku kampania nie ma własnego adresu. Jeśli twoje dane o odebranym i obejrzanym nigdy nie dotrą —bez nich nie wiadomo, co masz ani ile obejrzałeś— panel to powie, zamiast milczeć z wygaszonymi oznaczeniami. Tak samo, gdy API kampanii nie odpowie po kilku próbach: bez niego brakuje nadchodzących, zakończonych i tego, ile wymaga każda nagroda. Wszędzie tam, gdzie Kick rysuje pasek postępu, najechanie myszą mówi dokładnie, ile oglądania ci brakuje, a kliknięcie otwiera szczegóły dropa. Zakładka odebranych dostaje własną siatkę, która mówi dodatkowo, jak dawno zdobyłeś każdą rzecz, i zastępuje listę Kicka, żeby to samo nie było pokazywane dwa razy. Pole wyboru ukrywa to, co ukończone, i włącza automatyczne odbieranie — zarówno skończonych dropów, jak i codziennej skrzyni, którą Kick daje za oglądanie streamów (a która dropem nie jest): skrzynia otwiera się tylko wtedy, gdy nagroda naprawdę jest dostępna, wykrywa się ją bez oglądania na język, i sprawdza się ją zawsze po dropach, nigdy w ich trakcie. I odbiera także w zakładce zakończonych: wraz z kampanią kończy się postęp, a nie to, co już zdobyłeś, więc nagrodę odblokowaną przed zamknięciem nadal odbiera się stamtąd. Chyba że kampania wymaga połączenia konta gry, a nie jest połączone: Kick zostawia przycisk aktywny i zgłasza błąd dopiero po kliknięciu, więc tam nie jest naciskany, a nagroda zostaje na widoku, dopóki go nie połączysz. A to, co ukrywa, obejmuje też nagrodę, którą już odebrałeś i którą Kick zostawia na stronie jako pusty kafelek: o tym, że jest odebrana, decydują twoje dane o odebranym, a nie kształt strony. A skrzynia pojawia się też jako kolejny kafelek tej siatki, z paskiem postępu Kicka: ile minut obejrzenia jej brakuje —najechanie myszą to mówi, a kliknięcie otwiera jej okno, niczego nie odbierając—, że odbierze się sama na końcu i —gdy już można— przycisk, który ją odbiera i zostawia wynik Kicka otwarty. I tylko dzisiejsza: po zamknięciu okna dnia kafelek znika, aż przyjdzie nowe zadanie. A jeśli Kick obok codziennej ma skrzynię z wydarzenia —jak ta na Halloween—, pojawia się jako kolejny kafelek z jej nazwą, minutami i własną animowaną skrzynią, braną z Kicka, a nie ze skryptu, więc nowa pojawi się sama; automatyczne odbieranie bierze wszystkie gotowe, jedną po drugiej przy jednym otwarciu skrzyni, a takie skrzynie nie liczą się do serii. A przy zaznaczonym polu to, co wypadnie z sezonowej skrzyni, zostaje też oznaczone jako obejrzane na karcie „Nagrody“, tak jakbyś ją otworzył, więc Kick nie rozpakowuje tego już tam za ciebie. Tak samo cotygodniowa skrzynia Kicka —600 minut w ciągu tygodnia, od poniedziałku do poniedziałku—: ma swój kafelek, automatyczny odbiór i pasek, i też nie liczy się do serii. W karcie 🔔 każda ma też pasek pod wskaźnikiem serii, tylko informacyjny: ile obejrzałeś, ile zostało i kiedy się resetuje. Kliknięcie kafelka lub paska skrzyni otwiera okno Kicka z tą skrzynią na wierzchu: dzienną przy dziennej, a skrzynię wydarzenia przy jej własnej. Kampanie, które zmieniły się od ostatniego razu, oznacza przez 🔔 —w panelu i na samej karcie— wraz z licznikiem oczekujących i przyciskiem 👁️, który uznaje je za obejrzane i przenosi cię do zakładki kampanii. A kliknięcie karty w panelu zabiera cię do jej kampanii na stronie —do zakładki, w której się znajduje, jeśli to nie ta, którą masz przed sobą—, a po dotarciu panel wraca do tej karty i na kilka sekund wyróżnia ją kolorem jej sekcji, żebyś nie stracił jej z oczu. A dzienna seria nie jest już kolejnym wierszem: panel rysuje wskaźnik skrzyni —połączone dni, obejrzane minuty, kiedy się resetuje i czy jest bezpieczna— i nie da się go odrzucić, dopóki serii nie uratujesz; 👁️ wycisza tylko sygnał i licznik, odzywa się raz dziennie i raz na okno, a przy zaznaczonym polu panel zostaje na tej karcie, aż seria będzie bezpieczna. A gdy seria jest już odczytana, kliknięcie wskaźnika otwiera okno skrzyni, tak jak jej kafelek: tylko otwiera, nigdy niczego nie odbiera. A obok dni niebieska błyskawica Kicka z doładowaniami, które ci zostały: Kick pozwala je wykorzystać, by od razu odzyskać utraconą serię, a skrypt nigdy żadnego nie zużywa. A w zakładce kampanii, na komputerze, przyciski, które Kick umieszcza u góry każdej karty —Weź udział, Połącz— schodzą na dół obok „Więcej szczegółów”, tak jak Kick sam układa je na telefonie. A kanały i kategoria w oknie „Więcej szczegółów” oraz każde „Weź udział” otwierają się w nowej zakładce, żeby lista kampanii została tam, gdzie ją zostawiłeś. W tym samym oknie każdy uczestniczący kanał ma znacznik, czy nadaje na żywo —zielony z liczbą widzów, szary, jeśli nie nadaje gry z kampanii, znak zapytania, jeśli nie udało się tego ustalić— a lista sortuje się sama: najpierw nadające, od największej do najmniejszej liczby widzów, potem reszta alfabetycznie; dopóki okno jest otwarte, stan jest sprawdzany co minutę. Tylko w karcie otwartych kampanii: w nadchodzących i zakończonych okno zostaje takie, jak rysuje je Kick, bez znaczników i bez zapytań.",
				scriptInfoAuthor: "Autor:", scriptInfoLanguages: "Języki:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Czytanie zmian dropów z API...",
				earnedUnclaimed: "zdobyte, nieodebrane",
				urgentUnclaimed: "nieodebrane",
				filterPending: "Coś zostało",
				filterSoon: "Wkrótce koniec",
				filterUnclaimed: "Nieodebrane",
				filterQuick: "Próg ≤ 1 godz.",
				filterBarHint: "Filtruje tylko zakładkę „Otwarte dropy”. Filtry działają łącznie: karta musi spełniać je wszystkie.",
				noResultsFiltered: "Nic nie przechodzi aktywnych filtrów.",
				clearFilters: "Usuń filtry",
				negativeKeywordHint: "wpisz -słowo, aby wykluczyć",
				sortLabel: "Sortowanie:",
				sortUrgent: "Najpierw kończące się",
				sortCheapest: "Najpierw najtańsze",
				sortCheapestHint: "Sortuje według tego, co wymaga najmniej, by cokolwiek zdobyć. ⏱ na karcie to inne wyliczenie: ile kosztuje zabranie wszystkiego.",
				noInventoryData: "Brak ekwipunku: nie wiadomo, co masz ani ile obejrzano.",
				noApiData: "API kampanii nie odpowiedziało: brakuje nadchodzących, zakończonych i tego, ile wymaga każda nagroda.",
				dailyStreakReminder: "Nagroda dzienna: obejrzano {done} z {total} min. Nie strać dziś swojej serii.",
				streakLabel: "Seria",
				streakResetsIn: "resetuje się za {t}",
				streakSafe: "dziś bezpieczna",
				streakAtRisk: "dziś zagrożona",
				streakRead: "Kliknij, aby odczytać serię: otworzy i zamknie skrzynię Kicka, która ją przynosi",
				streakRecharges: "Doładowania serii: {n}. Jeśli stracisz serię, Kick pozwala je wykorzystać, by od razu ją odzyskać i kontynuować od miejsca, w którym przerwałeś",
				streakSilence: "Wycisz alert. Wskaźnik zostaje, dopóki nie uratujesz serii, i odezwie się jutro, jeśli nadal będzie niezrobiona",
				urgentClosesIn: "kończy się za",
				urgentNeed: "brakuje",
				urgentNoTime: "za mało czasu",
				claimedInventoryTitle: "Odebrane",
				shareCopy: "Kopiuj, aby udostępnić",
				collapsePanel: "Ukryj panel",
				expandPanel: "Pokaż panel",
				dailyRewardTitle: "Nagroda dzienna",
				dailyRewardAuto: "Odbierana sama, gdy czas się skończy",
				dailyRewardClaim: "Odbierz",
				shareCopied: "Skopiowano"



			},
			fi: {
				scriptInfoPrivacyText: "Avainsanasi ja asetuksesi pysyvät vain selaimessasi. Drop- ja inventaariokyselyt menevät ainoastaan Kickin omaan rajapintaan (web.kick.com, kick.com) ja käyttävät olemassa olevaa istuntoasi; tunniste pidetään muistissa eikä sitä kirjoiteta koskaan levylle. Kolmansia osapuolia ei ole, eikä skriptin tekijälle lähetetä mitään.",
				liveBadgeOffline: "Ei linjoilla",
				liveTipLive: "Livenä · {n} katsojaa",
				liveTipOffline: "Ei lähetä tämän kampanjan peliä",
				liveTipUnknown: "Ei saatu selville, onko livenä",
				liveTipChecking: "Tarkistetaan, onko livenä…",
				minutesShort: "min",
				dropDetails: "Dropin tiedot",
				rewards: "Palkinnot",
				progress: "Edistyminen",
				timeRemaining: "Aikaa jäljellä",
				urgentMinimum: "vähintään",
				remainingToFinish: "paljonko puuttuu, jotta saat täältä kaiken",
				scriptInfoPrivacy: "Tietosuoja:",
				addKeyword: "Lisää avainsana",
				deleteKeywordTooltip: "Klikkaa poistaaksesi", deleteKeywordQuestion: "Poista avainsana \"{kw}\"?",
				editKeywords: "Muokkaa avainsanoja", resetKeywords: "Palauta oletukset",
				confirmReset: "Palauta avainsanat oletuksiin?",
				keywordsRestored: "Avainsanat palautettu. Ladataan uudelleen...",
				keywordsModified: "Avainsanat muutettu. Nykyiset: ",
				reloading: "Ladataan uudelleen...", currentKeywords: "Nykyiset avainsanat (klikkaa poistaaksesi):",
				noResults: "Avainsanoihin sopivia droppeja ei löytynyt.",
				dropsActive: "Avoimet dropit", dropsExpired: "Suljetut dropit",
				dropsUpcoming: "Tulevat dropit",
				editPrompt: "Avainsanat pilkulla eroteltuina:",
				searching: "Etsitään", reload: "Lataa dropit uudelleen",
				resetAlerts: "Nollaa hälytykset",
				confirmResetAlerts: "Nollataanko hälytykset? Jokainen avainsanoihisi osuva kampanja näkyy taas uutena (🔔).",
				hideExpired: "Piilota päättyneet/valmiit inventaariosta, dropien automaattinen lunastus",
				changes_detected: "Muutoksia havaittu", viewed: "Näytä",
				markAllAsViewed: "Merkitse kaikki nähdyiksi",
				noNotifications: "Ei hälytyksiä",
				accept: "Hyväksy", cancel: "Peruuta", yes: "Kyllä", no: "Ei",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Skriptin tiedot", scriptInfoName: "Nimi:",
				scriptInfoVersion: "Versio:", scriptInfoDescription: "Kuvaus:",
				scriptInfoDescriptionText: "Korostaa avainsanoihisi osuvat drop-kampanjat itse sivulla: vihreä kampanjat-välilehdellä, sininen tulevissa, punainen päättyneissä. Paneeli listaa ne jaettuna avoimiin, tuleviin ja päättyneisiin —kaikki kolme kerralla, koska se lukee ne API:sta: jokainen Kickin välilehti näyttää vain oman listansa, joten pelkkää edessä olevaa lukemalla niitä ei näkisi koskaan yhdessä—, päivämääräikkunan, osuneen avainsanan ja jokaisen palkinnon vaatimine tunteineen. Avainsana osuu missä tahansa kohtaa tekstiä, joten ”rage” löytää kampanjan nimeltä ”averageaden $5 Bonus”; kortti kertoo, mikä avainsana se oli, jottei yksikään ilmesty selittämättä miksi. Palkinnot, jotka sinulla jo on, merkitään ja yliviivataan yksi kerrallaan, ja merkiltä, jossa ei ole enää mitään ansaittavaa, katoaa sen vaatima katseluaika. Se, minkä olet jo ansainnut mutta et lunastanut, merkitään erikseen 🎁-kuvakkeella —ei himmennettynä—, koska siitä puuttuu vain klikkaus, ja päättymisvaroitus laskee nekin mukaan. Pian päättyvä nousee ensimmäiseksi: kun palkinnolta, jota sinulla ei vielä ole, loppuu aika 72 tunnin sisällä, sen kortti kertoo, paljonko on jäljellä ja paljonko katseluaikaa sinulta puuttuu —punaisella alle 24 tunnin— tai ettei se enää mahdu, ja sama ⏳ ilmestyy kampanjan omaan korttiin sivulla. Tulevat kampanjat kantavat myös palkintonsa ja sen, mitä kukin taso vaatii, mutta eivät koskaan määräaikaa: ennen alkua mikään ei ole kiireellistä, ja lähtölaskenta päivää aiemmin vain hätäännyttää. Ja päättynyttä kampanjaa, jonka olet jo kokonaan lunastanut, ei listata, koska Kick siirtää sen lunastettuihin: paneeli ei näytä rivejä, joita sivulla ei ole. Avainsanoja voi muokata: klikkaa poistaaksesi, + lisätäksesi, muokkaa ne kerralla tai palauta oletukset. Avainsana, joka alkaa merkillä ”-”, sulkee pois: ”-console” pudottaa kampanjan, vaikka jokin toinen avainsana olisi sen löytänyt, ja vie mukanaan korostuksen, kortin ja ilmoituksen. Ja neljä näkymäsuodatinta karsivat avointen listaa koskematta mihinkään muuhun —mitä sinulta on vielä jäljellä, mikä päättyy pian, minkä olet ansainnut mutta et lunastanut, ja mikä irtoaa tunnissa tai vähemmässä—: ne toimivat yhdessä, joten kortin on läpäistävä ne kaikki; ne muistetaan, ja välilehti kertoo, kuinka monta korttia näkyy kuinka monesta. Avointen lista järjestetään sen mukaan, mikä päättyy ensin, tai sen mukaan, mikä vaatii vähiten aikaa — sinun valintasi. Ja jokainen avoin kampanja kantaa omassa kortissaan sivulla ajan, joka sinulta puuttuu kaiken jäljellä olevan viemiseen —kalleimman palkintonsa, koska katseluaika lasketaan kampanjaa kohti—, jotta hinta näkyy selatessa. Avoimet ja tulevat kampanjat voi kopioida tekstinä 🔗-painikkeella: otsikko, päivämäärät ja palkinnot, sekä linkki siihen välilehteen, jossa ne elävät —kampanjat tai tulevat— koska Kickissä kampanjalla ei ole omaa osoitetta. Jos tietosi lunastetusta ja katsotusta eivät koskaan saavu —ilman niitä ei tiedetä, mitä omistat tai kuinka paljon olet katsonut— paneeli sanoo sen sen sijaan, että vaikenisi merkinnät sammutettuina. Samoin jos kampanja-API ei vastaa useammankaan yrityksen jälkeen: ilman sitä tulevat, suljetut ja kunkin palkinnon vaatima aika puuttuvat. Kaikkialla, missä Kick piirtää edistymispalkin, hiiren vieminen sen päälle kertoo tarkalleen, kuinka paljon katseluaikaa puuttuu, ja klikkaus avaa dropin tiedot. Lunastettujen välilehti saa oman ruudukkonsa, joka kertoo lisäksi, kuinka kauan sitten sait kunkin, ja se korvaa Kickin listan, jottei samaa näytetä kahdesti. Valintaruutu piilottaa valmiit ja kytkee päälle automaattisen lunastuksen — sekä valmiiden dropien että päivittäisen palkintoarkun, jonka Kick antaa striimien katsomisesta (eikä se ole drop): arkku avataan vain, kun palkinto on todella saatavilla, se tunnistetaan kieleen nojaamatta, ja se tarkistetaan aina dropien jälkeen, ei koskaan kesken. Ja se lunastaa myös päättyneiden välilehdellä: kampanjan mukana päättyy edistyminen, ei se, minkä olet jo ansainnut, joten ennen sulkeutumista avaamasi palkinto lunastetaan yhä sieltä. Paitsi jos kampanja vaatii pelitilin yhdistämistä eikä sitä ole yhdistetty: Kick jättää painikkeen käyttöön ja antaa virheen vasta painettaessa, joten siellä sitä ei paineta, ja palkinto pysyy näkyvissä, kunnes yhdistät tilin. Ja se, mitä se piilottaa, sisältää myös jo lunastetun palkinnon, jonka Kick jättää sivulle paljaaksi ruuduksi: sen, että se on lunastettu, ratkaisevat sinun lunastustietosi, ei sivun muoto. Ja arkku näkyy myös yhtenä ruudukon ruutuna, Kickin edistymispalkin kanssa: kuinka monta katseluminuuttia siitä puuttuu —hiiri sen päällä kertoo sen, ja klikkaus avaa sen ikkunan lunastamatta mitään—, että se lunastetaan itsestään lopussa, ja —heti kun se on mahdollista— painike, joka lunastaa sen ja jättää Kickin tuloksen auki. Ja vain tämän päivän: kun päivän ikkuna sulkeutuu, ruutu katoaa, kunnes uusi haaste saapuu. Ja jos Kickillä on päivittäisen lisäksi tapahtuma-arkku —kuten Halloweenin—, se näkyy uutena ruutuna nimineen, minuutteineen ja omine animoituine arkkuineen, jotka tulevat Kickiltä eivätkä skriptistä, joten uusi ilmestyy itsestään; automaattinen lunastus ottaa kaikki valmiit, yksi kerrallaan saman arkun avauksen aikana, eivätkä nämä lasketa putkeen. Ja kun valintaruutu on päällä, kausiarkusta saatu merkitään lisäksi nähdyksi välilehdellä ”Palkinnot”, aivan kuin olisit avannut sen, joten Kick ei enää avaa sitä sinulle siellä. Samaa saa myös Kickin viikkoarkku —600 minuuttia viikon aikana, maanantaista maanantaihin—: oma ruutunsa, automaattinen lunastus ja palkkinsa, eikä sekään kasvata putkea. 🔔-välilehdellä jokaisella on lisäksi putkimittarin alla pelkästään tiedottava palkki: kuinka paljon olet katsonut, paljonko puuttuu ja milloin se nollautuu. Arkun ruudun tai palkin napsauttaminen avaa Kickin ikkunan niin, että juuri se arkku on edessä: päivittäinen päivittäisen kohdalla ja tapahtuman arkku omansa kohdalla. Merkitsee 🔔-kuvakkeella —paneelissa ja itse kortissa— kampanjat, jotka ovat muuttuneet viime kerrasta, sekä kertoo odottavien määrän ja tarjoaa 👁️-painikkeen, joka merkitsee ne nähdyiksi ja vie sinut kampanjat-välilehdelle. Ja paneelin kortin napsauttaminen vie sinut sen kampanjaan sivulla —sille välilehdelle, jolla se on, jos se ei ole edessäsi oleva—, ja perillä paneeli palaa siihen korttiin ja korostaa sitä muutaman sekunnin osionsa värillä, jotta et kadota sitä näkyvistä. Ja päivittäinen putki ei ole enää yksi rivi lisää: paneeli piirtää arkun mittarin —ketjutetut päivät, katsotut minuutit, milloin se nollautuu ja onko se turvassa— eikä sitä voi sulkea ennen kuin pelastat putken; 👁️ vaimentaa vain äänen ja laskurin, se soi kerran päivässä ja kerran ikkunaa kohti, ja ruutu rastitettuna paneeli jää siihen välilehteen kunnes putki on turvassa. Ja kun putki on luettu, mittarin napsauttaminen avaa arkun ikkunan kuten sen ruutukin: se vain avaa eikä koskaan lunasta mitään. Ja päivien vieressä Kickin sininen salama ja jäljellä olevat lataukset: Kickissä niillä saa katkenneen putken heti takaisin, eikä skripti käytä niitä koskaan. Ja kampanjavälilehdellä tietokoneella painikkeet, jotka Kick sijoittaa kunkin kortin yläosaan —Osallistu, Yhdistä— siirtyvät alas ”Lisätiedot”-painikkeen viereen, samoin kuin Kick itse asettelee ne puhelimessa. Ja ”Lisätiedot”-ikkunan kanavat ja kategoria sekä jokainen ”Osallistu” avautuvat uudessa välilehdessä, jotta kampanjalista pysyy siinä, mihin sen jätit. Samassa ikkunassa jokaisella osallistuvalla kanavalla on merkki siitä, onko se livenä —vihreä katsojamäärän kanssa, harmaa jos se ei lähetä kampanjan peliä, kysymysmerkki jos sitä ei saatu selville— ja lista järjestyy itsestään: ensin lähettävät kanavat suurimmasta katsojamäärästä pienimpään, sitten muut aakkosjärjestyksessä; tila tarkistetaan uudelleen minuutin välein niin kauan kuin ikkuna on auki. Vain avoimien kampanjoiden välilehdellä: tulevissa ja päättyneissä ikkuna pysyy sellaisena kuin Kick sen piirtää, ilman merkintöjä ja kyselyjä.",
				scriptInfoAuthor: "Tekijä:", scriptInfoLanguages: "Kielet:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Luetaan dropien muutoksia API:sta...",
				earnedUnclaimed: "ansaittu, lunastamatta",
				urgentUnclaimed: "lunastamatta",
				filterPending: "Jotain kesken",
				filterSoon: "Päättyy pian",
				filterUnclaimed: "Lunastamatta",
				filterQuick: "Taso ≤ 1 t",
				filterBarHint: "Suodattaa vain ”Avoimet dropit” -välilehden. Suodattimet toimivat yhdessä: kortin on läpäistävä ne kaikki.",
				noResultsFiltered: "Mikään ei läpäise aktiivisia suodattimia.",
				clearFilters: "Poista suodattimet",
				negativeKeywordHint: "kirjoita -sana sulkeaksesi pois",
				sortLabel: "Järjestys:",
				sortUrgent: "Pian päättyvät ensin",
				sortCheapest: "Halvin ensin",
				sortCheapestHint: "Järjestää sen mukaan, mikä vaatii vähiten, jotta saat edes jotain. Kortin ⏱ on eri laskelma: mitä kaiken vieminen maksaa.",
				noInventoryData: "Ei inventaariota: ei tiedetä mitä omistat tai kuinka paljon olet katsonut.",
				noApiData: "Kampanja-API ei vastannut: tulevat, suljetut ja kunkin palkinnon vaatima aika puuttuvat.",
				dailyStreakReminder: "Päivittäinen palkinto: katsottu {done}/{total} min. Älä menetä putkeasi tänään.",
				streakLabel: "Putki",
				streakResetsIn: "nollautuu {t} kuluttua",
				streakSafe: "tänään turvassa",
				streakAtRisk: "tänään vaarassa",
				streakRead: "Napsauta lukeaksesi putkesi: avaa ja sulkee Kickin arkun, joka sen tuo",
				streakRecharges: "Putken lataukset: {n}. Jos putkesi katkeaa, Kickissä voit käyttää niitä palauttaaksesi sen heti ja jatkaaksesi siitä, mihin jäit",
				streakSilence: "Vaimenna ilmoitus. Mittari jää näkyviin kunnes pelastat putken, ja soi huomenna uudestaan jos se on yhä tekemättä",
				urgentClosesIn: "päättyy",
				urgentNeed: "jäljellä",
				urgentNoTime: "aika ei riitä",
				claimedInventoryTitle: "Lunastettu",
				shareCopy: "Kopioi jaettavaksi",
				collapsePanel: "Piilota paneeli",
				expandPanel: "Näytä paneeli",
				dailyRewardTitle: "Päivittäinen palkinto",
				dailyRewardAuto: "Lunastetaan itsestään, kun aika täyttyy",
				dailyRewardClaim: "Lunasta",
				shareCopied: "Kopioitu"



			},
			vi: {
				scriptInfoPrivacyText: "Từ khóa và thiết lập của bạn chỉ nằm trong trình duyệt. Các truy vấn drop và kho chỉ đi tới API của chính Kick (web.kick.com, kick.com), dùng lại phiên đăng nhập hiện có của bạn; token được giữ trong bộ nhớ và không bao giờ ghi ra đĩa. Không có bên thứ ba nào tham gia và không có gì được gửi cho tác giả script.",
				liveBadgeOffline: "Ngoại tuyến",
				liveTipLive: "Đang phát trực tiếp · {n} người xem",
				liveTipOffline: "Không phát trò chơi của chiến dịch này",
				liveTipUnknown: "Không xác định được có đang phát hay không",
				liveTipChecking: "Đang kiểm tra có đang phát không…",
				minutesShort: "phút",
				dropDetails: "Chi tiết drop",
				rewards: "Phần thưởng",
				progress: "Tiến độ",
				timeRemaining: "Thời gian còn lại",
				urgentMinimum: "tối thiểu",
				remainingToFinish: "còn thiếu bao nhiêu để lấy hết ở đây",
				scriptInfoPrivacy: "Quyền riêng tư:",
				addKeyword: "Thêm từ khóa",
				deleteKeywordTooltip: "Nhấp để xóa", deleteKeywordQuestion: "Xóa từ khóa \"{kw}\"?",
				editKeywords: "Sửa từ khóa", resetKeywords: "Khôi phục mặc định",
				confirmReset: "Khôi phục từ khóa mặc định?",
				keywordsRestored: "Từ khóa đã khôi phục. Đang tải lại...",
				keywordsModified: "Đã thay đổi từ khóa. Danh sách hiện tại: ",
				reloading: "Đang tải lại...", currentKeywords: "Từ khóa hiện tại (nhấp để xóa):",
				noResults: "Không tìm thấy drop nào khớp.",
				dropsActive: "Drop đang mở", dropsExpired: "Drop đã đóng",
				dropsUpcoming: "Drop sắp tới",
				editPrompt: "Từ khóa phân cách bằng dấu phẩy:",
				searching: "Đang tìm", reload: "Tải lại drop",
				resetAlerts: "Đặt lại cảnh báo",
				confirmResetAlerts: "Đặt lại cảnh báo? Mọi chiến dịch khớp từ khóa của bạn sẽ lại hiện như mới (🔔).",
				hideExpired: "Ẩn mục đã kết thúc/hoàn thành khỏi kho, tự động nhận drop",
				changes_detected: "Đã phát hiện thay đổi", viewed: "Hiện",
				markAllAsViewed: "Đánh dấu tất cả đã xem",
				noNotifications: "Không có cảnh báo",
				accept: "Chấp nhận", cancel: "Hủy", yes: "Có", no: "Không",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Thông tin script", scriptInfoName: "Tên:",
				scriptInfoVersion: "Phiên bản:", scriptInfoDescription: "Mô tả:",
				scriptInfoDescriptionText: "Làm nổi bật ngay trên trang những chiến dịch drop khớp với từ khóa của bạn: xanh lá ở thẻ chiến dịch, xanh dương ở sắp tới, đỏ ở đã đóng. Bảng điều khiển liệt kê chúng tách thành đang mở, sắp tới và đã đóng —cả ba cùng lúc, vì nó đọc từ API: mỗi thẻ của Kick chỉ hiện danh sách của riêng nó, nên nếu chỉ đọc thứ đang ở trước mặt thì không bao giờ thấy được cả ba cùng nhau—, kèm khoảng thời gian, từ khóa đã khớp và từng phần thưởng với số giờ nó đòi hỏi. Một từ khóa khớp ở bất kỳ đâu trong văn bản, nên «rage» tìm ra chiến dịch tên «averageaden $5 Bonus»; thẻ cho biết đó là từ khóa nào, để không có mục nào xuất hiện mà không giải thích lý do. Những phần thưởng bạn đã có được đánh dấu và gạch ngang từng cái một, và huy hiệu không còn gì để giành sẽ bỏ đi thời gian xem mà nó đòi. Thứ bạn đã đạt được nhưng chưa nhận được đánh dấu riêng bằng 🎁 —không làm mờ— vì chỉ còn thiếu một cú nhấp, và cảnh báo sắp đóng cũng đếm chúng. Thứ sắp đóng lên trước: khi một phần thưởng bạn chưa có chỉ còn dưới 72 giờ, thẻ của nó cho biết còn bao lâu và bạn còn thiếu bao nhiêu thời gian xem —đỏ khi dưới 24 giờ— hoặc là không còn kịp nữa, và cùng biểu tượng ⏳ ấy xuất hiện trên thẻ của chiến dịch ngay trên trang. Các chiến dịch sắp tới cũng mang theo phần thưởng và chi phí của từng mốc, nhưng không bao giờ có hạn chót: trước khi mở thì không có gì gấp, và một đồng hồ đếm ngược từ hôm trước chỉ gây lo. Và một chiến dịch đã đóng mà bạn đã nhận hết thì không được liệt kê, vì Kick chuyển nó sang mục đã nhận: bảng không hiển thị những dòng mà trang không có. Từ khóa có thể chỉnh sửa: nhấp vào một từ để xóa, + để thêm, sửa cả loạt hoặc khôi phục mặc định. Từ khóa bắt đầu bằng «-» sẽ loại trừ: «-console» loại chiến dịch ra dù một từ khóa khác đã tìm thấy nó, và mang theo cả phần tô sáng, thẻ lẫn thông báo. Và bốn bộ lọc hiển thị rút gọn danh sách đang mở mà không đụng đến thứ gì khác —cái bạn còn thiếu, cái sắp đóng, cái bạn đã đạt mà chưa nhận, và cái lấy được trong một giờ hoặc ít hơn—: chúng kết hợp với nhau, nên một thẻ phải vượt qua tất cả; chúng được ghi nhớ, và thẻ cho biết đang hiện bao nhiêu trên tổng bao nhiêu. Danh sách đang mở được sắp theo cái đóng trước hoặc theo cái đòi ít thời gian nhất, tùy bạn chọn. Và mỗi chiến dịch đang mở mang trên thẻ của chính nó trên trang thời gian bạn còn thiếu để lấy hết phần còn lại —phần thưởng đắt nhất của nó, vì thời gian xem được tính theo chiến dịch—, để chi phí nhìn thấy được khi cuộn trang. Các chiến dịch đang mở và sắp tới có thể sao chép thành văn bản bằng 🔗: tiêu đề, ngày tháng và phần thưởng, kèm liên kết đến thẻ nơi chúng nằm —chiến dịch hoặc sắp tới— vì ở Kick một chiến dịch không có địa chỉ riêng. Nếu dữ liệu về thứ đã nhận và thời gian đã xem không bao giờ đến —không có nó thì không biết bạn có gì hay đã xem bao nhiêu— bảng điều khiển sẽ nói ra, thay vì im lặng với các dấu bị tắt. Cũng vậy nếu API chiến dịch vẫn không phản hồi sau vài lần thử lại: thiếu nó thì không có các chiến dịch sắp tới, đã đóng và thời gian mỗi phần thưởng cần. Ở bất cứ đâu Kick vẽ thanh tiến độ, rê chuột sẽ cho biết chính xác bạn còn thiếu bao nhiêu thời gian xem, và nhấp vào sẽ mở chi tiết của drop. Thẻ đã nhận có lưới riêng, lưới này còn cho biết bạn nhận mỗi thứ từ bao lâu trước, và nó thay thế danh sách của Kick để không hiển thị cùng một thứ hai lần. Ô đánh dấu ẩn những gì đã hoàn tất và bật nhận tự động, cả với drop đã xong lẫn với rương phần thưởng hằng ngày mà Kick trao cho việc xem stream (vốn không phải là drop): rương chỉ được mở khi phần thưởng thực sự có sẵn, việc phát hiện không phụ thuộc vào ngôn ngữ, và luôn được kiểm tra sau các drop, không bao giờ ở giữa. Và nó cũng nhận ở thẻ đã đóng: thứ kết thúc cùng chiến dịch là tiến độ, không phải thứ bạn đã đạt được, nên phần thưởng bạn đã mở khóa trước khi đóng vẫn được nhận từ đó. Trừ khi chiến dịch yêu cầu liên kết tài khoản trò chơi mà bạn chưa liên kết: Kick để nút vẫn bật và chỉ báo lỗi khi bấm, nên ở đó nút không được bấm, và phần thưởng vẫn hiển thị cho đến khi bạn liên kết. Và những gì nó ẩn bao gồm cả phần thưởng bạn đã nhận, thứ mà Kick để lại trên trang như một ô trơ trọi: điều quyết định nó đã được nhận là dữ liệu đã nhận của bạn, không phải hình dạng của trang. Và cái hòm đó cũng xuất hiện như một ô nữa trong lưới, kèm thanh tiến độ của Kick: còn thiếu bao nhiêu phút xem —rê chuột sẽ nói, và nhấp vào sẽ mở cửa sổ của nó mà không nhận gì—, rằng nó sẽ tự được nhận khi xong, và —ngay khi có thể nhận— một nút nhận nó và để nguyên kết quả của Kick đang mở. Và chỉ của hôm nay: khi cửa sổ trong ngày đóng lại, ô biến mất cho đến khi có thử thách mới. Và nếu Kick có thêm một rương sự kiện bên cạnh rương hằng ngày —như rương Halloween—, nó xuất hiện thành một ô nữa với tên, số phút và rương động của riêng nó, lấy từ Kick chứ không phải từ script, nên rương mới sẽ tự hiện ra; nhận tự động sẽ nhận tất cả rương đã sẵn sàng, lần lượt trong cùng một lần mở rương, và các rương này không tính vào chuỗi. Và khi bật ô chọn, phần thưởng từ rương theo mùa cũng được đánh dấu là đã xem trong Phần thưởng, như thể bạn đã mở thẻ đó, nên Kick không mở hộp nó lại cho bạn ở đó nữa. Rương hằng tuần của Kick —600 phút trong cả tuần, từ thứ Hai đến thứ Hai— cũng được như vậy: ô riêng, tự động nhận và dải thông tin, và cũng không tính vào chuỗi. Ở thẻ 🔔, mỗi rương còn có một dải thông tin dưới thanh đo chuỗi: đã xem bao lâu, còn thiếu bao nhiêu và khi nào đặt lại. Bấm vào ô hoặc dải của một rương sẽ mở cửa sổ của Kick với đúng rương đó ở phía trước: rương hằng ngày ở rương hằng ngày, rương sự kiện ở rương của nó. Đánh dấu 🔔 —trong bảng và trên chính thẻ— những chiến dịch đã thay đổi kể từ lần trước, kèm số lượng đang chờ và nút 👁️ để đánh dấu đã xem và đưa bạn đến thẻ chiến dịch. Và bấm vào một thẻ trong bảng sẽ đưa bạn tới chiến dịch của nó trên trang —tới tab nơi nó nằm, nếu không phải tab bạn đang xem—, và khi tới nơi bảng quay lại đúng thẻ đó và làm nổi bật nó vài giây bằng màu của mục, để bạn không bị lạc mất. Và chuỗi ngày hằng ngày không còn là một dòng nữa: bảng vẽ thanh đo của rương —số ngày liên tiếp, số phút đã xem, khi nào đặt lại và đã an toàn chưa— và không thể tắt cho tới khi bạn giữ được chuỗi; nút 👁️ chỉ tắt tiếng và bộ đếm, nó kêu mỗi ngày một lần và mỗi cửa sổ một lần, và khi ô được tích thì bảng ở lại thẻ đó cho tới khi chuỗi an toàn. Và khi đã đọc được chuỗi, bấm vào đồng hồ đo sẽ mở cửa sổ rương, giống như ô của nó: chỉ mở, không bao giờ nhận. Và cạnh số ngày là tia sét xanh của Kick với số lượt nạp còn lại: Kick cho phép dùng chúng để lấy lại ngay một chuỗi đã mất, và script không bao giờ tự dùng lượt nào. Và ở tab chiến dịch, trên máy tính, các nút mà Kick đặt ở đầu mỗi thẻ —Participate, Kết nối— được chuyển xuống cạnh «More details», giống như Kick tự sắp xếp trên điện thoại. Và các kênh cùng danh mục trong cửa sổ «More details», cùng mọi nút «Participate», đều mở trong tab mới, để danh sách chiến dịch vẫn ở nguyên chỗ bạn để lại. Trong chính cửa sổ đó, mỗi kênh tham gia có một dấu cho biết có đang phát trực tiếp hay không —màu xanh lá kèm số người xem, màu xám nếu không phát trò chơi của chiến dịch, dấu chấm hỏi nếu không xác định được— và danh sách tự sắp xếp: kênh đang phát lên trước, từ nhiều đến ít người xem, rồi đến các kênh còn lại theo thứ tự chữ cái; khi cửa sổ còn mở, trạng thái được kiểm tra lại mỗi phút. Chỉ ở thẻ chiến dịch đang mở: ở thẻ sắp tới và đã hết hạn, cửa sổ giữ nguyên như Kick hiển thị, không có dấu và không truy vấn.",
				scriptInfoAuthor: "Tác giả:", scriptInfoLanguages: "Ngôn ngữ:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Đang đọc thay đổi drop từ API...",
				earnedUnclaimed: "đã đạt, chưa nhận",
				urgentUnclaimed: "chưa nhận",
				filterPending: "Còn dang dở",
				filterSoon: "Sắp kết thúc",
				filterUnclaimed: "Chưa nhận",
				filterQuick: "Mốc ≤ 1 giờ",
				filterBarHint: "Chỉ lọc thẻ «Drop đang mở». Các bộ lọc kết hợp với nhau: một thẻ phải vượt qua tất cả.",
				noResultsFiltered: "Không có gì qua được các bộ lọc đang bật.",
				clearFilters: "Bỏ bộ lọc",
				negativeKeywordHint: "gõ -từ để loại trừ",
				sortLabel: "Sắp xếp:",
				sortUrgent: "Sắp kết thúc trước",
				sortCheapest: "Rẻ nhất trước",
				sortCheapestHint: "Sắp xếp theo thứ đòi hỏi ít nhất để lấy được một thứ gì đó. ⏱ trên thẻ là con số khác: chi phí để lấy hết mọi thứ.",
				noInventoryData: "Không có kho đồ: không biết bạn đã có gì hay đã xem bao lâu.",
				noApiData: "API chiến dịch không phản hồi: thiếu các chiến dịch sắp tới, đã đóng và thời gian mỗi phần thưởng cần.",
				dailyStreakReminder: "Phần thưởng hằng ngày: đã xem {done}/{total} phút. Đừng để mất chuỗi ngày hôm nay.",
				streakLabel: "Chuỗi ngày",
				streakResetsIn: "đặt lại sau {t}",
				streakSafe: "hôm nay an toàn",
				streakAtRisk: "hôm nay có nguy cơ",
				streakRead: "Bấm để đọc chuỗi ngày: mở rồi đóng rương của Kick, nơi mang dữ liệu đó",
				streakRecharges: "Lượt nạp chuỗi ngày: {n}. Nếu mất chuỗi, Kick cho phép bạn dùng chúng để khôi phục ngay và tiếp tục từ chỗ đã dừng",
				streakSilence: "Tắt tiếng thông báo. Thanh đo vẫn ở đó cho tới khi bạn giữ được chuỗi ngày, và mai sẽ kêu lại nếu vẫn chưa xong",
				urgentClosesIn: "kết thúc sau",
				urgentNeed: "còn thiếu",
				urgentNoTime: "không kịp",
				claimedInventoryTitle: "Đã nhận",
				shareCopy: "Sao chép để chia sẻ",
				collapsePanel: "Ẩn bảng",
				expandPanel: "Hiện bảng",
				dailyRewardTitle: "Phần thưởng hằng ngày",
				dailyRewardAuto: "Tự động nhận khi hết thời gian",
				dailyRewardClaim: "Nhận",
				shareCopied: "Đã sao chép"



			},
			zh: {
				scriptInfoPrivacyText: "你的关键词和设置只保存在你的浏览器里。掉宝和库存的查询只发往 Kick 自己的 API（web.kick.com, kick.com），并沿用你已有的会话；令牌只留在内存中，从不写入磁盘。不涉及任何第三方，也不会向脚本作者发送任何内容。",
				liveBadgeOffline: "离线",
				liveTipLive: "直播中 · {n} 名观众",
				liveTipOffline: "当前未直播本活动的游戏",
				liveTipUnknown: "无法确定是否在直播",
				liveTipChecking: "正在检查是否在直播…",
				minutesShort: "分钟",
				dropDetails: "掉宝详情",
				rewards: "奖励",
				progress: "进度",
				timeRemaining: "剩余时间",
				urgentMinimum: "最少",
				remainingToFinish: "还差多少才能拿走这里的全部",
				scriptInfoPrivacy: "隐私：",
				addKeyword: "添加关键词",
				deleteKeywordTooltip: "点击删除", deleteKeywordQuestion: "删除关键词 \"{kw}\"？",
				editKeywords: "编辑关键词", resetKeywords: "恢复默认",
				confirmReset: "恢复默认关键词？",
				keywordsRestored: "关键词已恢复。重新加载...",
				keywordsModified: "关键词已修改。当前关键词：",
				reloading: "重新加载...", currentKeywords: "当前关键词（点击删除）：",
				noResults: "没有找到匹配的掉宝。",
				dropsActive: "活跃掉宝", dropsExpired: "已关闭掉宝",
				dropsUpcoming: "即将推出的掉宝",
				editPrompt: "逗号分隔的关键词：",
				searching: "搜索中", reload: "重新加载掉宝",
				resetAlerts: "重置提醒",
				confirmResetAlerts: "要重置提醒吗？所有匹配你关键词的活动都会再次显示为新的（🔔）。",
				hideExpired: "在库存中隐藏已结束/已完成，自动领取掉宝",
				changes_detected: "检测到变更", viewed: "显示",
				markAllAsViewed: "全部标记为已看",
				noNotifications: "没有提醒",
				accept: "接受", cancel: "取消", yes: "是", no: "否",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "脚本信息", scriptInfoName: "名称：",
				scriptInfoVersion: "版本：", scriptInfoDescription: "描述：",
				scriptInfoDescriptionText: "在页面上直接高亮与你的关键词匹配的掉宝活动：活动标签页为绿色，即将推出为蓝色，已结束为红色。面板会把它们分成进行中、即将推出和已结束三类列出 —三类同时显示，因为它是从 API 读取的：Kick 的每个标签页只显示自己的列表，只读眼前的内容永远不可能同时看到三类—，并附上日期区间、命中的关键词，以及每项奖励所需的时长。关键词可以匹配文本中的任意位置，所以“rage”能找到名为“averageaden $5 Bonus”的活动；卡片会说明是哪个关键词命中的，这样就不会有活动无缘无故地出现。你已经拥有的奖励会逐个打勾并加上删除线，而一个已经没有东西可拿的徽章会去掉它原本要求的观看时长。你已经赚到但还没领取的会用 🎁 单独标出 —不做淡化处理—，因为它只差一次点击，而且即将结束的提醒也会把它们计算在内。快要结束的排在最前：当你还没拿到的奖励剩余时间进入 72 小时以内时，它的卡片会说明还剩多久、你还需要看多久 —低于 24 小时显示红色—，或者说明已经来不及了，同样的 ⏳ 也会出现在页面上该活动自己的卡片上。即将推出的活动也会显示它的奖励和每个档位所需的时间，但不会显示截止时间：活动开始之前没有什么要赶的，提前一天倒计时只会让人紧张。而已经全部领取的已结束活动不会被列出，因为 Kick 会把它移到已领取：面板不会显示页面上并不存在的条目。关键词可以编辑：点击即可删除，+ 用来添加，可以批量编辑或恢复默认。以“-”开头的关键词表示排除：“-console”会把该活动剔除，即使另一个关键词已经找到了它，并且连同高亮、卡片和提醒一起带走。另外四个视图筛选只会缩减进行中的列表，不影响其他任何东西 —你还缺的、快要结束的、已赚到但未领取的，以及一小时以内就能拿到的—：它们组合生效，一张卡片必须通过所有筛选；它们会被记住，标签页也会显示当前显示了多少张、总共有多少张。进行中的列表可以按最先结束排序，也可以按所需时间最少排序，由你选择。每个进行中的活动还会在页面上自己的卡片里显示你把剩下的全部拿走还需要多少时间 —取其中最贵的那项奖励，因为观看时长是按活动统计的—，这样滚动页面时就能看到代价。进行中和即将推出的活动都可以用 🔗 复制为文本：标题、日期和奖励，并附上它所在标签页的链接 —活动或即将推出—，因为在 Kick 里一个活动没有属于自己的网址。如果你的已领取和已观看数据始终没有到达 —没有它就无法知道你拥有什么、看了多久—，面板会直接说明，而不是把标记关掉后保持沉默。活动 API 重试几次后仍无响应时也一样：没有它，就缺少即将开始、已结束的活动以及每个奖励所需的时间。凡是 Kick 画出进度条的地方，把鼠标移上去就会准确地告诉你还差多少观看时长，点击则会打开该掉宝的详情。已领取标签页会有一个自己的网格，还会告诉你每样东西是多久之前拿到的，并取代 Kick 的列表，以免同样的内容显示两次。复选框会隐藏已完成的内容，并开启自动领取，既包括已完成的掉宝，也包括 Kick 因观看直播而发放的每日奖励宝箱（那并不是掉宝）：宝箱只有在奖励确实可领取时才会打开，检测方式不依赖语言，并且始终在处理完掉宝之后再检查，绝不会在中途进行。而且在已关闭标签页里也会领取：随活动结束的是进度，不是你已经赚到的东西，所以在关闭前解锁的奖励仍然从那里领取。除非该活动要求关联游戏账号而你还没有关联：Kick 会让按钮保持可用，只有点下去才报错，所以那里不会去点，奖励会一直显示，直到你完成关联。它隐藏的已完成内容还包括你已经领取的奖励：Kick 会把它留在页面上，只剩图片和名称；判断它是否已领取的是你的领取数据，而不是页面的样子。而且这个宝箱也会作为网格里的一块出现，还带着 Kick 的进度条：还差多少观看分钟——把鼠标移上去就会说，点击则会打开它的窗口而不领取任何东西——、时间到了会自动领取，以及一旦可以领取时的领取按钮——领完会让 Kick 的结果保持打开。而且只显示今天的：当天的时段一过，这一块就会消失，直到新的挑战到来。如果 Kick 在每日宝箱之外还有活动宝箱——比如万圣节那个——，它也会作为另一块出现，带着自己的名字、分钟数和从 Kick 获取（而不是写在脚本里）的动态宝箱，所以新的宝箱会自己出现；自动领取会在同一次打开宝箱时依次领取所有已就绪的宝箱，而活动宝箱不计入连续记录。勾选复选框时，赛季宝箱开出的东西还会在「奖励」中标为已查看，就像你打开过那个标签页一样，所以 Kick 不会再在那里为你拆箱。Kick 的每周宝箱（一周内累计 600 分钟，周一到周一）也一样：有自己的方块、自动领取和横条，同样不计入连续记录。在 🔔 标签页里，每个活动宝箱还会在连续记录计量条下方显示一条仅供参考的横条：已看多少、还差多少以及何时重置。点击某个宝箱的方块或横条，会打开 Kick 的窗口并把那个宝箱放在最前面：每日的停在每日宝箱，活动的停在它自己的宝箱。自上次查看以来发生变化的活动会用 🔔 标出 —面板里和卡片本身都有—，另有待处理数量，以及一个 👁️ 按钮，点击后把它们标为已读并带你前往活动标签页。另外，点击面板里的卡片会带你到页面上它的活动——如果不在你眼前的标签页，就去它所在的标签页——到达后面板也会回到那张卡片，并用它所在分区的颜色高亮几秒，免得你找不到它。而每日连续记录不再只是一行：面板会画出宝箱的计量条——连续天数、已观看的分钟、何时重置以及是否已保住——在你保住它之前无法关闭；👁️ 只关掉提示音和计数，每天、每个时段各响一次，勾选复选框后面板会一直停在那个标签页，直到连续记录安全为止。 读取连续记录之后，点击计量条会像它的方块一样打开宝箱窗口：只打开，从不领取。 天数旁边还有 Kick 的蓝色闪电，显示你剩余的充能次数：在 Kick 中可以用它们立即恢复中断的连续记录，脚本从不使用。 在活动标签页中，桌面端时，Kick 放在每张卡片顶部的按钮（参与、连接）会移到底部“更多详情”旁边，就像 Kick 自己在手机上的排法一样。“更多详情”窗口里的频道和分类，以及每个“参与”，都会在新标签页中打开，这样活动列表会停在你离开时的位置。在同一个窗口里，每个参与频道都会带一个是否正在直播的标记——正在直播为绿色并显示观众数，未直播本活动游戏为灰色，无法确定则显示问号——列表也会自动排序：正在直播的排在前面，按观众从多到少，其余按字母顺序；窗口打开期间每分钟重新检查一次。这只在进行中活动的标签页里进行：在即将开始和已过期的标签页里，窗口保持 Kick 原样，没有标记，也没有查询。",
				scriptInfoAuthor: "作者：", scriptInfoLanguages: "语言：", scriptInfoGitHub: "GitHub：",
				readingApiDrops: "正在从 API 读取掉宝变更...",
				earnedUnclaimed: "已达成，未领取",
				urgentUnclaimed: "未领取",
				filterPending: "还有未完成",
				filterSoon: "即将结束",
				filterUnclaimed: "未领取",
				filterQuick: "档位 ≤ 1 小时",
				filterBarHint: "仅筛选“活跃掉宝”标签页。多个筛选条件组合生效：一张卡片必须通过所有筛选。",
				noResultsFiltered: "没有内容符合当前筛选条件。",
				clearFilters: "清除筛选",
				negativeKeywordHint: "输入 -词 可排除",
				sortLabel: "排序:",
				sortUrgent: "即将结束优先",
				sortCheapest: "最省时优先",
				sortCheapestHint: "按最快能拿到一样奖励的顺序排列。卡片上的⏱是另一笔账：拿走全部所需的时间。",
				noInventoryData: "无库存数据：不清楚你已拥有什么、看了多久。",
				noApiData: "活动 API 没有响应：缺少即将开始、已结束的活动以及每个奖励所需的时间。",
				dailyStreakReminder: "每日奖励：已观看 {done}/{total} 分钟。别让今天的连续记录中断。",
				streakLabel: "连续记录",
				streakResetsIn: "{t} 后重置",
				streakSafe: "今天已保住",
				streakAtRisk: "今天有风险",
				streakRead: "点击读取你的连续记录：会打开并关闭 Kick 的宝箱，数据来自那里",
				streakRecharges: "连续记录充能：{n}。连续记录中断时，Kick 允许你用它们立即恢复，并从中断处继续",
				streakSilence: "静音提醒。在你保住连续记录之前计量条会一直显示，若仍未完成明天会再响一次",
				urgentClosesIn: "距结束",
				urgentNeed: "还需",
				urgentNoTime: "时间不够",
				claimedInventoryTitle: "已领取",
				shareCopy: "复制以分享",
				collapsePanel: "隐藏面板",
				expandPanel: "显示面板",
				dailyRewardTitle: "每日奖励",
				dailyRewardAuto: "时间到了会自动领取",
				dailyRewardClaim: "领取",
				shareCopied: "已复制"



			},
			ar: {
				scriptInfoPrivacyText: "تبقى كلماتك المفتاحية وإعداداتك في متصفحك فقط. تذهب استعلامات الدروبس والمخزون إلى واجهة Kick الخاصة (web.kick.com, kick.com) دون غيرها، مستخدمةً جلستك الحالية؛ ويُحفظ الرمز في الذاكرة ولا يُكتب على القرص أبدًا. لا تتدخل أي أطراف أخرى ولا يُرسل أي شيء إلى مؤلف السكربت.",
				liveBadgeOffline: "غير متصل",
				liveTipLive: "بث مباشر · {n} مشاهد",
				liveTipOffline: "لا يبث لعبة هذه الحملة الآن",
				liveTipUnknown: "تعذّر معرفة ما إذا كان يبث",
				liveTipChecking: "جارٍ التحقق مما إذا كان يبث…",
				minutesShort: "د",
				dropDetails: "تفاصيل الدروب",
				rewards: "المكافآت",
				progress: "التقدم",
				timeRemaining: "الوقت المتبقي",
				urgentMinimum: "كحد أدنى",
				remainingToFinish: "ما يتبقى لأخذ كل شيء من هنا",
				scriptInfoPrivacy: "الخصوصية:",
				addKeyword: "إضافة كلمة مفتاحية",
				deleteKeywordTooltip: "انقر للحذف", deleteKeywordQuestion: "حذف الكلمة المفتاحية \"{kw}\"؟",
				editKeywords: "تعديل الكلمات المفتاحية", resetKeywords: "استعادة الافتراضية",
				confirmReset: "استعادة الكلمات المفتاحية الافتراضية؟",
				keywordsRestored: "تم استعادة الكلمات المفتاحية. إعادة التحميل...",
				keywordsModified: "تم تعديل الكلمات المفتاحية. الحالية: ",
				reloading: "إعادة التحميل...", currentKeywords: "الكلمات المفتاحية الحالية (انقر للحذف):",
				noResults: "لم يتم العثور على نتائج.",
				dropsActive: "دروبات نشطة", dropsExpired: "دروبات مغلقة",
				dropsUpcoming: "دروبات قادمة",
				editPrompt: "كلمات مفتاحية مفصولة بفواصل:",
				searching: "جاري البحث", reload: "إعادة تحميل الدروبات",
				resetAlerts: "إعادة ضبط التنبيهات",
				confirmResetAlerts: "إعادة ضبط التنبيهات؟ ستظهر كل حملة تطابق كلماتك المفتاحية كجديدة مرة أخرى (🔔).",
				hideExpired: "إخفاء المنتهية/المكتملة من المخزون، مطالبة تلقائية بالدروبس",
				changes_detected: "تم رصد تغييرات", viewed: "إظهار",
				markAllAsViewed: "تعليم الكل كمقروء",
				noNotifications: "لا توجد تنبيهات",
				accept: "قبول", cancel: "إلغاء", yes: "نعم", no: "لا",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "معلومات السكربت", scriptInfoName: "الاسم:",
				scriptInfoVersion: "الإصدار:", scriptInfoDescription: "الوصف:",
				scriptInfoDescriptionText: "يبرز في الصفحة نفسها حملات الدروبس التي تطابق كلماتك المفتاحية: أخضر في تبويب الحملات، أزرق في القادمة، أحمر في المنتهية. تسرد اللوحة هذه الحملات مقسّمة إلى نشطة وقادمة ومنتهية —الثلاثة معًا، لأنها تقرأها من الـ API: كل تبويب في Kick يعرض قائمته فقط، فلو اكتُفي بقراءة ما أمامك لما ظهرت الثلاثة مجتمعة أبدًا—، مع نافذة التواريخ، والكلمة المفتاحية التي طابقت، وكل مكافأة مع الساعات التي تطلبها. الكلمة المفتاحية تطابق في أي موضع من النص، لذلك تجد «rage» حملة اسمها «averageaden $5 Bonus»؛ وتذكر البطاقة أي كلمة كانت، حتى لا تظهر أي حملة دون تفسير سبب ظهورها. المكافآت التي تملكها بالفعل تُعلَّم بعلامة صح ويُشطب اسمها واحدة واحدة، والشارة التي لم يعد فيها ما يُكسب تفقد وقت المشاهدة الذي كانت تطلبه. أما ما كسبته ولم تستلمه بعد فيُميَّز على حدة بـ 🎁 —دون تعتيم— لأنه لا ينقصه سوى نقرة، وتحسبه أيضًا تنبيهات قرب الإغلاق. ما يوشك على الإغلاق يتقدم أولًا: عندما يتبقى لمكافأة لا تملكها بعد أقل من 72 ساعة، تقول بطاقتها كم بقي وكم ينقصك من وقت المشاهدة —بالأحمر تحت 24 ساعة— أو أن الوقت لم يعد يكفي، وتظهر الأيقونة ⏳ نفسها على بطاقة الحملة في الصفحة. الحملات القادمة تحمل أيضًا مكافآتها وما يطلبه كل مستوى، لكنها لا تحمل مهلة أبدًا: قبل أن تبدأ لا شيء عاجل، والعد التنازلي في اليوم السابق لا يفعل سوى إثارة القلق. والحملة المنتهية التي استلمتها بالكامل لا تُدرج، لأن Kick ينقلها إلى المستلَم: اللوحة لا تعرض صفوفًا لا توجد في الصفحة. الكلمات المفتاحية قابلة للتعديل: انقر على واحدة لحذفها، و+ للإضافة، وعدّلها دفعة واحدة أو استعد الافتراضية. الكلمة التي تبدأ بـ «-» تستبعد: «-console» تُخرج الحملة حتى لو وجدتها كلمة أخرى، وتأخذ معها التمييز والبطاقة والتنبيه. وأربعة مرشحات عرض تختصر قائمة المفتوحة دون أن تمس أي شيء آخر —ما ينقصك، وما يغلق قريبًا، وما كسبته ولم تستلمه، وما يمكن الحصول عليه في ساعة أو أقل—: تُطبَّق مجتمعةً، فعلى البطاقة أن تجتازها كلها؛ وتُحفظ، ويقول التبويب كم بطاقة تُعرض من أصل كم. تُرتَّب قائمة المفتوحة حسب الأقرب إغلاقًا أو حسب الأقل طلبًا للوقت، كما تختار. وكل حملة مفتوحة تحمل، في بطاقتها الخاصة داخل الصفحة، الوقت الذي ينقصك لأخذ كل ما تبقى —أغلى مكافأة فيها، لأن وقت المشاهدة يُحسب لكل حملة—، حتى تظهر التكلفة أثناء التمرير. يمكن نسخ الحملات المفتوحة والقادمة كنص عبر 🔗: العنوان والتواريخ والمكافآت، مع رابط إلى التبويب الذي توجد فيه —الحملات أو القادمة— لأن الحملة في Kick ليس لها عنوان خاص بها. وإذا لم تصل بيانات ما استلمته وما شاهدته —وبدونها لا يمكن معرفة ما تملكه ولا كم شاهدت— فإن اللوحة تقول ذلك بدل أن تصمت وعلاماتها مطفأة. وكذلك إن لم تستجب واجهة الحملات بعد عدة محاولات: فبدونها تنقص الحملات القادمة والمغلقة وما تتطلبه كل مكافأة. وأينما رسم Kick شريط تقدّم، فإن تمرير المؤشر يخبرك بالضبط كم ينقصك من وقت المشاهدة، والنقر يفتح تفاصيل الدروب. ويحصل تبويب المستلَم على شبكة خاصة به تقول أيضًا منذ متى حصلت على كل شيء، وتحل محل قائمة Kick حتى لا يُعرض الشيء نفسه مرتين. ومربع الاختيار يخفي ما اكتمل ويشغّل الاستلام التلقائي، للدروبس المنتهية ولصندوق المكافأة اليومية الذي يمنحه Kick مقابل مشاهدة البثوث (وهو ليس دروب): لا يُفتح الصندوق إلا عندما تكون المكافأة متاحة فعلًا، ويُكتشف دون الاعتماد على اللغة، ويُراجَع دائمًا بعد الدروبس، لا في أثنائها أبدًا. وتستلم أيضًا في تبويب المنتهية: ما ينتهي مع الحملة هو التقدّم، لا ما كسبته بالفعل، لذلك تبقى المكافأة التي فتحتها قبل الإغلاق قابلة للاستلام من هناك. إلا إذا طلبت الحملة ربط حساب اللعبة وهو غير مربوط: يترك Kick الزر مفعّلًا ولا يُظهر الخطأ إلا عند الضغط، لذلك لا يُضغط هناك، وتبقى المكافأة ظاهرة حتى تربطه. وما يخفيه يشمل المكافأة التي استلمتها بالفعل، والتي يتركها Kick في الصفحة كمربع أجرد: وما يحدد أنها مستلمة هو بيانات استلامك، لا شكل الصفحة. ويظهر الصندوق أيضًا كبطاقة أخرى في هذه الشبكة، مع شريط تقدّم Kick: كم دقيقة مشاهدة تبقّت له —يقولها مرور المؤشر، والنقر يفتح نافذته دون أن يستلم شيئًا—، وأنه سيُستلم تلقائيًا عند انتهائها، و—بمجرد أن يصبح قابلًا للاستلام— زر يستلمه ويترك نتيجة Kick مفتوحة. وبطاقة اليوم وحدها: بانتهاء نافذة اليوم تختفي حتى يصل التحدي الجديد. وإذا قدّمت Kick صندوق حدث إلى جانب الصندوق اليومي —مثل صندوق الهالوين—، يظهر كبطاقة أخرى باسمه ودقائقه وصندوقه المتحرك الخاص، المأخوذ من Kick لا من السكربت، فيظهر أي صندوق جديد من تلقاء نفسه؛ والاستلام التلقائي يستلم كل الجاهز منها، واحدًا تلو الآخر في الفتحة نفسها للصندوق، ولا تُحتسب هذه في السلسلة. ومع تفعيل خانة الاختيار، يُعلَّم ما يُسقطه صندوق الموسم أيضًا كمُشاهَد في تبويب «مكافآت»، كأنك فتحته، فلا يعود Kick يفتحه لك هناك. وكذلك صندوق Kick الأسبوعي —600 دقيقة على مدار الأسبوع، من الاثنين إلى الاثنين—: له بطاقته واستلامه التلقائي وشريطه، ولا يُحتسب هو أيضًا في السلسلة. وفي تبويب 🔔 يحصل كل منها أيضًا على شريط معلوماتي تحت مؤشر السلسلة: كم شاهدت، وكم تبقّى، ومتى يُعاد الضبط. والنقر على بطاقة صندوق أو شريطه يفتح نافذة Kick وذلك الصندوق في الواجهة: اليومي عند الصندوق اليومي، وصندوق الحدث عند صندوقه. ويضع علامة 🔔 —في اللوحة وعلى البطاقة نفسها— على الحملات التي تغيّرت منذ آخر مرة، مع عدّاد للمعلّق، وزر 👁️ يعتبرها مقروءة وينقلك إلى تبويب الحملات. والنقر على بطاقة في اللوحة يأخذك إلى حملتها في الصفحة —إلى التبويب الذي توجد فيه، إن لم يكن الذي أمامك—، وعند الوصول تعود اللوحة إلى تلك البطاقة وتُبرزها بضع ثوانٍ بلون قسمها، كي لا تغيب عن نظرك. ولم تعد السلسلة اليومية مجرد سطر آخر: تعرض اللوحة مؤشر الصندوق —الأيام المتتالية، والدقائق المشاهَدة، وموعد إعادة الضبط، وهل هي آمنة— ولا يمكن إغلاقه حتى تنقذ السلسلة؛ والـ 👁️ يكتم الصوت والعدّاد فقط، ويرنّ مرة في اليوم ومرة لكل نافذة، ومع تحديد المربع تبقى اللوحة في ذلك التبويب حتى تصبح السلسلة آمنة. وبعد قراءة السلسلة، يفتح النقر على المقياس نافذة الصندوق تمامًا مثل بلاطته: يفتح فقط ولا يطالب بشيء أبدًا. وبجانب الأيام يظهر برق Kick الأزرق مع عدد الشحنات المتبقية لك: يتيح لك Kick استخدامها لاستعادة سلسلة مفقودة فورًا، ولا يستهلك السكربت أيًّا منها أبدًا. وفي تبويب الحملات، على سطح المكتب، تنزل الأزرار التي يضعها Kick أعلى كل بطاقة —المشاركة، اتصل— إلى جانب «المزيد من التفاصيل»، كما يرتّبها Kick نفسه على الهاتف. وتُفتح القنوات والفئة في نافذة «المزيد من التفاصيل»، وكل زر «المشاركة»، في تبويب جديد، لتبقى قائمة الحملات حيث تركتها. وفي النافذة نفسها تحمل كل قناة مشاركة علامة تبيّن ما إذا كانت تبث مباشرة —خضراء مع عدد المشاهدين، ورمادية إن لم تكن تبث لعبة الحملة، وعلامة استفهام إن تعذّرت معرفة ذلك— وتترتب القائمة تلقائيًا: القنوات التي تبث أولًا، من الأكثر مشاهدين إلى الأقل، ثم البقية أبجديًا؛ ويُعاد التحقق كل دقيقة ما دامت النافذة مفتوحة. يحدث هذا في تبويب الحملات المفتوحة فقط: في تبويبي القادمة والمنتهية تبقى النافذة كما يرسمها Kick، بلا علامات ولا استعلامات.",
				scriptInfoAuthor: "المؤلف:", scriptInfoLanguages: "اللغات:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "جارٍ قراءة تغييرات الدروبس من الـ API...",
				earnedUnclaimed: "تم كسبه ولم تتم المطالبة به",
				urgentUnclaimed: "دون مطالبة",
				filterPending: "متبقٍ شيء",
				filterSoon: "ينتهي قريبًا",
				filterUnclaimed: "دون مطالبة",
				filterQuick: "مستوى ≤ ساعة",
				filterBarHint: "يصفّي تبويب النشط فقط. تُطبَّق المرشحات مجتمعةً: على البطاقة أن تجتازها كلها.",
				noResultsFiltered: "لا شيء يجتاز المرشحات المفعّلة.",
				clearFilters: "إزالة المرشحات",
				negativeKeywordHint: "اكتب -كلمة للاستبعاد",
				sortLabel: "الترتيب:",
				sortUrgent: "الأقرب انتهاءً أولاً",
				sortCheapest: "الأقل وقتًا أولاً",
				sortCheapestHint: "يرتّب حسب الأقل طلبًا للحصول على شيء ما. الرمز ⏱ على البطاقة حساب آخر: ما يكلّفه أخذ كل شيء.",
				noInventoryData: "لا يوجد مخزون: لا يُعرف ما لديك ولا كم شاهدت.",
				noApiData: "لم تستجب واجهة الحملات: تنقص الحملات القادمة والمغلقة وما تتطلبه كل مكافأة.",
				dailyStreakReminder: "المكافأة اليومية: تمت مشاهدة {done} من {total} دقيقة. لا تفقد سلسلتك اليوم.",
				streakLabel: "السلسلة",
				streakResetsIn: "تُعاد إلى الصفر خلال {t}",
				streakSafe: "آمنة اليوم",
				streakAtRisk: "في خطر اليوم",
				streakRead: "اضغط لقراءة سلسلتك: يفتح صندوق Kick ويغلقه، فهو من يجلبها",
				streakRecharges: "شحنات السلسلة: {n}. إذا فقدت سلسلتك، تتيح لك Kick استخدامها لاستعادتها فورًا والمتابعة من حيث توقفت",
				streakSilence: "كتم التنبيه. يبقى المؤشر حتى تنقذ سلسلتك، وسيرنّ غدًا مرة أخرى إن ظلت دون إنجاز",
				urgentClosesIn: "ينتهي خلال",
				urgentNeed: "يتبقى",
				urgentNoTime: "الوقت لا يكفي",
				claimedInventoryTitle: "تم المطالبة",
				shareCopy: "انسخ للمشاركة",
				collapsePanel: "إخفاء اللوحة",
				expandPanel: "إظهار اللوحة",
				dailyRewardTitle: "المكافأة اليومية",
				dailyRewardAuto: "تُستلم تلقائيًا عند انتهاء الوقت",
				dailyRewardClaim: "استلام",
				shareCopied: "تم النسخ"



			},
			hi: {
				scriptInfoPrivacyText: "आपके कीवर्ड और सेटिंग्स सिर्फ़ आपके ब्राउज़र में रहते हैं। ड्रॉप और इन्वेंटरी की क्वेरी केवल Kick के अपने API (web.kick.com, kick.com) पर जाती हैं और आपके मौजूदा सेशन का ही उपयोग करती हैं; टोकन मेमोरी में रहता है, डिस्क पर कभी नहीं लिखा जाता। कोई तीसरा पक्ष शामिल नहीं है और स्क्रिप्ट के लेखक को कुछ भी नहीं भेजा जाता।",
				liveBadgeOffline: "ऑफ़लाइन",
				liveTipLive: "लाइव · {n} दर्शक",
				liveTipOffline: "इस अभियान का गेम स्ट्रीम नहीं कर रहे",
				liveTipUnknown: "पता नहीं चल सका कि लाइव है या नहीं",
				liveTipChecking: "जाँच रहे हैं कि लाइव है या नहीं…",
				minutesShort: "मि",
				dropDetails: "ड्रॉप विवरण",
				rewards: "इनाम",
				progress: "प्रगति",
				timeRemaining: "शेष समय",
				urgentMinimum: "कम से कम",
				remainingToFinish: "यहाँ से सब कुछ लेने के लिए कितना बाकी है",
				scriptInfoPrivacy: "गोपनीयता:",
				addKeyword: "कीवर्ड जोड़ें",
				deleteKeywordTooltip: "हटाने के लिए क्लिक करें", deleteKeywordQuestion: "कीवर्ड हटाएं \"{kw}\"?",
				editKeywords: "कीवर्ड संपादित करें", resetKeywords: "डिफ़ॉल्ट पर रीसेट करें",
				confirmReset: "कीवर्ड को डिफ़ॉल्ट पर रीसेट करें?",
				keywordsRestored: "कीवर्ड बहाल। पुनः लोड हो रहा है...",
				keywordsModified: "कीवर्ड बदल दिए गए। वर्तमान कीवर्ड: ",
				reloading: "पुनः लोड हो रहा है...", currentKeywords: "वर्तमान कीवर्ड (हटाने के लिए क्लिक करें):",
				noResults: "कोई ड्रॉप नहीं मिला।",
				dropsActive: "सक्रिय ड्रॉप", dropsExpired: "बंद ड्रॉप",
				dropsUpcoming: "आगामी ड्रॉप",
				editPrompt: "अल्पविराम से अलग कीवर्ड:",
				searching: "खोज रहे हैं", reload: "ड्रॉप पुनः लोड करें",
				resetAlerts: "अलर्ट रीसेट करें",
				confirmResetAlerts: "अलर्ट रीसेट करें? आपके कीवर्ड से मेल खाने वाला हर अभियान फिर से नया दिखेगा (🔔)।",
				hideExpired: "समाप्त/पूर्ण को इन्वेंटरी से छिपाएँ, ड्रॉप्स स्वतः दावा",
				changes_detected: "बदलाव मिले", viewed: "दिखाएँ",
				markAllAsViewed: "सभी को देखा हुआ चिह्नित करें",
				noNotifications: "कोई अलर्ट नहीं",
				accept: "स्वीकार करें", cancel: "रद्द करें", yes: "हां", no: "नहीं",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "स्क्रिप्ट जानकारी", scriptInfoName: "नाम:",
				scriptInfoVersion: "संस्करण:", scriptInfoDescription: "विवरण:",
				scriptInfoDescriptionText: "आपके कीवर्ड से मेल खाने वाले ड्रॉप अभियानों को पेज पर ही हाइलाइट करता है: अभियान टैब में हरा, आगामी में नीला, समाप्त में लाल। पैनल उन्हें सक्रिय, आगामी और समाप्त में बाँटकर दिखाता है —तीनों एक साथ, क्योंकि वह उन्हें API से पढ़ता है: Kick का हर टैब सिर्फ़ अपनी सूची दिखाता है, इसलिए सिर्फ़ सामने जो है उसे पढ़कर तीनों कभी साथ नहीं दिखेंगे—, साथ में तारीखों की अवधि, जो कीवर्ड मेल खाया वह, और हर इनाम के साथ उसके ज़रूरी घंटे। कीवर्ड टेक्स्ट में कहीं भी मेल खाता है, इसलिए “rage” से “averageaden $5 Bonus” नाम का अभियान मिल जाता है; कार्ड बताता है कि कौन-सा कीवर्ड था, ताकि कोई भी बिना कारण बताए सामने न आए। जो इनाम आपके पास पहले से हैं उन पर एक-एक करके ✓ लगता है और वे काटे जाते हैं, और जिस बैज में कमाने को कुछ नहीं बचा उससे उसका माँगा गया समय हट जाता है। जो आपने कमा लिया है पर उठाया नहीं, उसे 🎁 के साथ अलग दिखाया जाता है —धुँधला किए बिना— क्योंकि उसमें सिर्फ़ एक क्लिक बाकी है, और बंद होने की चेतावनी उन्हें भी गिनती है। जो बंद होने वाला है वह पहले आता है: जिस इनाम को आपने अभी नहीं लिया, उसका समय 72 घंटे के भीतर आ जाए तो उसका कार्ड बताता है कि कितना बचा है और आपको कितना देखना बाकी है —24 घंटे से कम पर लाल— या यह कि अब समय नहीं बचेगा, और वही ⏳ पेज पर अभियान के अपने कार्ड पर भी आता है। आगामी अभियान भी अपने इनाम और हर स्तर की माँग दिखाते हैं, पर कोई समयसीमा नहीं: शुरू होने से पहले कुछ भी जल्दी का नहीं है, और एक दिन पहले की उलटी गिनती सिर्फ़ घबराहट देती है। और जिस समाप्त अभियान का सब कुछ आप उठा चुके हैं, वह सूची में नहीं आता, क्योंकि Kick उसे उठाए हुए में ले जाता है: पैनल उन पंक्तियों को नहीं दिखाता जो पेज पर नहीं हैं। कीवर्ड बदले जा सकते हैं: हटाने के लिए किसी पर क्लिक करें, जोड़ने के लिए +, सबको एक साथ संपादित करें या डिफ़ॉल्ट लौटाएँ। “-” से शुरू होने वाला कीवर्ड बाहर करता है: “-console” अभियान को हटा देता है, चाहे कोई दूसरा कीवर्ड उसे ढूँढ चुका हो, और अपने साथ हाइलाइट, कार्ड और सूचना भी ले जाता है। और चार व्यू फ़िल्टर खुली सूची को छोटा करते हैं, बाकी किसी चीज़ को छुए बिना —जो आपका बाकी है, जो जल्द बंद हो रहा है, जो कमाया पर उठाया नहीं, और जो एक घंटे या उससे कम में मिल जाता है—: ये मिलकर लागू होते हैं, यानी किसी कार्ड को इन सभी पर खरा उतरना होता है; ये याद रखे जाते हैं, और टैब बताता है कि कुल में से कितने कार्ड दिख रहे हैं। खुली सूची को पहले बंद होने वाले या सबसे कम समय माँगने वाले के हिसाब से क्रम में लगाया जा सकता है, जैसा आप चाहें। और हर खुला अभियान पेज पर अपने कार्ड में वह समय दिखाता है जो बाकी सब कुछ लेने के लिए आपको चाहिए —उसका सबसे महँगा इनाम, क्योंकि देखने का समय पूरे अभियान का गिना जाता है—, ताकि स्क्रॉल करते हुए लागत दिखती रहे। खुले और आगामी अभियानों को 🔗 से टेक्स्ट के रूप में कॉपी किया जा सकता है: शीर्षक, तारीख़ें और इनाम, साथ में उस टैब का लिंक जहाँ वे रहते हैं —अभियान या आगामी— क्योंकि Kick में किसी अभियान का अपना पता नहीं होता। अगर आपके उठाए हुए और देखे हुए का डेटा कभी न आए —उसके बिना यह पता नहीं चलता कि आपके पास क्या है और आपने कितना देखा है— तो पैनल यह कह देता है, बजाय इसके कि निशान बुझाकर चुप रह जाए। यही तब भी होता है जब अभियान API कई कोशिशों के बाद भी जवाब न दे: उसके बिना आगामी, समाप्त अभियान और हर इनाम की ज़रूरत का समय नहीं होता। जहाँ भी Kick प्रगति पट्टी बनाता है, माउस ले जाने पर ठीक-ठीक पता चलता है कि कितना देखना बाकी है, और क्लिक करने पर ड्रॉप का विवरण खुलता है। उठाए हुए वाले टैब को अपनी एक ग्रिड मिलती है जो यह भी बताती है कि हर चीज़ आपको कितने समय पहले मिली, और वह Kick की सूची की जगह ले लेती है ताकि वही चीज़ दो बार न दिखे। चेकबॉक्स पूरे हो चुके को छिपाता है और अपने-आप उठाना चालू करता है — पूरे हो चुके ड्रॉप्स का भी और उस रोज़ाना इनाम की पेटी का भी जो Kick स्ट्रीम देखने पर देता है (और जो ड्रॉप नहीं है): पेटी तभी खोली जाती है जब इनाम सचमुच उपलब्ध हो, उसकी पहचान भाषा पर निर्भर नहीं करती, और उसे हमेशा ड्रॉप्स के बाद देखा जाता है, बीच में कभी नहीं। और यह समाप्त टैब में भी उठाता है: अभियान के साथ जो खत्म होती है वह प्रगति है, वह नहीं जो आपने पहले ही कमा लिया, इसलिए बंद होने से पहले खोला गया इनाम वहीं से उठाया जाता रहता है। सिवाय तब के जब अभियान गेम खाता जोड़ने को कहे और वह जुड़ा न हो: Kick बटन को सक्रिय छोड़ देता है और दबाने पर ही त्रुटि देता है, इसलिए वहाँ उसे दबाया नहीं जाता, और इनाम तब तक दिखता रहता है जब तक आप उसे जोड़ नहीं देते। और जो पूरा हो चुका वह छिपाता है, उसमें वह इनाम भी है जो आपने उठा लिया और जिसे Kick पेज पर एक खाली टाइल के रूप में छोड़ देता है: वह उठाया हुआ है या नहीं, यह आपके उठाए हुए के डेटा से तय होता है, पेज की शक्ल से नहीं। और वह संदूक भी इस ग्रिड में एक और टाइल की तरह दिखता है, Kick की प्रगति पट्टी के साथ: उसे कितने मिनट देखना बाकी है —माउस ले जाने पर वह बता देता है, और क्लिक करने पर कुछ उठाए बिना उसकी विंडो खुल जाती है—, कि समय पूरा होने पर वह अपने-आप उठा लिया जाएगा, और —जैसे ही उठाया जा सके— एक बटन जो उसे उठाता है और Kick का नतीजा खुला छोड़ देता है। और सिर्फ़ आज वाला: दिन की अवधि बंद होते ही टाइल गायब हो जाती है, जब तक नया चैलेंज नहीं आ जाता। और अगर Kick दैनिक संदूक के साथ कोई इवेंट संदूक भी चलाता है —जैसे हैलोवीन वाला—, तो वह अपने नाम, अपने मिनट और अपने एनिमेटेड संदूक के साथ एक और टाइल के रूप में दिखता है, जो स्क्रिप्ट से नहीं बल्कि Kick से लिया जाता है, इसलिए नया संदूक अपने-आप दिख जाता है; अपने-आप उठाना संदूक के एक ही बार खुलने में जो-जो तैयार हों, उन सबको एक-एक करके उठाता है, और ये स्ट्रीक में नहीं गिने जाते। और चेकबॉक्स चालू हो तो सीज़न संदूक से जो मिलता है, वह 'इनाम' टैब में भी देखा हुआ मान लिया जाता है, जैसे आपने उसे खोला हो, इसलिए Kick उसे वहाँ आपके लिए दोबारा नहीं खोलता। Kick के साप्ताहिक संदूक को भी —पूरे हफ़्ते में 600 मिनट, सोमवार से सोमवार तक— यही मिलता है: अपनी टाइल, अपने आप क्लेम और अपनी पट्टी, और वह भी स्ट्रीक में नहीं गिना जाता। 🔔 टैब में हर एक के लिए स्ट्रीक मीटर के नीचे एक सिर्फ़ जानकारी वाली पट्टी भी होती है: कितना देखा, कितना बाकी है और कब रीसेट होगा। किसी संदूक की टाइल या पट्टी पर क्लिक करने से Kick की विंडो उसी संदूक को सामने रखकर खुलती है: दैनिक वाला दैनिक संदूक पर, और इवेंट वाला अपने संदूक पर। पिछली बार के बाद बदले हुए अभियानों पर 🔔 लगाता है —पैनल में और खुद कार्ड पर— साथ में बाकी बचे की गिनती और एक 👁️ बटन जो उन्हें देखा हुआ मानकर आपको अभियान टैब पर ले जाता है। और पैनल के किसी कार्ड पर क्लिक करने से आप पेज पर उसके अभियान तक पहुँचते हैं —अगर वह सामने वाले टैब में नहीं है तो उस टैब में जहाँ वह है—, और वहाँ पहुँचने पर पैनल भी उसी कार्ड पर लौटता है और कुछ सेकंड उसे उसके सेक्शन के रंग में उभारता है, ताकि वह आपकी नज़र से न छूटे। और दैनिक स्ट्रीक अब एक और पंक्ति नहीं है: पैनल संदूक का मीटर बनाता है —लगातार दिन, देखे गए मिनट, कब रीसेट होगा और सुरक्षित है या नहीं— और स्ट्रीक बचाने तक उसे हटाया नहीं जा सकता; 👁️ सिर्फ़ ध्वनि और गिनती बंद करता है, यह दिन में एक बार और हर अवधि में एक बार बजता है, और चेकबॉक्स लगा हो तो पैनल स्ट्रीक सुरक्षित होने तक उसी टैब पर टिका रहता है। और स्ट्रीक पढ़ लिए जाने के बाद मीटर पर क्लिक करने से उसकी टाइल की तरह संदूक की विंडो खुलती है: यह सिर्फ़ खोलता है, कभी क्लेम नहीं करता। और दिनों के बगल में Kick की नीली बिजली, आपके बचे हुए रिचार्ज के साथ: Kick आपको इन्हें खर्च करके टूटी हुई स्ट्रीक तुरंत वापस पाने देता है, और स्क्रिप्ट कभी कोई ख़र्च नहीं करती। और कैंपेन टैब में, डेस्कटॉप पर, Kick हर कार्ड के ऊपर जो बटन रखता है —भाग लें, कनेक्ट— वे नीचे «अधिक जानकारी» के बगल में आ जाते हैं, जैसे Kick ख़ुद उन्हें फ़ोन पर रखता है। और «अधिक जानकारी» विंडो के चैनल और कैटेगरी, और हर «भाग लें», नए टैब में खुलते हैं, ताकि कैंपेन की सूची वहीं रहे जहाँ आपने उसे छोड़ा था। उसी विंडो में हर भाग लेने वाले चैनल पर एक निशान होता है कि वह लाइव है या नहीं —दर्शकों की संख्या के साथ हरा, अभियान का गेम स्ट्रीम न कर रहा हो तो धूसर, और पता न चल सके तो प्रश्नचिह्न— और सूची अपने-आप क्रम में लग जाती है: पहले लाइव चैनल, सबसे ज़्यादा से सबसे कम दर्शकों तक, फिर बाकी वर्णक्रम में; विंडो खुली रहने तक हर मिनट दोबारा जाँच होती है। यह सिर्फ़ खुले अभियानों वाले टैब में होता है: आने वाले और समाप्त टैब में विंडो वैसी ही रहती है जैसी Kick दिखाता है, बिना निशानों और बिना जाँच के।",
				scriptInfoAuthor: "लेखक:", scriptInfoLanguages: "भाषाएँ:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "API से ड्रॉप बदलाव पढ़े जा रहे हैं...",
				earnedUnclaimed: "अर्जित, दावा बाकी",
				urgentUnclaimed: "दावा बाकी",
				filterPending: "कुछ बाकी है",
				filterSoon: "जल्द बंद",
				filterUnclaimed: "दावा बाकी",
				filterQuick: "स्तर ≤ 1 घं.",
				filterBarHint: "सिर्फ़ सक्रिय टैब को छानता है। फ़िल्टर मिलकर लागू होते हैं: किसी कार्ड को इन सभी पर खरा उतरना होता है।",
				noResultsFiltered: "सक्रिय फ़िल्टर से कुछ भी मेल नहीं खाता।",
				clearFilters: "फ़िल्टर हटाएँ",
				negativeKeywordHint: "बाहर रखने के लिए -शब्द लिखें",
				sortLabel: "क्रम:",
				sortUrgent: "पहले बंद होने वाले",
				sortCheapest: "पहले सबसे सस्ते",
				sortCheapestHint: "कुछ भी पाने के लिए जो सबसे कम माँगता है, उसके हिसाब से क्रम लगाता है। कार्ड का ⏱ अलग हिसाब है: सब कुछ लेने में कितना लगता है।",
				noInventoryData: "इन्वेंट्री नहीं: पता नहीं आपके पास क्या है और कितना देखा है।",
				noApiData: "अभियान API ने जवाब नहीं दिया: आगामी, समाप्त अभियान और हर इनाम की ज़रूरत का समय नहीं है।",
				dailyStreakReminder: "दैनिक इनाम: {total} मिनट में से {done} मिनट देखे। आज अपनी स्ट्रीक न गँवाएँ।",
				streakLabel: "स्ट्रीक",
				streakResetsIn: "{t} में रीसेट",
				streakSafe: "आज सुरक्षित",
				streakAtRisk: "आज जोखिम में",
				streakRead: "अपनी स्ट्रीक पढ़ने के लिए दबाएँ: Kick का संदूक खुलकर बंद होगा, वही उसे लाता है",
				streakRecharges: "स्ट्रीक रिचार्ज: {n}. अगर आपकी स्ट्रीक टूट जाए, तो Kick आपको इन्हें खर्च करके उसे तुरंत वापस पाने और वहीं से आगे बढ़ने देता है",
				streakSilence: "सूचना म्यूट करें। स्ट्रीक बचाने तक मीटर बना रहेगा, और अधूरी रही तो कल फिर बजेगा",
				urgentClosesIn: "समाप्त होने में",
				urgentNeed: "बाकी",
				urgentNoTime: "समय कम है",
				claimedInventoryTitle: "दावा किया गया",
				shareCopy: "साझा करने के लिए कॉपी करें",
				collapsePanel: "पैनल छिपाएँ",
				expandPanel: "पैनल दिखाएँ",
				dailyRewardTitle: "दैनिक इनाम",
				dailyRewardAuto: "समय पूरा होने पर अपने-आप उठा लिया जाता है",
				dailyRewardClaim: "उठाएँ",
				shareCopied: "कॉपी हो गया"



			},
			id: {
				scriptInfoPrivacyText: "Kata kunci dan pengaturanmu hanya tersimpan di peramban. Kueri drop dan inventaris hanya menuju API milik Kick sendiri (web.kick.com, kick.com) dengan memakai sesi yang sudah ada; token disimpan di memori dan tidak pernah ditulis ke disk. Tidak ada pihak ketiga yang terlibat dan tidak ada apa pun yang dikirim ke penulis script.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Siaran langsung · {n} penonton",
				liveTipOffline: "Tidak sedang menyiarkan game kampanye ini",
				liveTipUnknown: "Tidak bisa memastikan sedang siaran atau tidak",
				liveTipChecking: "Memeriksa apakah sedang siaran…",
				minutesShort: "mnt",
				dropDetails: "Detail drop",
				rewards: "Hadiah",
				progress: "Kemajuan",
				timeRemaining: "Waktu tersisa",
				urgentMinimum: "minimal",
				remainingToFinish: "yang masih kurang untuk mengambil semuanya di sini",
				scriptInfoPrivacy: "Privasi:",
				addKeyword: "Tambah Kata Kunci",
				deleteKeywordTooltip: "Klik untuk menghapus", deleteKeywordQuestion: "Hapus kata kunci \"{kw}\"?",
				editKeywords: "Edit Kata Kunci", resetKeywords: "Kembalikan Default",
				confirmReset: "Kembalikan kata kunci default?",
				keywordsRestored: "Kata kunci dikembalikan. Memuat ulang...",
				keywordsModified: "Kata kunci diubah. Berikut yang sekarang: ",
				reloading: "Memuat ulang...", currentKeywords: "Kata kunci saat ini (klik untuk menghapus):",
				noResults: "Tidak ada drop yang cocok.",
				dropsActive: "Drop Terbuka", dropsExpired: "Drop Tertutup",
				dropsUpcoming: "Drop Mendatang",
				editPrompt: "Kata kunci dipisahkan koma:",
				searching: "Mencari", reload: "Muat ulang drop",
				resetAlerts: "Atur ulang peringatan",
				confirmResetAlerts: "Atur ulang peringatan? Setiap kampanye yang cocok dengan kata kuncimu akan muncul lagi sebagai baru (🔔).",
				hideExpired: "Sembunyikan yang berakhir/selesai dari inventaris, klaim drop otomatis",
				changes_detected: "Perubahan terdeteksi", viewed: "Tampilkan",
				markAllAsViewed: "Tandai semua sudah dilihat",
				noNotifications: "Tidak ada peringatan",
				accept: "Terima", cancel: "Batal", yes: "Ya", no: "Tidak",
				viewIcon: "👁️", changedIcon: "🔔",
				scriptInfoTitle: "Informasi Script", scriptInfoName: "Nama:",
				scriptInfoVersion: "Versi:", scriptInfoDescription: "Deskripsi:",
				scriptInfoDescriptionText: "Menyorot langsung di halaman kampanye drop yang cocok dengan kata kuncimu: hijau di tab kampanye, biru di akan datang, merah di yang sudah berakhir. Panel menampilkannya terpisah menjadi aktif, akan datang dan berakhir —ketiganya sekaligus, karena dibaca dari API: setiap tab Kick hanya menampilkan daftarnya sendiri, jadi dengan hanya membaca yang ada di depanmu ketiganya tidak akan pernah terlihat bersama—, lengkap dengan rentang tanggal, kata kunci yang cocok dan setiap hadiah beserta jam yang dimintanya. Kata kunci cocok di bagian mana pun dari teks, sehingga «rage» menemukan kampanye bernama «averageaden $5 Bonus»; kartu menyebutkan kata kunci mana itu, agar tidak ada yang muncul tanpa penjelasan. Hadiah yang sudah kamu miliki dicentang dan dicoret satu per satu, dan lencana yang tidak menyisakan apa pun untuk didapat kehilangan waktu tonton yang tadinya diminta. Yang sudah kamu dapatkan tapi belum diambil ditandai terpisah dengan 🎁 —tanpa diredupkan— karena hanya kurang satu klik, dan peringatan penutupan pun ikut menghitungnya. Yang segera tutup naik ke atas: ketika hadiah yang belum kamu miliki tersisa kurang dari 72 jam, kartunya menyebutkan berapa lama lagi dan berapa waktu tonton yang masih kurang —merah di bawah 24 jam— atau bahwa waktunya sudah tidak cukup, dan ⏳ yang sama muncul di kartu kampanye itu sendiri di halaman. Kampanye mendatang juga membawa hadiahnya dan berapa yang diminta setiap tingkat, tetapi tidak pernah tenggat: sebelum dibuka tidak ada yang mendesak, dan hitung mundur sehari sebelumnya hanya membuat gelisah. Dan kampanye yang sudah tertutup dan sudah kamu klaim seluruhnya tidak dicantumkan, karena Kick memindahkannya ke yang diklaim: panel tidak menampilkan baris yang tidak ada di halaman. Kata kunci bisa diubah: klik salah satu untuk menghapus, + untuk menambah, sunting sekaligus atau kembalikan ke bawaan. Kata kunci yang diawali «-» mengecualikan: «-console» membuang kampanye itu meski kata kunci lain sudah menemukannya, sekaligus membawa pergi sorotan, kartu dan pemberitahuannya. Dan empat filter tampilan memangkas daftar yang aktif tanpa menyentuh apa pun yang lain —apa yang masih kurang, apa yang segera tutup, apa yang sudah didapat tapi belum diambil, dan apa yang bisa diraih dalam satu jam atau kurang—: filter itu digabungkan, jadi sebuah kartu harus lolos semuanya; filter itu diingat, dan tab menyebutkan berapa kartu yang tampil dari berapa yang ada. Daftar aktif diurutkan berdasarkan yang tutup lebih dulu atau yang paling sedikit meminta waktu, sesuai pilihanmu. Dan setiap kampanye aktif membawa, di kartunya sendiri di halaman, waktu yang masih kamu butuhkan untuk mengambil semua sisanya —hadiah termahalnya, karena waktu tonton dihitung per kampanye—, supaya biayanya terlihat sambil menggulir. Kampanye aktif dan akan datang bisa disalin sebagai teks dengan 🔗: judul, tanggal dan hadiah, beserta tautan ke tab tempatnya berada —kampanye atau akan datang— karena di Kick sebuah kampanye tidak punya alamat sendiri. Jika data klaim dan tontonanmu tidak pernah sampai —tanpa itu tidak diketahui apa yang kamu punya maupun berapa lama kamu menonton— panel mengatakannya alih-alih diam dengan tanda-tandanya padam. Begitu pula jika API kampanye tetap tidak menjawab setelah beberapa kali dicoba: tanpanya, kampanye mendatang, yang ditutup, dan waktu tiap hadiah tidak ada. Di mana pun Kick menggambar bilah kemajuan, mengarahkan tetikus akan menyebutkan dengan tepat berapa waktu tonton yang masih kurang, dan mengekliknya membuka detail drop. Tab klaim mendapat kisinya sendiri yang juga menyebutkan berapa lama sejak kamu memperoleh tiap barang, dan menggantikan daftar Kick agar hal yang sama tidak tampil dua kali. Kotak centang menyembunyikan yang sudah selesai dan menyalakan klaim otomatis, baik untuk drop yang sudah tuntas maupun untuk peti hadiah harian yang Kick berikan karena menonton siaran (yang bukan sebuah drop): peti hanya dibuka ketika hadiahnya benar-benar tersedia, dideteksi tanpa bergantung pada bahasa, dan selalu diperiksa setelah drop, tidak pernah di tengahnya. Dan ia juga mengklaim di tab yang berakhir: yang berakhir bersama kampanye adalah kemajuannya, bukan apa yang sudah kamu dapatkan, jadi hadiah yang kamu buka sebelum ditutup tetap diambil dari sana. Kecuali jika kampanye meminta menautkan akun game dan akun itu belum tertaut: Kick membiarkan tombolnya aktif dan baru memberi galat saat ditekan, jadi di sana tombol itu tidak ditekan, dan hadiahnya tetap terlihat sampai kamu menautkannya. Dan yang disembunyikannya mencakup hadiah yang sudah kamu klaim, yang Kick tinggalkan di halaman sebagai kotak kosong: yang menentukan sudah diklaim adalah data klaimmu, bukan bentuk halaman. Dan peti itu juga muncul sebagai satu kotak lagi di kisi tersebut, dengan bilah kemajuan Kick: berapa menit menonton yang masih kurang —tetikus di atasnya menyebutkannya, dan mengekliknya membuka jendelanya tanpa mengklaim apa pun—, bahwa ia akan diklaim sendiri begitu selesai, dan —begitu bisa diklaim— sebuah tombol yang mengklaimnya dan membiarkan hasil dari Kick tetap terbuka. Dan hanya milik hari ini: begitu jendela hari itu tutup, kotak itu hilang sampai tantangan baru datang. Dan jika Kick punya peti acara di samping yang harian —seperti peti Halloween—, peti itu muncul sebagai satu kotak lagi dengan namanya, menitnya, dan peti animasinya sendiri, diambil dari Kick dan bukan dari skrip, jadi peti baru muncul dengan sendirinya; klaim otomatis mengambil semua yang sudah siap, satu per satu dalam sekali buka peti, dan peti ini tidak dihitung untuk hari beruntun. Dan dengan kotak centang aktif, hadiah dari peti musiman juga ditandai sudah dilihat di Hadiah, seolah kamu membuka tab itu, jadi Kick tidak lagi membukanya untukmu di sana. Peti mingguan Kick —600 menit sepanjang minggu, Senin ke Senin— juga mendapat hal yang sama: kotaknya sendiri, klaim otomatis, dan pitanya, dan juga tidak dihitung untuk hari beruntun. Di tab 🔔, masing-masing juga punya pita informatif di bawah pengukur hari beruntun: berapa lama sudah ditonton, berapa yang kurang, dan kapan diatur ulang. Mengklik kotak atau pita sebuah peti membuka jendela Kick dengan peti itu di depan: yang harian di peti harian, dan peti acara di petinya sendiri. Menandai dengan 🔔 —di panel dan di kartunya sendiri— kampanye yang berubah sejak terakhir kali kamu melihat, disertai hitungan yang tertunda dan tombol 👁️ yang menganggapnya sudah dilihat dan membawamu ke tab kampanye. Dan mengeklik kartu di panel membawamu ke kampanyenya di halaman —ke tab tempat kampanye itu berada, jika bukan tab yang sedang kamu lihat—, dan setibanya di sana panel kembali ke kartu itu dan menyorotnya beberapa detik dengan warna bagiannya, supaya tidak hilang dari pandanganmu. Dan runtutan harian bukan lagi satu baris tambahan: panel menggambar pengukur peti —hari beruntun, menit yang sudah ditonton, kapan diatur ulang dan apakah sudah aman— dan tidak bisa ditutup sampai kamu menyelamatkannya; 👁️ hanya membisukan bunyi dan hitungannya, berbunyi sekali sehari dan sekali per jendela, dan dengan kotak dicentang panel tetap di tab itu sampai runtutannya aman. Dan setelah runtutannya terbaca, mengklik meteran membuka jendela peti, sama seperti ubinnya: hanya membuka, tidak pernah mengklaim. Dan di samping jumlah hari, petir biru Kick dengan sisa isi ulang yang kamu punya: Kick memungkinkanmu memakainya untuk memulihkan runtutan yang putus seketika, dan skrip tidak pernah memakainya. Dan di tab kampanye, di desktop, tombol yang Kick taruh di atas setiap kartu —Participate, Hubungkan— turun ke samping «More details», seperti yang Kick sendiri susun di ponsel. Dan kanal serta kategori di jendela «More details», juga setiap «Participate», terbuka di tab baru, agar daftar kampanye tetap di tempat kamu meninggalkannya. Di jendela yang sama, setiap kanal peserta diberi tanda apakah sedang siaran langsung —hijau dengan jumlah penonton, abu-abu jika tidak menyiarkan game kampanye, tanda tanya jika tidak bisa dipastikan— dan daftarnya mengurut sendiri: yang sedang siaran lebih dulu, dari penonton terbanyak ke tersedikit, lalu sisanya menurut abjad; selama jendela terbuka, statusnya diperiksa ulang setiap menit. Hanya di tab kampanye terbuka: di tab mendatang dan kedaluwarsa, jendela tetap seperti yang digambar Kick, tanpa tanda dan tanpa kueri.",
				scriptInfoAuthor: "Penulis:", scriptInfoLanguages: "Bahasa:", scriptInfoGitHub: "GitHub:",
				readingApiDrops: "Membaca perubahan drop dari API...",
				earnedUnclaimed: "didapat, belum diklaim",
				urgentUnclaimed: "belum diklaim",
				filterPending: "Masih ada sisa",
				filterSoon: "Segera tutup",
				filterUnclaimed: "Belum diklaim",
				filterQuick: "Tingkat ≤ 1 jam",
				filterBarHint: "Hanya menyaring tab «Drop Terbuka». Filter digabungkan: sebuah kartu harus lolos semuanya.",
				noResultsFiltered: "Tidak ada yang lolos filter aktif.",
				clearFilters: "Hapus filter",
				negativeKeywordHint: "ketik -kata untuk mengecualikan",
				sortLabel: "Urutan:",
				sortUrgent: "Yang tutup dulu",
				sortCheapest: "Yang termurah dulu",
				sortCheapestHint: "Mengurutkan berdasarkan yang paling sedikit dibutuhkan untuk mendapat sesuatu. ⏱ pada kartu adalah hitungan lain: biaya untuk mengambil semuanya.",
				noInventoryData: "Tanpa inventaris: tidak diketahui apa yang kamu punya atau berapa lama menonton.",
				noApiData: "API kampanye tidak menjawab: kampanye mendatang, yang ditutup, dan waktu tiap hadiah tidak ada.",
				dailyStreakReminder: "Hadiah harian: {done} dari {total} menit ditonton. Jangan sampai runtutanmu hilang hari ini.",
				streakLabel: "Runtutan",
				streakResetsIn: "diatur ulang dalam {t}",
				streakSafe: "aman hari ini",
				streakAtRisk: "berisiko hari ini",
				streakRead: "Klik untuk membaca runtutanmu: membuka lalu menutup peti Kick, yang membawanya",
				streakRecharges: "Isi ulang runtutan: {n}. Jika runtutanmu putus, Kick memungkinkanmu memakainya untuk memulihkannya seketika dan melanjutkan dari titik terakhir",
				streakSilence: "Bisukan peringatan. Pengukurnya tetap ada sampai runtutanmu selamat, dan akan berbunyi lagi besok jika belum selesai",
				urgentClosesIn: "berakhir dalam",
				urgentNeed: "kurang",
				urgentNoTime: "waktu tidak cukup",
				claimedInventoryTitle: "Diklaim",
				shareCopy: "Salin untuk dibagikan",
				collapsePanel: "Sembunyikan panel",
				expandPanel: "Tampilkan panel",
				dailyRewardTitle: "Hadiah harian",
				dailyRewardAuto: "Diklaim otomatis begitu waktunya habis",
				dailyRewardClaim: "Klaim",
				shareCopied: "Disalin"



			},
			// Los veintiuno de abajo entraron el 2026-12-14. Los botones de Kick que cita
			// scriptInfoDescriptionText salen literales del HTML de Kick en cada idioma, no
			// traducidos aqui: el lector los busca en su pantalla. El tailandes separa las
			// frases con \n, que es lo que _splitSentences cuenta como fin de frase.
			da: {

				addKeyword: "Tilføj nøgleord",
				deleteKeywordTooltip: "Klik for at slette nøgleordet",
				deleteKeywordQuestion: "Vil du slette nøgleordet \"{kw}\"?",
				editKeywords: "Redigér nøgleord",
				resetKeywords: "Gendan standard",
				confirmReset: "Vil du gendanne standardnøgleordene?",
				keywordsRestored: "Nøgleordene er gendannet. Genindlæser...",
				keywordsModified: "Nøgleordene er blevet ændret, dette er de nuværende: ",
				reloading: "Genindlæser...",
				currentKeywords: "Nuværende nøgleord (klik på et for at slette det):",
				noResults: "Der blev ikke fundet nogen kampagner, der passer til dine nøgleord.",
				dropsActive: "Åbne drops",
				dropsExpired: "Lukkede drops",
				dropsUpcoming: "Kommende drops",
				editPrompt: "Nøgleord adskilt med komma:",
				searching: "Søger",
				reload: "Genindlæs drops",
				resetAlerts: "Nulstil notifikationer",
				confirmResetAlerts: "Vil du nulstille notifikationerne? Alle kampagner, der passer til dine nøgleord, vises igen som nye (🔔).",
				hideExpired: "Skjul lukkede/fuldførte fra lageret, automatisk hentning af drops",
				changes_detected: "Ændringer fundet",
				viewed: "Vis",
				markAllAsViewed: "Markér alle som set",
				noNotifications: "Ingen notifikationer",
				accept: "OK",
				cancel: "Annuller",
				yes: "Ja",
				no: "Nej",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Information om scriptet",
				scriptInfoName: "Navn:",
				scriptInfoVersion: "Version:",
				scriptInfoDescription: "Beskrivelse:",
				scriptInfoDescriptionText: "Fremhæver de drop-kampagner, der matcher dine nøgleord, direkte på siden: grønt på fanen med kampagner, blåt på fanen med kommende og rødt på fanen med lukkede. Panelet viser dem delt op i åbne, kommende og lukkede – alle tre på én gang, fordi det læser dem fra API'et: hver af Kicks faner viser kun sin egen liste, så hvis man kun læste det, der står foran en, ville man aldrig se dem samlet – med datovinduet, det nøgleord, der fandt kampagnen, og hver belønning med de timer, den kræver. Et nøgleord matcher hvor som helst i teksten, så »rage« finder en kampagne, der hedder »averageaden $5 Bonus«; etiketten på kortet siger, hvilket nøgleord det var, så ingen kampagne dukker op, uden at det fremgår hvorfor. De belønninger, du allerede har, får et ✓ og streges over én for én, og et badge, der ikke mangler noget, vises uden sin tid. Det, du allerede har optjent, men ikke hentet, står for sig selv med 🎁 og uden at blive nedtonet, fordi det kun mangler et klik, og advarslen om lukning tæller det også med. Det, der snart lukker, kommer først: når en belønning, du endnu ikke har, udløber om mindre end 72 h, viser dens kort, hvor lang tid der er tilbage, og hvor meget du mangler at se – rødt under 24 h – eller at tiden ikke rækker, og det samme ⏳ lander på kampagnens kort på siden. De kommende viser også deres belønninger og det, hvert trin koster, men aldrig en frist: før en kampagne åbner, haster intet, og en nedtælling dagen før skaber kun uro. Og en lukket kampagne, som du allerede har hentet helt, vises ikke, fordi Kick flytter den over til de hentede: panelet viser ikke rækker, som siden ikke har. Nøgleordene kan redigeres: klik på et for at slette det, brug + for at tilføje, redigér dem samlet, eller gendan standardnøgleordene. Et nøgleord, der begynder med »-«, udelukker: »-console« holder kampagnen ude, selv om et andet nøgleord havde fundet den, og tager fremhævningen, kortet og notifikationen med sig. Og fire visningsfiltre skærer listen over åbne ned uden at røre ved andet (det, du stadig mangler, det, der snart lukker, det, du har optjent, men ikke hentet, og det, der kan fås på en time eller mindre): de kombineres, så et kort skal opfylde dem alle; de huskes, og fanen viser, hvor mange kort der vises ud af hvor mange der er. Listen over åbne sorteres efter det, der lukker først, eller efter det, der kræver mindst tid – du vælger selv. Og hver åben kampagne viser på sit eget kort på siden den tid, du mangler for at tage alt det, der er tilbage – dens dyreste belønning, fordi seertiden tælles per kampagne – så omkostningen kan ses, mens du scroller. De åbne og de kommende kampagner kan kopieres som tekst med 🔗: titel, datoer og belønninger, med linket til den fane, hvor de hører hjemme – åbne eller kommende – fordi en kampagne på Kick ikke har sin egen adresse. Hvis dine data om hentet og set ikke når frem – uden dem ved man ikke, hvad du har, eller hvor langt du er nået – siger panelet det i stedet for at tie med slukkede markeringer. Og det samme, hvis kampagne-API'et ikke svarer efter flere forsøg: uden det mangler de kommende, de lukkede og det, hver belønning kræver. Hvor Kick viser en statuslinje, kan du holde musen over den for at se præcis, hvor meget seertid du mangler, og et klik åbner dropdetaljerne. Fanen med hentede får sit eget gitter, som også viser, hvor længe siden det er, at du fik hver ting, og det erstatter Kicks liste, så det samme ikke vises to gange. Afkrydsningsfeltet skjuler det fuldførte og slår automatisk hentning til, både af færdige drops og af den daglige belønningskiste, som Kick giver for at se streams (og som ikke er et drop): kisten åbnes kun, når belønningen er tilgængelig, den genkendes uden at afhænge af sproget, og den tjekkes altid efter dropsene, aldrig midt i dem. Og der hentes også på fanen med lukkede: det, der udløber med kampagnen, er fremskridtet, ikke det, du allerede har optjent, så en belønning, du låste op før lukningen, hentes stadig derfra. Medmindre kampagnen kræver, at du forbinder spillets konto, og den ikke er forbundet: Kick lader knappen være aktiv og giver først en fejl, når man trykker på den, så dér trykker scriptet ikke, og belønningen forbliver synlig, indtil du forbinder kontoen. Og det fuldførte, som feltet skjuler, omfatter også den belønning, du allerede har hentet, og som Kick lader stå på siden som en nøgen flise: det, der afgør, at den er hentet, er dine data om hentet, ikke sidens udseende. Og kisten vises desuden som endnu en flise i samme gitter med Kicks statuslinje: de seerminutter, den mangler – musen over den viser dem, og et klik åbner kistens vindue uden at hente noget – at den hentes af sig selv, når den når til ende, og – så snart den kan hentes – en knap, der henter den og lader Kicks resultat stå åbent. Og kun dagens: når dagens tidsvindue er lukket, forsvinder flisen, indtil den nye udfordring kommer. Og hvis Kick har en eventkiste ud over den daglige – som den til Halloween – vises den som endnu en flise med sit navn, sine minutter og sin egen animerede kiste, som kommer fra Kick og ikke fra scriptet, så en ny dukker op af sig selv; den automatiske hentning tager alle dem, der er klar, den ene efter den anden i samme åbning af kisten, og de tæller ikke med i stimen. Og når feltet er markeret, bliver det, en sæsonkiste giver, desuden markeret som set under Belønninger, som om du havde været inde på den fane, så Kick ikke længere pakker det ud for dig der. Og Kicks ugentlige kiste – 600 minutter i løbet af ugen, fra mandag til mandag – får det samme: sin flise, sin automatiske hentning og sin stribe, og den tæller heller ikke med i stimen. På fanen 🔔 får hver af dem desuden en stribe under måleren for stimen, kun til information: hvor meget du har set, hvor meget du mangler, og hvornår den nulstilles. Et klik på en kistes flise eller stribe åbner Kicks vindue med netop den kiste forrest: den daglige på den daglige og eventkisten på sin egen. Kampagner, der har ændret sig siden sidst, markeres med 🔔 – i panelet og på selve kortet – sammen med en tæller over ventende og en 👁️-knap, der markerer dem som set og fører dig til fanen med kampagner. Og et klik på et kort i panelet fører dig til kampagnen på siden – til den fane, hvor den hører hjemme, hvis det ikke er den, du har foran dig – og ved ankomsten vender panelet tilbage til kortet og fremhæver det i et par sekunder i sektionens farve, så du ikke mister det af syne. Og den daglige stime er ikke længere bare endnu en række: panelet tegner kistens måler – dage i træk, sete minutter, hvornår den nulstilles, og om den er i sikkerhed – som ikke kan lukkes, før du har reddet stimen; 👁️ slår kun bippet og tælleren fra, den lyder én gang om dagen og per tidsvindue, og når feltet er markeret, bliver panelet på den fane, indtil stimen er i sikkerhed. Og når stimen først er læst, åbner et klik på måleren kistens vindue, ligesom dens flise: den åbner kun og henter aldrig. Og ved siden af dagene står Kicks blå lyn med de genopladninger, du har tilbage: Kick lader dig bruge dem til straks at få en tabt stime tilbage, og scriptet bruger aldrig nogen. Og på fanen med kampagner på computeren rykker de knapper, som Kick sætter øverst på hvert kort – Deltag, Forbind – ned ved siden af »Flere detaljer«, sådan som Kick allerede placerer dem på mobilen. Og kanalerne og kategorien i vinduet »Flere detaljer« og alle »Deltag«-knapperne åbnes i en ny fane, så kampagnelisten bliver, hvor du forlod den. I samme vindue får hver deltagende kanal en markering af, om den er live – grøn med antal seere, grå, hvis den ikke streamer kampagnens spil, et spørgsmålstegn, hvis det ikke kunne afgøres – og listen sorterer sig selv: først dem, der streamer, fra flest til færrest seere, og derefter resten i alfabetisk rækkefølge; den tjekkes igen hvert minut, så længe vinduet er åbent. Kun på fanen med åbne kampagner: på kommende og lukkede forbliver vinduet, som Kick tegner det, uden markeringer og uden opslag.",
				scriptInfoAuthor: "Forfatter:",
				scriptInfoLanguages: "Sprog:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privatliv:",
				scriptInfoPrivacyText: "Dine nøgleord og indstillinger gemmes kun i din browser. Forespørgsler om drops og lager går udelukkende til Kicks API (web.kick.com, kick.com) og genbruger din egen session; tokenet holdes i hukommelsen og gemmes aldrig på disken. Der er ingen tredjeparter involveret, og intet sendes til scriptets forfatter.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} seere",
				liveTipOffline: "Streamer ikke denne kampagnes spil",
				liveTipUnknown: "Kunne ikke afgøre, om kanalen er live",
				liveTipChecking: "Tjekker, om kanalen er live…",

				readingApiDrops: "Læser ændringer i drops fra API'et...",
				earnedUnclaimed: "optjent, ikke hentet",
				urgentUnclaimed: "ikke hentet",
				filterPending: "Noget mangler",
				filterSoon: "Lukker snart",
				filterUnclaimed: "Ikke hentet",
				filterQuick: "Trin ≤ 1 h",
				filterBarHint: "Filtrerer kun fanen med åbne drops. Filtrene kombineres: et kort skal opfylde dem alle.",
				noResultsFiltered: "Intet passer til de aktive filtre.",
				clearFilters: "Fjern filtre",
				negativeKeywordHint: "skriv -ord for at udelukke",
				sortLabel: "Sortering:",
				sortUrgent: "Det, der lukker først",
				sortCheapest: "Det billigste",
				sortCheapestHint: "Sorterer efter det, der kræver mindst for at få noget. Kortets ⏱ er en anden beregning: hvad det koster at få det hele med.",
				remainingToFinish: "det, du mangler for at få det hele med herfra",
				noInventoryData: "Intet lager: det vides ikke, hvad du har hentet, eller hvor meget du har set.",
				noApiData: "Kampagne-API'et svarede ikke: de kommende, de lukkede og det, hver belønning kræver, mangler.",
				dailyStreakReminder: "Daglig belønning: du har set {done} af {total} min. Mist ikke dagens stime.",
				streakLabel: "Stime",
				streakResetsIn: "nulstilles om {t}",
				streakSafe: "i sikkerhed i dag",
				streakAtRisk: "i fare i dag",
				streakRead: "Klik for at læse din stime: det åbner og lukker Kicks kiste, for det er den, der leverer den",
				streakRecharges: "Genopladninger af stimen: {n}. Hvis du mister stimen, lader Kick dig bruge dem til at få den tilbage med det samme og fortsætte, hvor du slap",
				streakSilence: "Sluk advarslen. Måleren bliver, indtil du redder stimen, og advarslen lyder igen i morgen, hvis den stadig ikke er klaret",
				urgentClosesIn: "lukker om",
				urgentNeed: "du mangler",
				urgentMinimum: "som minimum",
				urgentNoTime: "ikke tid nok",
				claimedInventoryTitle: "Hentet",
				shareCopy: "Kopiér for at dele",
				collapsePanel: "Skjul panelet",
				expandPanel: "Vis panelet",
				dailyRewardTitle: "Daglig belønning",
				dailyRewardAuto: "Hentes automatisk, når tiden er gået",
				dailyRewardClaim: "Hent",
				shareCopied: "Kopieret",







				timeRemaining: "Resterende tid",
				progress: "Fremskridt",
				rewards: "Belønninger",
				minutesShort: "min",
				dropDetails: "Dropdetaljer"
			},
			no: {

				addKeyword: "Legg til nøkkelord",
				deleteKeywordTooltip: "Klikk for å slette nøkkelordet",
				deleteKeywordQuestion: "Vil du slette nøkkelordet \"{kw}\"?",
				editKeywords: "Rediger nøkkelord",
				resetKeywords: "Gjenopprett standard",
				confirmReset: "Vil du gjenopprette standardnøkkelordene?",
				keywordsRestored: "Nøkkelordene er gjenopprettet. Laster inn på nytt...",
				keywordsModified: "Nøkkelordene er endret, dette er de gjeldende: ",
				reloading: "Laster inn på nytt...",
				currentKeywords: "Gjeldende nøkkelord (klikk på ett for å slette det):",
				noResults: "Fant ingen kampanjer som passer med nøkkelordene dine.",
				dropsActive: "Åpne drops",
				dropsExpired: "Stengte drops",
				dropsUpcoming: "Kommende drops",
				editPrompt: "Nøkkelord atskilt med komma:",
				searching: "Søker",
				reload: "Last inn drops på nytt",
				resetAlerts: "Tilbakestill varsler",
				confirmResetAlerts: "Vil du tilbakestille varslene? Alle kampanjer som passer med nøkkelordene dine, vises som nye igjen (🔔).",
				hideExpired: "Skjul stengte/fullførte i innholdslisten, automatisk mottak av drops",
				changes_detected: "Endringer oppdaget",
				viewed: "Vis",
				markAllAsViewed: "Merk alle som sett",
				noNotifications: "Ingen varsler",
				accept: "OK",
				cancel: "Avbryt",
				yes: "Ja",
				no: "Nei",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informasjon om skriptet",
				scriptInfoName: "Navn:",
				scriptInfoVersion: "Versjon:",
				scriptInfoDescription: "Beskrivelse:",
				scriptInfoDescriptionText: "Fremhever drop-kampanjene som passer med nøkkelordene dine, direkte på siden: grønt på kampanjefanen, blått på fanen med kommende og rødt på fanen med stengte. Panelet lister dem delt inn i åpne, kommende og stengte – alle tre samtidig, fordi det leser dem fra API-et: hver av Kicks faner viser bare sin egen liste, så leste man bare det som ligger foran en, ville man aldri se dem sammen – med datovinduet, nøkkelordet som fant kampanjen, og hver belønning med timene den krever. Et nøkkelord treffer hvor som helst i teksten, så «rage» finner en kampanje som heter «averageaden $5 Bonus»; etiketten på kortet sier hvilket nøkkelord det var, så ingen kampanje dukker opp uten at det går fram hvorfor. Belønninger du allerede har, får ✓ og strykes over én etter én, og et merke som ikke har noe igjen, vises uten tiden sin. Det du allerede har tjent opp, men ikke mottatt, står for seg selv, med 🎁 og uten å bli dempet, fordi det bare mangler et klikk, og advarselen om stenging teller det også med. Det som snart stenger, kommer først: når en belønning du ennå ikke har, går ut om mindre enn 72 h, viser kortet hvor lang tid som gjenstår og hvor mye du mangler å se – rødt under 24 h – eller at tiden ikke rekker, og det samme ⏳ havner på kampanjens kort på siden. De kommende viser også belønningene sine og hva hvert trinn koster, men aldri en frist: før en kampanje åpner, haster ingenting, og en nedtelling dagen før skaper bare uro. Og en stengt kampanje som du allerede har mottatt alt fra, listes ikke, fordi Kick flytter den til de mottatte: panelet viser ikke rader som siden ikke har. Nøkkelordene kan redigeres: klikk på ett for å slette det, + for å legge til, rediger dem samlet eller gjenopprett standardnøkkelordene. Et nøkkelord som begynner med «-», utelukker: «-console» holder kampanjen utenfor selv om et annet nøkkelord hadde funnet den, og tar med seg uthevingen, kortet og varselet. Og fire visningsfiltre kutter ned listen over åpne uten å røre noe annet (det du fortsatt mangler, det som stenger snart, det du har tjent opp, men ikke mottatt, og det som kan fås på én time eller mindre): de kombineres, så et kort må oppfylle dem alle; de huskes, og fanen viser hvor mange kort som vises av hvor mange som finnes. Listen over åpne sorteres etter det som stenger først eller etter det som krever minst tid – du velger selv. Og hver åpen kampanje viser på sitt eget kort på siden tiden du mangler for å ta med deg alt som er igjen – dens dyreste belønning, fordi seertiden telles per kampanje – slik at kostnaden synes mens du scroller. Åpne og kommende kampanjer kan kopieres som tekst med 🔗: tittel, datoer og belønninger, med lenke til fanen der de hører hjemme – åpne eller kommende – fordi en kampanje på Kick ikke har sin egen adresse. Hvis dataene dine om mottatt og sett ikke kommer frem – uten dem vet man ikke hva du har eller hvor langt du har kommet – sier panelet fra i stedet for å tie med slukkede markeringer. Og det samme hvis kampanje-API-et ikke svarer etter flere forsøk: uten det mangler de kommende, de stengte og hva hver belønning krever. Der Kick tegner en fremdriftslinje, viser musepekeren nøyaktig hvor mye seertid du mangler, og et klikk åpner dropdetaljene. Fanen med mottatte får sitt eget rutenett som også viser hvor lenge siden det er at du fikk hver ting, og det erstatter Kicks liste så det samme ikke vises to ganger. Ruten skjuler det fullførte og slår på automatisk mottak, både av ferdige drops og av den daglige belønningskisten Kick gir for å se på strømmer (og som ikke er en drop): kisten åpnes bare når belønningen er tilgjengelig, den gjenkjennes uten å avhenge av språket, og den sjekkes alltid etter dropsene, aldri midt i dem. Og mottaket skjer også på fanen med stengte: det som utløper med kampanjen, er fremdriften, ikke det du allerede har tjent opp, så en belønning du låste opp før stengingen, mottas fortsatt derfra. Med mindre kampanjen krever at du kobler til spillkontoen, og den ikke er koblet til: Kick lar knappen være aktiv og gir først en feil når man trykker på den, så der trykker skriptet ikke, og belønningen blir stående synlig til du kobler til kontoen. Og det fullførte som ruten skjuler, omfatter også belønningen du allerede har mottatt, som Kick lar stå igjen på siden som en naken flis: det som avgjør at den er mottatt, er dataene dine om mottatt, ikke hvordan siden ser ut. Og kisten vises i tillegg som én flis til i det samme rutenettet, med Kicks fremdriftslinje: seerminuttene den mangler – musepekeren over den viser dem, og et klikk åpner kistens vindu uten å motta noe – at den mottas av seg selv når den når slutten, og – så snart den kan mottas – en knapp som mottar den og lar Kicks resultat stå åpent. Og bare dagens: når dagens tidsvindu er stengt, forsvinner flisen til den nye utfordringen kommer. Og hvis Kick har en eventkiste i tillegg til den daglige – som den for Halloween – vises den som én flis til med navnet sitt, minuttene sine og sin egen animerte kiste, som kommer fra Kick og ikke fra skriptet, så en ny dukker opp av seg selv; det automatiske mottaket tar alle som er klare, den ene etter den andre i samme åpning av kisten, og disse teller ikke med i rekken. Og med ruten avkrysset blir det en sesongkiste gir, i tillegg merket som sett under Belønninger, som om du hadde gått inn på den fanen, så Kick ikke lenger pakker det ut for deg der. Og Kicks ukentlige kiste – 600 minutter i løpet av uken, fra mandag til mandag – får det samme: flisen sin, sitt automatiske mottak og stripen sin, og heller ikke den teller med i rekken. I 🔔-fanen får hver av dem i tillegg en stripe under måleren for rekken, bare til informasjon: hvor mye du har sett, hvor mye du mangler og når den nullstilles. Et klikk på flisen eller stripen til en kiste åpner Kicks vindu med akkurat den kisten foran: den daglige på den daglige og eventkisten på sin egen. Kampanjer som har endret seg siden sist, merkes med 🔔 – i panelet og på selve kortet – sammen med en teller for ventende og en 👁️-knapp som merker dem som sett og tar deg til kampanjefanen. Og et klikk på et kort i panelet tar deg til kampanjen på siden – til fanen der den hører hjemme, hvis det ikke er den du har foran deg – og ved ankomst går panelet tilbake til kortet og uthever det noen sekunder med fargen til seksjonen, så du ikke mister det av syne. Og den daglige rekken er ikke lenger bare én rad til: panelet tegner kistens måler – dager på rad, minutter sett, når den nullstilles og om den er trygg – som ikke kan lukkes før du har reddet rekken; 👁️ demper bare pipet og telleren, den lyder én gang per dag og per tidsvindu, og med ruten avkrysset blir panelet stående på den fanen til rekken er trygg. Og når rekken først er lest, åpner et klikk på måleren kistens vindu, akkurat som flisen: den bare åpner og mottar aldri. Og ved siden av dagene står Kicks blå lyn med oppladingene du har igjen: Kick lar deg bruke dem til å få tilbake en tapt rekke med en gang, og skriptet bruker aldri noen. Og på kampanjefanen på datamaskin flyttes knappene Kick setter øverst på hvert kort – Delta, Koble til – ned ved siden av «Mer info», slik Kick allerede plasserer dem på mobil. Og kanalene og kategorien i vinduet «Mer info», og alle «Delta»-knappene, åpnes i en ny fane, så kampanjelisten blir der du forlot den. I det samme vinduet får hver deltagende kanal en markering av om den er live – grønn med antall seere, grå hvis den ikke strømmer kampanjens spill, et spørsmålstegn hvis det ikke lot seg avgjøre – og listen sorterer seg selv: først de som strømmer, fra flest til færrest seere, og deretter resten i alfabetisk rekkefølge; den sjekkes på nytt hvert minutt mens vinduet er åpent. Bare på fanen med åpne kampanjer: på kommende og stengte forblir vinduet slik Kick tegner det, uten markeringer og uten oppslag.",
				scriptInfoAuthor: "Forfatter:",
				scriptInfoLanguages: "Språk:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Personvern:",
				scriptInfoPrivacyText: "Nøkkelordene og innstillingene dine lagres bare i nettleseren din. Forespørsler om drops og innholdsliste går utelukkende til Kicks API (web.kick.com, kick.com) og gjenbruker din egen økt; tokenet holdes i minnet og lagres aldri på disk. Ingen tredjeparter er involvert, og ingenting sendes til skriptets forfatter.",
				liveBadgeOffline: "Frakoblet",
				liveTipLive: "Live · {n} seere",
				liveTipOffline: "Strømmer ikke spillet i denne kampanjen",
				liveTipUnknown: "Kunne ikke finne ut om kanalen er live",
				liveTipChecking: "Sjekker om kanalen er live…",

				readingApiDrops: "Leser endringer i drops fra API-et...",
				earnedUnclaimed: "opptjent, ikke mottatt",
				urgentUnclaimed: "ikke mottatt",
				filterPending: "Noe gjenstår",
				filterSoon: "Stenger snart",
				filterUnclaimed: "Ikke mottatt",
				filterQuick: "Trinn ≤ 1 h",
				filterBarHint: "Filtrerer bare fanen med åpne drops. Filtrene kombineres: et kort må oppfylle dem alle.",
				noResultsFiltered: "Ingenting passer med de aktive filtrene.",
				clearFilters: "Fjern filtre",
				negativeKeywordHint: "skriv -ord for å utelukke",
				sortLabel: "Sortering:",
				sortUrgent: "Det som stenger først",
				sortCheapest: "Det billigste",
				sortCheapestHint: "Sorterer etter det som krever minst for å få noe. Kortets ⏱ er en annen utregning: hva det koster å få med seg alt.",
				remainingToFinish: "det du mangler for å få med deg alt herfra",
				noInventoryData: "Ingen innholdsliste: det er ukjent hva du har mottatt og hvor mye du har sett.",
				noApiData: "Kampanje-API-et svarte ikke: de kommende, de stengte og hva hver belønning krever, mangler.",
				dailyStreakReminder: "Daglig belønning: du har sett {done} av {total} min. Ikke mist dagens rekke.",
				streakLabel: "Rekke",
				streakResetsIn: "nullstilles om {t}",
				streakSafe: "trygg i dag",
				streakAtRisk: "i fare i dag",
				streakRead: "Klikk for å lese rekken din: det åpner og lukker Kicks kiste, for det er den som har den",
				streakRecharges: "Oppladinger av rekken: {n}. Mister du rekken, lar Kick deg bruke dem til å få den tilbake med en gang og fortsette der du slapp",
				streakSilence: "Demp varselet. Måleren blir stående til du redder rekken, og varselet lyder igjen i morgen hvis den fortsatt ikke er gjort",
				urgentClosesIn: "stenger om",
				urgentNeed: "du mangler",
				urgentMinimum: "som minimum",
				urgentNoTime: "ikke nok tid",
				claimedInventoryTitle: "Mottatt",
				shareCopy: "Kopier for å dele",
				collapsePanel: "Skjul panelet",
				expandPanel: "Vis panelet",
				dailyRewardTitle: "Daglig belønning",
				dailyRewardAuto: "Mottas automatisk når tiden er ute",
				dailyRewardClaim: "Motta",
				shareCopied: "Kopiert",







				timeRemaining: "Gjenstående tid",
				progress: "Fremdrift",
				rewards: "Belønninger",
				minutesShort: "min",
				dropDetails: "Dropdetaljer"
			},
			sv: {

				addKeyword: "Lägg till nyckelord",
				deleteKeywordTooltip: "Klicka för att ta bort nyckelordet",
				deleteKeywordQuestion: "Vill du ta bort nyckelordet \"{kw}\"?",
				editKeywords: "Redigera nyckelord",
				resetKeywords: "Återställ standard",
				confirmReset: "Vill du återställa standardnyckelorden?",
				keywordsRestored: "Nyckelorden har återställts. Laddar om...",
				keywordsModified: "Nyckelorden har ändrats, det här är de nuvarande: ",
				reloading: "Laddar om...",
				currentKeywords: "Nuvarande nyckelord (klicka på ett för att ta bort det):",
				noResults: "Inga kampanjer som matchar dina nyckelord hittades.",
				dropsActive: "Öppna drops",
				dropsExpired: "Stängda drops",
				dropsUpcoming: "Kommande drops",
				editPrompt: "Nyckelord åtskilda med kommatecken:",
				searching: "Söker",
				reload: "Ladda om drops",
				resetAlerts: "Återställ aviseringar",
				confirmResetAlerts: "Vill du återställa aviseringarna? Alla kampanjer som matchar dina nyckelord visas som nya igen (🔔).",
				hideExpired: "Dölj stängda/slutförda i lagret, automatisk hämtning av drops",
				changes_detected: "Ändringar upptäckta",
				viewed: "Visa",
				markAllAsViewed: "Markera alla som sedda",
				noNotifications: "Inga aviseringar",
				accept: "OK",
				cancel: "Avbryt",
				yes: "Ja",
				no: "Nej",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Information om skriptet",
				scriptInfoName: "Namn:",
				scriptInfoVersion: "Version:",
				scriptInfoDescription: "Beskrivning:",
				scriptInfoDescriptionText: "Markerar de drop-kampanjer som matchar dina nyckelord direkt på sidan: grönt på fliken med kampanjer, blått på fliken med kommande och rött på fliken med stängda. Panelen listar dem uppdelade i öppna, kommande och stängda – alla tre samtidigt, eftersom den läser dem från API:et: varje flik på Kick visar bara sin egen lista, så om man bara läste det som finns framför en skulle man aldrig se dem tillsammans – med datumintervallet, nyckelordet som hittade kampanjen och varje belöning med de timmar den kräver. Ett nyckelord matchar var som helst i texten, så ”rage” hittar en kampanj som heter ”averageaden $5 Bonus”; etiketten på kortet säger vilket nyckelord det var, så att ingen kampanj dyker upp utan att det framgår varför. Belöningar som du redan har får ✓ och stryks över en och en, och ett märke som inte har något kvar visas utan sin tid. Det du redan har tjänat in men inte hämtat står för sig, med 🎁 och utan att tonas ned, eftersom det bara saknas ett klick, och stängningsvarningen räknar också med det. Det som snart stänger kommer först: när en belöning som du ännu inte har går ut om mindre än 72 h visar dess kort hur lång tid som återstår och hur mycket du har kvar att titta – rött under 24 h – eller att tiden inte räcker, och samma ⏳ hamnar på kampanjens kort på sidan. De kommande visar också sina belöningar och vad varje steg kostar, men aldrig någon tidsfrist: innan en kampanj öppnar är ingenting bråttom, och en nedräkning dagen före skapar bara oro. Och en stängd kampanj som du redan har hämtat allt från listas inte, eftersom Kick flyttar den till de hämtade: panelen visar inga rader som sidan inte har. Nyckelorden går att redigera: klicka på ett för att ta bort det, + för att lägga till, redigera alla på en gång eller återställ standardnyckelorden. Ett nyckelord som börjar med ”-” utesluter: ”-console” håller kampanjen utanför även om ett annat nyckelord hade hittat den, och tar med sig markeringen, kortet och aviseringen. Och fyra visningsfilter kortar listan över öppna utan att röra något annat (det du fortfarande har kvar, det som stänger snart, det du har tjänat in men inte hämtat och det som går att få på en timme eller mindre): de kombineras, så ett kort måste uppfylla dem alla; de sparas och fliken visar hur många kort som syns av hur många som finns. Listan över öppna sorteras efter det som stänger först eller efter det som kräver minst tid – du väljer själv. Och varje öppen kampanj visar på sitt eget kort på sidan den tid du behöver för att ta allt som är kvar – dess dyraste belöning, eftersom tittartiden räknas per kampanj – så att kostnaden syns medan du skrollar. Öppna och kommande kampanjer kan kopieras som text med 🔗: titel, datum och belöningar, med länken till fliken där de finns – öppna eller kommande – eftersom en kampanj på Kick inte har någon egen adress. Om dina uppgifter om hämtat och sett inte kommer fram – utan dem går det inte att veta vad du har eller hur långt du har kommit – säger panelen det i stället för att tiga med släckta markeringar. Och detsamma gäller om kampanj-API:et inte svarar efter flera försök: utan det saknas de kommande, de stängda och vad varje belöning kräver. Där Kick ritar en förloppsindikator visar muspekaren exakt hur mycket tittartid du har kvar, och ett klick öppnar detaljerna för droppen. Fliken med hämtade får ett eget rutnät som också visar hur länge sedan det är du fick varje sak, och det ersätter Kicks lista så att samma sak inte visas två gånger. Kryssrutan döljer det som är slutfört och slår på automatisk hämtning, både av färdiga drops och av den dagliga belöningskistan som Kick ger för att titta på streamar (och som inte är en drop): kistan öppnas bara när belöningen är tillgänglig, den känns igen utan att bero på språket, och den kontrolleras alltid efter dropsen, aldrig mitt i dem. Och hämtningen sker även på fliken med stängda: det som tar slut med kampanjen är framstegen, inte det du redan har tjänat in, så en belöning som du låste upp före stängningen hämtas fortfarande därifrån. Utom när kampanjen kräver att du kopplar spelets konto och det inte är kopplat: Kick låter knappen vara aktiv och ger bara ett fel när man trycker på den, så där trycker skriptet inte, och belöningen ligger kvar synlig tills du kopplar kontot. Och det slutförda som kryssrutan döljer omfattar även belöningen du redan har hämtat, som Kick lämnar kvar på sidan som en kal ruta: det som avgör att den är hämtad är dina uppgifter om hämtat, inte hur sidan ser ut. Och kistan visas dessutom som ännu en ruta i samma rutnät, med Kicks förloppsindikator: tittarminuterna den har kvar – muspekaren ovanpå visar dem, och ett klick öppnar kistans fönster utan att hämta något – att den hämtas av sig själv när den når slutet, och – så fort den kan hämtas – en knapp som hämtar den och låter Kicks resultat stå öppet. Och bara dagens: när dagens tidsfönster har stängt försvinner rutan tills den nya utmaningen kommer. Och om Kick har en eventkista utöver den dagliga – som den för Halloween – visas den som ännu en ruta med sitt namn, sina minuter och sin egen animerade kista, som kommer från Kick och inte från skriptet, så att en ny dyker upp av sig själv; den automatiska hämtningen tar alla som är redo, den ena efter den andra i samma öppning av kistan, och de räknas inte till sviten. Och med kryssrutan ikryssad markeras det som en säsongskista ger dessutom som sett under Belöningar, som om du hade gått in på den fliken, så att Kick inte längre packar upp det åt dig där. Och Kicks veckokista – 600 minuter under veckan, från måndag till måndag – får samma sak: sin ruta, sin automatiska hämtning och sin remsa, och inte heller den räknas till sviten. På 🔔-fliken får var och en dessutom en remsa under svitmätaren, bara som information: hur mycket du har tittat, hur mycket du har kvar och när den nollställs. Ett klick på en kistas ruta eller remsa öppnar Kicks fönster med just den kistan framme: den dagliga på den dagliga och eventets på sin egen. Kampanjer som har ändrats sedan sist markeras med 🔔 – i panelen och på själva kortet – tillsammans med en räknare för väntande och en 👁️-knapp som markerar dem som sedda och tar dig till fliken med kampanjer. Och ett klick på ett kort i panelen tar dig till dess kampanj på sidan – till fliken där den finns, om det inte är den du har framför dig – och vid ankomsten går panelen tillbaka till kortet och markerar det några sekunder med sektionens färg, så att du inte tappar bort det. Och den dagliga sviten är inte längre bara ännu en rad: panelen ritar kistans mätare – dagar i rad, tittade minuter, när den nollställs och om den är säkrad – som inte går att stänga förrän du har räddat sviten; 👁️ tystar bara pipet och räknaren, den hörs en gång per dag och per tidsfönster, och med kryssrutan ikryssad stannar panelen på den fliken tills sviten är säkrad. Och när sviten väl är avläst öppnar ett klick på mätaren kistans fönster, precis som dess ruta: den öppnar bara och hämtar aldrig. Och bredvid dagarna finns Kicks blå blixt med de återladdningar du har kvar: Kick låter dig använda dem för att direkt få tillbaka en förlorad svit, och skriptet använder aldrig någon. Och på fliken med kampanjer på datorn flyttas knapparna som Kick lägger högst upp på varje kort – Delta, Anslut – ned bredvid ”Mer info”, så som Kick redan placerar dem i mobilen. Och kanalerna och kategorin i fönstret ”Mer info”, och alla ”Delta”-knappar, öppnas i en ny flik, så att kampanjlistan stannar där du lämnade den. I samma fönster får varje deltagande kanal en markering som visar om den är live – grön med antal tittare, grå om den inte streamar kampanjens spel, ett frågetecken om det inte gick att avgöra – och listan sorterar sig själv: först de som streamar, från flest till färst tittare, och sedan resten i bokstavsordning; den kontrolleras igen varje minut medan fönstret är öppet. Bara på fliken med öppna kampanjer: på kommande och stängda förblir fönstret som Kick ritar det, utan markeringar och utan förfrågningar.",
				scriptInfoAuthor: "Författare:",
				scriptInfoLanguages: "Språk:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Integritet:",
				scriptInfoPrivacyText: "Dina nyckelord och inställningar sparas bara i din webbläsare. Förfrågningar om drops och lager går enbart till Kicks API (web.kick.com, kick.com) och återanvänder din egen session; tokenen hålls i minnet och sparas aldrig på disk. Inga tredje parter är inblandade och inget skickas till skriptets författare.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} tittare",
				liveTipOffline: "Streamar inte den här kampanjens spel",
				liveTipUnknown: "Kunde inte avgöra om kanalen är live",
				liveTipChecking: "Kontrollerar om kanalen är live…",

				readingApiDrops: "Läser ändringar i drops från API:et...",
				earnedUnclaimed: "intjänad, inte hämtad",
				urgentUnclaimed: "ej hämtade",
				filterPending: "Något kvar",
				filterSoon: "Stänger snart",
				filterUnclaimed: "Ej hämtade",
				filterQuick: "Steg ≤ 1 h",
				filterBarHint: "Filtrerar bara fliken med öppna drops. Filtren kombineras: ett kort måste uppfylla dem alla.",
				noResultsFiltered: "Inget klarar de aktiva filtren.",
				clearFilters: "Rensa filter",
				negativeKeywordHint: "skriv -ord för att utesluta",
				sortLabel: "Sortering:",
				sortUrgent: "Det som stänger först",
				sortCheapest: "Det billigaste",
				sortCheapestHint: "Sorterar efter det som kräver minst för att få något. Kortets ⏱ är en annan uträkning: vad det kostar att få med sig allt.",
				remainingToFinish: "det du har kvar för att få med dig allt härifrån",
				noInventoryData: "Inget lager: det går inte att veta vad du har hämtat eller hur mycket du har tittat.",
				noApiData: "Kampanj-API:et svarade inte: de kommande, de stängda och vad varje belöning kräver saknas.",
				dailyStreakReminder: "Daglig belöning: du har tittat {done} av {total} min. Tappa inte dagens svit.",
				streakLabel: "Svit",
				streakResetsIn: "nollställs om {t}",
				streakSafe: "säkrad i dag",
				streakAtRisk: "i fara i dag",
				streakRead: "Klicka för att läsa av din svit: det öppnar och stänger Kicks kista, som är den som har uppgiften",
				streakRecharges: "Återladdningar av sviten: {n}. Om du tappar sviten låter Kick dig använda dem för att få tillbaka den direkt och fortsätta där du slutade",
				streakSilence: "Tysta påminnelsen. Mätaren ligger kvar tills du räddar sviten, och påminnelsen hörs igen i morgon om sviten fortfarande inte är klar",
				urgentClosesIn: "stänger om",
				urgentNeed: "du behöver",
				urgentMinimum: "som minimum",
				urgentNoTime: "tiden räcker inte",
				claimedInventoryTitle: "Hämtade",
				shareCopy: "Kopiera för att dela",
				collapsePanel: "Dölj panelen",
				expandPanel: "Visa panelen",
				dailyRewardTitle: "Daglig belöning",
				dailyRewardAuto: "Hämtas automatiskt när tiden är ute",
				dailyRewardClaim: "Hämta",
				shareCopied: "Kopierat",







				timeRemaining: "Återstående tid",
				progress: "Förlopp",
				rewards: "Belöningar",
				minutesShort: "min",
				dropDetails: "Dropdetaljer"
			},
			nl: {

				addKeyword: "Trefwoord toevoegen",
				deleteKeywordTooltip: "Klik om het trefwoord te verwijderen",
				deleteKeywordQuestion: "Trefwoord verwijderen \"{kw}\"?",
				editKeywords: "Trefwoorden bewerken",
				resetKeywords: "Standaard herstellen",
				confirmReset: "Standaardtrefwoorden herstellen?",
				keywordsRestored: "Trefwoorden hersteld. Herladen...",
				keywordsModified: "De trefwoorden zijn gewijzigd, dit zijn de huidige: ",
				reloading: "Herladen...",
				currentKeywords: "Huidige trefwoorden (klik op een trefwoord om het te verwijderen):",
				noResults: "Geen campagnes gevonden die bij je trefwoorden passen.",
				dropsActive: "Open drops",
				dropsExpired: "Gesloten drops",
				dropsUpcoming: "Komende drops",
				editPrompt: "Trefwoorden, gescheiden door komma's:",
				searching: "Zoeken",
				reload: "Drops herladen",
				resetAlerts: "Meldingen resetten",
				confirmResetAlerts: "Meldingen resetten? Alle campagnes die bij je trefwoorden passen, verschijnen weer als nieuw (🔔).",
				hideExpired: "Gesloten/voltooide drops verbergen in de inventaris, automatisch claimen",
				changes_detected: "Wijzigingen gedetecteerd",
				viewed: "Tonen",
				markAllAsViewed: "Alles als bekeken markeren",
				noNotifications: "Geen meldingen",
				accept: "Accepteren",
				cancel: "Annuleren",
				yes: "Ja",
				no: "Nee",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Scriptinformatie",
				scriptInfoName: "Naam:",
				scriptInfoVersion: "Versie:",
				scriptInfoDescription: "Beschrijving:",
				scriptInfoDescriptionText: "Markeert op de pagina zelf de dropcampagnes die bij je trefwoorden passen: groen op het tabblad met campagnes, blauw op dat met komende en rood op dat met gesloten. Het paneel toont ze gescheiden in open, komende en gesloten —alle drie tegelijk, omdat het ze uit de API leest: elk tabblad van Kick toont alleen zijn eigen lijst, dus wie alleen leest wat er voor hem staat, zou ze nooit samen zien—, met de looptijd, het trefwoord waarmee ze gevonden is en elke beloning met het aantal uren dat ze vraagt. Een trefwoord hoeft maar ergens in de tekst voor te komen, dus “rage” vindt een campagne die “averageaden $5 Bonus” heet; het label op de kaart zegt welk trefwoord het was, zodat er geen campagne verschijnt zonder dat duidelijk is waarom. Beloningen die je al hebt, krijgen een ✓ en worden doorgestreept, een voor een, en bij een badge waarvoor niets meer openstaat, verdwijnt de tijd. Wat je al verdiend hebt maar nog niet hebt opgehaald, staat apart, met 🎁 en niet gedimd, omdat er alleen nog een klik nodig is, en de sluitingswaarschuwing telt het ook mee. Wat bijna sluit, komt eerst: als de tijd voor een beloning die je nog niet hebt binnen 72 h afloopt, zegt de kaart hoeveel tijd er nog is en hoeveel je nog moet kijken —rood onder de 24 h— of dat het niet meer lukt, en dezelfde ⏳ verschijnt op de kaart van de campagne op de pagina. Komende campagnes tonen ook hun beloningen en wat elke stap kost, maar nooit een deadline: voordat een campagne opengaat, is er geen haast, en een aftelling de dag ervoor maakt alleen maar onrustig. En een gesloten campagne die je al helemaal hebt geclaimd, wordt niet getoond, omdat Kick haar naar geclaimd verplaatst: het paneel toont geen rijen die de pagina niet heeft. Trefwoorden zijn bewerkbaar: klik op een trefwoord om het te verwijderen, + om toe te voegen, bewerk ze in één keer of herstel de standaardwaarden. Een trefwoord dat met “-” begint, sluit uit: “-console” houdt de campagne buiten, ook als een ander trefwoord haar had gevonden, en neemt de markering, de kaart en de melding mee. En vier weergavefilters korten de lijst met open campagnes in zonder verder iets aan te raken —wat je nog mist, wat binnenkort sluit, wat je al verdiend maar niet opgehaald hebt, en wat je in een uur of minder binnenhaalt—: ze worden gecombineerd, zodat een kaart aan allemaal moet voldoen; ze worden onthouden, en het tabblad laat zien hoeveel kaarten zichtbaar zijn van hoeveel er zijn. De lijst met open campagnes sorteer je naar keuze op wat het eerst sluit of op wat het minst tijd vraagt. En elke open campagne toont op haar eigen kaart op de pagina de tijd die je nog nodig hebt om alles wat overblijft binnen te halen —haar duurste beloning, want de kijktijd geldt per campagne—, zodat je de kosten al scrollend ziet. Open en komende campagnes worden als tekst gekopieerd met de 🔗: titel, data en beloningen, met de link naar het tabblad waar ze staan —open of komend—, omdat een campagne op Kick geen eigen adres heeft. Als je gegevens over wat geclaimd en bekeken is niet binnenkomen —zonder die is niet te zeggen wat je hebt of hoe ver je bent—, zegt het paneel dat, in plaats van te zwijgen met de markeringen uit. En hetzelfde als de campagne-API na meerdere pogingen niet antwoordt: zonder die ontbreken de komende, de gesloten en wat elke beloning vraagt. Waar Kick een voortgangsbalk tekent, zie je met de muis erboven precies hoeveel kijktijd je nog mist, en een klik opent de details van de drop. Het tabblad met geclaimde items krijgt een eigen raster dat ook zegt hoelang geleden je elk ding hebt gekregen, en dat vervangt de lijst van Kick, zodat hetzelfde niet twee keer te zien is. Het selectievakje verbergt wat voltooid is en schakelt automatisch claimen in, zowel van afgeronde drops als van de dagelijkse beloningskist die Kick geeft voor het kijken naar streams (en die geen drop is): de kist gaat alleen open als de beloning beschikbaar is, wordt herkend zonder van de taal af te hangen en wordt altijd na de drops gecontroleerd, nooit ertussendoor. En er wordt ook geclaimd op het tabblad met gesloten campagnes: wat met de campagne afloopt, is de voortgang, niet wat je al verdiend hebt, dus een beloning die je vóór de sluiting ontgrendelde, wordt daar nog steeds opgehaald. Behalve als de campagne vraagt om het account van de game te koppelen en dat niet gekoppeld is: Kick laat de knop actief en geeft pas een fout als je erop drukt, dus daar drukt het script niet, en de beloning blijft in beeld tot je het account koppelt. En het voltooide dat het vakje verbergt, omvat ook de beloning die je al hebt geclaimd en die Kick op de pagina laat staan als een kale tegel: wat bepaalt dat ze geclaimd is, zijn je gegevens over wat geclaimd is, niet hoe de pagina eruitziet. En de kist verschijnt bovendien als nog een tegel in dat raster, met de voortgangsbalk van Kick: de kijkminuten die nog ontbreken —de muis erboven toont ze, en een klik opent het venster van de kist zonder iets te claimen—, dat hij vanzelf geclaimd wordt zodra het einde bereikt is, en —zodra hij geclaimd kan worden— een knop die hem claimt en het resultaat van Kick open laat staan. En alleen die van vandaag: zodra het tijdvenster van de dag dicht is, verdwijnt de tegel tot de nieuwe uitdaging er is. En als Kick naast de dagelijkse ook een eventkist heeft —zoals die van Halloween—, verschijnt die als nog een tegel met zijn naam, zijn minuten en zijn eigen geanimeerde kist, afkomstig van Kick en niet van het script, zodat een nieuwe vanzelf verschijnt; het automatisch claimen haalt alle kisten op die klaar zijn, de een na de ander in dezelfde opening van de kist, en die tellen niet mee voor de reeks. En met het vakje aangevinkt wordt wat een seizoenskist oplevert bovendien als gezien gemarkeerd in Beloningen, alsof je dat tabblad had geopend, zodat Kick het daar niet meer voor je uitpakt. En de weekkist van Kick —600 minuten verspreid over de week, van maandag tot maandag— krijgt hetzelfde: een eigen tegel, automatisch claimen en een eigen strook, en ook die telt niet mee voor de reeks. Op het tabblad 🔔 krijgt elk ervan bovendien een strook onder de reeksmeter, puur ter informatie: hoeveel je al gekeken hebt, hoeveel je nog mist en wanneer hij gereset wordt. Een klik op de tegel of de strook van een kist opent het venster van Kick met die kist vooraan: de dagelijkse bij de dagelijkse en die van het event bij de zijne. Het markeert met 🔔 —in het paneel en op de kaart zelf— de campagnes die sinds de vorige keer veranderd zijn, met een teller van wat nog openstaat en een 👁️-knop die ze als gezien markeert en je naar het tabblad met campagnes brengt. En een klik op een kaart in het paneel brengt je naar haar campagne op de pagina —naar het tabblad waar ze staat, als dat niet het tabblad is dat je voor je hebt—, en bij aankomst gaat het paneel terug naar die kaart en markeert die een paar seconden in de kleur van haar sectie, zodat je haar niet uit het oog verliest. En de dagelijkse reeks is niet langer zomaar een rij: het paneel tekent de meter van de kist —aaneengesloten dagen, bekeken minuten, wanneer hij reset en of hij veilig is—, die niet weg te klikken is tot je de reeks hebt gered; de 👁️ zet alleen de pieptoon en de teller uit, die klinkt één keer per dag en per tijdvenster, en met het vakje aangevinkt blijft het paneel op dat tabblad staan tot de reeks veilig is. En zodra de reeks gelezen is, opent een klik op de meter het venster van de kist, net als zijn tegel: hij opent alleen, en claimt nooit. En naast de dagen staat de blauwe bliksem van Kick met de herladingen die je nog hebt: Kick laat je ze gebruiken om een verloren reeks meteen terug te krijgen, en het script gebruikt er nooit een. En op het tabblad met campagnes, op desktop, zakken de knoppen die Kick bovenaan elke kaart zet —Meedoen, Verbinden— naar beneden naast “Meer details”, zoals Kick ze op mobiel al plaatst. En de kanalen en de categorie in het venster “Meer details”, en alle knoppen “Meedoen”, openen in een nieuw tabblad, zodat de lijst met campagnes blijft waar je hem achterliet. In datzelfde venster krijgt elk deelnemend kanaal een markering of het live is —groen met het aantal kijkers, grijs als het de game van de campagne niet streamt, een vraagteken als het niet te achterhalen was—, en de lijst sorteert zichzelf: eerst wie streamt, van meeste naar minste kijkers, daarna de rest op alfabet; zolang het venster openstaat, wordt dit elke minuut opnieuw opgevraagd. Alleen op het tabblad met open campagnes: bij komende en gesloten blijft het venster zoals Kick het tekent, zonder markeringen en zonder opvragingen.",
				scriptInfoAuthor: "Auteur:",
				scriptInfoLanguages: "Talen:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privacy:",
				scriptInfoPrivacyText: "Je trefwoorden en instellingen worden alleen in je browser opgeslagen. Verzoeken voor drops en inventaris gaan uitsluitend naar de API van Kick (web.kick.com, kick.com) en hergebruiken je eigen sessie; het token blijft in het geheugen en wordt nooit op schijf opgeslagen. Er zijn geen derden bij betrokken en er wordt niets naar de auteur van het script gestuurd.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} kijkers",
				liveTipOffline: "Streamt de game van deze campagne niet",
				liveTipUnknown: "Kon niet nagaan of het kanaal live is",
				liveTipChecking: "Controleren of het kanaal live is…",

				readingApiDrops: "Wijzigingen in drops lezen via de API...",
				earnedUnclaimed: "verdiend, nog niet geclaimd",
				urgentUnclaimed: "niet geclaimd",
				filterPending: "Nog iets te halen",
				filterSoon: "Sluit binnenkort",
				filterUnclaimed: "Niet geclaimd",
				filterQuick: "Stap ≤ 1 h",
				filterBarHint: "Filtert alleen het tabblad met open drops. De filters worden gecombineerd: een kaart moet aan allemaal voldoen.",
				noResultsFiltered: "Niets voldoet aan de actieve filters.",
				clearFilters: "Filters wissen",
				negativeKeywordHint: "typ -woord om uit te sluiten",
				sortLabel: "Sorteren:",
				sortUrgent: "Wat het eerst sluit",
				sortCheapest: "Wat het minst kost",
				sortCheapestHint: "Sorteert op wat het minst van je vraagt om iets binnen te halen. De ⏱ op de kaart is een andere som: wat het kost om alles binnen te halen.",
				remainingToFinish: "wat je nog nodig hebt om hier alles binnen te halen",
				noInventoryData: "Geen inventaris: onbekend wat je al geclaimd hebt en hoeveel je al gekeken hebt.",
				noApiData: "De campagne-API antwoordde niet: de komende, de gesloten en wat elke beloning vraagt, ontbreken.",
				dailyStreakReminder: "Dagelijkse beloning: je zit op {done} van {total} min. Verlies je reeks van vandaag niet.",
				streakLabel: "Reeks",
				streakResetsIn: "reset over {t}",
				streakSafe: "veilig vandaag",
				streakAtRisk: "in gevaar vandaag",
				streakRead: "Klik om je reeks te lezen: dit opent en sluit de kist van Kick, want die levert hem aan",
				streakRecharges: "Herladingen van je reeks: {n}. Als je je reeks verliest, laat Kick je ze gebruiken om hem meteen terug te krijgen en verder te gaan waar je gebleven was",
				streakSilence: "Melding dempen. De meter blijft staan tot je de reeks redt, en de melding klinkt morgen opnieuw als die dan nog niet gehaald is",
				urgentClosesIn: "sluit over",
				urgentNeed: "je mist nog",
				urgentMinimum: "minimaal",
				urgentNoTime: "te weinig tijd",
				claimedInventoryTitle: "Geclaimd",
				shareCopy: "Kopiëren om te delen",
				collapsePanel: "Paneel verbergen",
				expandPanel: "Paneel tonen",
				dailyRewardTitle: "Dagelijkse beloning",
				dailyRewardAuto: "Wordt automatisch geclaimd als de tijd om is",
				dailyRewardClaim: "Claimen",
				shareCopied: "Gekopieerd",







				timeRemaining: "Resterende tijd",
				progress: "Voortgang",
				rewards: "Beloningen",
				minutesShort: "min",
				dropDetails: "Dropdetails"
			},
			it: {

				addKeyword: "Aggiungi parola chiave",
				deleteKeywordTooltip: "Fai clic per eliminare la parola chiave",
				deleteKeywordQuestion: "Eliminare la parola chiave \"{kw}\"?",
				editKeywords: "Modifica parole chiave",
				resetKeywords: "Ripristina predefinite",
				confirmReset: "Ripristinare le parole chiave predefinite?",
				keywordsRestored: "Parole chiave ripristinate. Ricaricamento...",
				keywordsModified: "Le parole chiave sono state modificate, ecco quelle attuali: ",
				reloading: "Ricaricamento...",
				currentKeywords: "Parole chiave attuali (fai clic su una per eliminarla):",
				noResults: "Nessuna campagna corrisponde alle tue parole chiave.",
				dropsActive: "Drop aperti",
				dropsExpired: "Drop chiusi",
				dropsUpcoming: "Drop in arrivo",
				editPrompt: "Parole chiave separate da virgola:",
				searching: "Ricerca",
				reload: "Ricarica i drop",
				resetAlerts: "Ripristina avvisi",
				confirmResetAlerts: "Ripristinare gli avvisi? Tutte le campagne che corrispondono alle tue parole chiave torneranno a comparire come nuove (🔔).",
				hideExpired: "Nascondi chiusi/completati dall'inventario, riscatto automatico dei drop",
				changes_detected: "Modifiche rilevate",
				viewed: "Mostra",
				markAllAsViewed: "Segna tutte come viste",
				noNotifications: "Nessun avviso",
				accept: "Accetta",
				cancel: "Annulla",
				yes: "Sì",
				no: "No",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informazioni sullo script",
				scriptInfoName: "Nome:",
				scriptInfoVersion: "Versione:",
				scriptInfoDescription: "Descrizione:",
				scriptInfoDescriptionText: "Evidenzia sulla pagina stessa le campagne di drop che corrispondono alle tue parole chiave: in verde nella scheda delle campagne, in blu in quella delle campagne in arrivo e in rosso in quella delle chiuse. Il pannello le elenca separate in aperte, in arrivo e chiuse —tutte e tre insieme, perché le prende dall'API: ogni scheda di Kick mostra solo il proprio elenco, quindi leggendo solo ciò che c'è davanti non si vedrebbero mai insieme—, con l'intervallo di date, la parola chiave che l'ha trovata e ogni ricompensa con le ore che richiede. Una parola chiave corrisponde in qualsiasi punto del testo, quindi «rage» trova una campagna chiamata «averageaden $5 Bonus»; l'etichetta del riquadro dice quale è stata, così nessuna compare senza spiegare perché. Le ricompense che hai già sono segnate con ✓ e barrate, una per una, e il badge che non ha più nulla in sospeso resta senza il suo tempo. Ciò che hai già ottenuto e non hai ritirato va a parte, con 🎁 e senza attenuazione, perché gli manca solo un clic, e anche l'avviso di chiusura lo conta. Ciò che sta per chiudere va per primo: quando a una ricompensa che non hai ancora restano meno di 72 h, il suo riquadro dice quanto tempo rimane e quanto ti manca da guardare —in rosso sotto le 24 h— oppure che non c'è più tempo, e lo stesso ⏳ compare sul riquadro della campagna nella pagina. Anche le campagne in arrivo mostrano le loro ricompense e quanto costa ogni tappa, ma mai una scadenza: prima che aprano niente è urgente, e un conto alla rovescia il giorno prima serve solo ad allarmare. E una campagna chiusa che hai già riscattato per intero non viene elencata, perché Kick la sposta tra i riscattati: il pannello non mostra righe che la pagina non ha. Parole chiave modificabili: fai clic su una per eliminarla, + per aggiungerne, modificale in blocco o ripristina quelle predefinite. Una parola chiave che inizia con «-» esclude: «-console» lascia fuori la campagna anche se un'altra parola chiave l'avesse trovata, e si porta via l'evidenziazione, il riquadro e l'avviso. E quattro filtri di vista sfoltiscono l'elenco delle aperte senza toccare nient'altro —ciò che ti manca ancora, ciò che chiude a breve, ciò che hai già ottenuto e non hai ritirato, e ciò che si ottiene in un'ora o meno—: si combinano, e un riquadro deve superarli tutti; vengono ricordati, e la scheda dice quanti riquadri si vedono su quanti ce ne sono. L'elenco delle aperte si ordina per ciò che chiude prima o per ciò che ti chiede meno tempo, a tua scelta. E ogni campagna aperta mostra sul proprio riquadro nella pagina il tempo che ti manca per prendere tutto ciò che resta —la sua ricompensa più cara, perché il tempo di visione conta per campagna—, così il costo si vede scorrendo. Le campagne aperte e quelle in arrivo si copiano come testo con il 🔗: titolo, date e ricompense, con il link alla scheda in cui si trovano —aperte o in arrivo—, perché su Kick una campagna non ha un indirizzo proprio. Se i tuoi dati su ciò che hai riscattato e guardato non arrivano —senza di essi non si sa cosa hai né quanto hai già guardato—, il pannello lo dice invece di restare zitto con i segni spenti. E lo stesso se l'API delle campagne non risponde dopo vari tentativi: senza di essa mancano le campagne in arrivo, quelle chiuse e ciò che richiede ogni ricompensa. Dove Kick disegna una barra di avanzamento, passandoci sopra con il mouse vedi esattamente quanto tempo di visione ti manca, e un clic apre i dettagli del drop. Nella scheda dei riscattati compare una griglia propria che dice anche quanto tempo fa hai ottenuto ogni cosa, e sostituisce l'elenco di Kick per non mostrare due volte la stessa cosa. La casella nasconde ciò che è completato e attiva il riscatto automatico, sia dei drop terminati sia del forziere della ricompensa giornaliera che Kick dà per guardare gli stream (che non è un drop): il forziere si apre solo quando la ricompensa è disponibile, viene rilevato senza dipendere dalla lingua e viene controllato sempre dopo i drop, mai nel mezzo. E riscatta anche nella scheda delle chiuse: ciò che scade con la campagna è l'avanzamento, non ciò che hai già ottenuto, quindi una ricompensa sbloccata prima della chiusura si continua a ritirare da lì. Tranne quando la campagna chiede di collegare l'account del gioco e non è collegato: Kick lascia il pulsante attivo e dà errore solo quando lo premi, quindi lì non lo preme, e la ricompensa resta in vista finché non lo colleghi. E il completato che nasconde include la ricompensa che hai già riscattato, che Kick lascia nella pagina come una tessera spoglia: a decidere che è riscattata sono i tuoi dati su ciò che hai riscattato, non la forma della pagina. E il forziere compare anche come un'altra tessera di quella griglia, con la barra di avanzamento di Kick: i minuti di visione che gli mancano —il mouse sopra li dice, e un clic apre la finestra modale del forziere senza riscattare nulla—, che si riscatterà da solo quando arriva alla fine, e —appena si può ritirare— un pulsante che lo ritira e lascia aperto il risultato di Kick. E solo quello di oggi: chiusa la finestra del giorno, la tessera scompare finché non arriva la nuova sfida. E se Kick ha un forziere evento oltre a quello giornaliero —come quello di Halloween—, compare come un'altra tessera con il suo nome, i suoi minuti e il suo forziere animato, preso da Kick e non dallo script, così uno nuovo compare da solo; il riscatto automatico ritira tutti quelli pronti, uno dopo l'altro nella stessa apertura del forziere, e questi non contano per la serie. E con la casella spuntata, ciò che rilascia un forziere stagionale risulta anche visto in Ricompense, come se fossi entrato in quella scheda, così Kick non te lo spacchetta più lì. E il forziere settimanale di Kick —600 minuti nell'arco della settimana, da lunedì a lunedì— ha lo stesso: la sua tessera, il suo riscatto automatico e la sua fascia, e nemmeno lui conta per la serie. Nella scheda 🔔, ognuno ha inoltre una fascia sotto l'indicatore della serie, solo informativa: quanto hai già guardato, quanto ti manca e quando si azzera. Fare clic sulla tessera o sulla fascia di un forziere apre la finestra modale di Kick con quel forziere davanti: quello giornaliero sul giornaliero e quello dell'evento sul suo. Segna con 🔔 —nel pannello e sul riquadro stesso— le campagne cambiate dall'ultima volta, con un conteggio di quelle in sospeso e un pulsante 👁️ che le segna come viste e ti porta alla scheda delle campagne. E fare clic su un riquadro del pannello ti porta alla sua campagna nella pagina —alla scheda in cui si trova, se non è quella che hai davanti—, e all'arrivo il pannello torna a quel riquadro e lo evidenzia per qualche secondo con il colore della sua sezione, perché tu non lo perda di vista. E la serie giornaliera non è più una riga come le altre: il pannello disegna l'indicatore del forziere —giorni di fila, minuti guardati, quando si azzera e se è al sicuro—, che non si può chiudere finché non la salvi; il 👁️ silenzia solo il bip e il conteggio, suona una volta al giorno e per finestra, e con la casella spuntata il pannello resta fisso su quella scheda finché la serie non è al sicuro. E con la serie già letta, fare clic sull'indicatore apre la finestra modale del forziere, proprio come la sua tessera: apre soltanto, non riscatta mai. E accanto ai giorni, il fulmine blu di Kick con le ricariche che ti restano: Kick ti permette di spenderle per recuperare all'istante una serie persa, e lo script non ne spende mai nessuna. E nella scheda delle campagne, su desktop, i pulsanti che Kick mette in alto su ogni riquadro —Partecipa, Connetti— scendono accanto a «Maggiori dettagli», come Kick li dispone già sul cellulare. E i canali e la categoria della finestra «Maggiori dettagli», e tutti i «Partecipa», si aprono in una nuova scheda, così l'elenco delle campagne resta dove l'hai lasciato. In quella stessa finestra, ogni canale partecipante ha un segno che indica se è in diretta —verde con i suoi spettatori, grigio se non trasmette il gioco della campagna, un punto interrogativo se non si è potuto sapere— e l'elenco si ordina da solo: prima chi trasmette, da chi ha più spettatori a chi ne ha meno, e poi gli altri in ordine alfabetico; viene ricontrollato ogni minuto finché la finestra resta aperta. Solo nella scheda delle campagne aperte: in quelle in arrivo e chiuse la finestra resta come la disegna Kick, senza segni e senza verifiche.",
				scriptInfoAuthor: "Autore:",
				scriptInfoLanguages: "Lingue:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privacy:",
				scriptInfoPrivacyText: "Le tue parole chiave e impostazioni restano salvate solo nel tuo browser. Le richieste sui drop e sull'inventario vanno esclusivamente all'API di Kick (web.kick.com, kick.com) riutilizzando la tua sessione; il token resta in memoria e non viene mai salvato su disco. Non sono coinvolte terze parti e non viene inviato nulla all'autore dello script.",
				liveBadgeOffline: "Offline",
				liveTipLive: "In diretta · {n} spettatori",
				liveTipOffline: "Non sta trasmettendo il gioco di questa campagna",
				liveTipUnknown: "Impossibile sapere se è in diretta",
				liveTipChecking: "Verifico se è in diretta…",

				readingApiDrops: "Lettura delle modifiche ai drop dall'API...",
				earnedUnclaimed: "ottenuto, da riscattare",
				urgentUnclaimed: "da riscattare",
				filterPending: "Resta qualcosa",
				filterSoon: "Chiude a breve",
				filterUnclaimed: "Da riscattare",
				filterQuick: "Tappa ≤ 1 h",
				filterBarHint: "Filtra solo la scheda dei drop aperti. I filtri si combinano: un riquadro deve superarli tutti.",
				noResultsFiltered: "Nulla supera i filtri attivi.",
				clearFilters: "Rimuovi filtri",
				negativeKeywordHint: "scrivi -parola per escludere",
				sortLabel: "Ordina:",
				sortUrgent: "Chiude prima",
				sortCheapest: "Costa meno",
				sortCheapestHint: "Ordina per ciò che ti chiede meno per ottenere qualcosa. Il ⏱ del riquadro è un altro conto: quanto costa prendere tutto.",
				remainingToFinish: "quello che ti manca per prendere tutto da qui",
				noInventoryData: "Senza inventario: non si sa cosa hai riscattato né quanto hai già guardato.",
				noApiData: "L'API delle campagne non ha risposto: mancano quelle in arrivo, quelle chiuse e ciò che richiede ogni ricompensa.",
				dailyStreakReminder: "Ricompensa giornaliera: sei a {done} di {total} min. Non perdere la serie di oggi.",
				streakLabel: "Serie",
				streakResetsIn: "si azzera tra {t}",
				streakSafe: "al sicuro oggi",
				streakAtRisk: "a rischio oggi",
				streakRead: "Fai clic per leggere la tua serie: apre e chiude il forziere di Kick, che è quello che la porta",
				streakRecharges: "Ricariche della serie: {n}. Se perdi la serie, Kick ti permette di spenderle per recuperarla all'istante e riprendere da dove eri rimasto",
				streakSilence: "Silenzia l'avviso. L'indicatore resta finché non salvi la serie, e suonerà di nuovo domani se è ancora da fare",
				urgentClosesIn: "chiude tra",
				urgentNeed: "ti mancano",
				urgentMinimum: "come minimo",
				urgentNoTime: "non c'è tempo",
				claimedInventoryTitle: "Riscattati",
				shareCopy: "Copia per condividere",
				collapsePanel: "Nascondi il pannello",
				expandPanel: "Mostra il pannello",
				dailyRewardTitle: "Ricompensa giornaliera",
				dailyRewardAuto: "Si riscatta automaticamente allo scadere del tempo",
				dailyRewardClaim: "Riscatta",
				shareCopied: "Copiato",







				timeRemaining: "Tempo rimanente",
				progress: "Avanzamento",
				rewards: "Ricompense",
				minutesShort: "min",
				dropDetails: "Dettagli del drop"
			},
			ro: {

				addKeyword: "Adaugă cuvânt cheie",
				deleteKeywordTooltip: "Dă clic pentru a șterge cuvântul cheie",
				deleteKeywordQuestion: "Ștergi cuvântul cheie \"{kw}\"?",
				editKeywords: "Editează cuvintele cheie",
				resetKeywords: "Restabilește valorile implicite",
				confirmReset: "Restabilești cuvintele cheie implicite?",
				keywordsRestored: "Cuvinte cheie restabilite. Se reîncarcă...",
				keywordsModified: "Cuvintele cheie au fost modificate, acestea sunt cele actuale: ",
				reloading: "Se reîncarcă...",
				currentKeywords: "Cuvinte cheie actuale (dă clic pe unul ca să-l ștergi):",
				noResults: "Nu s-au găsit campanii legate de cuvintele tale cheie.",
				dropsActive: "Drop-uri deschise",
				dropsExpired: "Drop-uri închise",
				dropsUpcoming: "Drop-uri viitoare",
				editPrompt: "Cuvinte cheie separate prin virgulă:",
				searching: "Se caută",
				reload: "Reîncarcă drop-urile",
				resetAlerts: "Resetează alertele",
				confirmResetAlerts: "Resetezi alertele? Toate campaniile care se potrivesc cu cuvintele tale cheie vor apărea din nou ca noi (🔔).",
				hideExpired: "Ascunde din inventar cele închise/finalizate, solicitare automată a drop-urilor",
				changes_detected: "Modificări detectate",
				viewed: "Arată",
				markAllAsViewed: "Marchează toate ca văzute",
				noNotifications: "Nicio alertă",
				accept: "Acceptă",
				cancel: "Anulează",
				yes: "Da",
				no: "Nu",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informații despre script",
				scriptInfoName: "Nume:",
				scriptInfoVersion: "Versiune:",
				scriptInfoDescription: "Descriere:",
				scriptInfoDescriptionText: "Evidențiază chiar pe pagină campaniile de drop-uri care se potrivesc cu cuvintele tale cheie: cu verde în fila campaniilor, cu albastru în cea a campaniilor viitoare și cu roșu în cea a celor închise. Panoul le listează separat, deschise, viitoare și închise —toate trei deodată, pentru că le ia din API: fiecare filă Kick arată doar lista ei, așa că, citind doar ce e în față, nu s-ar vedea niciodată împreună—, cu intervalul de date, cuvântul cheie care a găsit-o și fiecare recompensă cu orele pe care le cere. Un cuvânt cheie se potrivește oriunde în text, așa că „rage” găsește o campanie numită „averageaden $5 Bonus”; eticheta cardului spune care a fost, ca niciuna să nu apară fără să se explice de ce. Recompensele pe care le ai deja apar cu ✓ și tăiate, una câte una, iar insigna care nu mai are nimic de câștigat rămâne fără timpul ei. Ce ai câștigat deja și n-ai ridicat încă apare separat, cu 🎁 și fără estompare, pentru că îi mai lipsește doar un clic, iar avertismentul de închidere le numără și pe acestea. Ce e pe cale să se închidă vine primul: când unei recompense pe care încă n-o ai i se termină timpul în mai puțin de 72 h, cardul ei spune cât mai rămâne și cât mai ai de urmărit —cu roșu sub 24 h— sau că nu mai e timp, iar același ⏳ apare pe cardul campaniei din pagină. Campaniile viitoare au și ele recompensele lor și cât costă fiecare treaptă, dar niciodată un termen: înainte să se deschidă nu e grabă la nimic, iar o numărătoare inversă cu o zi înainte doar alarmează. Iar o campanie închisă pe care ai solicitat-o deja în întregime nu apare în listă, pentru că Kick o mută la cele solicitate: panoul nu arată rânduri pe care pagina nu le are. Cuvinte cheie editabile: clic pe unul ca să-l ștergi, + ca să adaugi, editează-le pe toate odată sau restabilește-le pe cele implicite. Un cuvânt cheie care începe cu „-” exclude: „-console” scoate campania chiar dacă alt cuvânt cheie a găsit-o, și ia cu ea evidențierea, cardul și avertismentul. Iar patru filtre de vizualizare restrâng lista celor deschise fără să atingă nimic altceva —ce îți mai lipsește, ce se închide curând, ce ai câștigat și n-ai ridicat, și ce se obține într-o oră sau mai puțin—: se combină, așa că un card trebuie să le treacă pe toate; sunt ținute minte, iar fila arată câte carduri se văd din câte sunt. Lista celor deschise se ordonează după ce se închide primul sau după ce îți cere cel mai puțin timp, la alegere. Iar fiecare campanie deschisă poartă pe propriul card din pagină timpul care îți mai trebuie ca să iei tot ce a rămas —recompensa ei cea mai scumpă, pentru că timpul urmărit se socotește pe campanie—, așa că vezi costul pe măsură ce derulezi. Campaniile deschise și cele viitoare se copiază ca text cu 🔗: titlu, date și recompense, cu linkul către fila în care stau —deschise sau viitoare—, pentru că în Kick o campanie nu are o adresă proprie. Dacă datele tale despre ce ai solicitat și ce ai urmărit nu ajung —fără ele nu se știe ce ai și nici cât ai urmărit—, panoul spune asta în loc să tacă, cu marcajele stinse. La fel și dacă API-ul de campanii nu răspunde după mai multe încercări: fără el lipsesc cele viitoare, cele închise și ce cere fiecare recompensă. Acolo unde Kick desenează o bară de progres, ținând cursorul deasupra afli exact cât timp de vizionare îți mai lipsește, iar un clic deschide detaliile drop-ului. În fila celor solicitate apare o grilă proprie care spune în plus de cât timp ai obținut fiecare lucru și înlocuiește lista Kick, ca să nu se vadă același lucru de două ori. Căsuța ascunde ce e finalizat și activează solicitarea automată, atât a drop-urilor terminate, cât și a cufărului cu recompensa zilnică pe care Kick o dă pentru urmărirea streamurilor (care nu e un drop): cufărul se deschide doar când recompensa e disponibilă, e detectat fără să depindă de limbă și e verificat mereu după drop-uri, niciodată în timpul lor. Și solicită și în fila celor închise: ce expiră odată cu campania e progresul, nu ce ai câștigat deja, așa că o recompensă deblocată înainte de închidere se ridică în continuare de acolo. Cu excepția cazului în care campania cere să-ți asociezi contul jocului și acesta nu e asociat: Kick lasă butonul activ și dă eroare abia când îl apeși, așa că acolo nu-l apasă, iar recompensa rămâne la vedere până când îl asociezi. Iar printre cele finalizate pe care le ascunde intră și recompensa pe care ai solicitat-o deja, pe care Kick o lasă în pagină ca o dală goală: ce decide că e solicitată sunt datele tale despre ce ai solicitat, nu forma paginii. Iar cufărul apare și ca încă o dală în acea grilă, cu bara de progres de la Kick: minutele de vizionare care îi mai lipsesc —cursorul ținut deasupra le spune, iar un clic deschide fereastra modală a cufărului fără să solicite nimic—, faptul că se va solicita singur când ajunge la capăt și —de îndată ce poate fi ridicat— un buton care îl ridică și lasă deschis rezultatul de la Kick. Și doar cel de azi: odată închisă fereastra zilei, dala dispare până sosește provocarea nouă. Iar dacă Kick are un cufăr de eveniment pe lângă cel zilnic —precum cel de Halloween—, apare ca încă o dală, cu numele lui, minutele lui și propriul cufăr animat, luat de la Kick și nu din script, așa că unul nou apare singur; solicitarea automată le ridică pe toate cele gata, unul după altul, la aceeași deschidere a cufărului, iar acestea nu contează pentru serie. Iar cu căsuța bifată, ce scoate un cufăr de sezon rămâne marcat și ca văzut în Recompense, ca și cum ai fi intrat în acea filă, așa că Kick nu ți-l mai despachetează acolo. Iar cufărul săptămânal de la Kick —600 de minute de-a lungul săptămânii, de luni până luni— are același lucru: dala lui, solicitarea lui automată și banda lui, și nici el nu contează pentru serie. În fila 🔔, fiecare are în plus o bandă sub indicatorul seriei, doar informativă: cât ai urmărit, cât îți mai lipsește și când se resetează. Un clic pe dala sau pe banda unui cufăr deschide fereastra modală de la Kick cu acel cufăr în față: cel zilnic pe cel zilnic și cel de eveniment pe al lui. Marchează cu 🔔 —în panou și pe cardul propriu-zis— campaniile care s-au schimbat de la ultima ta vizită, cu un număr al celor în așteptare și un buton 👁️ care le marchează ca văzute și te duce la fila campaniilor. Iar un clic pe un card din panou te duce la campania lui din pagină —în fila în care stă, dacă nu e cea pe care o ai în față—, iar la sosire panoul revine la acel card și îl evidențiază câteva secunde cu culoarea secțiunii lui, ca să nu-l pierzi din vedere. Iar seria zilnică nu mai e doar încă un rând: panoul desenează indicatorul cufărului —zile la rând, minute urmărite, când se resetează și dacă e în siguranță—, care nu poate fi închis până nu salvezi seria; 👁️ doar oprește semnalul sonor și numărul, sună o dată pe zi și pe fereastră, iar cu căsuța bifată panoul rămâne pe acea filă până când seria e în siguranță. Iar cu seria deja citită, un clic pe indicator deschide fereastra modală a cufărului, la fel ca dala lui: doar deschide, nu solicită niciodată. Iar lângă zile, fulgerul albastru de la Kick cu reîncărcările care ți-au rămas: Kick te lasă să le folosești ca să recuperezi pe loc o serie pierdută, iar scriptul nu folosește niciodată niciuna. Iar în fila campaniilor, pe desktop, butoanele pe care Kick le pune sus pe fiecare card —Participă, Conectează-te— coboară lângă „Mai multe detalii”, cum le așază deja Kick pe mobil. Iar canalele și categoria din fereastra „Mai multe detalii”, precum și toate butoanele „Participă”, se deschid într-o filă nouă, ca lista de campanii să rămână unde ai lăsat-o. În aceeași fereastră, fiecare canal participant are un marcaj care arată dacă e live —verde cu spectatorii lui, gri dacă nu transmite jocul campaniei, un semn de întrebare dacă nu s-a putut afla— iar lista se ordonează singură: întâi cei care transmit, de la cei mai mulți la cei mai puțini spectatori, apoi ceilalți în ordine alfabetică; se verifică din nou în fiecare minut cât timp fereastra rămâne deschisă. Doar în fila campaniilor deschise: în cele viitoare și închise fereastra rămâne cum o desenează Kick, fără marcaje și fără interogări.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Limbi:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Confidențialitate:",
				scriptInfoPrivacyText: "Cuvintele tale cheie și setările se salvează doar în browserul tău. Interogările despre drop-uri și inventar merg exclusiv la API-ul Kick (web.kick.com, kick.com), refolosind propria ta sesiune; tokenul rămâne în memorie și nu se salvează niciodată pe disc. Nu sunt implicate terțe părți și nu se trimite nimic autorului scriptului.",
				liveBadgeOffline: "Offline",
				liveTipLive: "Live · {n} spectatori",
				liveTipOffline: "Nu transmite jocul acestei campanii",
				liveTipUnknown: "Nu s-a putut afla dacă e live",
				liveTipChecking: "Se verifică dacă e live…",

				readingApiDrops: "Se citesc modificările drop-urilor din API...",
				earnedUnclaimed: "câștigat, mai trebuie solicitat",
				urgentUnclaimed: "nesolicitate",
				filterPending: "Mai e ceva",
				filterSoon: "Se închide curând",
				filterUnclaimed: "Nesolicitate",
				filterQuick: "Treaptă ≤ 1 h",
				filterBarHint: "Filtrează doar fila celor deschise. Filtrele se combină: un card trebuie să le treacă pe toate.",
				noResultsFiltered: "Nimic nu trece de filtrele active.",
				clearFilters: "Șterge filtrele",
				negativeKeywordHint: "scrie -cuvânt ca să excluzi",
				sortLabel: "Ordine:",
				sortUrgent: "Ce se închide primul",
				sortCheapest: "Ce costă mai puțin",
				sortCheapestHint: "Ordonează după ce îți cere cel mai puțin ca să obții ceva. ⏱ de pe card e alt calcul: cât costă să iei tot.",
				remainingToFinish: "cât îți mai trebuie ca să iei tot de aici",
				noInventoryData: "Fără inventar: nu se știe ce ai solicitat și nici cât ai urmărit deja.",
				noApiData: "API-ul de campanii nu a răspuns: lipsesc cele viitoare, cele închise și ce cere fiecare recompensă.",
				dailyStreakReminder: "Recompensa zilnică: ai {done} din {total} min. Nu pierde seria de azi.",
				streakLabel: "Serie",
				streakResetsIn: "se resetează în {t}",
				streakSafe: "în siguranță azi",
				streakAtRisk: "în pericol azi",
				streakRead: "Dă clic ca să-ți citești seria: deschide și închide cufărul Kick, care e cel ce o aduce",
				streakRecharges: "Reîncărcări de serie: {n}. Dacă pierzi seria, Kick te lasă să le folosești ca s-o recuperezi pe loc și să continui de unde ai rămas",
				streakSilence: "Oprește avertismentul. Indicatorul rămâne până îți salvezi seria și va suna din nou mâine dacă tot nu e făcută",
				urgentClosesIn: "se închide în",
				urgentNeed: "îți mai trebuie",
				urgentMinimum: "cel puțin",
				urgentNoTime: "nu mai e timp",
				claimedInventoryTitle: "Solicitate",
				shareCopy: "Copiază pentru a distribui",
				collapsePanel: "Ascunde panoul",
				expandPanel: "Arată panoul",
				dailyRewardTitle: "Recompensă zilnică",
				dailyRewardAuto: "Se solicită automat când se termină timpul",
				dailyRewardClaim: "Solicită",
				shareCopied: "Copiat",







				timeRemaining: "Timp rămas",
				progress: "Progres",
				rewards: "Recompense",
				minutesShort: "min",
				dropDetails: "Detaliile drop-ului"
			},
			hu: {

				addKeyword: "Kulcsszó hozzáadása",
				deleteKeywordTooltip: "Kattints a kulcsszó törléséhez",
				deleteKeywordQuestion: "Törlöd ezt a kulcsszót: \"{kw}\"?",
				editKeywords: "Kulcsszavak szerkesztése",
				resetKeywords: "Alapértelmezések visszaállítása",
				confirmReset: "Visszaállítod az alapértelmezett kulcsszavakat?",
				keywordsRestored: "Kulcsszavak visszaállítva. Újratöltés...",
				keywordsModified: "A kulcsszavak megváltoztak, a jelenlegiek: ",
				reloading: "Újratöltés...",
				currentKeywords: "Jelenlegi kulcsszavak (kattints egyre a törléséhez):",
				noResults: "Nincs a kulcsszavaidhoz kapcsolódó kampány.",
				dropsActive: "Nyitott dropok",
				dropsExpired: "Lezárt dropok",
				dropsUpcoming: "Közelgő dropok",
				editPrompt: "Kulcsszavak vesszővel elválasztva:",
				searching: "Keresés",
				reload: "Dropok újratöltése",
				resetAlerts: "Értesítések visszaállítása",
				confirmResetAlerts: "Visszaállítod az értesítéseket? Minden kampány, amely illeszkedik a kulcsszavaidhoz, ismét újként jelenik meg (🔔).",
				hideExpired: "Lezárt/teljesített elemek elrejtése a raktárban, dropok automatikus megszerzése",
				changes_detected: "Változások észlelve",
				viewed: "Megjelenítés",
				markAllAsViewed: "Összes megjelölése megtekintettként",
				noNotifications: "Nincsenek értesítések",
				accept: "OK",
				cancel: "Mégse",
				yes: "Igen",
				no: "Nem",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "A szkript adatai",
				scriptInfoName: "Név:",
				scriptInfoVersion: "Verzió:",
				scriptInfoDescription: "Leírás:",
				scriptInfoDescriptionText: "Magán az oldalon kiemeli a kulcsszavaidnak megfelelő drop-kampányokat: a kampányok fülén zölddel, a közelgőkén kékkel, a lezártakén pirossal. A panel nyitottakra, közelgőkre és lezártakra bontva listázza őket – mindhármat egyszerre, mert az API-ból veszi őket: a Kick minden füle csak a saját listáját mutatja, így ha csak azt olvasná ki, ami épp előtte van, sosem látszanának együtt –, a dátumtartománnyal, a kampányt megtaláló kulcsszóval és minden jutalommal, a hozzá szükséges órákkal együtt. Egy kulcsszó a szöveg bármely részén illeszkedik, így a „rage” megtalálja az „averageaden $5 Bonus” nevű kampányt; a kártya címkéje megmondja, melyik volt az, hogy egyik se jelenjen meg magyarázat nélkül. A már meglévő jutalmak egyenként ✓ jelet kapnak és áthúzva jelennek meg, a jelvény pedig, amelynél már semmi sincs hátra, nem mutat időt. Amit már kiérdemeltél, de még nem szereztél meg, külön szerepel, 🎁 jellel és halványítás nélkül, mert csak egy kattintás hiányzik hozzá, és a zárási figyelmeztetés ezeket is beszámítja. Ami hamarosan zárul, az kerül előre: ha egy jutalomnál, amely még nincs meg, kevesebb mint 72 h van hátra, a kártyája megmutatja, mennyi idő maradt és mennyit kell még nézned – 24 h alatt pirossal –, vagy azt, hogy már nem fér bele, és ugyanez a ⏳ a kampány kártyáján is megjelenik az oldalon. A közelgő kampányoknál is ott vannak a jutalmak és az, hogy mennyibe kerül egy-egy szakasz, határidő viszont soha: amíg meg nem nyílik, semmi sem sürgős, és egy visszaszámlálás az előző napon csak riaszt. Az a lezárt kampány pedig, amelyet már teljesen megszereztél, nem kerül a listára, mert a Kick átteszi a megszerzettek közé: a panel nem mutat olyan sorokat, amelyek az oldalon nincsenek. A kulcsszavak szerkeszthetők: kattints egyre a törléséhez, + az újhoz, szerkeszd őket egyben, vagy állítsd vissza az alapértelmezetteket. A „-” jellel kezdődő kulcsszó kizár: a „-console” akkor is kiveszi a kampányt, ha egy másik kulcsszó megtalálta, és viszi vele a kiemelést, a kártyát és az értesítést is. Négy nézetszűrő pedig leszűkíti a nyitottak listáját anélkül, hogy bármi máshoz hozzányúlna (ami még hiányzik, ami hamarosan zárul, amit már kiérdemeltél, de nem szereztél meg, és ami legfeljebb egy óra alatt kiérdemelhető): együtt érvényesek, így egy kártyának mindegyiknek meg kell felelnie; megmaradnak, és a fül megmutatja, hány kártya látszik az összesből. A nyitottak listája aszerint rendezhető, mi zárul előbb, vagy mi kér a legkevesebb időt, ahogy választod. Minden nyitott kampány pedig a saját kártyáján, az oldalon mutatja, mennyi idő kell még, hogy mindent megkapj, ami hátravan – a legdrágább jutalmát, mert a nézési idő kampányonként számít –, így a költség görgetés közben is látszik. A nyitott és a közelgő kampányok szövegként másolhatók a 🔗 gombbal: cím, dátumok és jutalmak, annak a fülnek a hivatkozásával, ahol élnek – nyitottak vagy közelgők –, mert a Kicken egy kampánynak nincs saját címe. Ha nem érkeznek meg a megszerzési és nézési adataid – nélkülük nem tudni, mi van már meg, és mennyit néztél –, a panel ezt jelzi, ahelyett hogy kikapcsolt jelölésekkel hallgatna. Ugyanígy, ha a kampány-API több újrapróbálkozás után sem válaszol: nélküle hiányoznak a közelgők, a lezártak és az, hogy melyik jutalom mennyit kér. Ahol a Kick folyamatjelző sávot rajzol, az egérmutató pontosan megmondja, mennyi nézési idő hiányzik még, a kattintás pedig megnyitja a drop részleteit. A megszerzettek fülén saját rács jelenik meg, amely azt is megmondja, mennyi ideje szerezted meg az egyes dolgokat, és felváltja a Kick listáját, hogy ugyanaz ne látszódjon kétszer. A jelölőnégyzet elrejti a teljesítetteket, és bekapcsolja az automatikus megszerzést, a befejezett dropokét és a napi jutalomládáét is, amelyet a Kick streamek nézéséért ad (és ami nem drop): a ládát csak akkor nyitja meg, amikor a jutalom elérhető, nyelvtől függetlenül ismeri fel, és mindig a dropok után nézi meg, sosem közben. És a lezártak fülén is megszerzi őket: a kampánnyal a haladás jár le, nem az, amit már kiérdemeltél, így a zárás előtt feloldott jutalmat onnan is be lehet még gyűjteni. Kivéve, ha a kampány a játékfiók összekapcsolását kéri, és az nincs összekapcsolva: a Kick aktívan hagyja a gombot, és csak megnyomáskor ad hibát, ezért ott nem nyomja meg, a jutalom pedig látható marad, amíg össze nem kapcsolod. Az elrejtett teljesítettek közé tartozik a már megszerzett jutalom is, amelyet a Kick egy csupasz csempeként hagy az oldalon: azt, hogy meg van-e szerezve, a megszerzési adataid döntik el, nem az oldal formája. A láda pedig a rács egy újabb csempéjeként is megjelenik, a Kick saját folyamatjelző sávjával: a még hiányzó nézési percekkel – az egérmutató megmondja őket, egy kattintás pedig megnyitja a láda felugró ablakát anélkül, hogy bármit megszerezne –, azzal, hogy a végén magától megszerzi, és – amint begyűjthető – egy gombbal, amely begyűjti, és nyitva hagyja a Kick eredményét. És csak a mai: amikor lezárul a napi időablak, a csempe eltűnik, amíg meg nem jön az új kihívás. Ha pedig a Kicknek a napi mellett eseményládája is van – mint a halloweeni –, egy újabb csempeként jelenik meg a nevével, a perceivel és a saját animált ládájával, amelyet a Kicktől vesz, nem a szkripttől, így egy új magától megjelenik; az automatikus megszerzés az összes készet begyűjti, egymás után, a láda ugyanazon megnyitásakor, és ezek nem számítanak bele a sorozatba. Bekapcsolt jelölőnégyzettel pedig, amit egy szezonális láda ad, az a Jutalmak fülön is megtekintettként jelenik meg, mintha megnyitottad volna azt a fület, így a Kick ott már nem csomagolja ki neked. A Kick heti ládája – 600 perc a hét során, hétfőtől hétfőig – ugyanezt kapja: saját csempét, automatikus megszerzést és sávot, és ez sem számít bele a sorozatba. A 🔔 fülön mindegyik kap egy sávot is a sorozatmérő alatt, csak tájékoztató jelleggel: mennyit néztél már, mennyi van hátra, és mikor indul újra. Egy láda csempéjére vagy sávjára kattintva megnyílik a Kick felugró ablaka, és az a láda van elöl: a napinál a napi, az eseményládánál a sajátja. A legutóbbi alkalom óta megváltozott kampányokat 🔔 jellel jelöli – a panelen és magán a kártyán is –, a függőben lévők számával és egy 👁️ gombbal, amely megtekintettnek jelöli őket, és a kampányok fülére visz. Ha pedig a panel egyik kártyájára kattintasz, az oldalon a kampányához visz – arra a fülre, ahol él, ha nem az van előtted –, megérkezéskor pedig a panel visszatér arra a kártyára, és néhány másodpercig kiemeli a szakasza színével, hogy ne veszítsd szem elől. A napi sorozat pedig már nem csak egy újabb sor: a panel kirajzolja a láda mérőjét – egymás utáni napok, megnézett percek, mikor indul újra, és biztonságban van-e –, amelyet addig nem lehet elvetni, amíg meg nem mented a sorozatot; a 👁️ csak a hangjelzést és a számlálót némítja, naponta és időablakonként egyszer szól, és bekapcsolt jelölőnégyzettel a panel addig azon a fülön marad, amíg a sorozat biztonságba nem kerül. Ha pedig a sorozat már be van olvasva, a mérőre kattintva megnyílik a láda felugró ablaka, akárcsak a csempéjével: csak megnyit, sosem szerez meg semmit. A napok mellett pedig ott a Kick kék villáma a megmaradt feltöltéseiddel: a Kick engedi elhasználni őket, hogy egy elvesztett sorozatot azonnal visszaszerezz, a szkript viszont soha egyet sem használ el. A kampányok fülén pedig, asztali gépen, a gombok, amelyeket a Kick minden kártya tetejére tesz – Szállj be, Csatlakozás –, lekerülnek a „További részletek” mellé, ahogy a Kick mobilon már eleve elrendezi őket. A „További részletek” ablak csatornái és kategóriája, valamint minden „Szállj be” gomb új lapon nyílik meg, hogy a kampánylista ott maradjon, ahol hagytad. Ugyanebben az ablakban minden részt vevő csatornánál egy jelölés mutatja, hogy élőben van-e – zöld a nézőszámmal, szürke, ha nem a kampány játékát közvetíti, kérdőjel, ha nem sikerült kideríteni –, a lista pedig magától rendeződik: elöl a közvetítők, a legtöbb nézőtől a legkevesebbig, utánuk a többiek ábécérendben; amíg az ablak nyitva van, percenként újra lekérdezi őket. Csak a nyitott kampányok fülén: a közelgőknél és a lezártaknál az ablak olyan marad, ahogy a Kick megrajzolja, jelölések és lekérdezések nélkül.",
				scriptInfoAuthor: "Szerző:",
				scriptInfoLanguages: "Nyelvek:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Adatvédelem:",
				scriptInfoPrivacyText: "A kulcsszavaid és a beállításaid csak a böngésződben maradnak. A dropokra és a raktárra vonatkozó lekérdezések kizárólag a Kick saját API-jához mennek (web.kick.com, kick.com), a meglévő munkamenetedet használva; a token a memóriában marad, és sosem kerül lemezre. Harmadik fél nem vesz részt benne, és a szkript szerzőjének semmit sem küld.",
				liveBadgeOffline: "Nem közvetít",
				liveTipLive: "Élő · {n} néző",
				liveTipOffline: "Nem ennek a kampánynak a játékát közvetíti",
				liveTipUnknown: "Nem sikerült megállapítani, hogy élőben van-e",
				liveTipChecking: "Élő állapot ellenőrzése…",

				readingApiDrops: "Drop-változások beolvasása az API-ból...",
				earnedUnclaimed: "kiérdemelve, megszerzésre vár",
				urgentUnclaimed: "megszerzésre vár",
				filterPending: "Van még hátra",
				filterSoon: "Hamarosan zárul",
				filterUnclaimed: "Megszerzésre vár",
				filterQuick: "Szakasz ≤ 1 h",
				filterBarHint: "Csak a nyitottak fülét szűri. A szűrők együtt érvényesek: egy kártyának mindegyiknek meg kell felelnie.",
				noResultsFiltered: "Semmi sem felel meg az aktív szűrőknek.",
				clearFilters: "Szűrők törlése",
				negativeKeywordHint: "a kizáráshoz írd be: -szó",
				sortLabel: "Rendezés:",
				sortUrgent: "Ami előbb zárul",
				sortCheapest: "A legolcsóbb",
				sortCheapestHint: "Aszerint rendez, mi kér a legkevesebbet ahhoz, hogy hozzájuss valamihez. A kártyán lévő ⏱ más érték: mennyibe kerül mindent megkapni.",
				remainingToFinish: "ennyi hiányzik, hogy innen mindent megkapj",
				noInventoryData: "Nincsenek raktáradatok: nem tudni, mit szereztél már meg, és mennyit néztél.",
				noApiData: "A kampány-API nem válaszolt: hiányoznak a közelgők, a lezártak és az, hogy melyik jutalom mennyit kér.",
				dailyStreakReminder: "Napi jutalom: {total} percből {done} megvan. Ne veszítsd el a mai sorozatot.",
				streakLabel: "Sorozat",
				streakResetsIn: "{t} múlva újraindul",
				streakSafe: "ma biztonságban",
				streakAtRisk: "ma veszélyben",
				streakRead: "Kattints a sorozatod beolvasásához: megnyitja és bezárja a Kick ládáját, mert az hozza",
				streakRecharges: "Sorozat-feltöltések: {n}. Ha elveszíted a sorozatot, a Kick engedi elhasználni őket, hogy azonnal visszaszerezd, és ott folytasd, ahol abbahagytad",
				streakSilence: "Értesítés némítása. A mérő addig marad, amíg meg nem mented a sorozatot, és holnap újra megszólal, ha még mindig nincs meg",
				urgentClosesIn: "zárásig",
				urgentNeed: "még kell",
				urgentMinimum: "a minimum",
				urgentNoTime: "nincs rá elég idő",
				claimedInventoryTitle: "Megszerezve",
				shareCopy: "Másolás megosztáshoz",
				collapsePanel: "Panel elrejtése",
				expandPanel: "Panel megjelenítése",
				dailyRewardTitle: "Napi jutalom",
				dailyRewardAuto: "Az idő leteltével magától megszerzi",
				dailyRewardClaim: "Megszerzés",
				shareCopied: "Másolva",







				timeRemaining: "Hátralévő idő",
				progress: "Haladás",
				rewards: "Jutalmak",
				minutesShort: "perc",
				dropDetails: "Drop részletei"
			},
			cs: {

				addKeyword: "Přidat klíčové slovo",
				deleteKeywordTooltip: "Kliknutím klíčové slovo smažete",
				deleteKeywordQuestion: "Smazat klíčové slovo \"{kw}\"?",
				editKeywords: "Upravit klíčová slova",
				resetKeywords: "Obnovit výchozí",
				confirmReset: "Obnovit výchozí klíčová slova?",
				keywordsRestored: "Klíčová slova obnovena. Znovu načítám...",
				keywordsModified: "Klíčová slova byla změněna, aktuální jsou tato: ",
				reloading: "Znovu načítám...",
				currentKeywords: "Aktuální klíčová slova (kliknutím na některé ho smažete):",
				noResults: "Nenašly se žádné kampaně související s vašimi klíčovými slovy.",
				dropsActive: "Otevřené dropy",
				dropsExpired: "Uzavřené dropy",
				dropsUpcoming: "Nadcházející dropy",
				editPrompt: "Klíčová slova oddělená čárkou:",
				searching: "Hledám",
				reload: "Znovu načíst dropy",
				resetAlerts: "Obnovit upozornění",
				confirmResetAlerts: "Obnovit upozornění? Všechny kampaně odpovídající vašim klíčovým slovům se znovu zobrazí jako nové (🔔).",
				hideExpired: "Skrýt v inventáři uzavřené/dokončené, automatické vyzvedávání dropů",
				changes_detected: "Zjištěny změny",
				viewed: "Zobrazit",
				markAllAsViewed: "Označit všechny jako zobrazené",
				noNotifications: "Žádná upozornění",
				accept: "OK",
				cancel: "Zrušit",
				yes: "Ano",
				no: "Ne",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informace o skriptu",
				scriptInfoName: "Název:",
				scriptInfoVersion: "Verze:",
				scriptInfoDescription: "Popis:",
				scriptInfoDescriptionText: "Zvýrazní přímo na stránce kampaně dropů, které odpovídají vašim klíčovým slovům: zeleně na záložce kampaní, modře na záložce nadcházejících a červeně na záložce uzavřených. Panel je vypisuje rozdělené na otevřené, nadcházející a uzavřené – všechny tři najednou, protože je bere z API: každá záložka Kicku ukazuje jen svůj seznam, takže při čtení jen toho, co je zrovna na očích, by nikdy nebyly vidět pohromadě –, s rozmezím dat, klíčovým slovem, které kampaň našlo, a každou odměnou s počtem hodin, který vyžaduje. Klíčové slovo se shoduje kdekoli v textu, takže „rage“ najde kampaň s názvem „averageaden $5 Bonus“; štítek karty říká, které to bylo, aby se žádná neobjevila bez vysvětlení proč. Odměny, které už máte, jsou jedna po druhé označené ✓ a přeškrtnuté, a odznak, u kterého už nic nezbývá, přijde o svůj čas. Co už jste získali a ještě nevyzvedli, stojí zvlášť, s 🎁 a bez ztlumení, protože chybí už jen kliknutí, a upozornění na konec to také započítává. Co se brzy uzavře, jde první: když odměně, kterou ještě nemáte, zbývá méně než 72 h, její karta ukáže, kolik času zbývá a kolik ještě musíte sledovat – pod 24 h červeně –, nebo že už se to nestihne, a stejné ⏳ se objeví i na kartě kampaně na stránce. Nadcházející kampaně nesou také své odměny a to, kolik stojí každý stupeň, ale nikdy termín: než se otevřou, nic nespěchá, a odpočet den předem jen straší. A uzavřená kampaň, kterou jste už celou vyzvedli, se nevypisuje, protože ji Kick přesune mezi vyzvednuté: panel neukazuje řádky, které stránka nemá. Klíčová slova lze upravovat: kliknutím na některé ho smažete, + přidá nové a můžete je upravit hromadně nebo obnovit výchozí. Klíčové slovo začínající na „-“ vylučuje: „-console“ vyřadí kampaň, i kdyby ji našlo jiné klíčové slovo, a vezme s sebou zvýraznění, kartu i upozornění. A čtyři filtry zobrazení zkracují seznam otevřených, aniž by měnily cokoli jiného (co vám ještě chybí, co brzy končí, co jste získali a nevyzvedli a co se dá získat za hodinu nebo méně): kombinují se, takže karta musí projít všemi; ukládají se a záložka ukazuje, kolik karet je vidět z celkového počtu. Seznam otevřených se řadí podle toho, co končí nejdřív, nebo co vyžaduje nejméně času, jak si zvolíte. A každá otevřená kampaň nese na své vlastní kartě na stránce čas, který vám chybí k získání všeho, co zbývá – její nejdražší odměnu, protože sledovaný čas se počítá na kampaň –, takže náklady jsou vidět už při posouvání. Otevřené a nadcházející kampaně se kopírují jako text přes 🔗: název, data a odměny, s odkazem na záložku, kde žijí – otevřené nebo nadcházející –, protože na Kicku nemá kampaň vlastní adresu. Pokud nedorazí vaše údaje o vyzvednutém a zhlédnutém – bez nich se neví, co máte ani kolik jste už sledovali –, panel to řekne, místo aby mlčel s vypnutými značkami. A totéž, když API kampaní neodpoví ani po několika pokusech: bez něj chybí nadcházející, uzavřené a to, co vyžaduje každá odměna. Kde Kick vykreslí ukazatel průběhu, najetí myší přesně řekne, kolik času sledování vám chybí, a kliknutí otevře podrobnosti dropu. Na záložce vyzvednutých se vykreslí vlastní mřížka, která navíc říká, jak dávno jste kterou věc získali, a nahrazuje seznam Kicku, aby se totéž neukazovalo dvakrát. Zaškrtávací políčko skryje dokončené a zapne automatické vyzvedávání, a to jak dokončených dropů, tak truhly s denní odměnou, kterou Kick dává za sledování streamů (a která není drop): truhla se otevře, jen když je odměna dostupná, rozpoznává se nezávisle na jazyce a kontroluje se vždy až po dropech, nikdy uprostřed. A vyzvedává i na záložce uzavřených: s kampaní vyprší průběh, ne to, co jste už získali, takže odměnu odemčenou před uzavřením lze odtud vyzvednout i nadále. Kromě případu, kdy kampaň vyžaduje propojit herní účet a ten propojený není: Kick nechá tlačítko aktivní a chybu ohlásí až po stisknutí, takže ho tam nestiskne a odměna zůstane na očích, dokud účet nepropojíte. A mezi skryté dokončené patří i odměna, kterou jste už vyzvedli a kterou Kick nechává na stránce jako holou dlaždici: o tom, že je vyzvednutá, rozhodují vaše údaje o vyzvednutém, ne podoba stránky. A truhla se navíc zobrazí jako další dlaždice té mřížky, s ukazatelem průběhu od Kicku: minuty sledování, které jí chybí – najetí myší je řekne a kliknutí otevře modální okno truhly, aniž by cokoli vyzvedlo –, že se na konci vyzvedne sama, a – jakmile to půjde – tlačítko, které ji vyzvedne a nechá otevřený výsledek od Kicku. A jen ta dnešní: po uzavření denního okna dlaždice zmizí, dokud nepřijde nová výzva. A pokud má Kick kromě denní i truhlu události – jako tu halloweenskou –, zobrazí se jako další dlaždice s jejím názvem, minutami a vlastní animovanou truhlou, převzatou z Kicku, ne ze skriptu, takže nová se objeví sama; automatické vyzvedávání vybere všechny, které jsou připravené, jednu po druhé při stejném otevření truhly, a ty se do série nepočítají. A se zaškrtnutým políčkem se to, co padne ze sezónní truhly, navíc označí jako zhlédnuté na záložce „Odměny“, jako byste ji otevřeli, takže vám to tam Kick už nerozbaluje. A týdenní truhla Kicku – 600 minut během týdne, od pondělí do pondělí – má totéž: svou dlaždici, automatické vyzvednutí a svůj pruh, a do série se také nepočítá. Na záložce 🔔 má každá z nich navíc pruh pod ukazatelem série, čistě informativní: kolik máte za sebou, kolik vám chybí a kdy se resetuje. Kliknutí na dlaždici nebo pruh truhly otevře modální okno Kicku s danou truhlou vpředu: u denní tu denní a u truhly události tu její. Kampaně, které se od minula změnily, označí 🔔 – v panelu i na samotné kartě –, spolu s počtem nevyřízených a tlačítkem 👁️, které je označí jako zobrazené a přenese vás na záložku kampaní. A kliknutí na kartu v panelu vás přenese k její kampani na stránce – na záložku, kde žije, pokud to není ta, kterou máte před sebou –, a po příchodu se panel vrátí na tu kartu a na několik sekund ji zvýrazní barvou její sekce, abyste ji neztratili z očí. A denní série už není jen další řádek: panel vykreslí ukazatel truhly – dny v řadě, zhlédnuté minuty, kdy se resetuje a zda je v bezpečí –, který nejde zavřít, dokud sérii nezachráníte; 👁️ ztlumí jen pípnutí a počet, ozve se jednou denně a jednou za okno, a se zaškrtnutým políčkem panel zůstane na té záložce, dokud nebude série v bezpečí. A když už je série načtená, kliknutí na ukazatel otevře modální okno truhly, stejně jako její dlaždice: jen otevírá, nikdy nevyzvedává. A vedle dnů modrý blesk Kicku s dobitími, která vám zbývají: Kick vám je dovolí utratit, abyste ztracenou sérii hned obnovili, a skript nikdy žádné neutratí. A na záložce kampaní se na počítači tlačítka, která Kick dává nahoru na každou kartu – Zúčastnit se, Připojit –, přesunou dolů vedle „Více podrobností“, jak je Kick už rozmisťuje na mobilu. A kanály a kategorie v okně „Více podrobností“ i všechna tlačítka „Zúčastnit se“ se otevírají v nové záložce, aby seznam kampaní zůstal tam, kde jste ho nechali. V tomtéž okně má každý zúčastněný kanál značku, zda vysílá živě – zelenou s počtem diváků, šedou, pokud nevysílá hru kampaně, otazník, pokud se to nepodařilo zjistit –, a seznam se řadí sám: nejdřív ti, kdo vysílají, od nejvíce po nejméně diváků, a pak ostatní abecedně; dokud je okno otevřené, každou minutu se znovu ověřuje. Jen na záložce otevřených kampaní: u nadcházejících a uzavřených zůstane okno tak, jak ho vykreslí Kick, bez značek a bez dotazů.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Jazyky:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Soukromí:",
				scriptInfoPrivacyText: "Vaše klíčová slova a nastavení se ukládají jen ve vašem prohlížeči. Dotazy na dropy a inventář jdou výhradně do vlastního API Kicku (web.kick.com, kick.com) s využitím vaší vlastní relace; token zůstává v paměti a nikdy se neukládá na disk. Nejsou zapojeny žádné třetí strany a autorovi skriptu se nic neodesílá.",
				liveBadgeOffline: "Nevysílá",
				liveTipLive: "Živě · diváci: {n}",
				liveTipOffline: "Nevysílá hru této kampaně",
				liveTipUnknown: "Nepodařilo se zjistit, zda vysílá živě",
				liveTipChecking: "Zjišťuji, zda vysílá živě…",

				readingApiDrops: "Načítám změny dropů z API...",
				earnedUnclaimed: "získáno, zbývá vyzvednout",
				urgentUnclaimed: "k vyzvednutí",
				filterPending: "Něco zbývá",
				filterSoon: "Brzy končí",
				filterUnclaimed: "Nevyzvednuté",
				filterQuick: "Stupeň ≤ 1 h",
				filterBarHint: "Filtruje jen záložku otevřených. Filtry se kombinují: karta musí projít všemi.",
				noResultsFiltered: "Aktivním filtrům nic neodpovídá.",
				clearFilters: "Zrušit filtry",
				negativeKeywordHint: "pro vyloučení napište -slovo",
				sortLabel: "Řazení:",
				sortUrgent: "Co dřív končí",
				sortCheapest: "Nejlevnější",
				sortCheapestHint: "Řadí podle toho, co vyžaduje nejméně, abyste něco získali. ⏱ na kartě je jiný údaj: kolik stojí získat všechno.",
				remainingToFinish: "kolik vám chybí, abyste odtud získali všechno",
				noInventoryData: "Bez inventáře: není známo, co máte vyzvednuté ani kolik jste už sledovali.",
				noApiData: "API kampaní neodpovědělo: chybí nadcházející, uzavřené a to, co vyžaduje každá odměna.",
				dailyStreakReminder: "Denní odměna: máte {done} z {total} min. Nepřijděte o dnešní sérii.",
				streakLabel: "Série",
				streakResetsIn: "resetuje se za {t}",
				streakSafe: "dnes v bezpečí",
				streakAtRisk: "dnes v ohrožení",
				streakRead: "Kliknutím načtete svou sérii: otevře a zavře truhlu Kicku, která ji přináší",
				streakRecharges: "Dobití série: {n}. Když o sérii přijdete, Kick vám je dovolí utratit, abyste ji hned obnovili a pokračovali tam, kde jste skončili",
				streakSilence: "Ztlumit upozornění. Ukazatel zůstane, dokud sérii nezachráníte, a zítra se ozve znovu, pokud pořád nebude splněná",
				urgentClosesIn: "končí za",
				urgentNeed: "chybí vám",
				urgentMinimum: "minimálně",
				urgentNoTime: "čas nestačí",
				claimedInventoryTitle: "Vyzvednuté",
				shareCopy: "Kopírovat ke sdílení",
				collapsePanel: "Skrýt panel",
				expandPanel: "Zobrazit panel",
				dailyRewardTitle: "Denní odměna",
				dailyRewardAuto: "Vyzvedne se automaticky, až vyprší čas",
				dailyRewardClaim: "Vyzvednout",
				shareCopied: "Zkopírováno",







				timeRemaining: "Zbývající čas",
				progress: "Průběh",
				rewards: "Odměny",
				minutesShort: "min",
				dropDetails: "Podrobnosti dropu"
			},
			sk: {

				addKeyword: "Pridať kľúčové slovo",
				deleteKeywordTooltip: "Kliknutím kľúčové slovo odstrániš",
				deleteKeywordQuestion: "Odstrániť kľúčové slovo \"{kw}\"?",
				editKeywords: "Upraviť kľúčové slová",
				resetKeywords: "Obnoviť predvolené",
				confirmReset: "Obnoviť predvolené kľúčové slová?",
				keywordsRestored: "Kľúčové slová obnovené. Znova sa načítava...",
				keywordsModified: "Kľúčové slová boli zmenené, aktuálne sú tieto: ",
				reloading: "Znova sa načítava...",
				currentKeywords: "Aktuálne kľúčové slová (kliknutím na niektoré ho odstrániš):",
				noResults: "Nenašli sa žiadne kampane súvisiace s tvojimi kľúčovými slovami.",
				dropsActive: "Otvorené dropy",
				dropsExpired: "Uzavreté dropy",
				dropsUpcoming: "Nadchádzajúce dropy",
				editPrompt: "Kľúčové slová oddelené čiarkou:",
				searching: "Hľadá sa",
				reload: "Znova načítať dropy",
				resetAlerts: "Obnoviť upozornenia",
				confirmResetAlerts: "Obnoviť upozornenia? Všetky kampane, ktoré zodpovedajú tvojim kľúčovým slovám, sa znova zobrazia ako nové (🔔).",
				hideExpired: "Skryť v inventári uzavreté/dokončené, automatické vyzdvihovanie dropov",
				changes_detected: "Zistené zmeny",
				viewed: "Zobraziť",
				markAllAsViewed: "Označiť všetky ako zobrazené",
				noNotifications: "Žiadne upozornenia",
				accept: "OK",
				cancel: "Zrušiť",
				yes: "Áno",
				no: "Nie",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informácie o skripte",
				scriptInfoName: "Názov:",
				scriptInfoVersion: "Verzia:",
				scriptInfoDescription: "Popis:",
				scriptInfoDescriptionText: "Zvýrazní priamo na stránke kampane dropov, ktoré zodpovedajú tvojim kľúčovým slovám: zelenou na záložke kampaní, modrou na záložke nadchádzajúcich a červenou na záložke uzavretých. Panel ich vypisuje rozdelené na otvorené, nadchádzajúce a uzavreté – všetky tri naraz, pretože ich berie z API: každá záložka Kicku ukazuje len svoj zoznam, takže pri čítaní len toho, čo je práve na očiach, by ich nikdy nebolo vidieť spolu –, s rozpätím dátumov, kľúčovým slovom, ktoré kampaň našlo, a každou odmenou s počtom hodín, ktorý vyžaduje. Kľúčové slovo sa zhoduje kdekoľvek v texte, takže „rage“ nájde kampaň s názvom „averageaden $5 Bonus“; štítok karty hovorí, ktoré to bolo, aby sa žiadna neobjavila bez vysvetlenia prečo. Odmeny, ktoré už máš, sú jedna po druhej označené ✓ a prečiarknuté, a odznak, pri ktorom už nič nezostáva, príde o svoj čas. Čo už máš získané a ešte nevyzdvihnuté, stojí bokom, s 🎁 a bez stlmenia, pretože chýba už len kliknutie, a upozornenie na koniec to tiež započítava. Čo sa čoskoro uzavrie, ide prvé: keď odmene, ktorú ešte nemáš, zostáva menej ako 72 h, jej karta ukáže, koľko času zostáva a koľko ešte musíš sledovať – pod 24 h červenou –, alebo že sa to už nestihne, a rovnaké ⏳ sa objaví aj na karte kampane na stránke. Nadchádzajúce kampane nesú aj svoje odmeny a to, koľko stojí každý stupeň, ale nikdy termín: kým sa neotvoria, nič nesúri, a odpočet deň vopred len straší. A uzavretá kampaň, ktorú si už celú vyzdvihol, sa nevypisuje, pretože ju Kick presunie medzi vyzdvihnuté: panel neukazuje riadky, ktoré stránka nemá. Kľúčové slová sa dajú upravovať: kliknutím na niektoré ho odstrániš, + pridá nové a môžeš ich upraviť hromadne alebo obnoviť predvolené. Kľúčové slovo, ktoré začína na „-“, vylučuje: „-console“ vyradí kampaň, aj keby ju našlo iné kľúčové slovo, a vezme so sebou zvýraznenie, kartu aj upozornenie. A štyri filtre zobrazenia skracujú zoznam otvorených bez toho, aby menili čokoľvek iné (čo ti ešte chýba, čo čoskoro končí, čo máš získané a nevyzdvihnuté a čo sa dá získať za hodinu alebo menej): kombinujú sa, takže karta musí prejsť všetkými; ukladajú sa a záložka ukazuje, koľko kariet je vidieť z celkového počtu. Zoznam otvorených sa zoraďuje podľa toho, čo končí najskôr, alebo čo si vyžaduje najmenej času, podľa tvojej voľby. A každá otvorená kampaň nesie na svojej vlastnej karte na stránke čas, ktorý ti chýba na získanie všetkého, čo zostáva – jej najdrahšiu odmenu, pretože sledovaný čas sa počíta na kampaň –, takže náklady vidno už pri posúvaní. Otvorené a nadchádzajúce kampane sa kopírujú ako text cez 🔗: názov, dátumy a odmeny, s odkazom na záložku, kde žijú – otvorené alebo nadchádzajúce –, pretože na Kicku nemá kampaň vlastnú adresu. Ak neprídu tvoje údaje o vyzdvihnutom a pozretom – bez nich sa nevie, čo máš, ani koľko máš za sebou –, panel to povie namiesto toho, aby mlčal s vypnutými značkami. A to isté, keď API kampaní neodpovie ani po niekoľkých pokusoch: bez neho chýbajú nadchádzajúce, uzavreté a to, čo si vyžaduje každá odmena. Kde Kick vykreslí ukazovateľ priebehu, ukázanie myšou presne povie, koľko času sledovania ti chýba, a kliknutie otvorí podrobnosti dropu. Na záložke vyzdvihnutých sa vykreslí vlastná mriežka, ktorá navyše hovorí, ako dávno si ktorú vec získal, a nahrádza zoznam Kicku, aby sa to isté neukazovalo dvakrát. Začiarkavacie políčko skryje dokončené a zapne automatické vyzdvihovanie, a to dokončených dropov aj truhlice s dennou odmenou, ktorú Kick dáva za sledovanie streamov (a ktorá nie je drop): truhlica sa otvorí, len keď je odmena dostupná, rozpoznáva sa nezávisle od jazyka a kontroluje sa vždy až po dropoch, nikdy uprostred. A vyzdvihuje aj na záložke uzavretých: s kampaňou vyprší priebeh, nie to, čo si už získal, takže odmenu odomknutú pred uzavretím možno odtiaľ vyzdvihnúť aj naďalej. Okrem prípadu, keď kampaň vyžaduje prepojiť herný účet a ten prepojený nie je: Kick nechá tlačidlo aktívne a chybu ohlási až po stlačení, takže ho tam nestlačí a odmena zostane na očiach, kým účet neprepojíš. A medzi skryté dokončené patrí aj odmena, ktorú si už vyzdvihol a ktorú Kick necháva na stránke ako holú dlaždicu: o tom, že je vyzdvihnutá, rozhodujú tvoje údaje o vyzdvihnutom, nie podoba stránky. A truhlica sa navyše zobrazí ako ďalšia dlaždica tej mriežky, s ukazovateľom priebehu od Kicku: minúty sledovania, ktoré jej chýbajú – ukázanie myšou ich povie a kliknutie otvorí modálne okno truhlice bez toho, aby čokoľvek vyzdvihlo –, že sa na konci vyzdvihne sama, a – hneď ako to pôjde – tlačidlo, ktoré ju vyzdvihne a nechá otvorený výsledok od Kicku. A len tá dnešná: po uzavretí denného okna dlaždica zmizne, kým nepríde nová výzva. A ak má Kick okrem dennej aj truhlicu podujatia – ako tú halloweensku –, zobrazí sa ako ďalšia dlaždica s jej názvom, minútami a vlastnou animovanou truhlicou, prevzatou z Kicku, nie zo skriptu, takže nová sa objaví sama; automatické vyzdvihovanie vyberie všetky pripravené, jednu po druhej pri tom istom otvorení truhlice, a tie sa do série nepočítajú. A so začiarknutým políčkom sa to, čo padne zo sezónnej truhlice, navyše označí ako pozreté na záložke „Odmeny“, akoby si ju otvoril, takže ti to tam Kick už nerozbaľuje. A týždenná truhlica Kicku – 600 minút počas týždňa, od pondelka do pondelka – má to isté: svoju dlaždicu, automatické vyzdvihnutie a svoj pás, a do série sa tiež nepočíta. Na záložke 🔔 má každá z nich navyše pás pod ukazovateľom série, čisto informatívny: koľko máš za sebou, koľko ti chýba a kedy sa resetuje. Kliknutie na dlaždicu alebo pás truhlice otvorí modálne okno Kicku s danou truhlicou vpredu: pri dennej tú dennú a pri truhlici podujatia tú jej. Kampane, ktoré sa od minula zmenili, označí 🔔 – v paneli aj na samotnej karte –, spolu s počtom čakajúcich a tlačidlom 👁️, ktoré ich označí ako zobrazené a prenesie ťa na záložku kampaní. A kliknutie na kartu v paneli ťa prenesie k jej kampani na stránke – na záložku, kde žije, ak to nie je tá, ktorú máš pred sebou –, a po príchode sa panel vráti na tú kartu a na niekoľko sekúnd ju zvýrazní farbou jej sekcie, aby ti nezmizla z očí. A denná séria už nie je len ďalší riadok: panel vykreslí ukazovateľ truhlice – dni v rade, pozreté minúty, kedy sa resetuje a či je v bezpečí –, ktorý sa nedá zavrieť, kým sériu nezachrániš; 👁️ stlmí len pípnutie a počet, ozve sa raz denne a raz za okno, a so začiarknutým políčkom panel zostane na tej záložke, kým séria nebude v bezpečí. A keď už je séria načítaná, kliknutie na ukazovateľ otvorí modálne okno truhlice, rovnako ako jej dlaždica: len otvára, nikdy nevyzdvihuje. A vedľa dní modrý blesk Kicku s dobitiami, ktoré ti zostávajú: Kick ti ich dovolí minúť, aby si stratenú sériu hneď obnovil, a skript nikdy žiadne neminie. A na záložke kampaní sa na počítači tlačidlá, ktoré Kick dáva hore na každú kartu – Zúčastniť sa, Pripojiť –, presunú dole vedľa „Viac detailov“, ako ich Kick už rozmiestňuje na mobile. A kanály a kategória v okne „Viac detailov“ aj všetky tlačidlá „Zúčastniť sa“ sa otvárajú v novej záložke, aby zoznam kampaní zostal tam, kde si ho nechal. V tom istom okne má každý zúčastnený kanál značku, či vysiela naživo – zelenú s počtom divákov, sivú, ak nevysiela hru kampane, otáznik, ak sa to nepodarilo zistiť –, a zoznam sa zoraďuje sám: najprv tí, čo vysielajú, od najviac po najmenej divákov, a potom ostatní abecedne; kým je okno otvorené, každú minútu sa znova overuje. Len na záložke otvorených kampaní: pri nadchádzajúcich a uzavretých zostane okno tak, ako ho vykreslí Kick, bez značiek a bez dopytov.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Jazyky:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Súkromie:",
				scriptInfoPrivacyText: "Tvoje kľúčové slová a nastavenia sa ukladajú len v tvojom prehliadači. Dopyty na dropy a inventár idú výhradne do vlastného API Kicku (web.kick.com, kick.com) s využitím tvojej vlastnej relácie; token zostáva v pamäti a nikdy sa neukladá na disk. Nie sú zapojené žiadne tretie strany a autorovi skriptu sa nič neposiela.",
				liveBadgeOffline: "Nevysiela",
				liveTipLive: "Naživo · diváci: {n}",
				liveTipOffline: "Nevysiela hru tejto kampane",
				liveTipUnknown: "Nepodarilo sa zistiť, či vysiela naživo",
				liveTipChecking: "Zisťuje sa, či vysiela naživo…",

				readingApiDrops: "Načítavajú sa zmeny dropov z API...",
				earnedUnclaimed: "získané, treba vyzdvihnúť",
				urgentUnclaimed: "na vyzdvihnutie",
				filterPending: "Niečo zostáva",
				filterSoon: "Čoskoro končí",
				filterUnclaimed: "Nevyzdvihnuté",
				filterQuick: "Stupeň ≤ 1 h",
				filterBarHint: "Filtruje len záložku otvorených. Filtre sa kombinujú: karta musí prejsť všetkými.",
				noResultsFiltered: "Aktívnym filtrom nič nevyhovuje.",
				clearFilters: "Zrušiť filtre",
				negativeKeywordHint: "na vylúčenie napíš -slovo",
				sortLabel: "Poradie:",
				sortUrgent: "Čo skôr končí",
				sortCheapest: "Najlacnejšie",
				sortCheapestHint: "Zoraďuje podľa toho, čo si vyžaduje najmenej na získanie niečoho. ⏱ na karte je iný údaj: koľko stojí získať všetko.",
				remainingToFinish: "koľko ti chýba na získanie všetkého odtiaľto",
				noInventoryData: "Bez inventára: nevie sa, čo máš vyzdvihnuté, ani koľko času sledovania máš za sebou.",
				noApiData: "API kampaní neodpovedalo: chýbajú nadchádzajúce, uzavreté a to, čo si vyžaduje každá odmena.",
				dailyStreakReminder: "Denná odmena: máš {done} z {total} min. Nepríď o dnešnú sériu.",
				streakLabel: "Séria",
				streakResetsIn: "resetuje sa o {t}",
				streakSafe: "dnes v bezpečí",
				streakAtRisk: "dnes v ohrození",
				streakRead: "Kliknutím načítaš svoju sériu: otvorí a zatvorí truhlicu Kicku, ktorá ju prináša",
				streakRecharges: "Dobitia série: {n}. Ak o sériu prídeš, Kick ti ich dovolí minúť, aby si ju hneď obnovil a pokračoval tam, kde si prestal",
				streakSilence: "Stlmiť upozornenie. Ukazovateľ zostane, kým sériu nezachrániš, a zajtra sa ozve znova, ak stále nebude splnená",
				urgentClosesIn: "končí o",
				urgentNeed: "chýba ti",
				urgentMinimum: "minimálne",
				urgentNoTime: "čas nestačí",
				claimedInventoryTitle: "Vyzdvihnuté",
				shareCopy: "Kopírovať na zdieľanie",
				collapsePanel: "Skryť panel",
				expandPanel: "Zobraziť panel",
				dailyRewardTitle: "Denná odmena",
				dailyRewardAuto: "Vyzdvihne sa automaticky, keď uplynie čas",
				dailyRewardClaim: "Vyzdvihnúť",
				shareCopied: "Skopírované",







				timeRemaining: "Zostávajúci čas",
				progress: "Priebeh",
				rewards: "Odmeny",
				minutesShort: "min",
				dropDetails: "Podrobnosti dropu"
			},
			hr: {

				addKeyword: "Dodaj ključnu riječ",
				deleteKeywordTooltip: "Klikni za brisanje ključne riječi",
				deleteKeywordQuestion: "Izbrisati ključnu riječ \"{kw}\"?",
				editKeywords: "Uredi ključne riječi",
				resetKeywords: "Vrati zadane",
				confirmReset: "Vratiti zadane ključne riječi?",
				keywordsRestored: "Ključne riječi vraćene. Ponovno učitavanje...",
				keywordsModified: "Ključne riječi su promijenjene, ovo su trenutne: ",
				reloading: "Ponovno učitavanje...",
				currentKeywords: "Trenutne ključne riječi (klikni na jednu za brisanje):",
				noResults: "Nema kampanja povezanih s tvojim ključnim riječima.",
				dropsActive: "Otvoreni dropovi",
				dropsExpired: "Zatvoreni dropovi",
				dropsUpcoming: "Nadolazeći dropovi",
				editPrompt: "Ključne riječi odvojene zarezom:",
				searching: "Traženje",
				reload: "Ponovno učitaj dropove",
				resetAlerts: "Poništi upozorenja",
				confirmResetAlerts: "Poništiti upozorenja? Sve kampanje koje odgovaraju tvojim ključnim riječima ponovno će se prikazati kao nove (🔔).",
				hideExpired: "Sakrij zatvorene/dovršene iz inventara, automatsko preuzimanje dropova",
				changes_detected: "Otkrivene promjene",
				viewed: "Prikaži",
				markAllAsViewed: "Označi sve kao pregledane",
				noNotifications: "Nema upozorenja",
				accept: "Prihvati",
				cancel: "Odustani",
				yes: "Da",
				no: "Ne",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informacije o skripti",
				scriptInfoName: "Naziv:",
				scriptInfoVersion: "Verzija:",
				scriptInfoDescription: "Opis:",
				scriptInfoDescriptionText: "Na samoj stranici ističe kampanje dropova koje odgovaraju tvojim ključnim riječima: zeleno u kartici kampanja, plavo u kartici nadolazećih i crveno u kartici zatvorenih. Panel ih navodi razdvojene na otvorene, nadolazeće i zatvorene —sva tri popisa odjednom, jer ih uzima iz API-ja: svaka Kickova kartica pokazuje samo svoj popis, pa se, čitajući samo ono što je pred tobom, nikad ne bi vidjeli zajedno—, s rasponom datuma, ključnom riječi koja ju je pronašla i svakom nagradom sa satima koje traži. Ključna riječ se podudara bilo gdje u tekstu, pa „rage“ pronalazi kampanju koja se zove „averageaden $5 Bonus“; oznaka na pločici kaže koja je to bila, da se nijedna ne pojavi bez objašnjenja zašto. Nagrade koje već imaš označene su s ✓ i precrtane, jedna po jedna, a značka kojoj ništa ne preostaje ostaje bez svog vremena. Ono što je već osvojeno, a nije pokupljeno ide zasebno, s 🎁 i bez zatamnjenja, jer mu nedostaje samo jedan klik, a i upozorenje o zatvaranju ih broji. Ono što se uskoro zatvara ide prvo: kad nagradi koju još nemaš vrijeme istječe za manje od 72 h, njezina pločica kaže koliko je ostalo i koliko ti još gledanja nedostaje —crveno ispod 24 h— ili da više nema vremena, a isti ⏳ stiže i na pločicu kampanje na stranici. Nadolazeće također nose svoje nagrade i koliko stoji svaka razina, ali nikad rok: prije nego što se otvori ništa nije hitno, a odbrojavanje dan ranije samo uzbunjuje. A zatvorena kampanja koja je već cijela preuzeta ne prikazuje se, jer je Kick premješta u preuzete: panel ne pokazuje retke kojih na stranici nema. Ključne riječi mogu se uređivati: klikni na jednu da je izbrišeš, + za dodavanje, uređivanje u bloku ili vraćanje zadanih. Ključna riječ koja počinje s „-“ isključuje: „-console“ izbacuje kampanju čak i ako ju je pronašla neka druga ključna riječ, a sa sobom odnosi isticanje, pločicu i upozorenje. A četiri filtra prikaza skraćuju popis otvorenih, a da ne diraju ništa drugo —ono što ti još nedostaje, ono što se uskoro zatvara, ono što je osvojeno a nije pokupljeno i ono što se dobiva za sat ili manje—: kombiniraju se, pa pločica mora proći sve; pamte se, a kartica kaže koliko se pločica vidi od koliko ih ima. Popis otvorenih slaže se prema onome što se prije zatvara ili prema onome što od tebe traži najmanje vremena, po izboru. I svaka otvorena kampanja na vlastitoj pločici na stranici nosi vrijeme koje ti nedostaje da uzmeš sve što je preostalo —njezinu najskuplju nagradu, jer se odgledano vrijeme računa po kampanji—, tako da se trošak vidi već pri pomicanju stranice. Otvorene i nadolazeće kampanje kopiraju se kao tekst pomoću 🔗: naslov, datumi i nagrade, s poveznicom na karticu na kojoj se nalaze —otvorene ili nadolazeće—, jer u Kicku kampanja nema vlastitu adresu. Ako tvoji podaci o preuzetom i odgledanom ne stignu —bez njih se ne zna što imaš ni koliko je odgledano—, panel to kaže umjesto da šuti s ugašenim oznakama. Isto vrijedi i ako API kampanja ne odgovori ni nakon nekoliko ponovnih pokušaja: bez njega nedostaju nadolazeće, zatvorene i ono što traži svaka nagrada. Gdje god Kick nacrta traku napretka, prelazak mišem kaže koliko ti točno vremena gledanja nedostaje, a klik otvara detalje dropa. U kartici preuzetih crta se vlastita mreža koja usto pokazuje prije koliko je vremena dobivena svaka stvar, a zamjenjuje Kickov popis da se isto ne bi prikazivalo dvaput. Potvrdni okvir skriva dovršeno i uključuje automatsko preuzimanje, kako završenih dropova tako i škrinje dnevne nagrade koju Kick daje za gledanje streamova (koja nije drop): škrinja se otvara samo kad je nagrada dostupna, prepoznaje se neovisno o jeziku i provjerava se uvijek nakon dropova, nikad usred njih. I preuzima i u kartici zatvorenih: s kampanjom istječe napredak, a ne ono što je već osvojeno, pa se nagrada otključana prije zatvaranja i dalje preuzima odande. Osim ako kampanja traži povezivanje računa igre, a on nije povezan: Kick ostavlja gumb aktivnim i javlja grešku tek kad se pritisne, pa se ondje ne pritišće, a nagrada ostaje na vidiku dok ga ne povežeš. A dovršeno koje skriva uključuje i nagradu koja je već preuzeta, a koju Kick ostavlja na stranici kao prazno polje: o tome je li preuzeta odlučuju tvoji podaci o preuzetom, a ne izgled stranice. A škrinja se usto pojavljuje kao još jedno polje te mreže, s Kickovom trakom napretka: minute gledanja koje joj nedostaju —prelazak mišem ih kaže, a klik otvara prozor škrinje bez preuzimanja ičega—, to da će se sama preuzeti kad dođe do kraja i —čim se bude mogla pokupiti— gumb koji je pokupi i ostavi otvoren Kickov rezultat. I samo današnje: kad se zatvori dnevno razdoblje, polje nestaje dok ne stigne novi izazov. A ako Kick uz dnevnu ima i škrinju događaja —poput one za Noć vještica—, ona se pojavljuje kao još jedno polje sa svojim nazivom, svojim minutama i vlastitom animiranom škrinjom, uzetom iz Kicka, a ne iz skripte, pa se nova pojavi sama; automatsko preuzimanje pokupi sve koje su spremne, jednu za drugom u istom otvaranju škrinje, a one se ne računaju u niz. A uz uključen potvrdni okvir, ono što ispadne iz sezonske škrinje usto se označi kao viđeno na kartici „Nagrade“, kao da je otvorena, pa ti to Kick ondje više ne raspakirava. A Kickova tjedna škrinja —600 minuta tijekom tjedna, od ponedjeljka do ponedjeljka— dobiva isto: svoje polje, svoje automatsko preuzimanje i svoju traku, i ni ona se ne računa u niz. U kartici 🔔 svaka od njih usto ima traku ispod mjerača niza, samo informativnu: koliko je odgledano, koliko nedostaje i kad se resetira. Klik na polje ili traku škrinje otvara Kickov prozor s tom škrinjom u prvom planu: dnevnu na dnevnoj, a onu događaja na njezinoj. Kampanje koje su se promijenile od zadnjeg puta označava s 🔔 —u panelu i na samoj pločici—, uz brojač onih koje čekaju i gumb 👁️ koji ih označava kao viđene i vodi te na karticu kampanja. A klik na pločicu u panelu vodi te na njezinu kampanju na stranici —na karticu na kojoj se nalazi, ako to nije ona pred tobom—, a po dolasku se panel vraća na tu pločicu i nekoliko je sekundi ističe bojom njezina odjeljka, da ti ne izmakne iz vida. A dnevni niz više nije samo još jedan redak: panel crta mjerač škrinje —uzastopni dani, odgledane minute, kad se resetira i je li na sigurnom—, koji se ne može odbaciti dok ne spasiš niz; 👁️ samo utišava zvučni signal i brojač, oglašava se jednom po danu i po razdoblju, a s uključenim potvrdnim okvirom panel se zadržava na toj kartici dok niz ne bude na sigurnom. A kad je niz već očitan, klik na mjerač otvara prozor škrinje, isto kao njezino polje: samo otvara, nikad ne preuzima. A uz dane stoji Kickova plava munja s punjenjima koja su ti preostala: Kick ti ih dopušta potrošiti da odmah vratiš izgubljeni niz, a skripta nikad ne troši nijedno. A u kartici kampanja, na računalu, gumbi koje Kick stavlja gore na svaku pločicu —Sudjeluj, Poveži se— spuštaju se pokraj gumba „Više detalja“, kako ih Kick već slaže na mobitelu. A kanali i kategorija iz prozora „Više detalja“ te svi gumbi „Sudjeluj“ otvaraju se u novoj kartici, da popis kampanja ostane ondje gdje je bio. U tom istom prozoru svaki kanal koji sudjeluje ima oznaku je li uživo —zelenu s brojem gledatelja, sivu ako ne emitira igru kampanje, upitnik ako se nije moglo utvrditi— a popis se sam slaže: prvo oni koji emitiraju, od najviše do najmanje gledatelja, a zatim ostali abecednim redom; ponovno se provjerava svake minute dok je prozor otvoren. Samo u kartici otvorenih kampanja: u nadolazećima i zatvorenima prozor ostaje onakav kakvim ga Kick crta, bez oznaka i bez upita.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Jezici:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privatnost:",
				scriptInfoPrivacyText: "Tvoje ključne riječi i postavke spremaju se samo u tvom pregledniku. Upiti o dropovima i inventaru idu isključivo na Kickov API (web.kick.com, kick.com) i koriste tvoju vlastitu sesiju; token se drži u memoriji i nikad se ne sprema na disk. Nema uključenih trećih strana i ništa se ne šalje autoru skripte.",
				liveBadgeOffline: "Izvan mreže",
				liveTipLive: "Uživo · gledatelji: {n}",
				liveTipOffline: "Ne emitira igru ove kampanje",
				liveTipUnknown: "Nije moguće utvrditi je li uživo",
				liveTipChecking: "Provjera je li uživo…",

				readingApiDrops: "Čitanje promjena dropova iz API-ja...",
				earnedUnclaimed: "osvojeno, još nije preuzeto",
				urgentUnclaimed: "za preuzimanje",
				filterPending: "Ima još nešto",
				filterSoon: "Uskoro se zatvara",
				filterUnclaimed: "Nepreuzeto",
				filterQuick: "Razina ≤ 1 h",
				filterBarHint: "Filtrira samo karticu otvorenih. Filtri se kombiniraju: pločica mora proći sve.",
				noResultsFiltered: "Ništa ne prolazi aktivne filtre.",
				clearFilters: "Ukloni filtre",
				negativeKeywordHint: "upiši -riječ za isključivanje",
				sortLabel: "Redoslijed:",
				sortUrgent: "Što se prije zatvara",
				sortCheapest: "Najjeftinije",
				sortCheapestHint: "Slaže prema onome što od tebe traži najmanje da nešto dobiješ. ⏱ na pločici je drugi izračun: koliko stoji da uzmeš sve.",
				remainingToFinish: "koliko ti nedostaje da odavde uzmeš sve",
				noInventoryData: "Nema inventara: ne zna se što je preuzeto ni koliko je odgledano.",
				noApiData: "API kampanja nije odgovorio: nedostaju nadolazeće, zatvorene i ono što traži svaka nagrada.",
				dailyStreakReminder: "Dnevna nagrada: odgledano {done} od {total} min. Ne izgubi današnji niz.",
				streakLabel: "Niz",
				streakResetsIn: "resetira se za {t}",
				streakSafe: "danas na sigurnom",
				streakAtRisk: "danas u opasnosti",
				streakRead: "Klikni da očitaš svoj niz: otvara i zatvara Kickovu škrinju, koja ga donosi",
				streakRecharges: "Punjenja niza: {n}. Ako izgubiš niz, Kick ti dopušta da ih potrošiš, odmah ga vratiš i nastaviš ondje gdje je stao",
				streakSilence: "Utišaj upozorenje. Mjerač ostaje dok ne spasiš niz, a sutra će se opet oglasiti ako i dalje ne bude odrađen",
				urgentClosesIn: "zatvara se za",
				urgentNeed: "nedostaje ti",
				urgentMinimum: "minimalno",
				urgentNoTime: "nema dovoljno vremena",
				claimedInventoryTitle: "Preuzeto",
				shareCopy: "Kopiraj za dijeljenje",
				collapsePanel: "Sakrij panel",
				expandPanel: "Prikaži panel",
				dailyRewardTitle: "Dnevna nagrada",
				dailyRewardAuto: "Preuzima se sama kad istekne vrijeme",
				dailyRewardClaim: "Preuzmi",
				shareCopied: "Kopirano",







				timeRemaining: "Preostalo vrijeme",
				progress: "Napredak",
				rewards: "Nagrade",
				minutesShort: "min",
				dropDetails: "Detalji dropa"
			},
			sr: {

				addKeyword: "Dodaj ključnu reč",
				deleteKeywordTooltip: "Klikni da obrišeš ključnu reč",
				deleteKeywordQuestion: "Obrisati ključnu reč \"{kw}\"?",
				editKeywords: "Izmeni ključne reči",
				resetKeywords: "Vrati podrazumevane",
				confirmReset: "Vratiti podrazumevane ključne reči?",
				keywordsRestored: "Ključne reči su vraćene. Ponovo se učitava...",
				keywordsModified: "Ključne reči su izmenjene, ovo su trenutne: ",
				reloading: "Ponovo se učitava...",
				currentKeywords: "Trenutne ključne reči (klikni na neku da je obrišeš):",
				noResults: "Nema kampanja povezanih sa tvojim ključnim rečima.",
				dropsActive: "Otvoreni dropovi",
				dropsExpired: "Zatvoreni dropovi",
				dropsUpcoming: "Predstojeći dropovi",
				editPrompt: "Ključne reči odvojene zarezom:",
				searching: "Pretraga",
				reload: "Ponovo učitaj dropove",
				resetAlerts: "Resetuj upozorenja",
				confirmResetAlerts: "Resetovati upozorenja? Sve kampanje koje se poklapaju sa tvojim ključnim rečima ponovo će se pojaviti kao nove (🔔).",
				hideExpired: "Sakrij zatvorene/završene iz inventara, automatsko preuzimanje dropova",
				changes_detected: "Otkrivene promene",
				viewed: "Prikaži",
				markAllAsViewed: "Označi sve kao pregledane",
				noNotifications: "Nema upozorenja",
				accept: "Prihvati",
				cancel: "Otkaži",
				yes: "Da",
				no: "Ne",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informacije o skripti",
				scriptInfoName: "Naziv:",
				scriptInfoVersion: "Verzija:",
				scriptInfoDescription: "Opis:",
				scriptInfoDescriptionText: "Na samoj stranici ističe kampanje dropova koje se poklapaju sa tvojim ključnim rečima: zeleno na jezičku kampanja, plavo na jezičku predstojećih i crveno na jezičku zatvorenih. Panel ih prikazuje podeljene na otvorene, predstojeće i zatvorene —sva tri spiska odjednom, jer ih uzima iz API-ja: svaki Kickov jezičak prikazuje samo svoj spisak, pa se, čitajući samo ono što je pred tobom, nikada ne bi videli zajedno—, sa rasponom datuma, ključnom reči koja ju je pronašla i svakom nagradom sa satima koje traži. Ključna reč se poklapa bilo gde u tekstu, pa „rage“ pronalazi kampanju koja se zove „averageaden $5 Bonus“; oznaka na kartici kaže koja je to bila, da se nijedna ne bi pojavila bez objašnjenja zašto. Nagrade koje već imaš označene su sa ✓ i precrtane, jedna po jedna, a bedž kome ništa ne preostaje ostaje bez svog vremena. Ono što je već osvojeno, a nije pokupljeno ide posebno, sa 🎁 i bez zatamnjivanja, jer mu nedostaje samo jedan klik, a i upozorenje o zatvaranju ih broji. Ono što se uskoro zatvara ide prvo: kada nagradi koju još nemaš vreme ističe za manje od 72 h, njena kartica kaže koliko je ostalo i koliko ti još gledanja nedostaje —crveno ispod 24 h— ili da više nema vremena, a isti ⏳ stiže i na karticu kampanje na stranici. Predstojeće takođe nose svoje nagrade i koliko košta svaki nivo, ali nikada rok: pre nego što se otvori ništa nije hitno, a odbrojavanje dan ranije samo uznemirava. A zatvorena kampanja koja je već cela preuzeta ne prikazuje se, jer je Kick premešta u preuzete: panel ne prikazuje redove kojih na stranici nema. Ključne reči mogu da se menjaju: klikni na jednu da je obrišeš, + za dodavanje, izmena u bloku ili vraćanje podrazumevanih. Ključna reč koja počinje sa „-“ isključuje: „-console“ izbacuje kampanju čak i ako ju je pronašla neka druga ključna reč, i sa sobom odnosi isticanje, karticu i upozorenje. I četiri filtera prikaza skraćuju spisak otvorenih, a da ne diraju ništa drugo —ono što ti još nedostaje, ono što se uskoro zatvara, ono što je osvojeno a nije pokupljeno i ono što se dobija za sat ili manje—: kombinuju se, pa kartica mora da prođe sve; pamte se, a jezičak kaže koliko se kartica vidi od koliko ih ima. Spisak otvorenih se ređa po onome što se pre zatvara ili po onome što od tebe traži najmanje vremena, po izboru. I svaka otvorena kampanja na sopstvenoj kartici na stranici nosi vreme koje ti nedostaje da odneseš sve što je preostalo —njenu najskuplju nagradu, jer se odgledano vreme računa po kampanji—, tako da se trošak vidi već pri skrolovanju. Otvorene i predstojeće kampanje kopiraju se kao tekst pomoću 🔗: naslov, datumi i nagrade, sa linkom ka jezičku na kome se nalaze —otvorene ili predstojeće—, jer u Kicku kampanja nema sopstvenu adresu. Ako tvoji podaci o preuzetom i odgledanom ne stignu —bez njih se ne zna šta imaš ni koliko je odgledano—, panel to kaže umesto da ćuti sa ugašenim oznakama. Isto važi i ako API kampanja ne odgovori ni posle nekoliko ponovnih pokušaja: bez njega nedostaju predstojeće, zatvorene i ono što traži svaka nagrada. Gde god Kick nacrta traku napretka, prelazak mišem kaže koliko ti tačno vremena gledanja nedostaje, a klik otvara detalje dropa. Na jezičku preuzetih crta se sopstvena mreža koja uz to pokazuje pre koliko vremena je dobijena svaka stvar, i zamenjuje Kickov spisak da se isto ne bi prikazivalo dvaput. Polje za potvrdu skriva završeno i uključuje automatsko preuzimanje, kako završenih dropova tako i kovčega dnevne nagrade koji Kick daje za gledanje strimova (koji nije drop): kovčeg se otvara samo kada je nagrada dostupna, prepoznaje se nezavisno od jezika i proverava se uvek posle dropova, nikada usred njih. I preuzima i na jezičku zatvorenih: sa kampanjom ističe napredak, a ne ono što je već osvojeno, pa se nagrada otključana pre zatvaranja i dalje preuzima odatle. Osim ako kampanja traži povezivanje naloga igre, a on nije povezan: Kick ostavlja dugme aktivno i javlja grešku tek kada se pritisne, pa se tu ne pritiska, a nagrada ostaje na vidiku dok ga ne povežeš. I završeno koje skriva uključuje i nagradu koja je već preuzeta, a koju Kick ostavlja na stranici kao praznu pločicu: o tome da li je preuzeta odlučuju tvoji podaci o preuzetom, a ne izgled stranice. I kovčeg se uz to pojavljuje kao još jedna pločica te mreže, sa Kickovom trakom napretka: minuti gledanja koji mu nedostaju —prelazak mišem ih kaže, a klik otvara prozor kovčega bez preuzimanja bilo čega—, to da će se sam preuzeti kada stigne do kraja i —čim bude mogao da se pokupi— dugme koje ga pokupi i ostavi otvoren Kickov rezultat. I samo današnja: kada se zatvori dnevni period, pločica nestaje dok ne stigne novi izazov. A ako Kick uz dnevni ima i kovčeg događaja —poput onog za Noć veštica—, on se pojavljuje kao još jedna pločica sa svojim nazivom, svojim minutima i sopstvenim animiranim kovčegom, uzetim iz Kicka, a ne iz skripte, pa se novi pojavi sam; automatsko preuzimanje pokupi sve koji su spremni, jedan za drugim u istom otvaranju kovčega, i oni se ne računaju u niz. I uz uključeno polje za potvrdu, ono što ispadne iz sezonskog kovčega uz to se označi kao viđeno na jezičku „Nagrade“, kao da je bio otvoren, pa ti to Kick tamo više ne raspakuje. I Kickov nedeljni kovčeg —600 minuta tokom nedelje, od ponedeljka do ponedeljka— dobija isto: svoju pločicu, svoje automatsko preuzimanje i svoju traku, i ni on se ne računa u niz. Na jezičku 🔔 svaki od njih uz to ima traku ispod merača niza, samo informativnu: koliko je odgledano, koliko nedostaje i kada se resetuje. Klik na pločicu ili traku kovčega otvara Kickov prozor sa tim kovčegom u prvom planu: dnevni na dnevnom, a onaj iz događaja na njegovom. Kampanje koje su se promenile od poslednjeg puta označava sa 🔔 —u panelu i na samoj kartici—, uz brojač onih koje čekaju i dugme 👁️ koje ih označava kao viđene i vodi te na jezičak kampanja. I klik na karticu u panelu vodi te do njene kampanje na stranici —na jezičak na kome se nalazi, ako to nije onaj ispred tebe—, a po dolasku se panel vraća na tu karticu i nekoliko sekundi je ističe bojom njenog odeljka, da ti ne promakne. I dnevni niz više nije samo još jedan red: panel crta merač kovčega —uzastopni dani, odgledani minuti, kada se resetuje i da li je bezbedan—, koji ne može da se odbaci dok ne spaseš niz; 👁️ samo utišava zvučni signal i brojač, oglašava se jednom po danu i po periodu, a sa uključenim poljem za potvrdu panel ostaje na tom jezičku dok niz ne bude bezbedan. I kada je niz već očitan, klik na merač otvara prozor kovčega, isto kao njegova pločica: samo otvara, nikada ne preuzima. I pored dana stoji Kickova plava munja sa punjenjima koja su ti ostala: Kick ti dozvoljava da ih potrošiš da odmah vratiš izgubljeni niz, a skripta nikada ne troši nijedno. I na jezičku kampanja, na računaru, dugmad koju Kick stavlja gore na svaku karticu —Učestvuj, Poveži se— spuštaju se pored dugmeta „Više detalja“, kao što ih Kick već raspoređuje na mobilnom. A kanali i kategorija iz prozora „Više detalja“, kao i sva dugmad „Učestvuj“, otvaraju se u novom jezičku, da spisak kampanja ostane tamo gde je bio. U tom istom prozoru svaki kanal koji učestvuje ima oznaku da li je uživo —zelenu sa brojem gledalaca, sivu ako ne emituje igru kampanje, upitnik ako nije moglo da se utvrdi— a spisak se sam ređa: prvo oni koji emituju, od najviše do najmanje gledalaca, a zatim ostali abecednim redom; ponovo se proverava svakog minuta dok je prozor otvoren. Samo na jezičku otvorenih kampanja: na predstojećim i zatvorenim prozor ostaje onakav kakvim ga Kick crta, bez oznaka i bez upita.",
				scriptInfoAuthor: "Autor:",
				scriptInfoLanguages: "Jezici:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privatnost:",
				scriptInfoPrivacyText: "Tvoje ključne reči i podešavanja čuvaju se samo u tvom pregledaču. Upiti o dropovima i inventaru idu isključivo na Kickov API (web.kick.com, kick.com) i koriste tvoju sopstvenu sesiju; token se drži u memoriji i nikada se ne čuva na disku. Nema uključenih trećih strana i ništa se ne šalje autoru skripte.",
				liveBadgeOffline: "Van mreže",
				liveTipLive: "Uživo · gledaoci: {n}",
				liveTipOffline: "Ne emituje igru ove kampanje",
				liveTipUnknown: "Nije moguće utvrditi da li je uživo",
				liveTipChecking: "Proverava se da li je uživo…",

				readingApiDrops: "Čitanje promena dropova iz API-ja...",
				earnedUnclaimed: "osvojeno, još nije preuzeto",
				urgentUnclaimed: "za preuzimanje",
				filterPending: "Ima još nešto",
				filterSoon: "Uskoro se zatvara",
				filterUnclaimed: "Nepreuzeto",
				filterQuick: "Nivo ≤ 1 h",
				filterBarHint: "Filtrira samo jezičak otvorenih. Filteri se kombinuju: kartica mora da prođe sve.",
				noResultsFiltered: "Ništa ne prolazi aktivne filtere.",
				clearFilters: "Ukloni filtere",
				negativeKeywordHint: "upiši -reč da je isključiš",
				sortLabel: "Redosled:",
				sortUrgent: "Što se pre zatvara",
				sortCheapest: "Najjeftinije",
				sortCheapestHint: "Ređa po onome što od tebe traži najmanje da nešto dobiješ. ⏱ na kartici je druga računica: koliko košta da uzmeš sve.",
				remainingToFinish: "koliko ti nedostaje da odavde odneseš sve",
				noInventoryData: "Nema inventara: ne zna se šta je preuzeto ni koliko je odgledano.",
				noApiData: "API kampanja nije odgovorio: nedostaju predstojeće, zatvorene i ono što traži svaka nagrada.",
				dailyStreakReminder: "Dnevna nagrada: odgledano {done} od {total} min. Nemoj da izgubiš današnji niz.",
				streakLabel: "Niz",
				streakResetsIn: "resetuje se za {t}",
				streakSafe: "danas bezbedan",
				streakAtRisk: "danas u opasnosti",
				streakRead: "Klikni da očitaš svoj niz: otvara i zatvara Kickov kovčeg, koji ga donosi",
				streakRecharges: "Punjenja niza: {n}. Ako izgubiš niz, Kick ti dozvoljava da ih potrošiš, odmah ga vratiš i nastaviš tamo gde je stao",
				streakSilence: "Utišaj upozorenje. Merač ostaje dok ne spaseš niz, a sutra će se ponovo oglasiti ako i dalje ne bude odrađen",
				urgentClosesIn: "zatvara se za",
				urgentNeed: "nedostaje ti",
				urgentMinimum: "minimalno",
				urgentNoTime: "nema dovoljno vremena",
				claimedInventoryTitle: "Preuzeto",
				shareCopy: "Kopiraj za deljenje",
				collapsePanel: "Sakrij panel",
				expandPanel: "Prikaži panel",
				dailyRewardTitle: "Dnevna nagrada",
				dailyRewardAuto: "Preuzima se sama kada istekne vreme",
				dailyRewardClaim: "Preuzmi",
				shareCopied: "Kopirano",







				timeRemaining: "Preostalo vreme",
				progress: "Napredak",
				rewards: "Nagrade",
				minutesShort: "min",
				dropDetails: "Detalji dropa"
			},
			lt: {

				addKeyword: "Pridėti raktažodį",
				deleteKeywordTooltip: "Spustelėk, kad ištrintum raktažodį",
				deleteKeywordQuestion: "Ištrinti raktažodį \"{kw}\"?",
				editKeywords: "Redaguoti raktažodžius",
				resetKeywords: "Atkurti numatytuosius",
				confirmReset: "Atkurti numatytuosius raktažodžius?",
				keywordsRestored: "Raktažodžiai atkurti. Įkeliama iš naujo...",
				keywordsModified: "Raktažodžiai pakeisti, štai dabartiniai: ",
				reloading: "Įkeliama iš naujo...",
				currentKeywords: "Dabartiniai raktažodžiai (spustelėk vieną, kad ištrintum):",
				noResults: "Nerasta kampanijų, susijusių su tavo raktažodžiais.",
				dropsActive: "Atviri dropai",
				dropsExpired: "Pasibaigę dropai",
				dropsUpcoming: "Būsimi dropai",
				editPrompt: "Raktažodžiai, atskirti kableliais:",
				searching: "Ieškoma",
				reload: "Įkelti dropus iš naujo",
				resetAlerts: "Nustatyti įspėjimus iš naujo",
				confirmResetAlerts: "Nustatyti įspėjimus iš naujo? Visos kampanijos, atitinkančios tavo raktažodžius, vėl bus rodomos kaip naujos (🔔).",
				hideExpired: "Slėpti pasibaigusius/užbaigtus inventoriuje, automatinis dropų atsiėmimas",
				changes_detected: "Aptikta pakeitimų",
				viewed: "Rodyti",
				markAllAsViewed: "Pažymėti visas kaip peržiūrėtas",
				noNotifications: "Įspėjimų nėra",
				accept: "Priimti",
				cancel: "Atšaukti",
				yes: "Taip",
				no: "Ne",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informacija apie skriptą",
				scriptInfoName: "Pavadinimas:",
				scriptInfoVersion: "Versija:",
				scriptInfoDescription: "Aprašymas:",
				scriptInfoDescriptionText: "Pačiame puslapyje paryškina dropų kampanijas, atitinkančias tavo raktažodžius: žaliai kampanijų skirtuke, mėlynai būsimų skirtuke ir raudonai pasibaigusių skirtuke. Skydelis jas išvardija, suskirstęs į atviras, būsimas ir pasibaigusias —visus tris sąrašus vienu metu, nes ima juos iš API: kiekvienas Kick skirtukas rodo tik savo sąrašą, tad skaitant tik tai, kas prieš akis, jų niekada nepamatytum kartu—, su datų intervalu, raktažodžiu, kuris kampaniją rado, ir kiekvienu prizu su jam reikalingomis valandomis. Raktažodis sutampa bet kurioje teksto vietoje, todėl „rage“ randa kampaniją, pavadintą „averageaden $5 Bonus“; kortelės etiketė nurodo, kuris tai buvo, kad nė viena neatsirastų be paaiškinimo kodėl. Prizai, kuriuos jau turi, pažymimi ✓ ir perbraukiami po vieną, o ženklelis, kuriam nieko nebeliko, lieka be savo laiko. Tai, ką jau laimėjai, bet dar neatsiėmei, rodoma atskirai, su 🎁 ir nepritemdyta, nes trūksta tik vieno spustelėjimo, o įspėjimas apie pabaigą juos taip pat skaičiuoja. Tai, kas greitai baigiasi, rodoma pirmiausia: kai prizui, kurio dar neturi, laikas baigiasi greičiau nei per 72 h, jo kortelė nurodo, kiek liko ir kiek dar reikia žiūrėti —raudonai, kai mažiau nei 24 h— arba kad laiko nebeužteks, o tas pats ⏳ atsiduria ir kampanijos kortelėje puslapyje. Būsimos kampanijos taip pat rodo savo prizus ir kiek kainuoja kiekviena pakopa, bet niekada termino: kol kampanija neprasidėjo, skubėti nėra kur, o atgalinis skaičiavimas dieną prieš tik kelia nerimą. O pasibaigusi kampanija, kurią jau atsiėmei visą, nerodoma, nes Kick ją perkelia į atsiimtas: skydelis nerodo eilučių, kurių puslapyje nėra. Raktažodžius galima keisti: spustelėk vieną, kad jį ištrintum, spausk +, kad pridėtum, redaguok juos visus iš karto arba atkurk numatytuosius. Raktažodis, prasidedantis ženklu „-“, atmeta: „-console“ pašalina kampaniją, net jei ją buvo radęs kitas raktažodis, ir kartu nusineša paryškinimą, kortelę ir įspėjimą. O keturi rodinio filtrai sutrumpina atvirų sąrašą, nieko daugiau neliesdami —kas tau dar liko, kas greitai baigiasi, ką jau laimėjai, bet neatsiėmei, ir ką galima gauti per valandą ar greičiau—: jie derinami, ir kortelė turi atitikti juos visus; jie įsimenami, o skirtukas rodo, kiek kortelių matoma iš kiek jų yra. Atvirų sąrašas rikiuojamas pagal tai, kas anksčiau baigiasi, arba pagal tai, kam reikia mažiausiai tavo laiko, kaip pasirinksi. Ir kiekviena atvira kampanija savo kortelėje puslapyje rodo laiką, kurio tau trūksta, kad pasiimtum viską, kas liko —jos brangiausią prizą, nes žiūrėjimo laikas skaičiuojamas kampanijai—, tad kaina matoma tiesiog slenkant. Atviras ir būsimas kampanijas galima nukopijuoti kaip tekstą su 🔗: pavadinimas, datos ir prizai, su nuoroda į skirtuką, kuriame jos yra —atviros ar būsimos—, nes Kick svetainėje kampanija neturi savo adreso. Jei negaunami tavo atsiėmimo ir žiūrėjimo duomenys —be jų nežinoma, ką turi ir kiek peržiūrėjai—, skydelis tai pasako, užuot tylėjęs išjungtais žymėjimais. Ir taip pat, jei kampanijų API neatsako po kelių bandymų: be jo trūksta būsimų, pasibaigusių ir to, ko reikalauja kiekvienas prizas. Kur Kick nupiešia eigos juostą, užvedus pelę parodoma, kiek tiksliai žiūrėjimo laiko tau trūksta, o spustelėjus atidaroma dropo informacija. Atsiimtų skirtuke nupiešiamas atskiras tinklelis, kuris dar rodo, prieš kiek laiko gavai kiekvieną daiktą, ir jis pakeičia Kick sąrašą, kad tas pats nebūtų rodomas du kartus. Žymimasis langelis paslepia tai, kas užbaigta, ir įjungia automatinį atsiėmimą, tiek užbaigtų dropų, tiek dienos prizo skrynios, kurią Kick duoda už transliacijų žiūrėjimą (tai ne dropas): skrynia atidaroma tik tada, kai prizas pasiekiamas, aptinkama nepriklausomai nuo kalbos ir visada tikrinama po dropų, niekada ne tarp jų. Ir atsiima taip pat pasibaigusių skirtuke: kartu su kampanija baigiasi pažanga, o ne tai, ką jau laimėjai, todėl prizas, kurį atrakinai prieš pabaigą, vis dar atsiimamas iš ten. Nebent kampanija reikalauja susieti žaidimo paskyrą, o ji nesusieta: Kick palieka mygtuką aktyvų ir klaidą parodo tik jį paspaudus, todėl ten jis nespaudžiamas, o prizas lieka matomas, kol paskyrą susiesi. Ir tai, kas užbaigta ir paslepiama, apima ir prizą, kurį jau atsiėmei ir kurį Kick palieka puslapyje kaip tuščią plytelę: ar jis atsiimtas, sprendžia tavo atsiėmimo duomenys, o ne puslapio išvaizda. O skrynia taip pat rodoma kaip dar viena to tinklelio plytelė su Kick eigos juosta: žiūrėjimo minutės, kurių jai trūksta —užvedus pelę jos parodomos, o spustelėjus atidaromas skrynios langas nieko neatsiimant—, tai, kad ji bus atsiimta savaime pasiekus pabaigą, ir —kai tik ją bus galima atsiimti— mygtukas, kuris ją atsiima ir palieka atvertą Kick rezultatą. Ir tik šiandienė: pasibaigus dienos laikotarpiui, plytelė dingsta, kol ateina naujas iššūkis. O jei Kick šalia dienos skrynios turi ir renginio skrynią —kaip Helovino—, ji rodoma kaip dar viena plytelė su savo pavadinimu, minutėmis ir savo animuota skrynia, paimta iš Kick, o ne iš skripto, todėl nauja atsiranda savaime; automatinis atsiėmimas surenka visas paruoštas, vieną po kitos tame pačiame skrynios atidaryme, ir jos neįskaičiuojamos į seriją. Ir pažymėjus langelį tai, kas iškrenta iš sezoninės skrynios, dar pažymima kaip matyta skirtuke „Atlygiai“, lyg jis būtų atidarytas, todėl Kick tau to ten nebeišpakuoja. O savaitinė Kick skrynia —600 minučių per savaitę, nuo pirmadienio iki pirmadienio— gauna tą patį: savo plytelę, automatinį atsiėmimą ir juostą, ir taip pat neįskaičiuojama į seriją. Skirtuke 🔔 kiekviena iš jų dar turi juostą po serijos matuokliu, tik informacinę: kiek peržiūrėjai, kiek liko ir kada atsinaujina. Spustelėjus skrynios plytelę ar juostą atidaromas Kick langas, kurio priekyje būtent ta skrynia: dienos skrynia — dienos skrynioje, o renginio — savojoje. Kampanijas, kurios pasikeitė nuo paskutinio karto, pažymi 🔔 —skydelyje ir pačioje kortelėje—, su laukiančių skaičiumi ir mygtuku 👁️, kuris jas pažymi kaip peržiūrėtas ir nuveda tave į kampanijų skirtuką. O spustelėjus skydelio kortelę, tave nukelia į jos kampaniją puslapyje —į skirtuką, kuriame ji yra, jei tai ne tas, kurį matai—, o atvykus skydelis grįžta prie tos kortelės ir kelioms sekundėms ją paryškina jos skilties spalva, kad neišleistum jos iš akių. O dienos serija nebėra tik dar viena eilutė: skydelis nupiešia skrynios matuoklį —dienos iš eilės, peržiūrėtos minutės, kada atsinaujina ir ar ji saugi—, kurio negalima atmesti, kol serijos neišgelbėsi; 👁️ tik nutildo pyptelėjimą ir skaičių, signalas skamba kartą per dieną ir per laikotarpį, o pažymėjus langelį skydelis lieka tame skirtuke, kol serija bus saugi. O kai serija jau nuskaityta, spustelėjus matuoklį atidaromas skrynios langas, kaip ir paspaudus jos plytelę: tik atidaro, niekada neatsiima. O šalia dienų yra mėlynas Kick žaibas su likusiais įkrovimais: Kick leidžia juos išleisti, kad iškart atkurtum prarastą seriją, o skriptas niekada neišleidžia nė vieno. O kampanijų skirtuke, kompiuteryje, mygtukai, kuriuos Kick deda kiekvienos kortelės viršuje —Dalyvauk, Prijungti—, nusileidžia šalia „Daugiau informacijos“, kaip Kick juos jau išdėsto telefone. O kanalai ir kategorija iš lango „Daugiau informacijos“, taip pat visi „Dalyvauk“ atsidaro naujame skirtuke, kad kampanijų sąrašas liktų ten, kur jį palikai. Tame pačiame lange kiekvienas dalyvaujantis kanalas turi žymę, ar jis transliuoja tiesiogiai —žalią su žiūrovų skaičiumi, pilką, jei netransliuoja kampanijos žaidimo, klaustuką, jei nepavyko nustatyti— o sąrašas surikiuojamas savaime: pirmiausia transliuojantys, nuo daugiausiai iki mažiausiai žiūrovų, paskui kiti abėcėlės tvarka; jis vėl tikrinamas kas minutę, kol langas atidarytas. Tik atvirų kampanijų skirtuke: būsimų ir pasibaigusių skirtukuose langas lieka toks, kokį jį nupiešia Kick, be žymių ir be užklausų.",
				scriptInfoAuthor: "Autorius:",
				scriptInfoLanguages: "Kalbos:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privatumas:",
				scriptInfoPrivacyText: "Tavo raktažodžiai ir nustatymai saugomi tik tavo naršyklėje. Dropų ir inventoriaus užklausos siunčiamos tik į paties Kick API (web.kick.com, kick.com), naudojant tavo paties sesiją; prieigos raktas laikomas atmintyje ir niekada neįrašomas į diską. Jokios trečiosios šalys nedalyvauja, ir skripto autoriui nieko nesiunčiama.",
				liveBadgeOffline: "Ne eteryje",
				liveTipLive: "Tiesiogiai · žiūrovų: {n}",
				liveTipOffline: "Netransliuoja šios kampanijos žaidimo",
				liveTipUnknown: "Nepavyko nustatyti, ar transliuoja tiesiogiai",
				liveTipChecking: "Tikrinama, ar transliuoja tiesiogiai…",

				readingApiDrops: "Skaitomi dropų pakeitimai iš API...",
				earnedUnclaimed: "laimėta, dar neatsiimta",
				urgentUnclaimed: "laukia atsiėmimo",
				filterPending: "Dar kažkas liko",
				filterSoon: "Greitai baigiasi",
				filterUnclaimed: "Neatsiimta",
				filterQuick: "Pakopa ≤ 1 h",
				filterBarHint: "Filtruoja tik atvirų skirtuką. Filtrai derinami: kortelė turi atitikti juos visus.",
				noResultsFiltered: "Niekas neatitinka aktyvių filtrų.",
				clearFilters: "Išvalyti filtrus",
				negativeKeywordHint: "įrašyk -žodis, kad atmestum",
				sortLabel: "Rikiavimas:",
				sortUrgent: "Kas anksčiau baigiasi",
				sortCheapest: "Pigiausia",
				sortCheapestHint: "Rikiuoja pagal tai, ko reikia mažiausiai, kad ką nors gautum. ⏱ kortelėje yra kitas skaičiavimas: kiek kainuoja pasiimti viską.",
				remainingToFinish: "kiek dar trūksta, kad pasiimtum viską iš čia",
				noInventoryData: "Nėra inventoriaus: nežinoma, kas atsiimta ir kiek peržiūrėta.",
				noApiData: "Kampanijų API neatsakė: trūksta būsimų, pasibaigusių ir to, ko reikalauja kiekvienas prizas.",
				dailyStreakReminder: "Dienos prizas: peržiūrėta {done} iš {total} min. Neprarask šiandienos serijos.",
				streakLabel: "Serija",
				streakResetsIn: "atsinaujina po {t}",
				streakSafe: "šiandien saugi",
				streakAtRisk: "šiandien pavojuje",
				streakRead: "Spustelėk, kad nuskaitytum savo seriją: atidaro ir uždaro Kick skrynią, kuri ją ir pateikia",
				streakRecharges: "Serijos įkrovimai: {n}. Jei prarasi seriją, Kick leidžia juos išleisti, kad iškart ją atkurtum ir tęstum nuo ten, kur ji nutrūko",
				streakSilence: "Nutildyti įspėjimą. Matuoklis lieka, kol išgelbėsi seriją, ir rytoj vėl suskambės, jei ji vis dar nebus įvykdyta",
				urgentClosesIn: "baigiasi po",
				urgentNeed: "dar trūksta",
				urgentMinimum: "minimaliai",
				urgentNoTime: "laiko nebeužteks",
				claimedInventoryTitle: "Atsiimta",
				shareCopy: "Kopijuoti dalijimuisi",
				collapsePanel: "Slėpti skydelį",
				expandPanel: "Rodyti skydelį",
				dailyRewardTitle: "Dienos prizas",
				dailyRewardAuto: "Atsiimamas savaime, kai baigiasi laikas",
				dailyRewardClaim: "Atsiimti",
				shareCopied: "Nukopijuota",







				timeRemaining: "Liko laiko",
				progress: "Pažanga",
				rewards: "Prizai",
				minutesShort: "min",
				dropDetails: "Dropo informacija"
			},
			lv: {

				addKeyword: "Pievienot atslēgvārdu",
				deleteKeywordTooltip: "Noklikšķini, lai dzēstu atslēgvārdu",
				deleteKeywordQuestion: "Dzēst atslēgvārdu \"{kw}\"?",
				editKeywords: "Rediģēt atslēgvārdus",
				resetKeywords: "Atjaunot noklusējumu",
				confirmReset: "Atjaunot noklusējuma atslēgvārdus?",
				keywordsRestored: "Atslēgvārdi atjaunoti. Notiek pārlāde...",
				keywordsModified: "Atslēgvārdi ir mainīti, lūk, pašreizējie: ",
				reloading: "Notiek pārlāde...",
				currentKeywords: "Pašreizējie atslēgvārdi (noklikšķini uz kāda, lai to dzēstu):",
				noResults: "Netika atrasta neviena kampaņa, kas saistīta ar taviem atslēgvārdiem.",
				dropsActive: "Atvērtie dropi",
				dropsExpired: "Beigušies dropi",
				dropsUpcoming: "Gaidāmie dropi",
				editPrompt: "Atslēgvārdi, atdalīti ar komatu:",
				searching: "Meklē",
				reload: "Pārlādēt dropus",
				resetAlerts: "Atiestatīt brīdinājumus",
				confirmResetAlerts: "Atiestatīt brīdinājumus? Visas kampaņas, kas atbilst taviem atslēgvārdiem, atkal parādīsies kā jaunas (🔔).",
				hideExpired: "Slēpt beigušos/pabeigtos inventārā, automātiska dropu saņemšana",
				changes_detected: "Konstatētas izmaiņas",
				viewed: "Rādīt",
				markAllAsViewed: "Atzīmēt visas kā skatītas",
				noNotifications: "Nav brīdinājumu",
				accept: "Pieņemt",
				cancel: "Atcelt",
				yes: "Jā",
				no: "Nē",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Informācija par skriptu",
				scriptInfoName: "Nosaukums:",
				scriptInfoVersion: "Versija:",
				scriptInfoDescription: "Apraksts:",
				scriptInfoDescriptionText: "Pašā lapā izceļ dropu kampaņas, kas atbilst taviem atslēgvārdiem: zaļā krāsā kampaņu cilnē, zilā gaidāmo cilnē un sarkanā beigušos cilnē. Panelis tās uzskaita, sadalot atvērtajās, gaidāmajās un beigušajās —visus trīs sarakstus reizē, jo ņem tos no API: katra Kick cilne rāda tikai savu sarakstu, tāpēc, lasot tikai to, kas ir priekšā, tos nekad neredzētu kopā—, ar datumu intervālu, atslēgvārdu, kas kampaņu atrada, un katru balvu ar tai vajadzīgajām stundām. Atslēgvārds sakrīt jebkurā teksta vietā, tāpēc “rage” atrod kampaņu ar nosaukumu “averageaden $5 Bonus”; kartītes birka pasaka, kurš tas bija, lai neviena neparādītos bez paskaidrojuma, kāpēc. Balvas, kas tev jau ir, tiek atzīmētas ar ✓ un pārsvītrotas pa vienai, un nozīmīte, kurai nekas vairs nav atlicis, paliek bez sava laika. Tas, ko jau nopelnīji, bet nesaņēmi, tiek rādīts atsevišķi, ar 🎁 un neaptumšots, jo trūkst tikai viena klikšķa, un arī brīdinājums par beigām tos ieskaita. Tas, kas drīz beidzas, ir pirmajā vietā: kad balvai, kuras tev vēl nav, laiks beidzas ātrāk nekā pēc 72 h, tās kartīte pasaka, cik atlicis un cik vēl jānoskatās —sarkanā krāsā, ja mazāk par 24 h— vai ka laika vairs nepietiks, un tas pats ⏳ nonāk arī kampaņas kartītē lapā. Gaidāmās kampaņas arī rāda savas balvas un cik maksā katra pakāpe, bet nekad termiņu: pirms kampaņa atveras, nekas nesteidzas, un atpakaļskaitīšana dienu iepriekš tikai satrauc. Un beigusies kampaņa, kuru jau saņēmi pilnībā, netiek rādīta, jo Kick to pārvieto uz saņemtajām: panelis nerāda rindas, kuru lapā nav. Atslēgvārdus var rediģēt: noklikšķini uz kāda, lai to dzēstu, spied +, lai pievienotu, rediģē tos visus vienuviet vai atjauno noklusējuma vārdus. Atslēgvārds, kas sākas ar “-”, izslēdz: “-console” izmet kampaņu pat tad, ja to bija atradis cits atslēgvārds, un līdzi aiznes izcēlumu, kartīti un brīdinājumu. Un četri skata filtri saīsina atvērto sarakstu, neko citu neaizskarot —to, kas tev vēl trūkst, to, kas drīz beidzas, to, ko jau nopelnīji, bet nesaņēmi, un to, ko var iegūt stundas laikā vai ātrāk—: tie tiek apvienoti, un kartītei jāatbilst tiem visiem; tie tiek atcerēti, un cilne pasaka, cik kartīšu redzams no visām, kas tur ir. Atvērto sarakstu var kārtot pēc tā, kas beidzas agrāk, vai pēc tā, kas no tevis prasa vismazāk laika, pēc izvēles. Un katra atvērtā kampaņa savā kartītē lapā rāda laiku, kas tev trūkst, lai paņemtu visu atlikušo —tās dārgāko balvu, jo noskatītais laiks tiek skaitīts par kampaņu—, tāpēc izmaksas redzamas jau ritinot. Atvērtās un gaidāmās kampaņas var nokopēt kā tekstu ar 🔗: nosaukums, datumi un balvas, ar saiti uz cilni, kurā tās atrodas —atvērtās vai gaidāmās—, jo Kick vietnē kampaņai nav savas adreses. Ja tavi saņemšanas un skatīšanās dati nepienāk —bez tiem nav zināms, kas tev ir un cik ir noskatīts—, panelis to pasaka, nevis klusē ar izslēgtām atzīmēm. Un tāpat, ja kampaņu API neatbild pēc vairākiem mēģinājumiem: bez tā trūkst gaidāmo, beigušos un tā, ko prasa katra balva. Kur Kick zīmē norises joslu, uzbīdot peli, redzams, cik tieši skatīšanās laika tev trūkst, un, noklikšķinot uz tās, atveras dropa informācija. Saņemto cilnē tiek uzzīmēts savs režģis, kas turklāt rāda, cik sen ieguvi katru lietu, un tas aizstāj Kick sarakstu, lai to pašu nerādītu divreiz. Izvēles rūtiņa paslēpj pabeigto un ieslēdz automātisko saņemšanu gan pabeigtajiem dropiem, gan dienas balvas lādei, ko Kick dod par straumju skatīšanos (tā nav drops): lāde tiek atvērta tikai tad, kad balva ir pieejama, tiek noteikta neatkarīgi no valodas un vienmēr tiek pārbaudīta pēc dropiem, nekad starp tiem. Un tā saņem arī beigušos cilnē: līdz ar kampaņu beidzas progress, nevis tas, ko jau nopelnīji, tāpēc balva, kuru atbloķēji pirms beigām, joprojām tiek saņemta no turienes. Ja vien kampaņa neprasa sasaistīt spēles kontu un tas nav sasaistīts: Kick atstāj pogu aktīvu un kļūdu parāda tikai pēc nospiešanas, tāpēc tur tā netiek spiesta, un balva paliek redzama, līdz tu kontu sasaisti. Un pabeigtais, ko tā paslēpj, ietver arī balvu, kuru jau saņēmi un kuru Kick atstāj lapā kā tukšu flīzi: to, ka tā ir saņemta, nosaka tavi saņemšanas dati, nevis lapas izskats. Un lāde turklāt parādās kā vēl viena šī režģa flīze ar Kick norises joslu: skatīšanās minūtes, kas tai vēl trūkst —uzbīdot peli, tās redzamas, un klikšķis atver lādes logu, neko nesaņemot—, tas, ka tā tiks saņemta pati, kad sasniegs beigas, un —tiklīdz to varēs saņemt— poga, kas to saņem un atstāj atvērtu Kick rezultātu. Un tikai šodienas: kad dienas periods beidzas, flīze pazūd, līdz pienāk jaunais izaicinājums. Un, ja Kick blakus dienas lādei ir arī pasākuma lāde —kā Helovīna lāde—, tā parādās kā vēl viena flīze ar savu nosaukumu, savām minūtēm un savu animēto lādi, kas ņemta no Kick, nevis no skripta, tāpēc jauna parādās pati; automātiskā saņemšana savāc visas gatavās, vienu pēc otras tajā pašā lādes atvēršanā, un tās netiek ieskaitītas sērijā. Un ar atzīmētu rūtiņu tas, kas izkrīt no sezonas lādes, turklāt tiek atzīmēts kā redzēts cilnē Balvas, it kā šī cilne būtu atvērta, tāpēc Kick tur to tev vairs neizsaiņo. Un Kick iknedēļas lāde —600 minūtes nedēļas laikā, no pirmdienas līdz pirmdienai— saņem to pašu: savu flīzi, savu automātisko saņemšanu un savu joslu, un arī tā netiek ieskaitīta sērijā. Cilnē 🔔 katrai no tām turklāt ir josla zem sērijas mērītāja, tikai informatīva: cik noskatīts, cik vēl trūkst un kad tā atiestatās. Noklikšķinot uz lādes flīzes vai joslas, atveras Kick logs ar šo lādi priekšplānā: dienas lāde dienas lādē, pasākuma lāde savējā. Kampaņas, kas mainījušās kopš pēdējās reizes, tiek atzīmētas ar 🔔 —panelī un pašā kartītē—, ar gaidošo skaitītāju un pogu 👁️, kas tās atzīmē kā redzētas un aizved tevi uz kampaņu cilni. Un, noklikšķinot uz paneļa kartītes, tu nonāc pie tās kampaņas lapā —cilnē, kurā tā atrodas, ja tā nav tā, kas ir priekšā—, un pēc ierašanās panelis atgriežas pie šīs kartītes un dažas sekundes to izceļ ar tās sadaļas krāsu, lai tu to nepazaudētu no redzesloka. Un dienas sērija vairs nav tikai vēl viena rinda: panelis uzzīmē lādes mērītāju —dienas pēc kārtas, noskatītās minūtes, kad tā atiestatās un vai tā ir drošībā—, ko nevar aizvērt, kamēr sērija nav izglābta; 👁️ tikai apklusina pīkstienu un skaitītāju, signāls skan reizi dienā katrā periodā, un ar atzīmētu rūtiņu panelis paliek šajā cilnē, līdz sērija ir drošībā. Un, kad sērija jau nolasīta, noklikšķinot uz mērītāja, atveras lādes logs, tāpat kā ar tās flīzi: tikai atver, nekad nesaņem. Un blakus dienām ir Kick zilais zibens ar atlikušajām uzlādēm: Kick ļauj tās iztērēt, lai uzreiz atgūtu zaudētu sēriju, un skripts nekad neiztērē nevienu. Un kampaņu cilnē, datorā, pogas, ko Kick liek katras kartītes augšā —Piedalies, Savienot—, pārvietojas uz leju blakus “Vairāk informācijas”, kā Kick tās jau izkārto telefonā. Un kanāli un kategorija no loga “Vairāk informācijas”, kā arī visas pogas “Piedalies” atveras jaunā cilnē, lai kampaņu saraksts paliktu tur, kur to atstāji. Tajā pašā logā katram kanālam, kas piedalās, ir atzīme, vai tas ir tiešraidē —zaļa ar skatītāju skaitu, pelēka, ja tas netranslē kampaņas spēli, jautājuma zīme, ja to neizdevās noskaidrot— un saraksts sakārtojas pats: vispirms tie, kas translē, no visvairāk līdz vismazāk skatītājiem, pēc tam pārējie alfabētiskā secībā; tas tiek pārbaudīts atkal ik minūti, kamēr logs ir atvērts. Tikai atvērto kampaņu cilnē: gaidāmo un beigušos cilnēs logs paliek tāds, kādu to zīmē Kick, bez atzīmēm un bez vaicājumiem.",
				scriptInfoAuthor: "Autors:",
				scriptInfoLanguages: "Valodas:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privātums:",
				scriptInfoPrivacyText: "Tavi atslēgvārdi un iestatījumi tiek glabāti tikai tavā pārlūkā. Dropu un inventāra vaicājumi tiek sūtīti tikai uz paša Kick API (web.kick.com, kick.com), izmantojot tavu paša sesiju; marķieris tiek turēts atmiņā un nekad netiek saglabāts diskā. Nav iesaistītas trešās puses, un skripta autoram nekas netiek sūtīts.",
				liveBadgeOffline: "Bezsaistē",
				liveTipLive: "Tiešraidē · skatītāji: {n}",
				liveTipOffline: "Netranslē šīs kampaņas spēli",
				liveTipUnknown: "Neizdevās noskaidrot, vai ir tiešraidē",
				liveTipChecking: "Pārbauda, vai ir tiešraidē…",

				readingApiDrops: "Nolasa dropu izmaiņas no API...",
				earnedUnclaimed: "nopelnīts, vēl nav saņemts",
				urgentUnclaimed: "gaida saņemšanu",
				filterPending: "Vēl kaut kas atlicis",
				filterSoon: "Drīz beidzas",
				filterUnclaimed: "Nesaņemts",
				filterQuick: "Pakāpe ≤ 1 h",
				filterBarHint: "Filtrē tikai atvērto cilni. Filtri tiek apvienoti: kartītei jāatbilst tiem visiem.",
				noResultsFiltered: "Nekas neatbilst aktīvajiem filtriem.",
				clearFilters: "Notīrīt filtrus",
				negativeKeywordHint: "ieraksti -vārds, lai izslēgtu",
				sortLabel: "Kārtot:",
				sortUrgent: "Kas beidzas agrāk",
				sortCheapest: "Lētākais",
				sortCheapestHint: "Kārto pēc tā, kas prasa vismazāk, lai kaut ko iegūtu. ⏱ uz kartītes ir cits aprēķins: cik maksā paņemt visu.",
				remainingToFinish: "cik vēl trūkst, lai paņemtu no šejienes visu",
				noInventoryData: "Nav inventāra: nav zināms, kas ir saņemts un cik ir noskatīts.",
				noApiData: "Kampaņu API neatbildēja: trūkst gaidāmo, beigušos un tā, ko prasa katra balva.",
				dailyStreakReminder: "Dienas balva: noskatītas {done} no {total} min. Nepazaudē šodienas sēriju.",
				streakLabel: "Sērija",
				streakResetsIn: "atiestatās pēc {t}",
				streakSafe: "šodien drošībā",
				streakAtRisk: "šodien apdraudēta",
				streakRead: "Noklikšķini, lai nolasītu savu sēriju: atver un aizver Kick lādi, kas to atnes",
				streakRecharges: "Sērijas uzlādes: {n}. Ja pazaudē sēriju, Kick ļauj tās iztērēt, lai uzreiz to atjaunotu un turpinātu no vietas, kur tā pārtrūka",
				streakSilence: "Apklusināt brīdinājumu. Mērītājs paliek, līdz izglābsi sēriju, un rīt atkal atskanēs, ja tā joprojām nebūs izpildīta",
				urgentClosesIn: "beidzas pēc",
				urgentNeed: "vēl trūkst",
				urgentMinimum: "minimāli",
				urgentNoTime: "laika nepietiks",
				claimedInventoryTitle: "Saņemtie",
				shareCopy: "Kopēt kopīgošanai",
				collapsePanel: "Paslēpt paneli",
				expandPanel: "Rādīt paneli",
				dailyRewardTitle: "Dienas balva",
				dailyRewardAuto: "Tiek saņemta automātiski, kad laiks beidzas",
				dailyRewardClaim: "Saņemt",
				shareCopied: "Nokopēts",







				timeRemaining: "Atlikušais laiks",
				progress: "Norise",
				rewards: "Balvas",
				minutesShort: "min",
				dropDetails: "Dropa informācija"
			},
			ms: {

				addKeyword: "Tambah Kata Kunci",
				deleteKeywordTooltip: "Klik untuk memadam kata kunci",
				deleteKeywordQuestion: "Padam kata kunci \"{kw}\"?",
				editKeywords: "Sunting Kata Kunci",
				resetKeywords: "Pulihkan Lalai",
				confirmReset: "Pulihkan kata kunci lalai?",
				keywordsRestored: "Kata kunci dipulihkan. Memuat semula...",
				keywordsModified: "Kata kunci telah diubah, ini yang terkini: ",
				reloading: "Memuat semula...",
				currentKeywords: "Kata kunci semasa (klik satu untuk memadamnya):",
				noResults: "Tiada kempen berkaitan kata kunci anda ditemui.",
				dropsActive: "Drop Dibuka",
				dropsExpired: "Drop Ditutup",
				dropsUpcoming: "Drop Akan Datang",
				editPrompt: "Kata kunci dipisahkan dengan koma:",
				searching: "Mencari",
				reload: "Muat semula drop",
				resetAlerts: "Tetapkan semula amaran",
				confirmResetAlerts: "Tetapkan semula amaran? Semua kempen yang sepadan dengan kata kunci anda akan muncul semula sebagai baharu (🔔).",
				hideExpired: "Sembunyikan yang ditutup/selesai daripada inventori, tuntut drop secara automatik",
				changes_detected: "Perubahan dikesan",
				viewed: "Tunjukkan",
				markAllAsViewed: "Tandakan semua sebagai dilihat",
				noNotifications: "Tiada amaran",
				accept: "Terima",
				cancel: "Batal",
				yes: "Ya",
				no: "Tidak",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Maklumat Skrip",
				scriptInfoName: "Nama:",
				scriptInfoVersion: "Versi:",
				scriptInfoDescription: "Penerangan:",
				scriptInfoDescriptionText: "Menyerlahkan pada halaman itu sendiri kempen drop yang sepadan dengan kata kunci anda: hijau dalam tab kempen, biru dalam tab akan datang dan merah dalam tab ditutup. Panel menyenaraikannya dalam kumpulan dibuka, akan datang dan ditutup —ketiga-tiga senarai serentak, kerana ia mengambilnya daripada API: setiap tab Kick hanya menunjukkan senarainya sendiri, jadi jika hanya membaca apa yang ada di depan mata, ketiga-tiganya tidak akan kelihatan bersama—, berserta julat tarikh, kata kunci yang menemuinya dan setiap ganjaran dengan jam yang diperlukannya. Kata kunci sepadan di mana-mana bahagian teks, jadi “rage” menemui kempen bernama “averageaden $5 Bonus”; label pada kad memberitahu kata kunci yang mana, supaya tiada kempen muncul tanpa penjelasan sebabnya. Ganjaran yang sudah anda miliki ditanda ✓ dan dipotong, satu demi satu, dan lencana yang tiada lagi baki tidak lagi menunjukkan masanya. Apa yang sudah anda peroleh tetapi belum dikutip diasingkan, dengan 🎁 dan tanpa dimalapkan, kerana hanya perlu satu klik, dan amaran penutupan juga mengiranya. Yang hampir ditutup didahulukan: apabila masa bagi ganjaran yang belum anda miliki tinggal kurang daripada 72 h, kadnya menunjukkan baki masa dan berapa lama lagi anda perlu menonton —merah jika kurang daripada 24 h— atau bahawa masa sudah tidak cukup, dan ⏳ yang sama turut muncul pada kad kempen di halaman. Kempen akan datang juga memaparkan ganjarannya dan kos setiap peringkat, tetapi tidak pernah tarikh akhir: sebelum dibuka tiada apa yang mendesak, dan kiraan detik sehari sebelumnya hanya menimbulkan panik. Dan kempen ditutup yang sudah anda tuntut sepenuhnya tidak disenaraikan, kerana Kick memindahkannya ke tab dituntut: panel tidak menunjukkan baris yang tiada pada halaman. Kata kunci boleh disunting: klik satu untuk memadamnya, + untuk menambah, sunting semuanya sekali gus atau pulihkan yang lalai. Kata kunci yang bermula dengan “-” mengecualikan: “-console” menyingkirkan kempen walaupun kata kunci lain telah menemuinya, dan turut membawa pergi serlahan, kad dan amarannya. Dan empat penapis paparan memendekkan senarai dibuka tanpa menyentuh apa-apa lagi —apa yang masih berbaki, apa yang hampir ditutup, apa yang sudah anda peroleh tetapi belum dikutip, dan apa yang boleh didapati dalam sejam atau kurang—: penapis digabungkan, dan kad mesti melepasi kesemuanya; penapis diingati, dan tab menunjukkan berapa kad yang kelihatan daripada jumlah keseluruhan. Senarai dibuka boleh disusun mengikut yang ditutup dahulu atau yang paling sedikit memerlukan masa anda, mengikut pilihan. Dan setiap kempen dibuka memaparkan pada kadnya sendiri di halaman masa yang masih anda perlukan untuk mengambil semua yang berbaki —ganjarannya yang paling mahal, kerana masa tontonan dikira bagi setiap kempen—, jadi kosnya kelihatan semasa menatal. Kempen dibuka dan akan datang boleh disalin sebagai teks dengan 🔗: tajuk, tarikh dan ganjaran, berserta pautan ke tab tempatnya berada —dibuka atau akan datang—, kerana dalam Kick sesebuah kempen tidak mempunyai alamatnya sendiri. Jika data tuntutan dan tontonan anda tidak sampai —tanpanya tidak diketahui apa yang anda miliki atau berapa lama anda sudah menonton—, panel akan memberitahunya dan bukannya berdiam diri dengan tanda yang dimatikan. Dan begitu juga jika API kempen tidak menjawab selepas beberapa cubaan semula: tanpanya, kempen akan datang, yang ditutup dan keperluan setiap ganjaran tiada. Di mana sahaja Kick melukis bar kemajuan, meletakkan tetikus di atasnya menunjukkan dengan tepat berapa lama masa tontonan yang anda perlukan lagi, dan mengkliknya membuka butiran drop. Dalam tab dituntut, grid tersendiri dilukis yang turut menunjukkan sudah berapa lama anda mendapat setiap item, dan ia menggantikan senarai Kick supaya perkara yang sama tidak dipaparkan dua kali. Kotak semak menyembunyikan yang sudah selesai dan menghidupkan tuntutan automatik, bagi drop yang sudah tamat dan juga peti ganjaran harian yang diberi Kick kerana menonton strim (yang bukan drop): peti hanya dibuka apabila ganjaran tersedia, dikesan tanpa bergantung pada bahasa dan sentiasa disemak selepas drop, tidak pernah di tengah-tengahnya. Dan ia juga menuntut dalam tab ditutup: yang tamat bersama kempen ialah kemajuannya, bukan apa yang sudah anda peroleh, jadi ganjaran yang anda buka kunci sebelum penutupan masih dituntut dari situ. Kecuali jika kempen meminta akaun permainan dipautkan dan akaun itu belum dipautkan: Kick membiarkan butang aktif dan hanya memberi ralat apabila ditekan, jadi di situ butang tidak ditekan, dan ganjaran kekal kelihatan sehingga anda memautkannya. Dan yang selesai yang disembunyikannya termasuk ganjaran yang sudah anda tuntut, yang Kick tinggalkan pada halaman sebagai jubin kosong: yang menentukan sama ada ia sudah dituntut ialah data tuntutan anda, bukan rupa halaman. Dan peti itu juga muncul sebagai satu lagi jubin dalam grid tersebut, dengan bar kemajuan Kick: minit tontonan yang masih diperlukannya —meletakkan tetikus di atasnya menunjukkannya, dan satu klik membuka tetingkap peti tanpa menuntut apa-apa—, bahawa ia akan dituntut sendiri apabila sampai ke penghujung, dan —sebaik sahaja boleh dikutip— butang yang mengutipnya dan membiarkan hasil Kick terbuka. Dan hanya untuk hari ini: apabila tempoh hari itu ditutup, jubin hilang sehingga cabaran baharu tiba. Dan jika Kick ada peti acara selain peti harian —seperti peti Halloween—, ia muncul sebagai satu lagi jubin dengan namanya, minitnya dan peti beranimasinya sendiri, diambil daripada Kick dan bukan daripada skrip, jadi peti baharu muncul dengan sendirinya; tuntutan automatik mengutip semua yang sudah sedia, satu demi satu dalam pembukaan peti yang sama, dan peti ini tidak dikira untuk rentetan. Dan dengan kotak semak ditanda, apa yang dijatuhkan oleh peti musim turut ditanda sebagai dilihat dalam Ganjaran, seolah-olah anda telah membuka tab itu, jadi Kick tidak lagi membuka bungkusannya untuk anda di sana. Dan peti mingguan Kick —600 minit sepanjang minggu, dari Isnin ke Isnin— mendapat perkara yang sama: jubinnya, tuntutan automatiknya dan jalurnya, dan ia juga tidak dikira untuk rentetan. Dalam tab 🔔, setiap satu turut mempunyai jalur di bawah meter rentetan, sebagai maklumat sahaja: berapa banyak yang sudah ditonton, berapa yang berbaki dan bila ia ditetapkan semula. Mengklik jubin atau jalur sesebuah peti membuka tetingkap Kick dengan peti itu di hadapan: peti harian pada peti harian dan peti acara pada petinya sendiri. Kempen yang berubah sejak kali terakhir ditanda dengan 🔔 —dalam panel dan pada kad itu sendiri—, berserta kiraan yang belum dilihat dan butang 👁️ yang menandakannya sebagai sudah dilihat dan membawa anda ke tab kempen. Dan mengklik kad dalam panel membawa anda ke kempennya di halaman —ke tab tempatnya berada, jika bukan tab yang sedang anda lihat—, dan apabila tiba, panel kembali ke kad itu dan menyerlahkannya selama beberapa saat dengan warna bahagiannya, supaya anda tidak terlepas pandang. Dan rentetan harian bukan lagi sekadar satu baris: panel melukis meter peti —hari berturut-turut, minit ditonton, bila ia ditetapkan semula dan sama ada ia selamat—, yang tidak boleh ditolak sehingga rentetan diselamatkan; 👁️ hanya menyenyapkan bunyi bip dan kiraan, ia berbunyi sekali sehari bagi setiap tempoh, dan dengan kotak semak ditanda, panel kekal pada tab itu sehingga rentetan selamat. Dan setelah rentetan dibaca, mengklik meter membuka tetingkap peti, sama seperti jubinnya: hanya membuka, tidak pernah menuntut. Dan di sebelah bilangan hari, kilat biru Kick dengan isi semula yang masih ada: Kick membenarkan anda menggunakannya untuk memulihkan serta-merta rentetan yang terputus, dan skrip tidak pernah menggunakan walau satu pun. Dan dalam tab kempen, pada desktop, butang yang Kick letakkan di atas setiap kad —Sertai, Sambung— turun ke sebelah “Lebih butiran”, seperti yang sudah Kick susun pada telefon. Dan saluran serta kategori dalam tetingkap “Lebih butiran”, dan semua butang “Sertai”, dibuka dalam tab baharu, supaya senarai kempen kekal di tempat anda meninggalkannya. Dalam tetingkap yang sama, setiap saluran yang mengambil bahagian mempunyai tanda sama ada ia sedang bersiaran langsung —hijau dengan bilangan penontonnya, kelabu jika tidak sedang menstrim permainan kempen itu, tanda soal jika tidak dapat dipastikan— dan senarai itu tersusun sendiri: yang sedang menstrim dahulu, daripada paling ramai hingga paling sedikit penonton, kemudian yang lain mengikut abjad; ia disemak semula setiap minit selagi tetingkap masih terbuka. Hanya dalam tab kempen dibuka: dalam tab akan datang dan ditutup, tetingkap kekal seperti yang dilukis oleh Kick, tanpa tanda dan tanpa pertanyaan.",
				scriptInfoAuthor: "Pengarang:",
				scriptInfoLanguages: "Bahasa:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Privasi:",
				scriptInfoPrivacyText: "Kata kunci dan tetapan anda disimpan hanya dalam pelayar anda. Pertanyaan drop dan inventori hanya dihantar ke API Kick sendiri (web.kick.com, kick.com) menggunakan sesi anda sendiri; token disimpan dalam memori dan tidak pernah ditulis ke cakera. Tiada pihak ketiga terlibat dan tiada apa-apa dihantar kepada pengarang skrip.",
				liveBadgeOffline: "Luar talian",
				liveTipLive: "Siaran langsung · {n} penonton",
				liveTipOffline: "Tidak sedang menstrim permainan kempen ini",
				liveTipUnknown: "Tidak dapat dipastikan sama ada sedang bersiaran langsung",
				liveTipChecking: "Menyemak sama ada sedang bersiaran langsung…",

				readingApiDrops: "Membaca perubahan drop daripada API...",
				earnedUnclaimed: "diperoleh, belum dituntut",
				urgentUnclaimed: "belum dituntut",
				filterPending: "Masih ada baki",
				filterSoon: "Hampir ditutup",
				filterUnclaimed: "Belum dituntut",
				filterQuick: "Peringkat ≤ 1 h",
				filterBarHint: "Menapis tab dibuka sahaja. Penapis digabungkan: kad mesti melepasi kesemuanya.",
				noResultsFiltered: "Tiada yang melepasi penapis aktif.",
				clearFilters: "Kosongkan penapis",
				negativeKeywordHint: "taip -perkataan untuk mengecualikan",
				sortLabel: "Susunan:",
				sortUrgent: "Yang ditutup dahulu",
				sortCheapest: "Paling murah",
				sortCheapestHint: "Menyusun mengikut yang paling sedikit diperlukan untuk mendapat sesuatu. ⏱ pada kad ialah kiraan lain: kos untuk mengambil semuanya.",
				remainingToFinish: "baki yang anda perlukan untuk mengambil semuanya dari sini",
				noInventoryData: "Tiada inventori: tidak diketahui apa yang sudah anda tuntut atau berapa lama anda sudah menonton.",
				noApiData: "API kempen tidak menjawab: kempen akan datang, yang ditutup dan keperluan setiap ganjaran tiada.",
				dailyStreakReminder: "Ganjaran harian: {done} daripada {total} min sudah ditonton. Jangan putuskan rentetan hari ini.",
				streakLabel: "Rentetan",
				streakResetsIn: "ditetapkan semula dalam {t}",
				streakSafe: "selamat hari ini",
				streakAtRisk: "berisiko hari ini",
				streakRead: "Klik untuk membaca rentetan anda: ia membuka dan menutup peti Kick, yang membawa rentetan itu",
				streakRecharges: "Isi semula rentetan: {n}. Jika rentetan anda terputus, Kick membenarkan anda menggunakannya untuk memulihkannya serta-merta dan bersambung dari tempat ia terhenti",
				streakSilence: "Senyapkan amaran. Meter kekal sehingga anda menyelamatkan rentetan, dan akan berbunyi lagi esok jika masih belum selesai",
				urgentClosesIn: "ditutup dalam",
				urgentNeed: "masih perlu",
				urgentMinimum: "minimum",
				urgentNoTime: "masa tidak cukup",
				claimedInventoryTitle: "Dituntut",
				shareCopy: "Salin untuk dikongsi",
				collapsePanel: "Sembunyikan panel",
				expandPanel: "Tunjukkan panel",
				dailyRewardTitle: "Ganjaran harian",
				dailyRewardAuto: "Dituntut secara automatik apabila masa tamat",
				dailyRewardClaim: "Tuntut",
				shareCopied: "Disalin",







				timeRemaining: "Masa berbaki",
				progress: "Kemajuan",
				rewards: "Ganjaran",
				minutesShort: "min",
				dropDetails: "Butiran drop"
			},
			be: {

				addKeyword: "Дадаць ключавое слова",
				deleteKeywordTooltip: "Націсні, каб выдаліць ключавое слова",
				deleteKeywordQuestion: "Выдаліць ключавое слова \"{kw}\"?",
				editKeywords: "Рэдагаваць ключавыя словы",
				resetKeywords: "Аднавіць стандартныя",
				confirmReset: "Аднавіць стандартныя ключавыя словы?",
				keywordsRestored: "Ключавыя словы адноўлены. Перазагрузка...",
				keywordsModified: "Ключавыя словы зменены. Вось цяперашнія: ",
				reloading: "Перазагрузка...",
				currentKeywords: "Цяперашнія ключавыя словы (націсні на адно, каб выдаліць):",
				noResults: "Не знойдзена кампаній, звязаных з тваімі ключавымі словамі.",
				dropsActive: "Адкрытыя дропы",
				dropsExpired: "Закрытыя дропы",
				dropsUpcoming: "Будучыя дропы",
				editPrompt: "Ключавыя словы праз коску:",
				searching: "Пошук",
				reload: "Перазагрузіць дропы",
				resetAlerts: "Скінуць апавяшчэнні",
				confirmResetAlerts: "Скінуць апавяшчэнні? Усе кампаніі, што супадаюць з тваімі ключавымі словамі, зноў з’явяцца як новыя (🔔).",
				hideExpired: "Хаваць закрытыя/выкананыя з інвентару, аўтаматычнае забіранне дропаў",
				changes_detected: "Выяўлены змены",
				viewed: "Паказаць",
				markAllAsViewed: "Пазначыць усе як прагледжаныя",
				noNotifications: "Няма апавяшчэнняў",
				accept: "Прыняць",
				cancel: "Скасаваць",
				yes: "Так",
				no: "Не",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Інфармацыя пра скрыпт",
				scriptInfoName: "Назва:",
				scriptInfoVersion: "Версія:",
				scriptInfoDescription: "Апісанне:",
				scriptInfoDescriptionText: "Падсвечвае прама на старонцы кампаніі дропаў, што супадаюць з тваімі ключавымі словамі: зялёным ва ўкладцы кампаній, сінім ва ўкладцы будучых і чырвоным ва ўкладцы закрытых. Панэль пералічвае іх, падзеленыя на адкрытыя, будучыя і закрытыя —усе тры адразу, бо бярэ іх з API: кожная ўкладка Kick паказвае толькі свой спіс, таму, калі чытаць толькі тое, што перад вачыма, іх ніколі не ўбачыць разам—, з прамежкам дат, ключавым словам, якое знайшло кожную з іх, і кожнай узнагародай з гадзінамі, якіх яна патрабуе. Ключавое слова супадае ў любым месцы тэксту, таму «rage» знаходзіць кампанію з назвай «averageaden $5 Bonus»; метка на картцы кажа, якое гэта было слова, каб ніводная не з’яўлялася без тлумачэння чаму. Узнагароды, якія ў цябе ўжо ёсць, адзначаюцца ✓ і закрэсліваюцца па адной, а значок, у якім нічога не засталося, застаецца без свайго часу. Тое, што ўжо зароблена, але яшчэ не забрана, ідзе асобна, з 🎁 і без зацямнення, бо яму не хапае толькі аднаго кліку, і папярэджанне пра закрыццё таксама іх улічвае. Тое, што хутка закрываецца, ідзе першым: калі ва ўзнагароды, якой у цябе яшчэ няма, часу застаецца менш за 72 гадзіны, яе картка кажа, колькі засталося і колькі яшчэ трэба глядзець —чырвоным, калі застаецца менш за 24 гадзіны— або што ўжо не паспець, і той жа ⏳ з’яўляецца на картцы кампаніі на старонцы. Будучыя таксама паказваюць свае ўзнагароды і кошт кожнага ўзроўню, але тэрміну не паказваюць ніколі: да адкрыцця нічога не тэрмінова, а зваротны адлік напярэдадні толькі палохае. А закрытая кампанія, цалкам ужо забраная, у спіс не трапляе, бо Kick пераносіць яе ў забраныя: панэль не паказвае радкоў, якіх на старонцы няма. Ключавыя словы можна змяняць: клік па адным, каб выдаліць яго, + каб дадаць, рэдагаванне ўсіх разам або аднаўленне стандартных. Ключавое слова, што пачынаецца з «-», выключае: «-console» адкідае кампанію, нават калі яе знайшло іншае ключавое слова, і забірае з сабой падсветку, картку і апавяшчэнне. А чатыры фільтры выгляду скарачаюць спіс адкрытых, не кранаючы нічога іншага —тое, чаго табе яшчэ не хапае, тое, што хутка закрываецца, тое, што ўжо зароблена і не забрана, і тое, што бярэцца за гадзіну ці менш—: яны спалучаюцца, і картка павінна прайсці іх усе; яны запамінаюцца, а ўкладка кажа, колькі картак відаць з колькіх ёсць. Спіс адкрытых сартуецца па тым, што закрываецца раней, або па тым, што патрабуе ад цябе найменш часу, на твой выбар. І кожная адкрытая кампанія мае на сваёй картцы на старонцы час, якога табе не хапае, каб забраць усё, што засталося —яе самую дарагую ўзнагароду, бо час прагляду лічыцца па кампаніі—, так што кошт відаць пры пракрутцы. Адкрытыя і будучыя кампаніі капіруюцца як тэкст праз 🔗: назва, даты і ўзнагароды, са спасылкай на ўкладку, дзе яны жывуць —адкрытыя або будучыя—, бо ў Kick у кампаніі няма ўласнага адраса. Калі твае даныя пра забранае і прагледжанае не прыходзяць —без іх невядома, што ў цябе ёсць і колькі ўжо прагледжана—, панэль кажа пра гэта, а не маўчыць з пагашанымі адзнакамі. І тое ж самае, калі API кампаній не адказвае пасля некалькіх паўторных спроб: без яго няма будучых, закрытых і таго, чаго патрабуе кожная ўзнагарода. Там, дзе Kick малюе паласу прагрэсу, навядзенне мышы паказвае, колькі менавіта часу прагляду табе не хапае, а націсканне адкрывае падрабязнасці дропа. Ва ўкладцы забраных малюецца ўласная сетка, якая яшчэ і кажа, колькі часу таму табе дасталася кожная рэч, і замяняе спіс Kick, каб не паказваць адно і тое ж двойчы. Сцяжок хавае выкананае і ўключае аўтаматычнае забіранне як скончаных дропаў, так і скрыні штодзённай узнагароды, якую Kick дае за прагляд стрымаў (і якая не з’яўляецца дропам): скрыня адкрываецца толькі тады, калі ўзнагарода даступная, распазнаецца незалежна ад мовы і правяраецца заўсёды пасля дропаў, ніколі пасярэдзіне. І забірае таксама ва ўкладцы закрытых: з кампаніяй заканчваецца прагрэс, а не тое, што ўжо зароблена, таму ўзнагароду, разблакаваную да закрыцця, па-ранейшаму можна забраць адтуль. Акрамя выпадку, калі кампанія патрабуе прывязаць ігравы акаўнт, а ён не прывязаны: Kick пакідае кнопку актыўнай і выдае памылку толькі пры націсканні, таму там скрыпт яе не націскае, і ўзнагарода застаецца на віду, пакуль ты яго не прывяжаш. І выкананае, якое ён хавае, уключае ўжо забраную ўзнагароду, якую Kick пакідае на старонцы голай пліткай: тое, што яна забраная, вырашаюць твае даныя пра забранае, а не выгляд старонкі. А скрыня з’яўляецца яшчэ і як дадатковая плітка ў гэтай сетцы, з паласой прагрэсу Kick: хвіліны прагляду, якіх ёй не хапае —мыш над ёй іх паказвае, а клік адкрывае мадальнае акно скрыні, нічога не забіраючы—, тое, што яна забярэцца сама, калі дойдзе да канца, і —як толькі яе можна будзе забраць— кнопка, якая забірае яе і пакідае вынік Kick адкрытым. І толькі сённяшняя: калі заканчваецца дзённы прамежак, плітка знікае, пакуль не прыйдзе новае заданне. А калі ў Kick ёсць скрыня падзеі акрамя штодзённай —як хэлоўінская—, яна з’яўляецца яшчэ адной пліткай са сваёй назвай, сваімі хвілінамі і сваёй анімаванай скрыняй, узятай з Kick, а не са скрыпта, таму новая з’явіцца сама; аўтаматычнае забіранне забірае ўсе гатовыя, адну за адной за адно адкрыццё скрыні, і яны не залічваюцца ў серыю. І з пастаўленым сцяжком тое, што выпадае з сезоннай скрыні, яшчэ і пазначаецца як прагледжанае ва ўкладцы «Узнагароды», быццам гэтая ўкладка ўжо была адкрытая, так што Kick больш не распакоўвае табе яго там. А штотыднёвая скрыня Kick —600 хвілін на працягу тыдня, з панядзелка да панядзелка— атрымлівае тое ж самае: сваю плітку, сваё аўтаматычнае забіранне і сваю стужку, і таксама не залічваецца ў серыю. Ва ўкладцы 🔔 кожная з іх мае яшчэ стужку пад індыкатарам серыі, толькі для інфармацыі: колькі ўжо прагледжана, колькі табе не хапае і калі скідаецца. Націсканне на плітку або стужку скрыні адкрывае мадальнае акно Kick адразу на гэтай скрыні: для штодзённай — на штодзённай, для скрыні падзеі — на ёй самой. Пазначае 🔔 —у панэлі і на самой картцы— кампаніі, што змяніліся з мінулага разу, з лічыльнікам непрагледжаных і кнопкай 👁️, якая пазначае іх як прагледжаныя і вядзе цябе ва ўкладку кампаній. А націсканне на картку ў панэлі вядзе цябе да яе кампаніі на старонцы —ва ўкладку, дзе яна знаходзіцца, калі гэта не тая, што перад табой—, і па прыбыцці панэль вяртаецца да гэтай карткі і на некалькі секунд падсвечвае яе колерам яе раздзела, каб яна не знікла з поля зроку. А штодзённая серыя больш не проста яшчэ адзін радок: панэль малюе індыкатар скрыні —дні запар, прагледжаныя хвіліны, калі скідаецца і ці ў бяспецы яна—, які нельга прыбраць, пакуль ты яе не выратуеш; 👁️ толькі глушыць гукавы сігнал і лічыльнік, сігнал гучыць раз на дзень і раз на прамежак, а з пастаўленым сцяжком панэль застаецца на гэтай укладцы, пакуль серыя не будзе ў бяспецы. А калі серыя ўжо прачытаная, націсканне на індыкатар адкрывае мадальнае акно скрыні, як і яе плітка: толькі адкрывае, ніколі не забірае. А побач з днямі — сіняя маланка Kick з зарадамі, што ў цябе засталіся: Kick дазваляе патраціць іх, каб імгненна вярнуць страчаную серыю, а скрыпт ніколі не траціць ніводнага. А ва ўкладцы кампаній на камп’ютары кнопкі, якія Kick ставіць уверсе кожнай карткі —«Удзельнічай», «Падключыцца»—, апускаюцца ўніз побач з «Больш падрабязна», як Kick ужо размяшчае іх на тэлефоне. А каналы і катэгорыя ў акне «Больш падрабязна», як і ўсе «Удзельнічай», адкрываюцца ў новай укладцы, каб спіс кампаній заставаўся там, дзе быў. У тым жа акне кожны канал-удзельнік мае адзнаку, ці ён у эфіры —зялёную з колькасцю гледачоў, шэрую, калі ён не трансліруе гульню кампаніі, пытальнік, калі даведацца не ўдалося—, і спіс сартуецца сам: спачатку тыя, хто трансліруе, ад большай колькасці гледачоў да меншай, потым астатнія па алфавіце; пакуль акно адкрытае, праверка паўтараецца кожную хвіліну. Толькі ва ўкладцы адкрытых кампаній: ва ўкладках будучых і закрытых акно застаецца такім, як яго малюе Kick, без адзнак і без запытаў.",
				scriptInfoAuthor: "Аўтар:",
				scriptInfoLanguages: "Мовы:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Прыватнасць:",
				scriptInfoPrivacyText: "Твае ключавыя словы і налады захоўваюцца толькі ў тваім браўзеры. Запыты пра дропы і інвентар ідуць выключна ў API самога Kick (web.kick.com, kick.com) і выкарыстоўваюць тваю ўласную сесію; токен трымаецца ў памяці і ніколі не запісваецца на дыск. Трэція бакі не ўдзельнічаюць, і аўтару скрыпта нічога не адпраўляецца.",
				liveBadgeOffline: "Па-за сеткай",
				liveTipLive: "У эфіры · гледачоў: {n}",
				liveTipOffline: "Не трансліруе гульню гэтай кампаніі",
				liveTipUnknown: "Не ўдалося даведацца, ці ідзе эфір",
				liveTipChecking: "Правяраем, ці ідзе эфір…",

				readingApiDrops: "Чытаем змены ў дропах з API...",
				earnedUnclaimed: "зароблена, не забрана",
				urgentUnclaimed: "не забрана",
				filterPending: "Нешта засталося",
				filterSoon: "Хутка закрыецца",
				filterUnclaimed: "Не забрана",
				filterQuick: "Узровень ≤ 1 гадзіна",
				filterBarHint: "Фільтруе толькі ўкладку адкрытых. Фільтры спалучаюцца: картка павінна прайсці іх усе.",
				noResultsFiltered: "Нічога не праходзіць праз актыўныя фільтры.",
				clearFilters: "Прыбраць фільтры",
				negativeKeywordHint: "напішы -слова, каб выключыць",
				sortLabel: "Парадак:",
				sortUrgent: "Што раней закрываецца",
				sortCheapest: "Найтанейшае",
				sortCheapestHint: "Сартуе па тым, што патрабуе найменш, каб атрымаць хоць нешта. ⏱ на картцы — іншы падлік: колькі каштуе забраць усё.",
				remainingToFinish: "колькі табе не хапае, каб забраць адсюль усё",
				noInventoryData: "Няма інвентару: невядома, што ў цябе забрана і колькі прагледжана.",
				noApiData: "API кампаній не адказаў: няма будучых, закрытых і таго, чаго патрабуе кожная ўзнагарода.",
				dailyStreakReminder: "Штодзённая ўзнагарода: у цябе {done} з {total} хв. Не страць сённяшнюю серыю.",
				streakLabel: "Серыя",
				streakResetsIn: "скінецца праз {t}",
				streakSafe: "сёння ў бяспецы",
				streakAtRisk: "сёння пад пагрозай",
				streakRead: "Націсні, каб прачытаць сваю серыю: гэта адкрывае і закрывае скрыню Kick, якая яе прыносіць",
				streakRecharges: "Зарады серыі: {n}. Калі серыя перапынецца, Kick дазваляе патраціць іх, каб імгненна вярнуць яе і працягнуць з таго ж месца",
				streakSilence: "Заглушыць папярэджанне. Індыкатар застанецца, пакуль ты не выратуеш серыю, і заўтра зноў загучыць, калі гэта так і не будзе зроблена",
				urgentClosesIn: "закрыецца праз",
				urgentNeed: "табе не хапае",
				urgentMinimum: "мінімум",
				urgentNoTime: "не паспець",
				claimedInventoryTitle: "Забраныя",
				shareCopy: "Скапіраваць, каб падзяліцца",
				collapsePanel: "Схаваць панэль",
				expandPanel: "Паказаць панэль",
				dailyRewardTitle: "Штодзённая ўзнагарода",
				dailyRewardAuto: "Забіраецца сама, калі скончыцца час",
				dailyRewardClaim: "Забраць",
				shareCopied: "Скапіравана",







				timeRemaining: "Засталося часу",
				progress: "Прагрэс",
				rewards: "Узнагароды",
				minutesShort: "хв",
				dropDetails: "Падрабязнасці дропа"
			},
			bg: {

				addKeyword: "Добавяне на ключова дума",
				deleteKeywordTooltip: "Щракни, за да изтриеш ключовата дума",
				deleteKeywordQuestion: "Да се изтрие ли ключовата дума \"{kw}\"?",
				editKeywords: "Редактиране на ключовите думи",
				resetKeywords: "Възстановяване на стандартните",
				confirmReset: "Да се възстановят ли стандартните ключови думи?",
				keywordsRestored: "Ключовите думи са възстановени. Презареждане...",
				keywordsModified: "Ключовите думи са променени. Ето текущите: ",
				reloading: "Презареждане...",
				currentKeywords: "Текущи ключови думи (щракни върху някоя, за да я изтриеш):",
				noResults: "Не са намерени кампании, свързани с ключовите ти думи.",
				dropsActive: "Отворени дропове",
				dropsExpired: "Затворени дропове",
				dropsUpcoming: "Предстоящи дропове",
				editPrompt: "Ключови думи, разделени със запетая:",
				searching: "Търсене",
				reload: "Презареждане на дроповете",
				resetAlerts: "Нулиране на известията",
				confirmResetAlerts: "Да се нулират ли известията? Всички кампании, които съвпадат с ключовите ти думи, ще се появят отново като нови (🔔).",
				hideExpired: "Скриване на затворените/завършените от инвентара, автоматично заявяване на дроповете",
				changes_detected: "Открити са промени",
				viewed: "Показване",
				markAllAsViewed: "Маркиране на всички като видени",
				noNotifications: "Няма известия",
				accept: "Приемане",
				cancel: "Отказ",
				yes: "Да",
				no: "Не",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Информация за скрипта",
				scriptInfoName: "Име:",
				scriptInfoVersion: "Версия:",
				scriptInfoDescription: "Описание:",
				scriptInfoDescriptionText: "Откроява на самата страница кампаниите с дропове, които съвпадат с ключовите ти думи: в зелено в раздела с кампаниите, в синьо в този с предстоящите и в червено в този със затворените. Панелът ги изброява, разделени на отворени, предстоящи и затворени —и трите наведнъж, защото ги взема от API: всеки раздел на Kick показва само своя списък, така че ако се чете само това, което е пред теб, те никога не биха се видели заедно—, с периода от дати, ключовата дума, която е намерила всяка от тях, и всяка награда с часовете, които изисква. Ключовата дума съвпада навсякъде в текста, така че „rage“ намира кампания с име „averageaden $5 Bonus“; етикетът на картата казва коя дума е била, за да не се появява нито една, без да е ясно защо. Наградите, които вече имаш, са с ✓ и задраскани, една по една, а значката, при която няма нищо оставащо, остава без своето време. Това, което вече спечели, но още не е прибрано, стои отделно, с 🎁 и без затъмняване, защото му остава само едно щракване, а предупреждението за затваряне също го брои. Това, което скоро затваря, излиза първо: когато на награда, която още нямаш, времето ѝ изтича след по-малко от 72 часа, картата ѝ показва колко остава и колко още трябва да гледаш —в червено под 24 часа— или че времето вече не стига, и същият ⏳ се появява върху картата на кампанията на страницата. Предстоящите също показват наградите си и колко струва всеки етап, но никога краен срок: преди да се отвори, нищо не е спешно, а обратно броене от предния ден само тревожи. А затворена кампания, която вече заяви изцяло, не влиза в списъка, защото Kick я премества в заявените: панелът не показва редове, които страницата няма. Ключовите думи се редактират: щракване върху някоя я изтрива, + добавя, можеш да ги редактираш наведнъж или да възстановиш стандартните. Ключова дума, която започва с „-“, изключва: „-console“ оставя кампанията настрана, дори ако друга ключова дума я е намерила, и отнася със себе си открояването, картата и предупреждението. А четири филтъра за изглед стесняват списъка с отворените, без да пипат нищо друго —какво още ти остава, какво затваря скоро, какво вече спечели и още не е прибрано, и какво се взема за час или по-малко—: комбинират се, така че една карта трябва да отговаря на всички; запомнят се, а разделът показва колко карти се виждат от колко общо. Списъкът с отворените се подрежда по това, което затваря първо, или по това, което изисква най-малко време, по твой избор. И всяка отворена кампания показва на собствената си карта на страницата времето, което ти остава, за да вземеш всичко останало —най-скъпата ѝ награда, защото изгледаното време се брои за кампанията—, така че цената се вижда, докато превърташ. Отворените и предстоящите кампании се копират като текст с 🔗: заглавие, дати и награди, с връзка към раздела, в който се намират —отворени или предстоящи—, защото в Kick кампанията няма собствен адрес. Ако данните ти за заявено и изгледано не пристигнат —без тях не се знае какво имаш, нито колко е изгледано—, панелът го казва, вместо да мълчи с изгасени маркировки. Същото става и ако API за кампаниите не отговори след няколко повторни опита: без него липсват предстоящите, затворените и това, което изисква всяка награда. Където Kick рисува лента за напредък, задържането на мишката показва точно колко време за гледане ти остава, а щракването отваря подробностите за дропа. В раздела със заявените се рисува собствена мрежа, която казва и преди колко време получи всяко нещо, и замества списъка на Kick, за да не се показва едно и също два пъти. Квадратчето скрива завършеното и включва автоматичното заявяване както на готовите дропове, така и на сандъка с дневна награда, който Kick дава за гледане на стриймове (и който не е дроп): сандъкът се отваря само когато наградата е налична, разпознава се независимо от езика и се проверява винаги след дроповете, никога по средата. И заявява също в раздела със затворените: с кампанията изтича напредъкът, а не това, което вече спечели, така че награда, която отключи преди затварянето, продължава да се прибира оттам. Освен ако кампанията не изисква да свържеш акаунта си в играта и той не е свързан: Kick оставя бутона активен и дава грешка едва при натискане, затова там скриптът не го натиска, а наградата остава на видно място, докато не го свържеш. И скритото завършено включва наградата, която вече заяви и която Kick оставя на страницата като гола плочка: това, че е заявена, го решават данните ти за заявеното, а не видът на страницата. А сандъкът се появява и като още една плочка в тази мрежа, с лентата за напредък на Kick: минутите гледане, които му остават —мишката отгоре ги показва, а щракване отваря модалния прозорец на сандъка, без да заявява нищо—, това, че ще се заяви сам, когато стигне края, и —щом може да се прибере— бутон, който го прибира и оставя резултата на Kick отворен. И само днешната: щом дневният интервал приключи, плочката изчезва, докато не дойде новото предизвикателство. А ако Kick има сандък за събитие освен дневния —като този за Хелоуин—, той се появява като още една плочка със своето име, своите минути и собствения си анимиран сандък, взет от Kick, а не от скрипта, така че нов се появява сам; автоматичното заявяване прибира всички готови, един след друг при едно и също отваряне на сандъка, и те не се броят за серията. И при отметнато квадратче това, което пуска сезонен сандък, се отбелязва и като видяно в „Награди“, сякаш този раздел е бил отворен, така че Kick повече не ти го разопакова там. А седмичният сандък на Kick —600 минути през седмицата, от понеделник до понеделник— получава същото: своята плочка, своето автоматично заявяване и своята ивица, и също не се брои за серията. В раздела 🔔 всеки от тях има и ивица под индикатора на серията, само за информация: колко е изгледано, колко ти остава и кога се нулира. Щракването върху плочката или ивицата на сандък отваря модалния прозорец на Kick с този сандък отпред: при дневния — на дневния, при този за събитие — на неговия. Отбелязва с 🔔 —в панела и на самата карта— кампаниите, които са се променили от последния път, с брояч на непрегледаните и бутон 👁️, който ги маркира като видени и те отвежда в раздела с кампаниите. А щракването върху карта от панела те отвежда до нейната кампания на страницата —в раздела, където се намира, ако не е този пред теб—, и при пристигането панелът се връща към тази карта и я откроява за няколко секунди с цвета на нейния раздел, за да не я изгубиш от поглед. А дневната серия вече не е просто още един ред: панелът рисува индикатора на сандъка —поредни дни, изгледани минути, кога се нулира и дали е в безопасност—, който не може да се махне, докато не я спасиш; 👁️ само заглушава звуковия сигнал и брояча, сигналът звучи веднъж на ден и веднъж на интервал, а при отметнато квадратче панелът стои в този раздел, докато серията не бъде спасена. И след като серията е прочетена, щракването върху индикатора отваря модалния прозорец на сандъка, също като плочката му: само отваря, никога не заявява. А до дните е синята мълния на Kick с оставащите ти заряди: Kick ти позволява да ги изразходваш, за да възстановиш веднага изгубена серия, а скриптът никога не изразходва нито един. А в раздела с кампаниите, на компютър, бутоните, които Kick слага горе на всяка карта —„Участвай“, „Свържи“—, слизат до „Още детайли“, както Kick вече ги подрежда на телефона. И каналите и категорията от прозореца „Още детайли“, както и всички „Участвай“, се отварят в нов раздел, за да остане списъкът с кампании там, където го остави. В същия прозорец всеки участващ канал има знак дали е на живо —зелен с броя на зрителите, сив, ако не излъчва играта на кампанията, въпросителен знак, ако не е могло да се разбере—, и списъкът се подрежда сам: първо тези, които излъчват, от най-много към най-малко зрители, а след това останалите по азбучен ред; проверява се отново всяка минута, докато прозорецът е отворен. Само в раздела с отворените кампании: в предстоящите и затворените прозорецът остава такъв, какъвто го рисува Kick, без знаци и без запитвания.",
				scriptInfoAuthor: "Автор:",
				scriptInfoLanguages: "Езици:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Поверителност:",
				scriptInfoPrivacyText: "Ключовите ти думи и настройките се пазят само в браузъра ти. Запитванията за дропове и инвентар отиват единствено към собствения API на Kick (web.kick.com, kick.com), като използват твоята собствена сесия; токенът се държи в паметта и никога не се записва на диска. Няма замесени трети страни и нищо не се изпраща на автора на скрипта.",
				liveBadgeOffline: "Офлайн",
				liveTipLive: "На живо · {n} зрители",
				liveTipOffline: "Не излъчва играта на тази кампания",
				liveTipUnknown: "Не можа да се разбере дали е на живо",
				liveTipChecking: "Проверява се дали е на живо…",

				readingApiDrops: "Четене на промените в дроповете от API...",
				earnedUnclaimed: "спечелено, още не е заявено",
				urgentUnclaimed: "незаявени",
				filterPending: "Нещо остава",
				filterSoon: "Затваря скоро",
				filterUnclaimed: "Незаявени",
				filterQuick: "Етап ≤ 1 ч",
				filterBarHint: "Филтрира само раздела с отворените. Филтрите се комбинират: една карта трябва да отговаря на всички.",
				noResultsFiltered: "Нищо не минава през активните филтри.",
				clearFilters: "Изчистване на филтрите",
				negativeKeywordHint: "напиши -дума, за да изключиш",
				sortLabel: "Подреждане:",
				sortUrgent: "Което затваря първо",
				sortCheapest: "Най-евтиното",
				sortCheapestHint: "Подрежда според това, което изисква най-малко, за да получиш нещо. ⏱ на картата е друга сметка: колко струва да вземеш всичко.",
				remainingToFinish: "колкото ти остава, за да вземеш всичко оттук",
				noInventoryData: "Няма инвентар: не се знае какво е заявено, нито колко е изгледано.",
				noApiData: "API за кампаниите не отговори: липсват предстоящите, затворените и това, което изисква всяка награда.",
				dailyStreakReminder: "Дневна награда: имаш {done} от {total} мин. Не губи днешната серия.",
				streakLabel: "Серия",
				streakResetsIn: "нулира се след {t}",
				streakSafe: "спасена за днес",
				streakAtRisk: "в опасност днес",
				streakRead: "Щракни, за да прочетеш серията си: това отваря и затваря сандъка на Kick, който я носи",
				streakRecharges: "Заряди за серията: {n}. Ако изгубиш серията, Kick ти позволява да ги изразходваш, за да я възстановиш веднага и да продължиш оттам, където я остави",
				streakSilence: "Заглушаване на предупреждението. Индикаторът остава, докато не спасиш серията, и утре ще прозвучи отново, ако тя още не е спасена",
				urgentClosesIn: "затваря след",
				urgentNeed: "остават ти",
				urgentMinimum: "минимум",
				urgentNoTime: "не стига времето",
				claimedInventoryTitle: "Заявени",
				shareCopy: "Копиране за споделяне",
				collapsePanel: "Скриване на панела",
				expandPanel: "Показване на панела",
				dailyRewardTitle: "Дневна награда",
				dailyRewardAuto: "Заявява се сама, когато времето изтече",
				dailyRewardClaim: "Заяви",
				shareCopied: "Копирано",







				timeRemaining: "Оставащо време",
				progress: "Напредък",
				rewards: "Награди",
				minutesShort: "мин",
				dropDetails: "Подробности за дропа"
			},
			mk: {

				addKeyword: "Додај клучен збор",
				deleteKeywordTooltip: "Кликни за да го избришеш клучниот збор",
				deleteKeywordQuestion: "Да се избрише клучниот збор \"{kw}\"?",
				editKeywords: "Уреди ги клучните зборови",
				resetKeywords: "Врати ги стандардните",
				confirmReset: "Да се вратат стандардните клучни зборови?",
				keywordsRestored: "Клучните зборови се вратени. Повторно вчитување...",
				keywordsModified: "Клучните зборови се изменети, ова се тековните: ",
				reloading: "Повторно вчитување...",
				currentKeywords: "Тековни клучни зборови (кликни на еден за да го избришеш):",
				noResults: "Не се пронајдени кампањи поврзани со твоите клучни зборови.",
				dropsActive: "Отворени дропови",
				dropsExpired: "Затворени дропови",
				dropsUpcoming: "Претстојни дропови",
				editPrompt: "Клучни зборови одделени со запирка:",
				searching: "Се пребарува",
				reload: "Повторно вчитај ги дроповите",
				resetAlerts: "Ресетирај ги известувањата",
				confirmResetAlerts: "Да се ресетираат известувањата? Сите кампањи што се совпаѓаат со твоите клучни зборови повторно ќе се појават како нови (🔔).",
				hideExpired: "Скриј ги затворените/завршените од инвентарот, автоматско подигнување на дроповите",
				changes_detected: "Откриени се промени",
				viewed: "Прикажи",
				markAllAsViewed: "Означи ги сите како видени",
				noNotifications: "Нема известувања",
				accept: "Прифати",
				cancel: "Откажи",
				yes: "Да",
				no: "Не",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Информации за скриптата",
				scriptInfoName: "Име:",
				scriptInfoVersion: "Верзија:",
				scriptInfoDescription: "Опис:",
				scriptInfoDescriptionText: "Ги истакнува на самата страница кампањите со дропови што се совпаѓаат со твоите клучни зборови: со зелено во јазичето со кампањи, со сино во она со претстојните и со црвено во она со затворените. Панелот ги наведува поделени на отворени, претстојни и затворени —сите три одеднаш, затоа што ги зема од API: секое јазиче на Kick ја прикажува само својата листа, па ако се чита само она што е пред тебе, тие никогаш не би се виделе заедно—, со периодот на датуми, клучниот збор што ја пронашол секоја од нив и секоја награда со часовите што ги бара. Клучниот збор се совпаѓа каде било во текстот, па „rage“ наоѓа кампања наречена „averageaden $5 Bonus“; етикетата на картичката кажува кој збор бил, за ниедна да не се појави без објаснување зошто. Наградите што веќе ги имаш се означени со ✓ и прецртани, една по една, а значката кај која нема ништо преостанато останува без своето време. Она што веќе го имаш заработено, а уште не е подигнато, стои посебно, со 🎁 и без затемнување, затоа што му треба само уште еден клик, а и предупредувањето за затворање го брои. Она што наскоро се затвора оди прво: кога на награда што уште ја немаш ѝ истекува времето за помалку од 72 часа, нејзината картичка кажува колку останува и колку уште треба да гледаш —со црвено под 24 часа— или дека веќе нема доволно време, и истиот ⏳ паѓа на картичката на кампањата на страницата. Претстојните исто така ги носат своите награди и колку чини секое ниво, но никогаш рок: пред да се отвори ништо не е итно, а одбројување ден пред тоа само вознемирува. А затворената кампања што веќе целосно ја подигна не се наведува, затоа што Kick ја преместува во подигнати: панелот не прикажува редови што страницата ги нема. Клучните зборови се уредуваат: клик на еден за да го избришеш, + за да додадеш, уредување на сите одеднаш или враќање на стандардните. Клучен збор што почнува со „-“ исклучува: „-console“ ја остава кампањата надвор дури и ако друг клучен збор ја пронашол, и со неа ги однесува истакнувањето, картичката и предупредувањето. И четири филтри за приказ ја скратуваат листата на отворени без да допрат ништо друго —она што уште ти недостасува, она што наскоро се затвора, она што веќе го имаш заработено, а не е подигнато, и она што се зема за еден час или помалку—: се комбинираат, и картичката мора да ги помине сите; се паметат, а јазичето кажува колку картички се гледаат од колку што ги има. Листата на отворени се подредува по она што прво се затвора или по она што бара најмалку време од тебе, по твој избор. И секоја отворена кампања на својата картичка на страницата го носи времето што ти недостасува за да земеш сè што останува —нејзината најскапа награда, затоа што изгледаното време се брои по кампања—, така што цената се гледа додека скролаш. Отворените и претстојните кампањи се копираат како текст со 🔗: наслов, датуми и награди, со врска до јазичето каде што се наоѓаат —отворени или претстојни—, затоа што во Kick кампањата нема своја адреса. Ако не стигнат твоите податоци за подигнато и изгледано —без нив не се знае што имаш ниту колку имаш изгледано—, панелот го кажува тоа наместо да молчи со изгаснати ознаки. И истото ако API за кампањите не одговори по неколку повторни обиди: без него недостасуваат претстојните, затворените и она што го бара секоја награда. Каде што Kick црта лента за напредок, поминувањето со глувчето кажува точно колку време гледање ти недостасува, а кликот ги отвора деталите за дропот. Во јазичето со подигнати се црта посебна мрежа што кажува и пред колку време го доби секое нешто, и ја заменува листата на Kick за да не се прикажува истото двапати. Полето за штиклирање го крие завршеното и го вклучува автоматското подигнување, како на готовите дропови, така и на сандакот со дневна награда што Kick го дава за гледање стримови (што не е дроп): сандакот се отвора само кога наградата е достапна, се препознава без да зависи од јазикот и секогаш се проверува по дроповите, никогаш среде нив. И подигнува и во јазичето со затворени: со кампањата истекува напредокот, а не она што веќе го заработи, па наградата што ја отклучи пред затворањето и понатаму се подигнува оттаму. Освен ако кампањата бара да ја поврзеш сметката од играта, а таа не е поврзана: Kick го остава копчето активно и дава грешка дури кога ќе се притисне, па таму не го притиска, а наградата останува на видно место додека не ја поврзеш. И завршеното што го крие ја вклучува и наградата што веќе ја подигна, која Kick ја остава на страницата како гола плочка: дека е подигната одлучуваат твоите податоци за подигнато, а не изгледот на страницата. А сандакот се појавува и како уште една плочка во таа мрежа, со лентата за напредок на Kick: минутите гледање што му недостасуваат —глувчето над неа ги кажува, а клик го отвора модалниот прозорец на сандакот без да подигне ништо—, тоа дека ќе се подигне сам кога ќе стигне до крајот, и —штом може да се подигне— копче што го подигнува и го остава отворен резултатот на Kick. И само денешната: штом ќе заврши дневниот интервал, плочката исчезнува додека не стигне новиот предизвик. А ако Kick има сандак за настан покрај дневниот —како оној за Ноќта на вештерките—, тој се појавува како уште една плочка со своето име, своите минути и својот анимиран сандак, земен од Kick, а не од скриптата, па нов се појавува сам; автоматското подигнување ги подигнува сите што се подготвени, еден по друг во истото отворање на сандакот, и тие не се бројат за низата. И со штиклирано поле, она што ќе го пушти сезонски сандак се означува и како видено во „Награди“, како тоа јазиче да е веќе отворено, па Kick повеќе не ти го отпакува таму. А неделниот сандак на Kick —600 минути во текот на неделата, од понеделник до понеделник— го добива истото: своја плочка, свое автоматско подигнување и своја трака, и ни тој не се брои за низата. Во јазичето 🔔 секој од нив има и трака под мерачот на низата, само информативна: колку имаш изгледано, колку ти недостасува и кога се ресетира. Кликот на плочката или на траката на сандак го отвора модалниот прозорец на Kick со тој сандак напред: дневниот на дневниот, а оној за настанот на својот. Ги означува со 🔔 —во панелот и на самата картичка— кампањите што се промениле од последниот пат, со бројач на непрегледани и копче 👁️ што ги означува како видени и те носи во јазичето со кампањи. А кликот на картичка од панелот те носи до нејзината кампања на страницата —во јазичето каде што се наоѓа, ако не е она што е пред тебе—, и штом ќе стигнеш, панелот се враќа на таа картичка и ја истакнува неколку секунди со бојата на нејзиниот дел, за да не ја изгубиш од вид. А дневната низа веќе не е само уште еден ред: панелот го црта мерачот на сандакот —денови по ред, изгледани минути, кога се ресетира и дали е безбедна—, кој не може да се отфрли додека не ја спасиш; 👁️ само ги стишува звучниот сигнал и бројачот, сигналот се слуша еднаш на ден и еднаш по интервал, а со штиклирано поле панелот останува на тоа јазиче додека низата не биде спасена. И штом низата е веќе прочитана, кликот на мерачот го отвора модалниот прозорец на сандакот, исто како и неговата плочка: само отвора, никогаш не подигнува. А до деновите е сината молња на Kick со полнењата што ти остануваат: Kick ти дозволува да ги потрошиш за веднаш да ја вратиш изгубената низа, а скриптата никогаш не троши ниту едно. А во јазичето со кампањи, на компјутер, копчињата што Kick ги става горе на секоја картичка —„Учествувај“, „Поврзи се“— слегуваат до „Повеќе детали“, како што Kick веќе ги распоредува на мобилен. И каналите и категоријата од прозорецот „Повеќе детали“, како и сите „Учествувај“, се отвораат во ново јазиче, за листата на кампањи да остане таму каде што ја остави. Во истиот прозорец секој канал што учествува има ознака дали е во живо —зелена со бројот на гледачи, сива ако не ја пренесува играта од кампањата, прашалник ако не можело да се дознае— и листата се подредува сама: прво оние што пренесуваат, од најмногу кон најмалку гледачи, а потоа другите по азбучен ред; повторно се проверува секоја минута додека прозорецот е отворен. Само во јазичето со отворени кампањи: во претстојни и затворени прозорецот останува каков што го црта Kick, без ознаки и без барања.",
				scriptInfoAuthor: "Автор:",
				scriptInfoLanguages: "Јазици:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Приватност:",
				scriptInfoPrivacyText: "Твоите клучни зборови и поставки се чуваат само во твојот прелистувач. Барањата за дропови и инвентар одат исклучиво до сопствениот API на Kick (web.kick.com, kick.com) и ја користат твојата сопствена сесија; токенот се чува во меморијата и никогаш не се зачувува на диск. Нема вмешани трети страни и ништо не се испраќа до авторот на скриптата.",
				liveBadgeOffline: "Офлајн",
				liveTipLive: "Во живо · {n} гледачи",
				liveTipOffline: "Не ја пренесува играта од оваа кампања",
				liveTipUnknown: "Не можеше да се дознае дали е во живо",
				liveTipChecking: "Се проверува дали е во живо…",

				readingApiDrops: "Се читаат промените во дроповите од API...",
				earnedUnclaimed: "заработено, уште не е подигнато",
				urgentUnclaimed: "неподигнати",
				filterPending: "Нешто преостанува",
				filterSoon: "Наскоро се затвора",
				filterUnclaimed: "Неподигнати",
				filterQuick: "Ниво ≤ 1 ч",
				filterBarHint: "Го филтрира само јазичето со отворени. Филтрите се комбинираат: картичката мора да ги помине сите.",
				noResultsFiltered: "Ништо не ги поминува активните филтри.",
				clearFilters: "Отстрани ги филтрите",
				negativeKeywordHint: "напиши -збор за да исклучиш",
				sortLabel: "Редослед:",
				sortUrgent: "Што прво се затвора",
				sortCheapest: "Најевтиното",
				sortCheapestHint: "Подредува според она што бара најмалку за да добиеш нешто. ⏱ на картичката е друга сметка: колку чини да земеш сè.",
				remainingToFinish: "колку ти недостасува за да земеш сè од тука",
				noInventoryData: "Нема инвентар: не се знае што имаш подигнато ниту колку имаш изгледано.",
				noApiData: "API за кампањите не одговори: недостасуваат претстојните, затворените и она што го бара секоја награда.",
				dailyStreakReminder: "Дневна награда: имаш {done} од {total} мин. Не ја губи денешната низа.",
				streakLabel: "Низа",
				streakResetsIn: "се ресетира за {t}",
				streakSafe: "безбедна денес",
				streakAtRisk: "во опасност денес",
				streakRead: "Кликни за да ја прочиташ низата: го отвора и затвора сандакот на Kick, кој ја носи",
				streakRecharges: "Полнења за низата: {n}. Ако ја изгубиш низата, Kick ти дозволува да ги потрошиш за веднаш да ја вратиш и да продолжиш од каде што застана",
				streakSilence: "Стиши го предупредувањето. Мерачот останува додека не ја спасиш низата, и утре пак ќе се огласи ако уште не е направено",
				urgentClosesIn: "се затвора за",
				urgentNeed: "ти недостасуваат",
				urgentMinimum: "минимум",
				urgentNoTime: "нема доволно време",
				claimedInventoryTitle: "Подигнати",
				shareCopy: "Копирај за споделување",
				collapsePanel: "Скриј го панелот",
				expandPanel: "Прикажи го панелот",
				dailyRewardTitle: "Дневна награда",
				dailyRewardAuto: "Се подигнува сама кога ќе истече времето",
				dailyRewardClaim: "Подигни",
				shareCopied: "Копирано",







				timeRemaining: "Преостанато време",
				progress: "Напредок",
				rewards: "Награди",
				minutesShort: "мин",
				dropDetails: "Детали за дропот"
			},
			mn: {

				addKeyword: "Түлхүүр үг нэмэх",
				deleteKeywordTooltip: "Түлхүүр үгийг устгахын тулд товш",
				deleteKeywordQuestion: "Түлхүүр үг устгах: \"{kw}\"?",
				editKeywords: "Түлхүүр үгс засах",
				resetKeywords: "Анхдагчийг сэргээх",
				confirmReset: "Анхдагч түлхүүр үгсийг сэргээх үү?",
				keywordsRestored: "Түлхүүр үгсийг сэргээлээ. Дахин ачаалж байна...",
				keywordsModified: "Түлхүүр үгс өөрчлөгдлөө, одоогийнх нь: ",
				reloading: "Дахин ачаалж байна...",
				currentKeywords: "Одоогийн түлхүүр үгс (устгахын тулд аль нэг дээр нь товш):",
				noResults: "Түлхүүр үгстэй чинь холбоотой кампанит ажил олдсонгүй.",
				dropsActive: "Нээлттэй дропууд",
				dropsExpired: "Хаагдсан дропууд",
				dropsUpcoming: "Удахгүй болох дропууд",
				editPrompt: "Таслалаар тусгаарласан түлхүүр үгс:",
				searching: "Хайж байна",
				reload: "Дропуудыг дахин ачаалах",
				resetAlerts: "Мэдэгдлүүдийг тэглэх",
				confirmResetAlerts: "Мэдэгдлүүдийг тэглэх үү? Түлхүүр үгстэй чинь таарсан бүх кампанит ажил дахин шинэ мэт гарч ирнэ (🔔).",
				hideExpired: "Хаагдсан/дууссаныг инвентараас нуух, дропуудыг автоматаар авах",
				changes_detected: "Өөрчлөлт илэрлээ",
				viewed: "Харуулах",
				markAllAsViewed: "Бүгдийг үзсэн гэж тэмдэглэх",
				noNotifications: "Мэдэгдэл алга",
				accept: "Зөвшөөрөх",
				cancel: "Цуцлах",
				yes: "Тийм",
				no: "Үгүй",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Скриптийн мэдээлэл",
				scriptInfoName: "Нэр:",
				scriptInfoVersion: "Хувилбар:",
				scriptInfoDescription: "Тайлбар:",
				scriptInfoDescriptionText: "Түлхүүр үгстэйгээ таарсан дропын кампанит ажлуудыг хуудсан дээр нь шууд тодруулна: кампанит ажлын таб дээр ногооноор, удахгүй болох таб дээр цэнхэрээр, хаагдсан таб дээр улаанаар. Самбар тэдгээрийг нээлттэй, удахгүй болох, хаагдсан гэж ангилж, огнооны хүрээ, тухайн кампанит ажлыг олсон түлхүүр үг, шагнал бүр ба түүний шаардах цагийг харуулан жагсаана —гурвууланг нь нэгэн зэрэг, учир нь API-аас авдаг: Kick-ийн таб бүр зөвхөн өөрийн жагсаалтыг харуулдаг тул зөвхөн нүдний өмнөх зүйлийг уншвал тэдгээрийг хэзээ ч хамт харахгүй—. Түлхүүр үг текстийн аль ч хэсэгт таарч болох тул «rage» нь «averageaden $5 Bonus» нэртэй кампанит ажлыг олно; картын шошго аль үг байсныг хэлдэг тул нэг ч кампанит ажил шалтгаан нь тодорхойгүйгээр гарч ирэхгүй. Чамд аль хэдийн байгаа шагналууд дээр нэг бүрчлэн ✓ тавигдаж, дарж зурагдана, харин авах юмгүй болсон тэмдэг цагаа харуулахаа болино. Аль хэдийн хожсон ч хараахан аваагүй зүйлс тусдаа, 🎁 тэмдэгтэй, бүдгэрүүлэлгүй харагдана, учир нь ганцхан товшилт л дутуу байгаа бөгөөд хаагдах тухай сануулга ч тэдгээрийг тоолно. Удахгүй хаагдах зүйл эхэнд гарна: хараахан аваагүй шагналын хугацаа дуусахад 72 цагаас бага үлдсэн бол түүний карт хэр их хугацаа үлдсэн, чамд хэр их үзэх шаардлагатай байгааг —24 цагаас бага бол улаанаар— эсвэл амжихгүй болсныг хэлж, яг ийм ⏳ хуудсан дээрх кампанит ажлын карт дээр гарна. Удахгүй болох кампанит ажлууд мөн шагналуудаа болон шат бүрийн өртгөө харуулна, гэхдээ эцсийн хугацааг хэзээ ч харуулахгүй: нээгдэхээс өмнө юу ч яаралтай биш, өмнөх өдрийн буцаан тоолол зөвхөн түгшээнэ. Мөн аль хэдийн бүрэн авсан хаагдсан кампанит ажил жагсаалтад орохгүй, учир нь Kick түүнийг авсан хэсэг рүү шилжүүлдэг: самбар хуудсанд байхгүй мөрийг харуулахгүй. Түлхүүр үгсийг засах боломжтой: аль нэгийг нь товшиж устгах, + дарж нэмэх, бүгдийг нь нэг дор засах эсвэл анхдагчийг сэргээх. «-» тэмдгээр эхэлсэн түлхүүр үг хасдаг: «-console» нь өөр түлхүүр үг түүнийг олсон байсан ч кампанит ажлыг хасаж, түүний тодруулга, карт, сануулгыг хамт аваад явна. Мөн дөрвөн харагдацын шүүлтүүр өөр юунд ч хүрэлгүйгээр нээлттэй кампанит ажлын жагсаалтыг багасгана —чамд хараахан дутуу байгаа зүйл, удахгүй хаагдах зүйл, хожсон ч аваагүй зүйл, нэг цаг буюу түүнээс бага хугацаанд авч болох зүйл—: тэдгээр хослон үйлчилдэг тул карт бүгдийг нь давах ёстой; тэдгээр хадгалагдаж үлддэг бөгөөд таб нийт хэдэн картаас хэд нь харагдаж байгааг хэлнэ. Нээлттэй кампанит ажлын жагсаалтыг хамгийн түрүүнд хаагдахаар эсвэл чамаас хамгийн бага хугацаа шаардахаар нь эрэмбэлнэ, аль нь гэдгийг чи сонгоно. Мөн нээлттэй кампанит ажил бүр хуудсан дээрх өөрийн карт дээр үлдсэн бүхнийг авахад чамд дутуу байгаа хугацааг харуулна —хамгийн үнэтэй шагналынх нь хугацааг, учир нь үзсэн хугацаа кампанит ажил тус бүрээр тоологддог—, тиймээс хуудсыг гүйлгэхэд өртөг нь харагдана. Нээлттэй болон удахгүй болох кампанит ажлуудыг 🔗 товчоор текст болгон хуулна: гарчиг, огноо, шагналууд, мөн тэдний байрлах таб руу —нээлттэй эсвэл удахгүй болох— холбоос, учир нь Kick дээр кампанит ажил өөрийн хаяггүй. Хэрэв авсан болон үзсэн зүйлсийн чинь өгөгдөл ирэхгүй бол —түүнгүйгээр чамд юу байгаа, хэр их үзсэнийг мэдэх аргагүй—, самбар тэмдэглэгээгээ унтраасан чигээр чимээгүй байхын оронд үүнийг хэлнэ. Кампанит ажлын API хэд хэдэн удаа дахин оролдсоны дараа ч хариу өгөхгүй бол мөн адил: түүнгүйгээр удахгүй болох, хаагдсан кампанит ажлууд болон шагнал бүрийн шаардлага дутуу байна. Kick явцын мөр зурсан газар бүрт хулганаа дээр нь аваачихад чамд яг хэр их үзэх хугацаа дутуу байгааг хэлж, товшиход дропын дэлгэрэнгүй мэдээлэл нээгдэнэ. Авсан зүйлсийн таб дээр өөрийн гэсэн тор зурагдах бөгөөд энэ нь зүйл бүрийг хэр удаагийн өмнө авсныг чинь давхар хэлж, нэг зүйлийг хоёр удаа харуулахгүйн тулд Kick-ийн жагсаалтыг орлоно. Чагтлах нүд дуусгасан зүйлсийг нууж, дууссан дропууд болон стрим үзсэний төлөө Kick-ийн өгдөг өдөр тутмын шагналын авдрыг (энэ нь дроп биш) автоматаар авахыг идэвхжүүлнэ: авдрыг зөвхөн шагнал бэлэн болсон үед нээж, хэлнээс хамааралгүйгээр илрүүлж, үргэлж дропуудын дараа, хэзээ ч дунд нь биш шалгана. Мөн хаагдсан таб дээр ч авна: кампанит ажилтай хамт дуусдаг нь явц болохоос аль хэдийн хожсон зүйл чинь биш, тиймээс хаагдахаас өмнө түгжээг нь тайлсан шагналаа тэндээс авсаар байна. Харин кампанит ажил тоглоомын бүртгэлээ холбохыг шаардаж байгаа ч холбогдоогүй бол өөр: Kick товчийг идэвхтэй үлдээж, дарахад л алдаа өгдөг тул тэнд дарахгүй бөгөөд чамайг холбох хүртэл шагнал харагдсаар байна. Мөн нуудаг дуусгасан зүйлсэд Kick-ийн хуудсан дээр хоосон хавтан болгон үлдээдэг, аль хэдийн авсан шагнал чинь орно: авсан эсэхийг хуудасны хэлбэр биш, авсан зүйлсийн чинь өгөгдөл шийднэ. Мөн авдар тэр торонд дахин нэг хавтан болж, Kick-ийн явцын мөртэйгөө гарна: дутуу байгаа үзэх минутууд —хулганаа дээр нь аваачихад хэлж, товшиход юу ч авалгүйгээр авдрын модал цонхыг нээнэ—, эцэст нь хүрэхэд өөрөө авагдах тухай, мөн —авах боломжтой болмогц— түүнийг аваад Kick-ийн үр дүнг нээлттэй үлдээдэг товч. Мөн зөвхөн өнөөдрийнх: өдрийн мөчлөг дуусмагц шинэ сорилт ирэх хүртэл хавтан алга болно. Хэрэв Kick-д өдөр тутмынхаас гадна арга хэмжээний авдар байвал —Хэллоуины авдар шиг—, тэр нь өөрийн нэр, минут, скриптээс бус Kick-ээс авсан хөдөлгөөнт авдартайгаа дахин нэг хавтан болж гарна, тиймээс шинэ авдар өөрөө гарч ирнэ; автомат авалт бэлэн болсон бүгдийг авдрыг нэг нээхэд нэг нэгээр нь авах бөгөөд эдгээр нь цувралд тооцогдохгүй. Мөн чагт тавьсан үед улирлын авдраас унасан зүйл «Шагналууд» таб дээр мөн үзсэн гэж тэмдэглэгдэнэ, яг чи тэр таб руу орсон юм шиг, тиймээс Kick тэнд үүнийг чамд дахиж задалж харуулахгүй. Kick-ийн долоо хоногийн авдар —долоо хоногийн турш 600 минут, даваагаас даваа хүртэл— ч мөн адил: өөрийн хавтан, автомат авалт, туузтай бөгөөд бас цувралд тооцогдохгүй. 🔔 таб дээр тус бүр нь цувралын хэмжигчийн доор зөвхөн мэдээллийн зорилготой туузтай: хэр их үзсэн, хэр их дутуу байгаа, хэзээ тэглэгдэх. Авдрын хавтан эсвэл туузыг товшиход Kick-ийн модал цонх яг тэр авдрыг харуулан нээгдэнэ: өдөр тутмынхыг товшвол өдөр тутмын авдар, арга хэмжээнийхийг товшвол тэр авдар. Сүүлд үзсэнээс хойш өөрчлөгдсөн кампанит ажлуудыг 🔔 тэмдгээр —самбарт болон карт дээр нь— тэмдэглэж, хүлээгдэж буй тоо болон тэдгээрийг үзсэн гэж тэмдэглээд кампанит ажлын таб руу аваачдаг 👁️ товчийг харуулна. Мөн самбарын картыг товшвол хуудсан дээрх кампанит ажил руу нь аваачна —хэрэв өмнө чинь байгаа таб биш бол түүний байрлах таб руу—, очих үед самбар тэр карт руу буцаж, нүднээс чинь алдагдахгүйн тулд хэдэн секундийн турш хэсгийнх нь өнгөөр тодруулна. Мөн өдөр тутмын цуврал зүгээр нэг мөр байхаа больсон: самбар авдрын хэмжигчийг зурна —дараалсан өдрүүд, үзсэн минут, хэзээ тэглэгдэх, аюулгүй эсэх—, цувралыг аврах хүртэл түүнийг хаах боломжгүй; 👁️ зөвхөн дохио болон тоог унтраах бөгөөд дохио өдөрт нэг удаа, мөчлөг бүрт нэг удаа дуугарна, чагт тавьсан үед цуврал аюулгүй болох хүртэл самбар тэр таб дээр тогтоно. Мөн цувралыг уншсаны дараа хэмжигчийг товшвол хавтан шиг нь авдрын модал цонхыг нээнэ: зөвхөн нээнэ, хэзээ ч авахгүй. Мөн өдрүүдийн хажууд чамд үлдсэн цэнэгүүдтэй Kick-ийн цэнхэр аянга байна: Kick тасарсан цувралыг тэр дор нь сэргээхэд тэдгээрийг зарцуулах боломж олгодог, харин скрипт хэзээ ч нэгийг ч зарцуулахгүй. Мөн кампанит ажлын таб дээр, компьютерт, Kick-ийн карт бүрийн дээд хэсэгт тавьдаг товчууд —«Оролцох», «Холбох»— «Дэлгэрэнгүй» товчны хажууд доош бууна, яг Kick гар утсанд байрлуулдаг шиг. Мөн «Дэлгэрэнгүй» цонхны сувгууд, ангилал болон бүх «Оролцох» товч шинэ таб дээр нээгдэх тул кампанит ажлын жагсаалт чиний орхисон газарт үлдэнэ. Тэр цонхонд оролцож буй суваг бүр шууд дамжуулж байгаа эсэхийг заах тэмдэгтэй —үзэгчдийн тоотой ногоон, кампанит ажлын тоглоомыг дамжуулахгүй байвал саарал, мэдэх боломжгүй байсан бол асуултын тэмдэг— бөгөөд жагсаалт өөрөө эрэмбэлэгдэнэ: эхлээд дамжуулж буйг нь үзэгч ихээс цөөн рүү, дараа нь бусдыг нь цагаан толгойн дарааллаар; цонх нээлттэй байх хугацаанд минут тутам дахин шалгана. Зөвхөн нээлттэй кампанит ажлын таб дээр: удахгүй болох болон хаагдсан таб дээр цонх Kick-ийн зурсан хэвээрээ үлдэж, тэмдэг ч, хүсэлт ч байхгүй.",
				scriptInfoAuthor: "Зохиогч:",
				scriptInfoLanguages: "Хэлүүд:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Нууцлал:",
				scriptInfoPrivacyText: "Түлхүүр үгс болон тохиргоо чинь зөвхөн хөтөч дээр чинь хадгалагдана. Дроп болон инвентарын хүсэлтүүд зөвхөн Kick-ийн өөрийн API (web.kick.com, kick.com) руу чиний одоогийн сессийг ашиглан явна; токен санах ойд байх бөгөөд хэзээ ч диск рүү бичигдэхгүй. Гуравдагч этгээд оролцохгүй бөгөөд скриптийн зохиогч руу юу ч илгээгдэхгүй.",
				liveBadgeOffline: "Офлайн",
				liveTipLive: "Шууд · {n} үзэгч",
				liveTipOffline: "Энэ кампанит ажлын тоглоомыг дамжуулахгүй байна",
				liveTipUnknown: "Шууд дамжуулж байгаа эсэхийг мэдэж чадсангүй",
				liveTipChecking: "Шууд дамжуулж байгаа эсэхийг шалгаж байна…",

				readingApiDrops: "Дропын өөрчлөлтийг API-аас уншиж байна...",
				earnedUnclaimed: "хожсон, аваагүй",
				urgentUnclaimed: "аваагүй",
				filterPending: "Дутуу зүйлтэй",
				filterSoon: "Удахгүй хаагдана",
				filterUnclaimed: "Аваагүй",
				filterQuick: "Шат ≤ 1 цаг",
				filterBarHint: "Зөвхөн нээлттэй кампанит ажлын табыг шүүнэ. Шүүлтүүрүүд хослон үйлчилнэ: карт бүгдийг нь давах ёстой.",
				noResultsFiltered: "Идэвхтэй шүүлтүүрүүдийг юу ч давсангүй.",
				clearFilters: "Шүүлтүүр арилгах",
				negativeKeywordHint: "хасахын тулд -үг гэж бич",
				sortLabel: "Эрэмбэ:",
				sortUrgent: "Түрүүлж хаагдах нь",
				sortCheapest: "Хамгийн хямд нь",
				sortCheapestHint: "Ямар нэг зүйл авахад хамгийн бага шаарддагаар нь эрэмбэлнэ. Карт дээрх ⏱ бол өөр тооцоо: бүгдийг авахад хэр их шаардагдах.",
				remainingToFinish: "эндээс бүгдийг авахад чамд дутуу байгаа хугацаа",
				noInventoryData: "Инвентар алга: юу авсан, хэр их үзсэн нь тодорхойгүй.",
				noApiData: "Кампанит ажлын API хариу өгсөнгүй: удахгүй болох, хаагдсан кампанит ажлууд болон шагнал бүрийн шаардлага дутуу байна.",
				dailyStreakReminder: "Өдөр тутмын шагнал: {done} / {total} мин үзсэн. Өнөөдрийн цувралаа битгий алдаарай.",
				streakLabel: "Цуврал",
				streakResetsIn: "тэглэгдэх хүртэл {t}",
				streakSafe: "өнөөдөр аюулгүй",
				streakAtRisk: "өнөөдөр эрсдэлтэй",
				streakRead: "Цувралаа уншихын тулд товш: Kick-ийн авдрыг нээгээд хаана, цувралыг тэр л авчирдаг",
				streakRecharges: "Цувралын цэнэг: {n}. Цуврал тасарвал Kick эдгээрийг зарцуулж тэр дор нь сэргээн, орхисон газраасаа үргэлжлүүлэх боломж олгодог",
				streakSilence: "Сануулгыг дуугүй болгох. Цувралаа аврах хүртэл хэмжигч үлдэх бөгөөд хийгдээгүй хэвээр бол маргааш дахин дуугарна",
				urgentClosesIn: "хаагдах хүртэл",
				urgentNeed: "чамд дутуу",
				urgentMinimum: "хамгийн багадаа",
				urgentNoTime: "амжихгүй",
				claimedInventoryTitle: "Авсан",
				shareCopy: "Хуваалцахаар хуулах",
				collapsePanel: "Самбарыг нуух",
				expandPanel: "Самбарыг харуулах",
				dailyRewardTitle: "Өдөр тутмын шагнал",
				dailyRewardAuto: "Хугацаа дуусахад өөрөө авагдана",
				dailyRewardClaim: "Авах",
				shareCopied: "Хуулсан",







				timeRemaining: "Үлдсэн хугацаа",
				progress: "Явц",
				rewards: "Шагналууд",
				minutesShort: "мин",
				dropDetails: "Дропын дэлгэрэнгүй"
			},
			el: {

				addKeyword: "Προσθήκη λέξης-κλειδιού",
				deleteKeywordTooltip: "Κάνε κλικ για να διαγράψεις τη λέξη-κλειδί",
				deleteKeywordQuestion: "Να διαγραφεί η λέξη-κλειδί \"{kw}\";",
				editKeywords: "Επεξεργασία λέξεων-κλειδιών",
				resetKeywords: "Επαναφορά προεπιλογών",
				confirmReset: "Να γίνει επαναφορά των προεπιλεγμένων λέξεων-κλειδιών;",
				keywordsRestored: "Οι λέξεις-κλειδιά επανήλθαν. Επαναφόρτωση...",
				keywordsModified: "Οι λέξεις-κλειδιά τροποποιήθηκαν. Οι τρέχουσες είναι: ",
				reloading: "Επαναφόρτωση...",
				currentKeywords: "Τρέχουσες λέξεις-κλειδιά (κάνε κλικ σε μία για να τη διαγράψεις):",
				noResults: "Δεν βρέθηκαν καμπάνιες που να ταιριάζουν με τις λέξεις-κλειδιά σου.",
				dropsActive: "Ανοιχτά drops",
				dropsExpired: "Κλειστά drops",
				dropsUpcoming: "Επερχόμενα drops",
				editPrompt: "Λέξεις-κλειδιά χωρισμένες με κόμμα:",
				searching: "Αναζήτηση",
				reload: "Επαναφόρτωση drops",
				resetAlerts: "Επαναφορά ειδοποιήσεων",
				confirmResetAlerts: "Να γίνει επαναφορά των ειδοποιήσεων; Όλες οι καμπάνιες που ταιριάζουν με τις λέξεις-κλειδιά σου θα εμφανιστούν ξανά ως νέες (🔔).",
				hideExpired: "Απόκρυψη κλειστών/ολοκληρωμένων από τη Συλλογή, αυτόματη διεκδίκηση drops",
				changes_detected: "Εντοπίστηκαν αλλαγές",
				viewed: "Εμφάνιση",
				markAllAsViewed: "Σήμανση όλων ως ειδωμένων",
				noNotifications: "Καμία ειδοποίηση",
				accept: "Αποδοχή",
				cancel: "Ακύρωση",
				yes: "Ναι",
				no: "Όχι",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "Πληροφορίες για το script",
				scriptInfoName: "Όνομα:",
				scriptInfoVersion: "Έκδοση:",
				scriptInfoDescription: "Περιγραφή:",
				scriptInfoDescriptionText: "Επισημαίνει πάνω στην ίδια τη σελίδα τις καμπάνιες drops που ταιριάζουν με τις λέξεις-κλειδιά σου: με πράσινο στην καρτέλα των καμπανιών, με μπλε σε εκείνη των επερχόμενων και με κόκκινο σε εκείνη των κλειστών. Το πάνελ τις παραθέτει χωρισμένες σε ανοιχτές, επερχόμενες και κλειστές —και τις τρεις μαζί, γιατί τις παίρνει από το API: κάθε καρτέλα του Kick δείχνει μόνο τη δική της λίστα, οπότε αν διάβαζε μόνο ό,τι έχεις μπροστά σου, δεν θα τις έβλεπες ποτέ μαζί—, με το διάστημα ημερομηνιών, τη λέξη-κλειδί που βρήκε την καθεμιά και κάθε ανταμοιβή με τις ώρες που ζητά. Μια λέξη-κλειδί ταιριάζει οπουδήποτε μέσα στο κείμενο, οπότε η «rage» βρίσκει μια καμπάνια με το όνομα «averageaden $5 Bonus»· η ετικέτα της κάρτας λέει ποια ήταν, ώστε καμία να μην εμφανίζεται χωρίς να εξηγείται το γιατί. Οι ανταμοιβές που έχεις ήδη παίρνουν ✓ και μια γραμμή από πάνω, μία μία, και ένα σήμα χωρίς τίποτα σε εκκρεμότητα δεν δείχνει πια τον χρόνο του. Ό,τι έχεις ήδη κερδίσει και δεν έχεις παραλάβει μπαίνει χωριστά, με 🎁 και χωρίς να θαμπώνει, γιατί του λείπει μόνο ένα κλικ, και η ειδοποίηση κλεισίματος το μετρά κι αυτό. Ό,τι πρόκειται να κλείσει μπαίνει πρώτο: όταν σε μια ανταμοιβή που δεν έχεις ακόμη τελειώνει ο χρόνος σε λιγότερο από 72 ώρες, η κάρτα της λέει πόσος χρόνος μένει και πόσο σου λείπει να δεις —με κόκκινο κάτω από 24 ώρες— ή ότι δεν φτάνει πια ο χρόνος, και το ίδιο ⏳ εμφανίζεται στην κάρτα της καμπάνιας στη σελίδα. Οι επερχόμενες έχουν κι αυτές τις ανταμοιβές τους και το κόστος κάθε σταδίου, αλλά ποτέ προθεσμία: πριν ανοίξει τίποτα δεν είναι επείγον, και μια αντίστροφη μέτρηση την προηγούμενη μέρα απλώς προκαλεί ανησυχία. Και μια κλειστή που την έχεις ήδη διεκδικήσει ολόκληρη δεν εμφανίζεται στη λίστα, γιατί το Kick τη μεταφέρει στις διεκδικημένες: το πάνελ δεν δείχνει γραμμές που η σελίδα δεν έχει. Επεξεργάσιμες λέξεις-κλειδιά: κλικ σε μία για να τη διαγράψεις, + για να προσθέσεις, μαζική επεξεργασία ή επαναφορά των προεπιλεγμένων. Μια λέξη-κλειδί που αρχίζει με «-» αποκλείει: η «-console» αφήνει έξω την καμπάνια ακόμη κι αν την είχε βρει άλλη λέξη-κλειδί, και παίρνει μαζί της την επισήμανση, την κάρτα και την ειδοποίηση. Και τέσσερα φίλτρα προβολής περιορίζουν τη λίστα των ανοιχτών χωρίς να αγγίζουν τίποτε άλλο —ό,τι σου λείπει ακόμη, ό,τι κλείνει σύντομα, ό,τι έχεις κερδίσει και δεν έχεις παραλάβει, και ό,τι αποκτάται σε μία ώρα ή λιγότερο—: συνδυάζονται, οπότε μια κάρτα πρέπει να τα περνά όλα· μένουν αποθηκευμένα, και η καρτέλα λέει πόσες κάρτες φαίνονται από πόσες υπάρχουν. Η λίστα των ανοιχτών ταξινομείται κατά ό,τι κλείνει νωρίτερα ή κατά ό,τι σου ζητά τον λιγότερο χρόνο, όπως προτιμάς. Και κάθε ανοιχτή καμπάνια έχει στη δική της κάρτα στη σελίδα τον χρόνο που σου λείπει για να πάρεις ό,τι απομένει —την πιο ακριβή της ανταμοιβή, γιατί ο χρόνος παρακολούθησης μετρά ανά καμπάνια—, ώστε το κόστος να φαίνεται καθώς κάνεις κύλιση. Οι ανοιχτές και οι επερχόμενες καμπάνιες αντιγράφονται ως κείμενο με το 🔗: τίτλος, ημερομηνίες και ανταμοιβές, με σύνδεσμο προς την καρτέλα όπου βρίσκονται —ανοιχτές ή επερχόμενες—, γιατί στο Kick μια καμπάνια δεν έχει δική της διεύθυνση. Αν δεν φτάσουν τα δεδομένα σου για ό,τι έχεις διεκδικήσει και δει —χωρίς αυτά δεν φαίνεται τι έχεις ούτε πόσο έχεις δει—, το πάνελ το λέει αντί να μένει σιωπηλό με σβηστές τις ενδείξεις. Και το ίδιο αν το API των καμπανιών δεν απαντήσει μετά από αρκετές νέες προσπάθειες: χωρίς αυτό λείπουν οι επερχόμενες, οι κλειστές και ό,τι ζητά κάθε ανταμοιβή. Όπου το Kick σχεδιάζει μπάρα προόδου, αν περάσεις τον δείκτη από πάνω σου λέει ακριβώς πόσος χρόνος παρακολούθησης σου λείπει, και ένα κλικ ανοίγει τις λεπτομέρειες του drop. Στην καρτέλα των διεκδικημένων σχεδιάζεται ένα δικό του πλέγμα που λέει επιπλέον πόσος καιρός πέρασε από τότε που απέκτησες το καθένα, και αντικαθιστά τη λίστα του Kick για να μη δείχνει τα ίδια δύο φορές. Το κουτάκι κρύβει τα ολοκληρωμένα και ενεργοποιεί την αυτόματη διεκδίκηση, τόσο των drops που τελείωσαν όσο και του σεντουκιού ημερήσιας ανταμοιβής που δίνει το Kick για την παρακολούθηση streams (το οποίο δεν είναι drop): το σεντούκι ανοίγει μόνο όταν η ανταμοιβή είναι διαθέσιμη, εντοπίζεται χωρίς να εξαρτάται από τη γλώσσα και ελέγχεται πάντα μετά τα drops, ποτέ ενδιάμεσα. Και διεκδικεί και στην καρτέλα των κλειστών: αυτό που λήγει μαζί με την καμπάνια είναι η πρόοδος, όχι ό,τι έχεις ήδη κερδίσει, οπότε μια ανταμοιβή που ξεκλείδωσες πριν από το κλείσιμο συνεχίζει να παραλαμβάνεται από εκεί. Εκτός αν η καμπάνια ζητά να συνδέσεις τον λογαριασμό του παιχνιδιού και δεν είναι συνδεδεμένος: το Kick αφήνει το κουμπί ενεργό και βγάζει σφάλμα μόνο όταν πατηθεί, οπότε εκεί δεν το πατά, και η ανταμοιβή μένει σε κοινή θέα μέχρι να τον συνδέσεις. Και τα ολοκληρωμένα που κρύβει περιλαμβάνουν την ανταμοιβή που έχεις ήδη διεκδικήσει, την οποία το Kick αφήνει στη σελίδα σαν γυμνό πλακίδιο: αυτό που κρίνει ότι έχει διεκδικηθεί είναι τα δεδομένα σου για ό,τι έχεις διεκδικήσει, όχι η μορφή της σελίδας. Και το σεντούκι εμφανίζεται επιπλέον ως ένα ακόμη πλακίδιο σε αυτό το πλέγμα, με την μπάρα προόδου του Kick: τα λεπτά παρακολούθησης που του λείπουν —ο δείκτης από πάνω τα λέει, και ένα κλικ ανοίγει το αναδυόμενο παράθυρο του σεντουκιού χωρίς να διεκδικήσει τίποτα—, ότι θα διεκδικηθεί μόνο του όταν φτάσει στο τέλος, και —μόλις μπορεί να παραληφθεί— ένα κουμπί που το παραλαμβάνει και αφήνει ανοιχτό το αποτέλεσμα του Kick. Και μόνο το σημερινό: μόλις λήξει το χρονικό διάστημα της ημέρας, το πλακίδιο εξαφανίζεται μέχρι να έρθει η νέα πρόκληση. Και αν το Kick έχει ένα σεντούκι εκδήλωσης εκτός από το ημερήσιο —όπως εκείνο του Halloween—, εμφανίζεται ως ένα ακόμη πλακίδιο με το όνομά του, τα λεπτά του και το δικό του κινούμενο σεντούκι, παρμένο από το Kick και όχι από το script, οπότε ένα καινούργιο εμφανίζεται μόνο του· η αυτόματη διεκδίκηση παραλαμβάνει όλα όσα είναι έτοιμα, το ένα μετά το άλλο στο ίδιο άνοιγμα του σεντουκιού, και αυτά δεν μετρούν για το σερί. Και με το κουτάκι τσεκαρισμένο, ό,τι ρίχνει ένα εποχικό σεντούκι σημειώνεται επιπλέον ως ειδωμένο στις «Ανταμοιβές», σαν να είχες μπει σε εκείνη την καρτέλα, οπότε το Kick δεν σου το ξεπακετάρει πια εκεί. Και το εβδομαδιαίο σεντούκι του Kick —600 λεπτά μέσα στην εβδομάδα, από Δευτέρα σε Δευτέρα— έχει τα ίδια: το πλακίδιό του, την αυτόματη διεκδίκησή του και τη λωρίδα του, και ούτε αυτό μετρά για το σερί. Στην καρτέλα 🔔, το καθένα έχει επιπλέον μια λωρίδα κάτω από τον μετρητή του σερί, μόνο ενημερωτική: πόσο έχεις δει, πόσο σου λείπει και πότε μηδενίζεται. Ένα κλικ στο πλακίδιο ή στη λωρίδα ενός σεντουκιού ανοίγει το αναδυόμενο παράθυρο του Kick με εκείνο το σεντούκι μπροστά: το ημερήσιο στο ημερήσιο και της εκδήλωσης στο δικό του. Σημαδεύει με 🔔 —στο πάνελ και στην ίδια την κάρτα— τις καμπάνιες που άλλαξαν από την τελευταία φορά, με έναν αριθμό εκκρεμοτήτων και ένα κουμπί 👁️ που τις σημειώνει ως ειδωμένες και σε πηγαίνει στην καρτέλα των καμπανιών. Και αν πατήσεις μια κάρτα του πάνελ, σε πηγαίνει στην καμπάνια της στη σελίδα —στην καρτέλα όπου βρίσκεται, αν δεν είναι αυτή που έχεις μπροστά σου—, και μόλις φτάσεις το πάνελ επιστρέφει σε εκείνη την κάρτα και την τονίζει για λίγα δευτερόλεπτα με το χρώμα της ενότητάς της, για να μην τη χάσεις από τα μάτια σου. Και το ημερήσιο σερί δεν είναι πια μια ακόμη γραμμή: το πάνελ σχεδιάζει τον μετρητή του σεντουκιού —συνεχόμενες μέρες, λεπτά παρακολούθησης, πότε μηδενίζεται και αν είναι ασφαλές—, που δεν μπορεί να απορριφθεί μέχρι να το σώσεις· το 👁️ βάζει σε σίγαση μόνο τον ήχο ειδοποίησης και τον αριθμό, ο ήχος ακούγεται μία φορά ανά ημέρα και ανά χρονικό διάστημα, και με το κουτάκι τσεκαρισμένο το πάνελ μένει σε εκείνη την καρτέλα μέχρι το σερί να είναι ασφαλές. Και με το σερί ήδη διαβασμένο, ένα κλικ στον μετρητή ανοίγει το αναδυόμενο παράθυρο του σεντουκιού, όπως και το πλακίδιό του: μόνο ανοίγει, ποτέ δεν διεκδικεί. Και δίπλα στις μέρες, ο μπλε κεραυνός του Kick με τις επαναφορτίσεις που σου απομένουν: το Kick σε αφήνει να τις ξοδέψεις για να ανακτήσεις αμέσως ένα χαμένο σερί, και το script δεν ξοδεύει ποτέ καμία. Και στην καρτέλα των καμπανιών, σε υπολογιστή, τα κουμπιά που βάζει το Kick πάνω σε κάθε κάρτα —«Πάρε μέρος», «Σύνδεση»— κατεβαίνουν δίπλα στο «Περισσότερες λεπτομέρειες», όπως τα τοποθετεί ήδη το Kick στο κινητό. Και τα κανάλια και η κατηγορία στο παράθυρο «Περισσότερες λεπτομέρειες», καθώς και όλα τα «Πάρε μέρος», ανοίγουν σε νέα καρτέλα, ώστε η λίστα των καμπανιών να μένει εκεί που την άφησες. Στο ίδιο παράθυρο, κάθε κανάλι που συμμετέχει έχει μια ένδειξη για το αν μεταδίδει ζωντανά —πράσινη με τους θεατές του, γκρι αν δεν μεταδίδει το παιχνίδι της καμπάνιας, ένα ερωτηματικό αν δεν ήταν δυνατό να διαπιστωθεί— και η λίστα ταξινομείται μόνη της: πρώτα όσα μεταδίδουν, από τους περισσότερους προς τους λιγότερους θεατές, και μετά τα υπόλοιπα αλφαβητικά· ελέγχεται ξανά κάθε λεπτό όσο το παράθυρο μένει ανοιχτό. Μόνο στην καρτέλα των ανοιχτών καμπανιών: στις επερχόμενες και στις κλειστές το παράθυρο μένει όπως το σχεδιάζει το Kick, χωρίς ενδείξεις και χωρίς ερωτήματα.",
				scriptInfoAuthor: "Δημιουργός:",
				scriptInfoLanguages: "Γλώσσες:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "Απόρρητο:",
				scriptInfoPrivacyText: "Οι λέξεις-κλειδιά και οι ρυθμίσεις σου αποθηκεύονται μόνο στο πρόγραμμα περιήγησής σου. Τα ερωτήματα για τα drops και τη Συλλογή πηγαίνουν αποκλειστικά στο API του ίδιου του Kick (web.kick.com, kick.com), με τη δική σου συνεδρία· το token κρατιέται στη μνήμη και δεν αποθηκεύεται ποτέ στον δίσκο. Δεν εμπλέκονται τρίτοι και δεν αποστέλλεται τίποτα στον δημιουργό του script.",
				liveBadgeOffline: "Εκτός σύνδεσης",
				liveTipLive: "Ζωντανά · {n} θεατές",
				liveTipOffline: "Δεν μεταδίδει το παιχνίδι αυτής της καμπάνιας",
				liveTipUnknown: "Δεν ήταν δυνατό να διαπιστωθεί αν μεταδίδει ζωντανά",
				liveTipChecking: "Έλεγχος αν μεταδίδει ζωντανά…",

				readingApiDrops: "Ανάγνωση αλλαγών στα drops από το API...",
				earnedUnclaimed: "κερδισμένο, μένει η διεκδίκηση",
				urgentUnclaimed: "αδιεκδίκητα",
				filterPending: "Κάτι εκκρεμεί",
				filterSoon: "Κλείνει σύντομα",
				filterUnclaimed: "Αδιεκδίκητα",
				filterQuick: "Στάδιο ≤ 1 ώρα",
				filterBarHint: "Φιλτράρει μόνο την καρτέλα των ανοιχτών. Τα φίλτρα συνδυάζονται: μια κάρτα πρέπει να τα περνά όλα.",
				noResultsFiltered: "Τίποτα δεν περνά τα ενεργά φίλτρα.",
				clearFilters: "Καθαρισμός φίλτρων",
				negativeKeywordHint: "γράψε -λέξη για να την εξαιρέσεις",
				sortLabel: "Ταξινόμηση:",
				sortUrgent: "Ό,τι κλείνει νωρίτερα",
				sortCheapest: "Το πιο φθηνό",
				sortCheapestHint: "Ταξινομεί με βάση ό,τι ζητά το λιγότερο για να πάρεις κάτι. Το ⏱ της κάρτας είναι άλλος υπολογισμός: πόσο κοστίζει να τα πάρεις όλα.",
				remainingToFinish: "όσο σου λείπει για να τα πάρεις όλα από εδώ",
				noInventoryData: "Χωρίς δεδομένα Συλλογής: δεν είναι γνωστό τι έχεις διεκδικήσει ούτε πόσο έχεις παρακολουθήσει.",
				noApiData: "Το API των καμπανιών δεν απάντησε: λείπουν οι επερχόμενες, οι κλειστές και ό,τι ζητά κάθε ανταμοιβή.",
				dailyStreakReminder: "Ημερήσια ανταμοιβή: έχεις δει {done} από τα {total} λεπτά. Μη χάσεις το σημερινό σερί.",
				streakLabel: "Σερί",
				streakResetsIn: "μηδενίζεται σε {t}",
				streakSafe: "ασφαλές σήμερα",
				streakAtRisk: "σε κίνδυνο σήμερα",
				streakRead: "Κάνε κλικ για να διαβάσεις το σερί σου: ανοίγει και κλείνει το σεντούκι του Kick, που είναι αυτό που το φέρνει",
				streakRecharges: "Επαναφορτίσεις σερί: {n}. Αν χάσεις το σερί, το Kick σε αφήνει να τις ξοδέψεις για να το επαναφέρεις αμέσως και να συνεχίσεις από εκεί που το άφησες",
				streakSilence: "Σίγαση της ειδοποίησης. Ο μετρητής μένει μέχρι να σώσεις το σερί, και αύριο θα ακουστεί ξανά αν δεν έχει γίνει ακόμη",
				urgentClosesIn: "κλείνει σε",
				urgentNeed: "σου λείπουν",
				urgentMinimum: "το ελάχιστο",
				urgentNoTime: "δεν φτάνει ο χρόνος",
				claimedInventoryTitle: "Διεκδικημένα",
				shareCopy: "Αντιγραφή για κοινοποίηση",
				collapsePanel: "Απόκρυψη του πάνελ",
				expandPanel: "Εμφάνιση του πάνελ",
				dailyRewardTitle: "Ημερήσια ανταμοιβή",
				dailyRewardAuto: "Διεκδικείται αυτόματα όταν τελειώσει ο χρόνος",
				dailyRewardClaim: "Διεκδίκηση",
				shareCopied: "Αντιγράφηκε",







				timeRemaining: "Χρόνος που απομένει",
				progress: "Πρόοδος",
				rewards: "Ανταμοιβές",
				minutesShort: "λεπ.",
				dropDetails: "Λεπτομέρειες του drop"
			},
			th: {

				addKeyword: "เพิ่มคีย์เวิร์ด",
				deleteKeywordTooltip: "คลิกเพื่อลบคีย์เวิร์ด",
				deleteKeywordQuestion: "ลบคีย์เวิร์ด \"{kw}\"?",
				editKeywords: "แก้ไขคีย์เวิร์ด",
				resetKeywords: "คืนค่าเริ่มต้น",
				confirmReset: "คืนค่าคีย์เวิร์ดเป็นค่าเริ่มต้นหรือไม่?",
				keywordsRestored: "คืนค่าคีย์เวิร์ดแล้ว กำลังโหลดใหม่...",
				keywordsModified: "คีย์เวิร์ดถูกแก้ไขแล้ว คีย์เวิร์ดปัจจุบันคือ: ",
				reloading: "กำลังโหลดใหม่...",
				currentKeywords: "คีย์เวิร์ดปัจจุบัน (คลิกที่คีย์เวิร์ดเพื่อลบ):",
				noResults: "ไม่พบแคมเปญที่ตรงกับคีย์เวิร์ดของคุณ",
				dropsActive: "ดรอปที่เปิดอยู่",
				dropsExpired: "ดรอปที่ปิดแล้ว",
				dropsUpcoming: "ดรอปที่กำลังจะมาถึง",
				editPrompt: "คีย์เวิร์ดคั่นด้วยเครื่องหมายจุลภาค:",
				searching: "กำลังค้นหา",
				reload: "โหลดดรอปใหม่",
				resetAlerts: "รีเซ็ตการแจ้งเตือน",
				confirmResetAlerts: "รีเซ็ตการแจ้งเตือนหรือไม่? ทุกแคมเปญที่ตรงกับคีย์เวิร์ดของคุณจะแสดงเป็นรายการใหม่อีกครั้ง (🔔)",
				hideExpired: "ซ่อนรายการที่ปิด/เสร็จสิ้นแล้วในคลัง และเคลมดรอปอัตโนมัติ",
				changes_detected: "ตรวจพบการเปลี่ยนแปลง",
				viewed: "แสดง",
				markAllAsViewed: "ทำเครื่องหมายว่าดูแล้วทั้งหมด",
				noNotifications: "ไม่มีการแจ้งเตือน",
				accept: "ตกลง",
				cancel: "ยกเลิก",
				yes: "ใช่",
				no: "ไม่",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "ข้อมูลสคริปต์",
				scriptInfoName: "ชื่อ:",
				scriptInfoVersion: "เวอร์ชัน:",
				scriptInfoDescription: "คำอธิบาย:",
				scriptInfoDescriptionText: "ไฮไลต์แคมเปญดรอปที่ตรงกับคีย์เวิร์ดของคุณบนหน้าเว็บโดยตรง โดยเป็นสีเขียวในแท็บแคมเปญ สีฟ้าในแท็บที่กำลังจะมาถึง และสีแดงในแท็บที่ปิดแล้ว\nแผงจะแสดงรายการแยกเป็นที่เปิดอยู่ ที่กำลังจะมาถึง และที่ปิดแล้ว (แสดงทั้งสามพร้อมกัน เพราะดึงมาจาก API ขณะที่แต่ละแท็บของ Kick แสดงเฉพาะรายการของตัวเอง ถ้าอ่านแค่สิ่งที่อยู่ตรงหน้าก็จะไม่มีทางเห็นทั้งสามพร้อมกัน) พร้อมช่วงวันที่ คีย์เวิร์ดที่ค้นเจอ และรางวัลแต่ละรายการพร้อมจำนวนชั่วโมงที่ต้องดู\nคีย์เวิร์ดจะตรงกับข้อความตรงไหนก็ได้ ดังนั้น “rage” จึงเจอแคมเปญชื่อ “averageaden $5 Bonus” ได้ และป้ายบนการ์ดจะบอกว่าเป็นคีย์เวิร์ดไหน เพื่อไม่ให้มีแคมเปญใดโผล่มาโดยไม่มีคำอธิบายว่าทำไม\nรางวัลที่คุณมีอยู่แล้วจะมีเครื่องหมาย ✓ และถูกขีดฆ่าทีละรายการ ส่วนตราสัญลักษณ์ที่ไม่มีอะไรค้างแล้วจะไม่แสดงเวลาของมันอีก\nสิ่งที่คุณได้รับแล้วแต่ยังไม่ได้เคลมจะแยกไว้ต่างหาก พร้อม 🎁 และไม่ถูกทำให้จางลง เพราะเหลือแค่คลิกเดียว และการแจ้งเตือนว่าใกล้ปิดก็นับรวมรายการเหล่านี้ด้วย\nสิ่งที่ใกล้ปิดจะขึ้นก่อน เมื่อรางวัลที่คุณยังไม่มีเหลือเวลาไม่ถึง 72 ชั่วโมง การ์ดของรางวัลนั้นจะบอกว่าเหลือเวลาอีกเท่าไรและคุณยังต้องดูอีกนานเท่าไร (เป็นสีแดงเมื่อเหลือไม่ถึง 24 ชั่วโมง) หรือบอกว่าไม่ทันแล้ว และ ⏳ เดียวกันจะไปปรากฏบนการ์ดของแคมเปญในหน้าเว็บด้วย\nแคมเปญที่กำลังจะมาถึงก็แสดงรางวัลและเวลาที่แต่ละขั้นต้องใช้ด้วย แต่จะไม่มีกำหนดเวลาเลย เพราะก่อนแคมเปญจะเปิดก็ยังไม่มีอะไรต้องรีบ และการนับถอยหลังตั้งแต่วันก่อนมีแต่จะทำให้ตกใจ\nส่วนแคมเปญที่ปิดแล้วซึ่งคุณเคลมครบหมดแล้วจะไม่ถูกแสดงในรายการ เพราะ Kick ย้ายไปไว้ที่แท็บที่เคลมแล้ว แผงจะไม่แสดงแถวที่หน้าเว็บไม่มี\nแก้ไขคีย์เวิร์ดได้ คลิกที่คีย์เวิร์ดเพื่อลบ กด + เพื่อเพิ่ม แก้ไขทั้งหมดในครั้งเดียว หรือคืนค่าเริ่มต้น\nคีย์เวิร์ดที่ขึ้นต้นด้วย “-” ใช้ตัดออก เช่น “-console” จะตัดแคมเปญนั้นทิ้งแม้คีย์เวิร์ดอื่นจะค้นเจอแล้วก็ตาม และเอาไฮไลต์ การ์ด และการแจ้งเตือนของแคมเปญนั้นออกไปด้วย\nนอกจากนี้ยังมีตัวกรองมุมมองสี่แบบที่ช่วยย่อรายการที่เปิดอยู่โดยไม่แตะต้องส่วนอื่น (สิ่งที่คุณยังขาด สิ่งที่ใกล้ปิด สิ่งที่ได้รับแล้วแต่ยังไม่ได้เคลม และสิ่งที่ได้ภายใน 1 ชั่วโมงหรือน้อยกว่า) ตัวกรองจะทำงานร่วมกัน โดยการ์ดต้องผ่านครบทุกตัว ระบบจะจำค่าไว้ และแท็บจะบอกว่ากำลังแสดงการ์ดกี่ใบจากทั้งหมดกี่ใบ\nรายการที่เปิดอยู่เรียงได้ตามสิ่งที่ปิดก่อน หรือตามสิ่งที่ใช้เวลาน้อยที่สุด แล้วแต่คุณเลือก\nแคมเปญที่เปิดอยู่แต่ละแคมเปญจะแสดงบนการ์ดของตัวเองในหน้าเว็บว่าคุณยังต้องใช้เวลาอีกเท่าไรจึงจะได้ทุกอย่างที่เหลือ (คิดจากรางวัลที่ใช้เวลามากที่สุด เพราะเวลาที่ดูนับแยกตามแคมเปญ) คุณจึงเห็นต้นทุนเวลาได้ขณะเลื่อนหน้าจอ\nแคมเปญที่เปิดอยู่และที่กำลังจะมาถึงคัดลอกเป็นข้อความได้ด้วย 🔗 ทั้งชื่อ วันที่ และรางวัล พร้อมลิงก์ไปยังแท็บที่แคมเปญนั้นอยู่ (แคมเปญที่เปิดอยู่หรือที่กำลังจะมาถึง) เพราะใน Kick แคมเปญไม่มี URL ของตัวเอง\nหากข้อมูลการเคลมและการดูของคุณไม่มาถึง (ถ้าไม่มีข้อมูลนี้ก็ไม่รู้ว่าคุณมีอะไรบ้างและดูไปแล้วเท่าไร) แผงจะบอกให้รู้ แทนที่จะเงียบไปพร้อมกับเครื่องหมายที่ดับหมด\nและจะเป็นแบบเดียวกันหาก API ของแคมเปญไม่ตอบกลับหลังจากลองใหม่หลายครั้ง เพราะถ้าไม่มี API นี้ ก็จะขาดแคมเปญที่กำลังจะมาถึง แคมเปญที่ปิดแล้ว และเวลาที่รางวัลแต่ละรายการต้องใช้\nตรงไหนที่ Kick แสดงแถบความคืบหน้า การชี้เมาส์จะบอกเวลาการดูที่คุณยังขาดอย่างแม่นยำ และการคลิกจะเปิดรายละเอียดของดรอป\nในแท็บที่เคลมแล้ว สคริปต์จะแสดงตารางของตัวเองซึ่งบอกด้วยว่าคุณได้แต่ละอย่างมานานเท่าไรแล้ว และใช้แทนรายการของ Kick เพื่อไม่ให้แสดงสิ่งเดียวกันซ้ำสองครั้ง\nช่องติ๊กจะซ่อนสิ่งที่เสร็จสิ้นแล้วและเปิดการเคลมอัตโนมัติ ทั้งดรอปที่ดูครบแล้วและหีบรางวัลรายวันที่ Kick ให้จากการดูสตรีม (ซึ่งไม่ใช่ดรอป) โดยหีบจะถูกเปิดก็ต่อเมื่อรางวัลพร้อมให้รับจริงเท่านั้น ตรวจจับได้โดยไม่ขึ้นกับภาษา และจะตรวจหลังจากจัดการดรอปเสร็จแล้วเสมอ ไม่ทำแทรกระหว่างนั้น\nและยังเคลมในแท็บที่ปิดแล้วด้วย สิ่งที่หมดอายุไปพร้อมแคมเปญคือความคืบหน้า ไม่ใช่สิ่งที่คุณได้รับไปแล้ว ดังนั้นรางวัลที่คุณปลดล็อกได้ก่อนแคมเปญปิดก็ยังเคลมจากตรงนั้นได้\nเว้นแต่แคมเปญจะให้เชื่อมโยงบัญชีเกมแต่คุณยังไม่ได้เชื่อมโยง ซึ่ง Kick จะปล่อยให้ปุ่มกดได้และแสดงข้อผิดพลาดเมื่อกดเท่านั้น ตรงนั้นสคริปต์จึงไม่กด และรางวัลจะยังแสดงอยู่จนกว่าคุณจะเชื่อมโยงบัญชี\nและสิ่งที่เสร็จสิ้นแล้วที่ถูกซ่อนยังรวมถึงรางวัลที่คุณเคลมไปแล้ว ซึ่ง Kick ทิ้งไว้บนหน้าเว็บเป็นไทล์เปล่าๆ สิ่งที่ตัดสินว่าเคลมแล้วคือข้อมูลการเคลมของคุณ ไม่ใช่หน้าตาของหน้าเว็บ\nและหีบนี้ยังแสดงเป็นไทล์อีกอันในตารางนั้นด้วย พร้อมแถบความคืบหน้าของ Kick โดยบอกจำนวนนาทีการดูที่ยังขาด (ชี้เมาส์เพื่อดูตัวเลข และคลิกเพื่อเปิดหน้าต่างของหีบโดยไม่เคลมอะไร) บอกว่าจะเคลมให้เองเมื่อดูครบ และ (ทันทีที่เคลมได้) มีปุ่มที่เคลมหีบแล้วเปิดผลลัพธ์ของ Kick ค้างไว้\nและแสดงเฉพาะของวันนี้ เมื่อช่วงเวลาของวันปิดลง ไทล์จะหายไปจนกว่าภารกิจใหม่จะมาถึง\nและหาก Kick มีหีบอีเวนต์นอกเหนือจากหีบรายวัน (เช่น หีบฮาโลวีน) ก็จะแสดงเป็นไทล์อีกอันพร้อมชื่อ จำนวนนาที และหีบแอนิเมชันของมันเอง ซึ่งดึงมาจาก Kick ไม่ใช่จากสคริปต์ หีบใหม่จึงปรากฏขึ้นเอง การเคลมอัตโนมัติจะเคลมทุกหีบที่พร้อม ทีละหีบต่อเนื่องกันในการเปิดหีบครั้งเดียวกัน และหีบเหล่านี้ไม่นับรวมในสตรีค\nและเมื่อติ๊กช่องไว้ สิ่งที่ได้จากหีบประจำซีซันจะถูกทำเครื่องหมายว่าดูแล้วในแท็บ “รางวัล” ด้วย เหมือนกับว่าคุณเข้าไปที่แท็บนั้นแล้ว Kick จึงไม่แกะกล่องให้คุณดูที่นั่นอีก\nและหีบรายสัปดาห์ของ Kick (600 นาทีตลอดทั้งสัปดาห์ จากวันจันทร์ถึงวันจันทร์) ก็ได้แบบเดียวกัน ทั้งไทล์ การเคลมอัตโนมัติ และแถบของมัน และก็ไม่นับรวมในสตรีคเช่นกัน\nในแท็บ 🔔 แต่ละหีบยังมีแถบอยู่ใต้มาตรวัดสตรีค ซึ่งมีไว้ให้ข้อมูลเท่านั้น บอกว่าคุณดูไปแล้วเท่าไร ยังขาดอีกเท่าไร และจะรีเซ็ตเมื่อไร\nการคลิกไทล์หรือแถบของหีบจะเปิดหน้าต่างของ Kick โดยมีหีบนั้นอยู่ด้านหน้า หีบรายวันเปิดที่หีบรายวัน และหีบอีเวนต์เปิดที่หีบของมันเอง\nแคมเปญที่เปลี่ยนแปลงไปตั้งแต่ครั้งล่าสุดจะมี 🔔 (ทั้งในแผงและบนการ์ดในหน้าเว็บ) พร้อมจำนวนรายการที่ยังไม่ได้ดู และปุ่ม 👁️ ที่ทำเครื่องหมายว่าดูแล้วและพาคุณไปที่แท็บแคมเปญ\nและการคลิกการ์ดในแผงจะพาคุณไปยังแคมเปญนั้นในหน้าเว็บ (ไปยังแท็บที่แคมเปญนั้นอยู่ หากไม่ใช่แท็บที่คุณเปิดอยู่) และเมื่อไปถึง แผงจะเลื่อนกลับไปที่การ์ดนั้นแล้วไฮไลต์ไว้สองสามวินาทีด้วยสีของหมวด เพื่อไม่ให้คุณคลาดสายตา\nและสตรีครายวันไม่ได้เป็นแค่แถวหนึ่งอีกต่อไป แผงจะแสดงมาตรวัดของหีบ (จำนวนวันต่อเนื่อง นาทีที่ดูแล้ว เวลาที่จะรีเซ็ต และปลอดภัยแล้วหรือยัง) ซึ่งปิดทิ้งไม่ได้จนกว่าคุณจะรักษาสตรีคไว้ได้ ปุ่ม 👁️ ทำได้แค่ปิดเสียงเตือนและตัวนับ เสียงจะดังครั้งเดียวต่อวันและต่อช่วงเวลา และเมื่อติ๊กช่องไว้ แผงจะค้างอยู่ที่แท็บนั้นจนกว่าสตรีคจะปลอดภัย\nและเมื่ออ่านสตรีคแล้ว การคลิกมาตรวัดจะเปิดหน้าต่างของหีบ เหมือนกับไทล์ของมัน คือเปิดอย่างเดียว ไม่เคลมเลย\nและข้างจำนวนวันจะมีสายฟ้าสีฟ้าของ Kick พร้อมจำนวนรีชาร์จที่คุณเหลืออยู่ Kick ให้คุณใช้รีชาร์จเพื่อกู้สตรีคที่ขาดไปกลับคืนมาได้ทันที และสคริปต์จะไม่ใช้รีชาร์จเลยแม้แต่ครั้งเดียว\nและในแท็บแคมเปญบนเดสก์ท็อป ปุ่มที่ Kick วางไว้ด้านบนของการ์ดแต่ละใบ (“เข้าร่วม” และ “เชื่อมต่อ”) จะย้ายลงมาอยู่ข้าง “รายละเอียดเพิ่มเติม” เหมือนที่ Kick จัดวางไว้บนมือถืออยู่แล้ว\nและช่องกับหมวดหมู่ในหน้าต่าง “รายละเอียดเพิ่มเติม” รวมถึงปุ่ม “เข้าร่วม” ทุกปุ่ม จะเปิดในแท็บใหม่ เพื่อให้รายการแคมเปญยังอยู่ตรงที่คุณค้างไว้\nในหน้าต่างเดียวกันนั้น ช่องที่เข้าร่วมแต่ละช่องจะมีเครื่องหมายบอกว่ากำลังถ่ายทอดสดอยู่หรือไม่ (สีเขียวพร้อมจำนวนผู้ชม สีเทาหากไม่ได้สตรีมเกมของแคมเปญ และเครื่องหมายคำถามหากตรวจสอบไม่ได้) และรายชื่อจะเรียงเอง โดยช่องที่กำลังสตรีมขึ้นก่อน เรียงจากผู้ชมมากไปน้อย แล้วตามด้วยช่องอื่นๆ ตามลำดับตัวอักษร และจะตรวจสอบใหม่ทุกนาทีขณะที่หน้าต่างยังเปิดอยู่\nทั้งนี้เฉพาะในแท็บแคมเปญที่เปิดอยู่เท่านั้น ในแท็บที่กำลังจะมาถึงและที่ปิดแล้ว หน้าต่างจะคงไว้ตามที่ Kick แสดง โดยไม่มีเครื่องหมายและไม่มีการตรวจสอบ",
				scriptInfoAuthor: "ผู้เขียน:",
				scriptInfoLanguages: "ภาษา:",
				scriptInfoGitHub: "GitHub:",
				scriptInfoPrivacy: "ความเป็นส่วนตัว:",
				scriptInfoPrivacyText: "คีย์เวิร์ดและการตั้งค่าของคุณจะถูกเก็บไว้ในเบราว์เซอร์ของคุณเท่านั้น\nการค้นหาข้อมูลดรอปและคลังจะส่งไปยัง API ของ Kick เองเท่านั้น (web.kick.com, kick.com) โดยใช้เซสชันของคุณเอง ส่วนโทเค็นจะเก็บไว้ในหน่วยความจำ และจะไม่ถูกบันทึกลงดิสก์เลย\nไม่มีบุคคลที่สามเกี่ยวข้อง และไม่มีการส่งข้อมูลใดๆ ไปยังผู้เขียนสคริปต์",
				liveBadgeOffline: "ออฟไลน์",
				liveTipLive: "ถ่ายทอดสดอยู่ · ผู้ชม {n} คน",
				liveTipOffline: "ไม่ได้สตรีมเกมของแคมเปญนี้",
				liveTipUnknown: "ไม่ทราบว่ากำลังถ่ายทอดสดอยู่หรือไม่",
				liveTipChecking: "กำลังตรวจสอบว่าถ่ายทอดสดอยู่หรือไม่…",

				readingApiDrops: "กำลังอ่านการเปลี่ยนแปลงของดรอปจาก API...",
				earnedUnclaimed: "ได้รับแล้ว ยังไม่ได้เคลม",
				urgentUnclaimed: "รายการยังไม่ได้เคลม",
				filterPending: "ยังมีที่ค้างอยู่",
				filterSoon: "ใกล้ปิด",
				filterUnclaimed: "ยังไม่ได้เคลม",
				filterQuick: "ขั้น ≤ 1 ชม.",
				filterBarHint: "กรองเฉพาะแท็บ “ดรอปที่เปิดอยู่” เท่านั้น ตัวกรองจะทำงานร่วมกัน โดยการ์ดต้องผ่านครบทุกตัว",
				noResultsFiltered: "ไม่มีรายการที่ผ่านตัวกรองที่ใช้อยู่",
				clearFilters: "ล้างตัวกรอง",
				negativeKeywordHint: "พิมพ์ -คำ เพื่อตัดออก",
				sortLabel: "เรียงตาม:",
				sortUrgent: "ปิดก่อน",
				sortCheapest: "ใช้เวลาน้อยสุด",
				sortCheapestHint: "เรียงตามสิ่งที่ใช้เวลาน้อยที่สุดเพื่อให้ได้รางวัลสักอย่าง ส่วน ⏱ บนการ์ดเป็นอีกตัวเลขหนึ่ง คือเวลาที่ต้องใช้เพื่อเอาทุกอย่าง",
				remainingToFinish: "เวลาที่คุณยังต้องใช้เพื่อเอาทุกอย่างจากที่นี่",
				noInventoryData: "ไม่มีข้อมูลคลัง ไม่รู้ว่าคุณเคลมอะไรไปแล้วและดูไปแล้วเท่าไร",
				noApiData: "API ของแคมเปญไม่ตอบกลับ จึงขาดแคมเปญที่กำลังจะมาถึง แคมเปญที่ปิดแล้ว และเวลาที่รางวัลแต่ละรายการต้องใช้",
				dailyStreakReminder: "รางวัลรายวัน: ดูไปแล้ว {done} จาก {total} นาที อย่าให้สตรีควันนี้ขาด",
				streakLabel: "สตรีค",
				streakResetsIn: "รีเซ็ตในอีก {t}",
				streakSafe: "วันนี้ปลอดภัยแล้ว",
				streakAtRisk: "วันนี้เสี่ยงขาด",
				streakRead: "คลิกเพื่ออ่านสตรีคของคุณ ระบบจะเปิดและปิดหีบของ Kick ซึ่งเป็นที่มาของข้อมูลนี้",
				streakRecharges: "รีชาร์จสตรีค: {n} หากสตรีคขาด Kick ให้คุณใช้รีชาร์จเพื่อกู้คืนได้ทันทีและทำต่อจากเดิม",
				streakSilence: "ปิดเสียงเตือน มาตรวัดจะยังอยู่จนกว่าคุณจะรักษาสตรีคไว้ได้ และพรุ่งนี้จะดังอีกครั้งหากยังไม่ได้ทำ",
				urgentClosesIn: "ปิดในอีก",
				urgentNeed: "ยังต้องดูอีก",
				urgentMinimum: "ขั้นต่ำ",
				urgentNoTime: "ไม่ทันแล้ว",
				claimedInventoryTitle: "เคลมแล้ว",
				shareCopy: "คัดลอกเพื่อแชร์",
				collapsePanel: "ซ่อนแผง",
				expandPanel: "แสดงแผง",
				dailyRewardTitle: "รางวัลรายวัน",
				dailyRewardAuto: "เคลมให้เองเมื่อดูครบเวลา",
				dailyRewardClaim: "เคลม",
				shareCopied: "คัดลอกแล้ว",







				timeRemaining: "เวลาที่เหลือ",
				progress: "ความคืบหน้า",
				rewards: "รางวัล",
				minutesShort: "นาที",
				dropDetails: "รายละเอียดดรอป"
			},
			"zh-TW": {

				addKeyword: "新增關鍵字",
				deleteKeywordTooltip: "按一下即可刪除關鍵字",
				deleteKeywordQuestion: "要刪除關鍵字 \"{kw}\"？",
				editKeywords: "編輯關鍵字",
				resetKeywords: "還原為預設值",
				confirmReset: "要將關鍵字還原為預設值嗎？",
				keywordsRestored: "關鍵字已還原。正在重新載入...",
				keywordsModified: "關鍵字已修改，目前的關鍵字為：",
				reloading: "正在重新載入...",
				currentKeywords: "目前的關鍵字（按一下即可刪除）：",
				noResults: "找不到與你的關鍵字相關的活動。",
				dropsActive: "進行中的掉寶",
				dropsExpired: "已結束的掉寶",
				dropsUpcoming: "即將開始的掉寶",
				editPrompt: "以逗號分隔的關鍵字：",
				searching: "搜尋中",
				reload: "重新載入掉寶",
				resetAlerts: "重設提醒",
				confirmResetAlerts: "要重設提醒嗎？所有符合你關鍵字的活動都會再次顯示為新活動（🔔）。",
				hideExpired: "在庫存中隱藏已結束/已完成，並自動領取掉寶",
				changes_detected: "偵測到變更",
				viewed: "顯示",
				markAllAsViewed: "全部標示為已檢視",
				noNotifications: "沒有提醒",
				accept: "確定",
				cancel: "取消",
				yes: "是",
				no: "否",
				viewIcon: "👁️",
				changedIcon: "🔔",

				scriptInfoTitle: "腳本資訊",
				scriptInfoName: "名稱：",
				scriptInfoVersion: "版本：",
				scriptInfoDescription: "說明：",
				// «奖励» va en simplificado a proposito: es lo que pone la pestaña de Kick en chino
				// tradicional (visto el 2026-12-15). La ficha cita lo que se ve, no lo que deberia decir.
				scriptInfoDescriptionText: "直接在頁面上醒目標示符合你關鍵字的掉寶活動：在活動頁籤標為綠色，在即將開始頁籤標為藍色，在已結束頁籤標為紅色。面板會把它們分成進行中、即將開始和已結束三組列出——三組同時顯示，因為資料取自 API：Kick 的每個頁籤只顯示自己的清單，只看眼前的內容，永遠不會看到它們排在一起——並附上起訖日期、找到該活動的關鍵字，以及每項獎勵需要的時數。關鍵字可以比對文字中的任何位置，所以「rage」會找到名為「averageaden $5 Bonus」的活動；卡片上的標籤會說明是哪個關鍵字，讓每個活動出現時都說得出原因。你已擁有的獎勵會逐一標上 ✓ 並加上刪除線，已經沒有待取項目的徽章也不再顯示它要求的時間。已經獲得但還沒領取的獎勵會另外列出，標上 🎁 且不會變淡，因為只差按一下，結束提醒也會把它們算進去。快要結束的排在最前面：當你還沒拿到的獎勵在 72 小時內就會到期，它的卡片會顯示還剩多久、你還需要看多久（不到 24 小時就變紅），或是已經來不及了，同樣的 ⏳ 也會出現在頁面上該活動的卡片上。即將開始的活動也會列出獎勵和每個階段所需的時間，但絕不會顯示期限：活動開始之前沒有什麼好趕的，前一天就倒數計時只會讓人緊張。已經全部領取完畢的已結束活動不會列出，因為 Kick 會把它移到已領取頁籤：面板不會顯示頁面上沒有的項目。關鍵字可以編輯：按一下即可刪除，按 + 新增，也可以批次編輯或還原為預設值。以「-」開頭的關鍵字代表排除：「-console」會把該活動排除在外，即使其他關鍵字已經找到它，連同醒目標示、卡片和提醒也會一併拿掉。另有四個檢視篩選器，可以在不影響其他任何東西的情況下精簡進行中清單（還沒拿完的、快要結束的、已獲得但還沒領取的，以及一小時內就能拿到的）：篩選器會同時套用，卡片必須每一個都通過；篩選器會被記住，頁籤上也會顯示目前顯示幾張卡片、總共有幾張。進行中清單可以依最快結束排序，也可以依所需時間最少排序，由你選擇。每個進行中的活動，也會在頁面上自己的卡片裡標出你還需要多少時間才能拿走剩下的全部獎勵（以最花時間的那項獎勵為準，因為觀看時間是按活動計算的），這樣捲動頁面時就能看出要花多少時間。進行中和即將開始的活動都可以用 🔗 複製成文字：標題、日期和獎勵，並附上它所在頁籤的連結（進行中或即將開始），因為在 Kick 上，活動沒有自己的網址。如果你的領取與觀看資料一直沒有送達（少了它，就無從得知你擁有什麼、已經看了多久），面板會直接告訴你，而不是關掉標記、一聲不吭。活動 API 重試幾次後仍然沒有回應時也一樣：少了它，就會缺少即將開始的活動、已結束的活動，以及每項獎勵需要的時間。凡是 Kick 畫出進度條的地方，游標移上去就會顯示確切還差多少觀看時間，按一下則會開啟該掉寶的詳細資訊。已領取頁籤會改用腳本自己的網格，還會顯示每樣東西是多久以前拿到的，並取代 Kick 的清單，以免同樣的內容出現兩次。核取方塊會隱藏已完成的項目並開啟自動領取，包括已完成的掉寶，以及 Kick 因觀看直播而發放的每日獎勵寶箱（它不是掉寶）：只有在獎勵確實可以領取時才會開啟寶箱，偵測方式不依賴語言，而且一律在處理完掉寶之後才檢查，絕不會在中途進行。在已結束頁籤也會領取：隨活動一起到期的是進度，而不是你已經獲得的東西，所以在活動結束前解鎖的獎勵，仍然可以從那裡領取。除非該活動要求綁定遊戲帳號而你還沒綁定：Kick 會讓按鈕保持可按，只有按下去才會報錯，所以腳本在那裡不會去按，獎勵會一直留在畫面上，直到你完成綁定。它隱藏的已完成項目也包括你已經領取的獎勵，Kick 會把它留在頁面上，只剩一個光禿禿的圖塊：判斷它是否已領取的依據是你的領取資料，而不是頁面的樣子。這個寶箱也會以圖塊的形式出現在那個網格裡，並帶有 Kick 的進度條：顯示還差多少觀看分鐘（游標移上去就會顯示，按一下則會開啟寶箱的視窗，但不會領取任何東西）、時間一到就會自動領取，以及（一旦可以領取時）一個按鈕，按下就會領取並讓 Kick 的結果保持開啟。而且只顯示今天的：當天的時段一結束，圖塊就會消失，直到新的挑戰出現。如果 Kick 在每日寶箱之外還有限時活動寶箱（例如萬聖節那個），它也會以另一個圖塊出現，附上自己的名稱、分鐘數和專屬的動態寶箱，這些都取自 Kick 而不是寫在腳本裡，所以新的寶箱會自動出現；自動領取會在同一次開啟寶箱時依序領取所有已就緒的寶箱，而這些寶箱不計入連續紀錄。勾選核取方塊時，賽季寶箱開出的東西也會在「奖励」頁籤中標為已查看，就像你進過那個頁籤一樣，所以 Kick 不會再在那裡為你拆箱。Kick 的每週寶箱（一週內累計 600 分鐘，從週一到下週一）也一樣：有自己的圖塊、自動領取和橫條，同樣不計入連續紀錄。在 🔔 頁籤中，每個寶箱還會在連續紀錄計量條下方多一條橫條，僅供參考：已經看了多少、還差多少，以及何時重置。按一下寶箱的圖塊或橫條，會開啟 Kick 的視窗並把那個寶箱放在最前面：每日寶箱停在每日寶箱，限時活動寶箱則停在它自己的寶箱。自上次查看以來有變動的活動會標上 🔔（面板裡和卡片上都有），並附上待查看的數量，以及一個 👁️ 按鈕，按下後會把它們標為已檢視，並帶你前往活動頁籤。按一下面板中的卡片，就會帶你前往頁面上對應的活動（如果它不在你眼前的頁籤，就會前往它所在的頁籤），抵達後面板也會捲回那張卡片，並以所屬區塊的顏色醒目標示幾秒鐘，讓你不會跟丟。每日連續紀錄也不再只是多一列：面板會畫出寶箱的計量條（連續天數、已觀看分鐘數、何時重置，以及是否已保住），在你保住連續紀錄之前都無法關閉；👁️ 只會關掉提示音和計數，提示音每天、每個時段只響一次，而勾選核取方塊時，面板會一直停在那個頁籤，直到連續紀錄安全為止。讀取連續紀錄之後，按一下計量條就會開啟寶箱的視窗，和它的圖塊一樣：只開啟，絕不領取。天數旁邊還有 Kick 的藍色閃電，顯示你剩下的充能次數：Kick 讓你用它們立即救回中斷的連續紀錄，而腳本絕不會動用任何一次。在活動頁籤中，桌面版上 Kick 放在每張卡片上方的按鈕（「參與」、「連接」）會移到下方「更多詳情」旁邊，就像 Kick 在手機上本來的排法一樣。「更多詳情」視窗裡的頻道和分類，以及每個「參與」，都會在新分頁中開啟，讓活動清單停在你離開時的位置。在同一個視窗中，每個參與的頻道都會顯示是否正在直播的標記（直播中為綠色並附上觀眾人數，沒有在直播本活動的遊戲時為灰色，無法確定時則顯示問號），清單也會自動排序：正在直播的排在前面，依觀眾人數由多到少，其餘的依字母順序排列；視窗開著時每分鐘都會重新查詢一次。這只會在進行中活動的頁籤進行：在即將開始和已結束的頁籤，視窗會維持 Kick 原本的樣子，不加標記，也不會查詢。",
				scriptInfoAuthor: "作者：",
				scriptInfoLanguages: "語言：",
				scriptInfoGitHub: "GitHub：",
				scriptInfoPrivacy: "隱私權：",
				scriptInfoPrivacyText: "你的關鍵字與設定只會儲存在你的瀏覽器中。掉寶與庫存的查詢只會送往 Kick 自己的 API（web.kick.com、kick.com），並沿用你自己的登入工作階段；權杖只保留在記憶體中，絕不會寫入磁碟。不涉及任何第三方，也不會傳送任何內容給腳本作者。",
				liveBadgeOffline: "離線",
				liveTipLive: "直播中 · {n} 位觀眾",
				liveTipOffline: "目前沒有直播本活動的遊戲",
				liveTipUnknown: "無法確定是否正在直播",
				liveTipChecking: "正在確認是否正在直播…",

				readingApiDrops: "正在從 API 讀取掉寶變更...",
				earnedUnclaimed: "已獲得，尚未領取",
				urgentUnclaimed: "未領取",
				filterPending: "尚有未完成",
				filterSoon: "即將結束",
				filterUnclaimed: "未領取",
				filterQuick: "階段 ≤ 1 小時",
				filterBarHint: "只會篩選進行中的頁籤。篩選條件會同時套用：卡片必須每一個都通過。",
				noResultsFiltered: "沒有任何項目符合目前的篩選條件。",
				clearFilters: "清除篩選",
				negativeKeywordHint: "輸入 -字詞 即可排除",
				sortLabel: "排序：",
				sortUrgent: "最快結束",
				sortCheapest: "最省時間",
				sortCheapestHint: "依拿到一項獎勵所需的最少時間排序。卡片上的 ⏱ 是另一筆帳：拿走全部所需的時間。",
				remainingToFinish: "拿走這裡全部獎勵還需要的時間",
				noInventoryData: "沒有庫存資料：無法得知你已領取哪些獎勵、已經看了多久。",
				noApiData: "活動 API 沒有回應：缺少即將開始的活動、已結束的活動，以及每項獎勵需要的時間。",
				dailyStreakReminder: "每日獎勵：已觀看 {done}/{total} 分鐘。別讓今天的連續紀錄中斷。",
				streakLabel: "連續紀錄",
				streakResetsIn: "{t} 後重置",
				streakSafe: "今天已保住",
				streakAtRisk: "今天有中斷風險",
				streakRead: "按一下即可讀取你的連續紀錄：會開啟再關閉 Kick 的寶箱，資料就來自那裡",
				streakRecharges: "連續紀錄充能：{n}。連續紀錄中斷時，Kick 讓你用它們立即恢復，並從中斷的地方繼續",
				streakSilence: "關閉提醒聲。計量條會一直保留到你保住連續紀錄為止；如果明天仍未完成，會再響一次",
				urgentClosesIn: "距離結束還有",
				urgentNeed: "還需要",
				urgentMinimum: "為最低需求",
				urgentNoTime: "時間不夠",
				claimedInventoryTitle: "已領取",
				shareCopy: "複製以分享",
				collapsePanel: "隱藏面板",
				expandPanel: "顯示面板",
				dailyRewardTitle: "每日獎勵",
				dailyRewardAuto: "時間到了會自動領取",
				dailyRewardClaim: "領取",
				shareCopied: "已複製",







				timeRemaining: "剩餘時間",
				progress: "進度",
				rewards: "獎勵",
				minutesShort: "分鐘",
				dropDetails: "掉寶詳細資訊"
			}
		};
		const t = { ...i18n["en"], ...(i18n[lang] || {}) };

		// =============================================
		// CONSTANTES Y CONFIGURACION
		// =============================================

		const DEFAULT_KEYWORDS = [
			"rust", "pubg", "fortnite", "minecraft", "roblox", "valorant",
			"apex", "call of duty", "gta", "dota"
		];

		const STORAGE_KEY = "kick_drop_keywords";
		const SHOW_HIDE_INVENTORY_EXPIRED = "kick_show_hide_inventory_expired";
		const COLLAPSE_KEY = "kick_drops_collapse_preview";
		const STORAGE_NOTIFS = "kick_drop_notifications";
		const VIEW_FILTERS_KEY = "kick_drops_view_filters";
		const SORT_MODE_KEY = "kick_drops_sort_mode";
		const FOCUS_TARGET_KEY = "kick_drops_focus_target";
		// La racha leida, con el DIA LOCAL en que se leyo. Se guarda el numero y la
		// fecha, nada mas: ni el id de la cuenta ni la URL de la que salio. La fecha esta
		// para saber cuando caduca —la racha cambia como mucho una vez al dia— y asi no
		// hay que volver a abrir el modal del cofre en cada carga de pagina.
		const STREAK_KEY = "kick_drops_streak";

		// Filtros de vista. El orden es el de la barra: de lo mas general a lo mas
		// concreto.
		const VIEW_FILTER_IDS = ['pending', 'soon', 'unclaimed', 'quick'];

		// "Un rato corto": el tramo que se saca en una sesion sin planificarla.
		const QUICK_MAX_MINUTES = 60;

		// Orden de la pestaña de abiertos. 'urgent' es el de siempre y sigue siendo
		// el de por defecto: la fecha de cierre es la unica que se pierde sola.
		const SORT_MODES = ['urgent', 'cheapest'];

		// Antes de avisar de que falta el inventario se esperan unos segundos: al
		// arrancar el dato aun no ha llegado y eso no es un fallo, es una carrera.
		const INVENTORY_WARN_DELAY_MS = 8000;

		const ORIGINAL_TITLE = document.title || (document.querySelector('title') ? document.querySelector('title').textContent : '');

		const NOTIFICATION_BEEP_INTERVAL_MS = 5000;
		const NOTIFICATION_VOLUME = 0.75;

		// Kick section header texts for open/closed campaign detection (i18n)
		const OPEN_HEADER_TEXTS = [
			"Open campaigns",
			"الحملات المتاحة",
			"Offene Kampagnen",
			"Campañas abiertas",
			"Avaa kampanjat",
			"Campagnes aperte",
			"सक्रिय अभियान",
			"Buka kampanye",
			"進行中のキャンペーン",
			"진행 중인 캠페인",
			"Otwarte kampanie",
			"Campanhas abertas",
			"Открытые кампании",
			"Aktif kampanyalar",
			"Mở Chiến dịch",
			"开放活动"
		];

		const CLOSED_HEADER_TEXTS = [
			"Closed campaigns",
			"الحملات المغلقة",
			"Geschlossene Kampagnen",
			"Campañas cerradas",
			"Suljetut kampanjat",
			"Campagnes chiuse",
			"समाप्त अभियान",
			"Kampanye Tertutup",
			"終了したキャンペーン",
			"종료된 캠페인",
			"Zakończone kampanie",
			"Campanhas encerradas",
			"Закрытые кампании",
			"Kapalı kampanyalar",
			"Các chiến dịch đã đóng",
			"Campagnes fermées",
			"Campagne chiuse",
			"ปิดแคมเปญ",
			"已关闭的广告活动",
			"已结束的活动",
			"已關閉的廣告活動"
		];

		// Kick "upcoming" section header texts (campaigns scheduled but not started yet).
		// These campaigns must live in their own tab and never trigger notifications
		// until they actually become active. (i18n)
		const UPCOMING_HEADER_TEXTS = [
			"Upcoming campaigns",
			"الحملات القادمة",
			"Kommende Kampagnen",
			"Bevorstehende Kampagnen",
			"Próximas campañas",
			"Tulevat kampanjat",
			"Campagnes à venir",
			"Prochaines campagnes",
			"Campagne imminenti",
			"आगामी अभियान",
			"Kampanye Mendatang",
			"今後のキャンペーン",
			"近日開催のキャンペーン",
			"예정된 캠페인",
			"다가오는 캠페인",
			"Nadchodzące kampanie",
			"Próximas campanhas",
			"Предстоящие кампании",
			"Yaklaşan kampanyalar",
			"Chiến dịch sắp tới",
			"Các chiến dịch sắp tới",
			"แคมเปญที่กำลังจะมีขึ้น",
			"即将开始的活动",
			"即將舉行的活動",
			"即将推出的广告活动"
		];

		const ACTIVE_STYLE = `border: 4px solid #3ad900 !important; box-shadow: 0 0 30px #53fc18 !important; border-radius: 16px !important; scroll-margin-top: 100px;`;
		const EXPIRED_STYLE = `border: 4px solid #971311 !important; box-shadow: 0 0 30px #ff8280 !important; border-radius: 16px !important; scroll-margin-top: 100px;`;
		const UPCOMING_STYLE = `border: 4px solid #2d7fff !important; box-shadow: 0 0 30px #5aa3ff !important; border-radius: 16px !important; scroll-margin-top: 100px;`;

		// =============================================
		// LECTURA DE TARJETAS: DOM VIEJO Y DOM NUEVO
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 13.
		function _routeStatus() {
			if (_isComingSoonPage()) return 'upcoming';
			if (_isCampaignsPage()) return 'active';
			if (_isExpiredPage()) return 'expired';
			return null;
		}

		function _isNewGameGroup(node) {
			return !!node && node.classList &&
				_hasAnyClass(node, CLS_SURFACE) &&
				node.classList.contains('rounded-2xl');
		}

		// Una tarjeta de sub-campaña del DOM nuevo.
		// Más en NOTAS-DEL-CODIGO.md, nota 129.
		function _isNewCampaignCard(node) {
			if (!node || !node.classList || !node.closest) return false;
			if (!_hasAnyClass(node, CLS_CARD_BORDER)) return false;
			if (_isNewGameGroup(node)) return false;
			return !!node.closest(SEL_GAME_GROUP);
		}

		// Los espacios se colapsan, no solo se recortan: Kick parte titulos y fechas
		// en varias lineas dentro del mismo nodo, y lo que llega de la API viene con
		// un espacio. Sin esto, dos cadenas que son el MISMO texto no se reconocen.
		function _collapse(s) {
			return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
		}

		// Nombres de las SUB-CAMPAÑAS de un grupo.
		// Más en NOTAS-DEL-CODIGO.md, nota 14.
		function _subCampaignNamesOf(node) {
			if (!node || !node.querySelectorAll) return [];
			const out = [];
			for (const h of node.querySelectorAll('h2.text-sm.font-bold, h3.text-sm.font-bold')) {
				const name = _collapse(h.textContent);
				if (name && out.indexOf(name) === -1) out.push(name);
			}
			return out;
		}

		// Elemento que lleva el nombre del JUEGO dentro de un nodo de campaña.
		// Más en NOTAS-DEL-CODIGO.md, nota 15.
		function _gameNameElOf(node) {
			if (!node || !node.querySelector) return null;
			return node.querySelector('.text-base.font-bold') ||
				node.querySelector('h2.font-bold') ||
				node.querySelector('[class*="font-bold"]');
		}

		// Estudio / organizacion.
		// Más en NOTAS-DEL-CODIGO.md, nota 16.
		function _studioTextOf(node, gameNameEl) {
			if (!node || !node.querySelector) return '';
			const gameName = _collapse(gameNameEl && gameNameEl.textContent).toLowerCase();
			// Un candidato solo vale si no esta vacio y NO es el nombre del juego.
			// Más en NOTAS-DEL-CODIGO.md, nota 130.
			const candidate = (s) => {
				const v = _collapse(s);
				return v && v.toLowerCase() !== gameName ? v : '';
			};
			const oldEl = node.querySelector('.text-secondary-onSecondaryVariant') ||
				node.querySelector('.text-start.text-sm');
			if (oldEl && oldEl !== gameNameEl) {
				const s = candidate(oldEl.textContent);
				if (s) return s;
			}
			if (gameNameEl && gameNameEl.parentElement) {
				let studioP = null, counterP = null;
				for (const p of gameNameEl.parentElement.querySelectorAll('p')) {
					if (!studioP && p.classList.contains('lg:hidden')) studioP = p;
					else if (!counterP && p.classList.contains('max-lg:hidden')) counterP = p;
				}
				// Distinguir los tokens exactos era necesario pero NO suficiente.
				// Más en NOTAS-DEL-CODIGO.md, nota 17.
				const sameText = studioP && counterP &&
					_collapse(studioP.textContent) === _collapse(counterP.textContent);
				if (studioP && !sameText) {
					const s = candidate(studioP.textContent);
					if (s) return s;
				}
			}
			// Ultimo recurso: el alt del logo de la organizacion en la primera
			// tarjeta de sub-campaña, que es el mismo nombre.
			const orgImg = node.querySelector('img.size-6[alt]');
			return candidate(orgImg && orgImg.alt);
		}

		// Ventana de fechas.
		// Más en NOTAS-DEL-CODIGO.md, nota 131.
		function _dateRangeOf(node) {
			if (!node || !node.querySelector) return '';
			const el = node.querySelector('.text-neutral-300') ||
				node.querySelector(SEL_DATE_P);
			// Los espacios se colapsan, no solo se recortan por los bordes: Kick parte la
			// fecha en varias lineas dentro del <p>, y aunque en HTML eso no se ve, el
			// texto que se copia con el 🔗 es texto plano y se lleva el salto de linea a
			// mitad de la fecha ("11 jun 2026,\n 13:45 - 14 jun 2026, 21:00").
			return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
		}

		// Kick is always dark theme
		const colors = {
			primary: "#53fc18",
			primaryLight: "#7aff4d",
			primaryDark: "#3ad900",
			green: "#53fc18",
			red: "#ff4d4d",
			gray: "#adadb8",
			orange: "#ff9900",
			upcoming: "#2d7fff",
			upcomingLight: "#5aa3ff",
			bg: "#0e0e10",
			text: "#efeff1",
			surface: "#1a1a1d",
			border: "#2a2a2d"
		};

		// =============================================
		// FUNCIONES DE ALMACENAMIENTO / PERSISTENCIA
		// =============================================

		function getStoredKeywords() {
			const stored = GM_getValue(STORAGE_KEY, null);
			if (stored) {
				try { return JSON.parse(stored); } catch (e) { return DEFAULT_KEYWORDS.slice(); }
			}
			return DEFAULT_KEYWORDS.slice();
		}

		function setStoredKeywords(keywords) {
			GM_setValue(STORAGE_KEY, JSON.stringify(keywords));
		}

		function resetKeywords() {
			GM_setValue(STORAGE_KEY, JSON.stringify(DEFAULT_KEYWORDS.slice()));
		}

		// ---------------------------------------------
		// Keywords positivas y negativas
		// ---------------------------------------------
		// Las negativas viven en la MISMA lista, con un `-` delante, para que se
		// editen, se borren y se guarden por los caminos que ya existen: chips,
		// edicion en bloque, reinicio.
		// Más en NOTAS-DEL-CODIGO.md, nota 132.
		function _splitKeywords(list) {
			const positive = [];
			const negative = [];
			for (const raw of (list || [])) {
				const k = String(raw || '').trim().toLowerCase();
				if (!k) continue;
				if (k.startsWith('-')) {
					const body = k.slice(1).trim();
					if (body) negative.push(body);
				} else {
					positive.push(k);
				}
			}
			return { positive, negative };
		}

		// ---------------------------------------------
		// Comparacion sin acentos
		// ---------------------------------------------
		// Más en NOTAS-DEL-CODIGO.md, nota 18.
		function _fold(s) {
			return String(s == null ? '' : s).normalize('NFD').replace(/([aeiouAEIOU])[\u0300-\u036f]+/g, '$1').normalize('NFC');
		}

		// Casa si toca al menos una positiva Y ninguna negativa. La negativa manda
		// sobre la positiva a proposito: "rust" pero no "rust console" solo tiene
		// sentido si lo segundo gana.
		function _matchesKeywords(searchText) {
			const { positive, negative } = _splitKeywords(keywords);
			const text = _fold(searchText);
			if (negative.some(k => text.includes(_fold(k)))) return false;
			return positive.some(k => text.includes(_fold(k)));
		}

		// La mitad negativa de _matchesKeywords, suelta. Hace falta aparte porque «no
		// casa» tiene DOS motivos que no son intercambiables: no haber encontrado ninguna
		// positiva —que otra fuente todavia puede desmentir, ver _apiEntryForCard— o haber
		// encontrado una negativa, que es una orden y no admite segunda opinion.
		function _hasNegativeKeyword(searchText) {
			const text = _fold(searchText);
			return _splitKeywords(keywords).negative.some(k => text.includes(_fold(k)));
		}

		// Las que se enseñan en la tarjeta: solo positivas, porque son las que
		// explican POR QUE aparece la campaña.
		function _matchedPositiveKeywords(searchText) {
			const text = _fold(searchText);
			return _splitKeywords(keywords).positive.filter(k => text.includes(_fold(k)));
		}

		// ---------------------------------------------
		// Filtros de vista
		// ---------------------------------------------
		// Se validan contra la lista conocida al leer: un id que ya no exista —o
		// basura en el almacenamiento— se descarta, en vez de esconder tarjetas
		// por una regla que ya nadie implementa.
		function getViewFilters() {
			const stored = GM_getValue(VIEW_FILTERS_KEY, null);
			if (!stored) return [];
			try {
				const list = JSON.parse(stored);
				if (!Array.isArray(list)) return [];
				return list.filter(id => VIEW_FILTER_IDS.includes(id));
			} catch (e) {
				return [];
			}
		}

		function setViewFilters(list) {
			const clean = (list || []).filter(id => VIEW_FILTER_IDS.includes(id));
			GM_setValue(VIEW_FILTERS_KEY, JSON.stringify(clean));
		}

		// Mismo criterio que los filtros: un valor desconocido cae al de por
		// defecto en vez de dejar la lista en un orden que nadie implementa.
		function getSortMode() {
			const v = GM_getValue(SORT_MODE_KEY, null);
			return SORT_MODES.includes(v) ? v : 'urgent';
		}

		function setSortMode(mode) {
			GM_setValue(SORT_MODE_KEY, SORT_MODES.includes(mode) ? mode : 'urgent');
		}

		// ---------------------------------------------
		// Poda del almacenamiento local
		// ---------------------------------------------
		// Ni el historial de notificaciones ni la lista de inventario descartado
		// tenian tope.
		// Más en NOTAS-DEL-CODIGO.md, nota 133.

		// Una campaña de drops dura semanas: a los 60 dias sin actualizarse la
		// entrada ya no describe nada vivo, este vista o no.
		const NOTIF_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
		const NOTIF_MAX_ENTRIES = 200;

		function _notifTs(n) {
			return Number(n && (n.updatedAt || n.createdAt)) || 0;
		}

		function pruneNotifications(notifs) {
			if (!Array.isArray(notifs)) return [];
			const now = Date.now();
			let out = notifs.filter(n => {
				const ts = _notifTs(n);
				// Sin marca de tiempo utilizable no se puede juzgar la edad: se
				// conserva, y del volumen ya se encarga el tope por cantidad.
				return ts === 0 || now - ts < NOTIF_MAX_AGE_MS;
			});
			if (out.length > NOTIF_MAX_ENTRIES) {
				// Conservar las mas recientes SIN reordenar la lista: la pestaña de
				// notificaciones la pinta en el orden en que esta guardada.
				const keep = new Set(
					out.slice().sort((a, b) => _notifTs(b) - _notifTs(a)).slice(0, NOTIF_MAX_ENTRIES)
				);
				out = out.filter(n => keep.has(n));
			}
			return out;
		}

		// Las claves se añaden con push, asi que las mas recientes quedan al final
		// y el recorte va por la cabeza. Se deduplica ademas de acotar.
		function getNotifications() {
			const stored = GM_getValue(STORAGE_NOTIFS, null);
			if (stored) {
				try { return pruneNotifications(JSON.parse(stored)); } catch (e) { return []; }
			}
			return [];
		}

		function saveNotifications(notifs) {
			GM_setValue(STORAGE_NOTIFS, JSON.stringify(pruneNotifications(notifs)));
		}

		function resetNotifications() {
			GM_setValue(STORAGE_NOTIFS, JSON.stringify([]));
		}

		// =============================================
		// DROPS API (web.kick.com)
		// =============================================

		const KICK_DROPS_API_URL = 'https://web.kick.com/api/v1/drops/campaigns';

		// Donde sirve Kick las imagenes que devuelve la API en relativo. Vivia en la
		// seccion de reclamados, mas abajo, pero aqui tambien hace falta y no se puede
		// referenciar hacia adelante: un `const` sin ejecutar todavia lanza por TDZ.
		const KICK_CDN_BASE = 'https://ext.cdn.kick.com/';

		// In-memory map: campaignName -> [{name, minutes}]
		const _apiDropNames = {};
		// Canales y categoria de CADA campaña de la API, casen o no con las keywords: el
		// dialogo de canales se abre en cualquiera. De aqui sale el `category_id` con el
		// que se pide el listado de directos (ver estadoCategoriaKick).
		const _campañasCanales = [];
		let _apiDataReady = false;
		// La API de campañas se dio por perdida tras los reintentos (ver fetchDropsFromAPI):
		// el panel lo dice en vez de dar por vacias las solapas que salen de ella.
		let _apiFallo = false;

		// ---------------------------------------------
		// EL CARTEL NARANJA DEL PANEL
		// ---------------------------------------------
		// Más en NOTAS-DEL-CODIGO.md, nota 19.
		let _dropsScanDone = false;

		function _updateApiLoadingBanner() {
			const el = document.getElementById("kick-drops-api-loading");
			if (!el) return;
			// En RECLAMADOS no hay escaneo de pagina que esperar: esa pestaña no se
			// escanea (va por _claimedPageWork), su panel se llena entero de la API y la
			// rejilla se pinta por su cuenta.
			// Más en NOTAS-DEL-CODIGO.md, nota 134.
			if (_dropsScanDone || (_isClaimedPage() && (_apiDataReady || _apiFallo))) {
				el.style.display = "none";
				return;
			}
			el.style.display = "flex";
			const label = el.querySelector(".kick-api-loading-text");
			if (label) {
				label.textContent = (_apiDataReady || _apiFallo)
					? (t.searching || 'Searching') + '...'
					: (t.readingApiDrops || 'Reading drop changes from API...');
			}
		}
		// Que estados ha devuelto la API de verdad, para poder decirlo en consola.
		// No es adorno: de esto depende que la solapa de proximas se llene, y no se
		// puede comprobar desde fuera (la API da 403 sin la sesion del navegador).
		const _apiStatusSeen = {};

		// De aqui salen las secciones del panel que NO estan delante.
		// Más en NOTAS-DEL-CODIGO.md, nota 135.
		const _STATUS_RANK = { expired: 1, upcoming: 2, active: 3 };

		// La clave de una entrada de la API: juego + estado. El separador es un caracter
		// de control y no un guion ni una barra, que salen dentro de los nombres de juego
		// («Counter-Strike», «Slots & Casino»): con uno de esos, partir la clave seria
		// adivinar donde termina el juego.
		const _API_KEY_SEP = '\u0000';
		const _claveApi = (juego, status) => juego + _API_KEY_SEP + status;
		const _juegoDeClave = (clave) => String(clave).split(_API_KEY_SEP)[0];

		// LA MAS VIVA de varias entradas.
		// Más en NOTAS-DEL-CODIGO.md, nota 136.
		const _masViva = (entradas) => entradas.reduce((mejor, e) =>
			(!mejor || _STATUS_RANK[e.status] > _STATUS_RANK[mejor.status]) ? e : mejor, null);

		// La imagen de la tarjeta del panel.
		// Más en NOTAS-DEL-CODIGO.md, nota 137.
		function _cdnUrl(u) {
			const s = String(u || '');
			if (!s) return '';
			return /^https?:\/\//.test(s) ? s : KICK_CDN_BASE + s;
		}

		function _apiImage(campaign) {
			const cat = (campaign && campaign.category) || {};
			const direct = cat.image_url || cat.image || cat.banner || cat.thumbnail ||
				(cat.banner_image && (cat.banner_image.url || cat.banner_image.src)) ||
				(campaign && (campaign.image_url || campaign.image)) || '';
			if (direct) return _cdnUrl(direct);
			for (const r of ((campaign && campaign.rewards) || [])) {
				if (r && r.image_url) return _cdnUrl(r.image_url);
			}
			return '';
		}

		// Cuantas campañas traen `category`, que es de donde sale el NOMBRE DEL JUEGO —la mitad
		// del texto contra el que se comparan las keywords, y la imagen de la tarjeta—.
		// Más en NOTAS-DEL-CODIGO.md, nota 20.
		let _apiWithCategory = 0;
		let _apiCampaignCount = 0;

		function _campaignStatus(campaign) {
			const s = String((campaign && campaign.status) || '').toLowerCase();
			if (/^(active|live|running|open)$/.test(s)) return 'active';
			if (/upcoming|scheduled|soon|pending|future|coming/.test(s)) return 'upcoming';
			if (/end|expir|complet|finish|closed|inactive|archiv/.test(s)) return 'expired';
			const now = Date.now();
			const end = Date.parse((campaign && campaign.ends_at) || '');
			if (Number.isFinite(end) && end <= now) return 'expired';
			const start = Date.parse((campaign && campaign.starts_at) || '');
			if (Number.isFinite(start) && start > now) return 'upcoming';
			return 'active';
		}

		// LA API DE CAMPAÑAS, CON REINTENTOS.
		// Más en NOTAS-DEL-CODIGO.md, nota 138.
		const API_REINTENTOS_MS = [2000, 5000, 12000];

		async function fetchDropsFromAPI(intento = 0) {
			let allCampaigns = null;
			let motivo = '';
			try {
				const resp = await fetch(KICK_DROPS_API_URL);
				if (!resp.ok) motivo = 'HTTP ' + resp.status;
				else {
					const json = await resp.json();
					if (json && Array.isArray(json.data)) allCampaigns = json.data;
					else motivo = 'respuesta sin data[]';
				}
			} catch (e) { motivo = (e && e.message) || String(e); }
			if (!allCampaigns) {
				if (intento < API_REINTENTOS_MS.length) {
					const espera = API_REINTENTOS_MS[intento];
					console.warn('[Kick Drops API] /drops/campaigns no contesto (' + motivo + '): reintento ' +
						(intento + 1) + ' de ' + API_REINTENTOS_MS.length + ' en ' + (espera / 1000) + ' s');
					setTimeout(() => fetchDropsFromAPI(intento + 1), espera);
				} else {
					console.warn('[Kick Drops API] /drops/campaigns no contesto (' + motivo + ') tras ' +
						API_REINTENTOS_MS.length + ' reintentos: el panel sigue sin API hasta la proxima recarga');
					_apiFallo = true;
					_updateApiWarning();
					_updateApiLoadingBanner();
				}
				return;
			}
			_apiFallo = false;
			_updateApiWarning();
			try {
				// Rebuild from scratch each fetch so a re-invocation never accumulates
				// duplicate drops into the per-game entries below.
				for (const k of Object.keys(_apiDropNames)) delete _apiDropNames[k];
				_campañasCanales.length = 0;
				for (const k of Object.keys(_apiStatusSeen)) delete _apiStatusSeen[k];
				_apiCampaignCount = 0;
				_apiWithCategory = 0;

				for (const campaign of allCampaigns) {
					// Ya NO se descarta lo que no esta abierto: el panel necesita las
					// proximas, y esta es la unica fuente que las ve sin cambiar de
					// pestaña. Lo que se hace es clasificarlas.
					const status = _campaignStatus(campaign);
					const raw = String(campaign.status || '(sin status)');
					_apiStatusSeen[raw] = (_apiStatusSeen[raw] || 0) + 1;

					_apiCampaignCount++;
					if (campaign.category && Object.keys(campaign.category).length) _apiWithCategory++;

					const slugsCampaña = (campaign.channels || [])
						.map(c => String((c && c.slug) || '').toLowerCase()).filter(Boolean);
					if (slugsCampaña.length) {
						_campañasCanales.push({ categoriaId: (campaign.category && campaign.category.id) || null,
							slugs: new Set(slugsCampaña) });
					}

					const campaignName = campaign.name || '';
					const categoryName = campaign.category?.name || '';
					const orgName = campaign.organization?.name || '';
					const searchText = (campaignName + ' ' + categoryName + ' ' + orgName).toLowerCase();
					if (!_matchesKeywords(searchText)) continue;

					const drops = [];
					for (const reward of (campaign.rewards || [])) {
						const minutes = reward.required_units || 0;
						const hours = minutes / 60;
						drops.push({
							name: reward.name || '',
							minutes: minutes,
							label: (reward.name || '') + (hours >= 1 ? ` (${hours} h)` : minutes > 0 ? ` (${minutes} min)` : ''),
							// Las fechas caen a las de la campaña porque es donde…
							// Más en NOTAS-DEL-CODIGO.md, nota 139.
							starts_at: reward.starts_at || campaign.starts_at || '',
							ends_at: reward.ends_at || campaign.ends_at || '',
							// Identidad del drop.
							// Más en NOTAS-DEL-CODIGO.md, nota 140.
							rewardId: reward.id || '',
							// A que sub-campaña pertenece.
							// Más en NOTAS-DEL-CODIGO.md, nota 141.
							campaignName: campaignName
							// Aqui iba tambien `campaignStatus`, el estado de la…
							// Más en NOTAS-DEL-CODIGO.md, nota 142.
						});
					}
					if (drops.length > 0) {
						// Key by category name (game name) so every sub-campaign that shares
						// the same game lands in a single entry.
						// Más en NOTAS-DEL-CODIGO.md, nota 21.
						const key = _claveApi(categoryName || campaignName, status);
						// Full display title matching DOM format: "Game - Studio"
						const displayTitle = orgName ? `${categoryName || campaignName} - ${orgName}` : (categoryName || campaignName);
						if (!_apiDropNames[key]) {
							_apiDropNames[key] = {
								drops: [], displayTitle, status, imgSrc: _apiImage(campaign),
								// Si la clave es el nombre del JUEGO o el de la campaña.
								// Más en NOTAS-DEL-CODIGO.md, nota 143.
								keyIsCategory: !!categoryName,
								// El nombre del juego SIN el estado. La clave lo lleva
								// pegado, y partirla por el separador en cada busqueda
								// seria reconstruir a mano lo que aqui ya se sabe.
								gameKey: categoryName || campaignName,
								// El MISMO texto contra el que se acaba de filtrar.
								// Más en NOTAS-DEL-CODIGO.md, nota 22.
								searchText
							};
						}
						// Un juego acumula sus sub-campañas en una sola entrada, asi que el
						// texto tambien se acumula: la etiqueta puede venir del nombre de
						// cualquiera de ellas, no solo de la primera que llego.
						else if (_apiDropNames[key].searchText.indexOf(searchText) === -1) {
							_apiDropNames[key].searchText += ' ' + searchText;
						}
						_apiDropNames[key].drops.push(...drops);
						// Un juego agrupa varias sub-campañas y la primera puede no traer
						// imagen: se toma la primera que la tenga.
						if (!_apiDropNames[key].imgSrc) {
							_apiDropNames[key].imgSrc = _apiImage(campaign);
						}
					}
				}
			} catch (e) { console.warn('[Kick Drops API] Error al procesar la respuesta:', e); }

			// CADA TARJETA ENSEÑA SOLO LAS RECOMPENSAS DE SU PROPIO ESTADO, y ya no
			// hace falta filtrarlo aqui: lo garantiza la clave de la entrada, que lleva el
			// estado dentro (ver el comentario de `_claveApi` arriba).
			// Más en NOTAS-DEL-CODIGO.md, nota 144.

			_apiDataReady = true;
			// De aqui salen las solapas de abiertos y proximos, asi que queda dicho
			// que estados llegaron y cuantas campañas quedaron en cada solapa. Si
			// "proximos" sale a 0 con campañas proximas en la web, es que la API no
			// las devuelve y hay que sacarlas de otro sitio.
			const porSolapa = { active: 0, upcoming: 0, expired: 0 };
			for (const e of Object.values(_apiDropNames)) porSolapa[e.status]++;
			console.log('[Kick Drops] API:', JSON.stringify(_apiStatusSeen),
				'-> tus keywords:', JSON.stringify(porSolapa),
				'| con category:', _apiWithCategory + '/' + _apiCampaignCount);
			// La API ya esta, pero el escaneo de la pagina sigue: el cartel no se va, se
			// pasa a decir "buscando".
			_updateApiLoadingBanner();
			// Process snapshots from API data regardless of current page
			_processSnapshotsFromAPI();
			if (_isCampaignsPage()) {
				// Re-escanea la pagina y repinta entero: ahora si hay fechas y tramos
				// con los que ordenar y filtrar.
				highlightAndLinkDrops();
			} else {
				_refreshPanelAfterLateData();
			}
		}

		// ---------------------------------------------
		// LA FILA QUE CASA POR ALGO QUE NO ESTA EN LA FILA
		// ---------------------------------------------
		// Más en NOTAS-DEL-CODIGO.md, nota 23.
		function _apiEntryForCard(gameName) {
			const g = _fold(String(gameName || '').trim().toLowerCase());
			if (!g) return null;
			const casan = [];
			for (const entry of Object.values(_apiDropNames)) {
				if (!entry || !entry.keyIsCategory) continue;
				if (_fold(String(entry.gameKey || '').trim().toLowerCase()) === g) casan.push(entry);
			}
			return _masViva(casan);
		}

		// Lo mismo para un AVISO guardado, cuyo titulo es el `displayTitle` de la entrada
		// ("Juego - Organizacion"). Tambien exacto, y contra la misma cadena que se guardo:
		// asi el que decide es el dato, no un parecido.
		function _apiEntryForNotifTitle(notifTitle) {
			const t = _fold(String(notifTitle || '').trim().toLowerCase());
			if (!t) return null;
			const casan = [];
			for (const [key, entry] of Object.entries(_apiDropNames)) {
				if (!entry) continue;
				// El titulo es el mismo en las dos entradas de un juego partido, asi que
				// esto casa con las dos y se queda con la mas viva: un aviso habla de lo
				// que esta corriendo, no de lo que ya cerro.
				if (_fold(String(entry.displayTitle || _juegoDeClave(key)).trim().toLowerCase()) === t) casan.push(entry);
			}
			return _masViva(casan);
		}

		// Find full API entry for a card title — returns {drops}
		// El `status` es OPCIONAL y es el de quien pregunta —una tarjeta del panel, una
		// fila de la pagina—.
		// Más en NOTAS-DEL-CODIGO.md, nota 145.
		function _findEntryForTitle(cardTitle, status) {
			if (!cardTitle) return null;
			const ct = _fold(cardTitle.toLowerCase());
			const casan = [];
			for (const [key, entry] of Object.entries(_apiDropNames)) {
				// Sobre el JUEGO de la clave, no sobre la clave entera: con el estado
				// pegado detras, un `includes` lo estaria comparando tambien contra la
				// palabra «active».
				const k = _fold(_juegoDeClave(key).toLowerCase());
				if (ct.includes(k) || k.includes(ct)) { casan.push(entry); continue; }
				const cardGame = ct.split(' - ')[0].trim();
				const keyGame = k.split(' - ')[0].trim();
				if (cardGame && keyGame && (cardGame.includes(keyGame) || keyGame.includes(cardGame))) casan.push(entry);
			}
			if (status) {
				const suya = casan.find(e => e.status === status);
				if (suya) return suya;
			}
			return _masViva(casan);
		}

		// Find drop names array for a card title (convenience wrapper)
		function _findDropNamesForTitle(cardTitle, status) {
			const entry = _findEntryForTitle(cardTitle, status);
			return entry ? entry.drops : null;
		}

		// Process snapshots from API data regardless of current page (inventory or campaigns)
		function _processSnapshotsFromAPI() {
			if (!_apiDataReady) return;
			const notifs = getNotifications();
			let hasChanges = false;

			// 1. Update snapshots for existing notifications using fresh API data
			for (const notif of notifs) {
				if (!notif.title) continue;
				// Si la campaña/juego ya no tiene drops en la API (expiró), no notificar.
				// Y solo las ABIERTAS avisan: ahora que la API tambien devuelve las
				// proximas, sin este corte una campaña que no ha empezado haria sonar
				// la alarma —y eso es justo lo que la solapa de proximos evita—.
				const entry = _findEntryForTitle(notif.title);
				if (!entry || !entry.drops || entry.drops.length === 0) continue;
				if (entry.status !== 'active') continue;
				const dataSnapshot = buildDataSnapshot(notif.title);
				if (dataSnapshot && notif.dataSnapshot !== dataSnapshot) {
					notif.changed = true;
					notif.seen = false;
					notif.dataSnapshot = dataSnapshot;
					notif.updatedAt = Date.now();
					hasChanges = true;
				}
			}

			// 2. Check for new campaigns using full display title (e.g. "PUBG: Battlegrounds - KRAFTON")
			for (const [key, entry] of Object.entries(_apiDropNames)) {
				if (!entry || !entry.drops || entry.drops.length === 0) continue;
				// Solo las abiertas avisan (ver el corte de arriba).
				if (entry.status !== 'active') continue;
				const title = entry.displayTitle || _juegoDeClave(key);
				const titleLower = title.toLowerCase();
				// Mismo criterio que el escaneo de la pagina, negativas incluidas:
				// Más en NOTAS-DEL-CODIGO.md, nota 24.
				if (!_matchesKeywords(entry.searchText || titleLower)) continue;
				const exists = notifs.find(n => n.title === title || (n.title && _fold(n.title.toLowerCase()) === _fold(titleLower)));
				if (!exists) {
					const dataSnapshot = buildDataSnapshot(title);
					notifs.push({
						id: `api-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
						title: title,
						key: title + '|api',
						// En que pestaña vive, para que el 👁️ sepa a donde llevarte.
						status: entry.status || 'active',
						dataSnapshot: dataSnapshot,
						seen: false, changed: true,
						createdAt: Date.now(), updatedAt: Date.now()
					});
					hasChanges = true;
				}
			}

			if (hasChanges) {
				saveNotifications(notifs);
				updateNotificationTitleAndSound();
				renderNotificationsTab();
			}
		}

		function _updateAllCardsWithDropNames() {
			// Los badges van tambien en PROXIMAS.
			// Más en NOTAS-DEL-CODIGO.md, nota 25.
			const panes = [
				{ id: "kick-drops-active-pane", urgency: true, status: 'active' },
				{ id: "kick-drops-upcoming-pane", urgency: false, status: 'upcoming' }
			];
			for (const { id, urgency, status } of panes) {
				const pane = document.getElementById(id);
				if (!pane) continue;
				pane.querySelectorAll("[data-notif-title]").forEach(card => {
					const ct = card.getAttribute("data-notif-title");
					const drops = _findDropNamesForTitle(ct, status);
					if (!drops || drops.length === 0) return;
					// Se repinta en vez de saltarse los badges ya puestos: el estado de
					// reclamado llega despues que los nombres (los nombres son publicos,
					// el reclamado necesita el token), asi que el primer pintado se hace
					// sin marcas y este segundo pase es el que las añade.
					const previous = card.querySelector(".drop-api-names");
					if (previous) previous.remove();
					// La linea de urgencia entra en el mismo repintado: el "te
					// faltan" necesita los minutos vistos, que llegan con este pase.
					const previousUrgency = card.querySelector(".drop-urgency");
					if (previousUrgency) previousUrgency.remove();
					if (urgency) _appendUrgencyTo(card, drops);
					_appendDropNamesTo(card, drops);
				});
			}
			// Los chips cambian el alto de las tarjetas: el desplazamiento hasta la
			// tarjeta enfocada se rehace despues de ponerlos, no antes.
			_aplicarFocoPanel();
		}

		function _appendDropNamesTo(card, drops) {
			const container = document.createElement("div");
			container.className = "drop-api-names";
			Object.assign(container.style, {
				display: "flex", flexWrap: "wrap", gap: "3px", marginTop: "4px"
			});
			// Group by minutes (same UX as the Twitch script): one chip per watch-time
			// bucket.
			// Más en NOTAS-DEL-CODIGO.md, nota 146.
			const grouped = {};
			drops.forEach(d => {
				const key = d.minutes || 0;
				const name = d.name || '';
				if (!name) return;
				if (!grouped[key]) grouped[key] = [];
				const claimed = _isDropClaimed(d);
				// Ganado solo cuenta mientras no este reclamado: son estados
				// sucesivos de la misma reward, no dos marcas que se acumulen.
				const earned = claimed === true ? false : _isDropEarned(d);
				// Se deduplica por (nombre + estado) y no solo por nombre: dos…
				// Más en NOTAS-DEL-CODIGO.md, nota 147.
				if (grouped[key].some(x => x.name === name && x.claimed === claimed && x.earned === earned)) return;
				grouped[key].push({ name, claimed, earned });
			});
			Object.entries(grouped).forEach(([min, items]) => {
				const minutes = parseInt(min);
				const hours = minutes / 60;
				// Con el tramo entero reclamado, el tiempo que pedia ya no le sirve a
				// nadie: desaparece de la etiqueta, y quien lo dice es el tooltip, que
				// es donde vivia ese dato. Se reutiliza la etiqueta de la seccion de
				// reclamados, que ya viene traducida a todos los idiomas.
				const allClaimed = items.length > 0 && items.every(x => x.claimed === true);
				const chip = document.createElement("span");
				chip.title = allClaimed
					? (t.claimedInventoryTitle || 'Claimed')
					: (minutes ? `${minutes} min` : '');
				Object.assign(chip.style, {
					padding: "1px 6px",
					backgroundColor: colors.text + "18",
					color: colors.text,
					border: `1px solid ${colors.text}40`,
					borderRadius: "8px", fontSize: "10px"
				});
				items.forEach((item, i) => {
					if (i > 0) chip.appendChild(document.createTextNode(", "));
					if (item.claimed) {
						// El ✓ va en su propio span y SIN tachar: es la marca positiva
						// de que lo tienes, y tachado se leeria como lo contrario. El
						// tachado es solo para el nombre, y la opacidad hunde el
						// conjunto para que lo que resalte sea lo que aun falta.
						const tick = document.createElement("span");
						tick.textContent = "✓ ";
						tick.style.opacity = "0.6";
						chip.appendChild(tick);
					} else if (item.earned) {
						// El regalo tira en la direccion contraria al ✓: no atenua ni
						// tacha, porque esto no esta cerrado — es lo unico del badge
						// que pide una accion tuya ahora mismo.
						const gift = document.createElement("span");
						gift.textContent = "🎁 ";
						chip.appendChild(gift);
					}
					const nameEl = document.createElement("span");
					nameEl.textContent = item.name;
					if (item.claimed) {
						nameEl.style.textDecoration = "line-through";
						nameEl.style.opacity = "0.6";
					} else if (item.earned) {
						nameEl.style.color = colors.orange;
						nameEl.style.fontWeight = "700";
						nameEl.title = t.earnedUnclaimed || 'Earned, not claimed';
					}
					chip.appendChild(nameEl);
				});
				if (!allClaimed) {
					const suffix = hours >= 1 ? ` (${hours} h)` : minutes > 0 ? ` (${minutes} min)` : '';
					if (suffix) chip.appendChild(document.createTextNode(suffix));
				}
				container.appendChild(chip);
			});
			card.appendChild(container);
		}

		// =============================================
		// DROPS YA RECLAMADOS (cruce con /drops/progress)
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 26.
		let _claimedRewardIds = new Set();
		// Ganadas y sin reclamar: el tiempo ya esta hecho y solo falta pulsar. Es un
		// estado propio y no un "casi": lo que le falta no es tiempo, es un clic, y
		// se pierde igual que lo demas cuando la campaña cierra.
		let _earnedRewardIds = new Set();

		// Lo mismo pero indexado por NOMBRE, agrupado por sub-campaña.
		// Más en NOTAS-DEL-CODIGO.md, nota 27.
		let _claimedRewardNames = {};

		// Una campaña de /drops/progress que TODAVIA no cerro.
		// Más en NOTAS-DEL-CODIGO.md, nota 28.
		function _campanaVigente(c) {
			if (String((c && c.status) || '').toLowerCase() === 'expired') return false;
			const end = Date.parse((c && c.ends_at) || '');
			return !Number.isFinite(end) || end > Date.now();
		}

		function _buildClaimedRewardIndex() {
			const claimed = new Set();
			const earned = new Set();
			const byName = {};
			// QUE CAMPAÑAS PUEDE ESTAR MIRANDO LA PAGINA, y cuantas comparten nombre.
			// Más en NOTAS-DEL-CODIGO.md, nota 29.
			const vivas = {};
			for (const c of _interceptedAllCampaigns) {
				if (!_campanaVigente(c)) continue;
				const k = _fold(_collapse(c && c.name).toLowerCase());
				if (k) vivas[k] = (vivas[k] || 0) + 1;
			}
			for (const c of _interceptedAllCampaigns) {
				const watched = Number(c && c.progress_units) || 0;
				const campKey = _fold(_collapse(c && c.name).toLowerCase());
				// Solo el indice por NOMBRE se acota. El de ids —que es el que decide
				// el ✓ del panel, el 🎁, los filtros y el orden— sigue mirandolas
				// todas: ahi el `id` de la reward es unico y no hay nada que confundir.
				const aportaNombres = !!campKey && vivas[campKey] === 1 && _campanaVigente(c);
				for (const r of (c && c.rewards) || []) {
					if (!r || !r.id) continue;
					if (r.claimed) {
						claimed.add(r.id);
						const n = _fold(_collapse(r.name).toLowerCase());
						if (aportaNombres && n) (byName[campKey] || (byName[campKey] = new Set())).add(n);
						continue;
					}
					// Dos fuentes para lo mismo, en OR: el `progress` (0..1) que da la
					// propia API por reward, y la comparacion de los minutos vistos de
					// la campaña contra los que pide el tramo.
					// Más en NOTAS-DEL-CODIGO.md, nota 148.
					const required = Number(r.required_units) || 0;
					if (Number(r.progress) >= 1 || (required > 0 && watched >= required)) {
						earned.add(r.id);
					}
				}
			}
			_claimedRewardIds = claimed;
			_earnedRewardIds = earned;
			_claimedRewardNames = byName;
		}

		// Devuelve null —no false— mientras no haya llegado /drops/progress. Sin
		// datos no se marca nada, en vez de pintar todo como no obtenido, que seria
		// mentir en la direccion contraria y encima con aspecto de dato.
		function _isDropClaimed(drop) {
			if (!_progressInventoryReady) return null;
			return !!(drop && drop.rewardId && _claimedRewardIds.has(drop.rewardId));
		}

		// Ganado y sin reclamar.
		// Más en NOTAS-DEL-CODIGO.md, nota 30.
		function _isDropEarned(drop) {
			if (!_progressInventoryReady) return null;
			const empieza = Date.parse((drop && drop.starts_at) || '');
			if (Number.isFinite(empieza) && empieza > Date.now()) return false;
			return !!(drop && drop.rewardId && _earnedRewardIds.has(drop.rewardId));
		}

		// Punto unico de entrada cuando llega (o ya estaba) la data de progreso:
		// reconstruye los dos indices y repinta los badges. Lo llaman el interceptor,
		// el fetch explicito y el arranque.
		function _onProgressData() {
			_buildKickProgressMap();
			_buildClaimedRewardIndex();
			// Repinta el panel entero, no solo las tarjetas: el progreso es lo que hace
			// juzgables "lo mas barato" y los filtros de estado, asi que hasta ahora no habia
			// con que ordenar ni con que filtrar.
			// Más en NOTAS-DEL-CODIGO.md, nota 31.
			if (_dropsScanDone && _isCampaignsPage()) highlightAndLinkDrops();
			_refreshPanelAfterLateData();
			// Y con el dato de reclamado ya en la mano, se esconde lo que sobra de la
			// pagina. Aqui ademas del barrido porque el barrido tiene ventana (15
			// intentos, 9 s) y este dato puede llegar despues: sin token, la peticion
			// se reintenta hasta 10 s.
			_updateClaimedTilesHidden();
			// El aviso de "sin inventario" se apaga aqui y no cuando vence el
			// temporizador: este es el momento en que la afirmacion deja de ser
			// cierta.
			_updateInventoryWarning();
		}

		// =============================================
		// URGENCIA: CIERRA PRONTO Y AUN TE FALTA TIEMPO
		// =============================================

		// Dos umbrales y no uno: "cierra hoy" y "cierra este fin de semana" se
		// deciden distinto, y un solo color los iguala. Van fijos a proposito —como
		// ajuste serian 16 traducciones, validacion y persistencia para un numero
		// que casi nadie tocaria.
		const URGENT_SOON_HOURS = 24;
		const URGENT_WARN_HOURS = 72;

		// Cuenta atras gruesa: para un cierre no importan los minutos salvo en la
		// ultima hora.
		// Más en NOTAS-DEL-CODIGO.md, nota 149.
		function _formatCountdown(totalMinutes) {
			const m = Math.max(0, Math.round(totalMinutes));
			if (m < 60) return `${m} min`;
			const h = Math.floor(m / 60);
			if (h < 24) return `${h} h`;
			const d = Math.floor(h / 24);
			return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
		}

		// Minutos ya vistos de la sub-campaña que reparte esta reward. Devuelve null
		// —no 0— mientras no haya llegado /drops/progress: sin token no se sabe lo
		// visto, y decirle "te faltan 10 h" a quien lleva 9 vistas es peor que no
		// decir nada.
		function _watchedMinutesFor(drop) {
			if (!_progressInventoryReady) return null;
			const c = drop && drop.campaignName ? _kickCampaigns[drop.campaignName] : null;
			return c ? (Number(c.progress_units) || 0) : 0;
		}

		// Devuelve {level, minutesLeft, needed, feasible} o null si no corre prisa.
		function _computeUrgency(drops) {
			const now = Date.now();
			// Solo cuenta lo que aun no es tuyo: una campaña cuyas rewards ya tienes
			// no tiene ninguna prisa, por mucho que cierre mañana. Se descarta solo
			// lo que CONSTA reclamado (true); mientras el indice no ha llegado,
			// _isDropClaimed devuelve null y la reward sigue contando.
			const pending = (drops || []).filter(d => {
				if (_isDropClaimed(d) === true) return false;
				const end = d && d.ends_at ? Date.parse(d.ends_at) : NaN;
				return Number.isFinite(end) && end > now;
			});
			if (pending.length === 0) return null;

			// Manda el cierre mas proximo de lo que te falta, no el de la campaña:
			// en Kick cada reward lleva su propio ends_at y la tarjeta agrupa varias.
			const deadline = Math.min(...pending.map(d => Date.parse(d.ends_at)));
			const minutesLeft = (deadline - now) / 60000;
			if (minutesLeft > URGENT_WARN_HOURS * 60) return null;

			// De las que cierran EN ese plazo se sacan DOS numeros, porque responden a
			// preguntas distintas y confundirlos es lo que hacia enganosa la linea:
			// Más en NOTAS-DEL-CODIGO.md, nota 32.
			let needed = null;
			let minNeeded = null;
			let unclaimed = 0;
			for (const d of pending) {
				// El 🎁 tambien solo de lo que cierra en este plazo: lo ganado de una
				// campaña que cierra dentro de un mes no se pierde en estas horas, y
				// contarlo al lado de «cierra en 4 h» dice justo eso.
				if (Date.parse(d.ends_at) !== deadline) continue;
				if (_isDropEarned(d) === true) unclaimed++;
				const watched = _watchedMinutesFor(d);
				if (watched === null) continue;
				const rest = Math.max(0, (Number(d.minutes) || 0) - watched);
				if (rest <= 0) continue;
				if (needed === null || rest > needed) needed = rest;
				if (minNeeded === null || rest < minNeeded) minNeeded = rest;
			}
			return {
				level: minutesLeft <= URGENT_SOON_HOURS * 60 ? 'soon' : 'warn',
				minutesLeft,
				needed,                                 // null = sin dato de progreso
				minNeeded,
				feasible: minNeeded === null ? null : minNeeded <= minutesLeft,
				// Lo que ya te ganaste y se pierde igual si no lo pulsas antes del
				// cierre. Es la unica parte del aviso que no depende de que te de
				// tiempo a nada: ese trabajo ya esta hecho.
				unclaimed
			};
		}

		function _urgencyColor(u) {
			return u.level === 'soon' ? colors.red : colors.orange;
		}

		function _urgencyText(u) {
			let txt = `⏳ ${t.urgentClosesIn || 'closes in'} ${_formatCountdown(u.minutesLeft)}`;
			if (u.needed !== null) {
				txt += ` · ${t.urgentNeed || 'you still need'} ${formatHoursMinutes(u.needed)}`;
				// El minimo solo cuando aporta, que es un caso concreto: llevarselo todo
				// ya no entra en el plazo, pero el tramo mas barato si.
				// Más en NOTAS-DEL-CODIGO.md, nota 150.
				if (u.minNeeded !== null && u.minNeeded < u.needed &&
					u.needed > u.minutesLeft && u.minNeeded <= u.minutesLeft) {
					txt += ` (${formatHoursMinutes(u.minNeeded)} ${t.urgentMinimum || 'minimum'})`;
				}
			}
			if (u.feasible === false) txt += ` · ${t.urgentNoTime || 'not enough time'}`;
			if (u.unclaimed > 0) txt += ` · 🎁 ${u.unclaimed} ${t.urgentUnclaimed || 'unclaimed'}`;
			return txt;
		}

		// Clave de orden: cuanto antes cierre, mas arriba. Lo que no corre prisa se
		// va al final con Infinity y conserva el orden de la pagina, porque sort()
		// es estable.
		function _urgencySortKey(item) {
			const u = _computeUrgency(_findDropNamesForTitle(item && item.title, item && item.status));
			return u ? u.minutesLeft : Infinity;
		}

		// La linea va justo debajo de la cabecera —encima de las keywords y de los
		// badges— porque es lo que decide si la tarjeta te importa hoy.
		function _appendUrgencyTo(card, drops) {
			const u = _computeUrgency(drops);
			if (!u) return;
			const line = document.createElement("div");
			line.className = "drop-urgency";
			line.textContent = _urgencyText(u);
			Object.assign(line.style, {
				fontSize: "11px", fontWeight: "700", marginBottom: "4px",
				color: _urgencyColor(u),
				opacity: u.feasible === false ? "0.75" : "1"
			});
			card.insertBefore(line, card.children[1] || null);
		}

		// =============================================
		// FILTROS DE VISTA: QUE TARJETAS SE ENSEÑAN
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 33.
		function _passesViewFilter(id, drops) {
			if (!drops || drops.length === 0) return true;
			switch (id) {
				case 'soon':
					// Este se decide sin inventario: las fechas son publicas. Pero
					// _computeUrgency devuelve null tanto por "no corre prisa" como
					// por "no hay fecha que mirar", asi que lo segundo se aparta
					// antes: sin ninguna fecha utilizable no se esconde nada.
					if (!drops.some(d => Number.isFinite(Date.parse(d && d.ends_at)))) return true;
					return _computeUrgency(drops) !== null;
				case 'unclaimed':
					if (!_progressInventoryReady) return true;
					return drops.some(d => _isDropEarned(d) === true);
				case 'pending':
					if (!_progressInventoryReady) return true;
					return drops.some(d => _isDropClaimed(d) !== true);
				case 'quick': {
					// Lo barato que TE QUEDA: un tramo de 30 min ya reclamado no
					// convierte la campaña en un rato corto.
					const rest = drops.filter(d => _isDropClaimed(d) !== true);
					return rest.some(d => {
						const m = Number(d.minutes) || 0;
						return m > 0 && m <= QUICK_MAX_MINUTES;
					});
				}
				default:
					return true;
			}
		}

		function _applyViewFilters(items) {
			const on = getViewFilters();
			if (on.length === 0) return items || [];
			return (items || []).filter(item => {
				const drops = _findDropNamesForTitle(item && item.title, item && item.status);
				return on.every(id => _passesViewFilter(id, drops));
			});
		}

		// =============================================
		// LO QUE TE QUEDA Y EN QUE ORDEN
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 34.
		function _remainingMinutes(drops, mode) {
			if (!drops || drops.length === 0) return null;
			let best = null;
			for (const d of drops) {
				if (_isDropClaimed(d) === true) continue;
				const watched = _watchedMinutesFor(d);
				// Sin minutos vistos no hay resta posible, y aqui no se inventa un
				// 0: decirle "te faltan 10 h" a quien lleva 9 vistas es peor que
				// no decir nada.
				if (watched === null) return null;
				const rest = Math.max(0, (Number(d.minutes) || 0) - watched);
				if (best === null) best = rest;
				else best = mode === 'max' ? Math.max(best, rest) : Math.min(best, rest);
			}
			return best;
		}

		// Lo mas barato primero, y barato es el tramo pendiente MINIMO: responde a
		// "¿que saco con el rato que tengo?", no a "¿que me cuesta terminarla?" —eso
		// lo dice la ⏱ de la tarjeta—.
		// Más en NOTAS-DEL-CODIGO.md, nota 151.
		function _cheapestSortKey(item) {
			const rest = _remainingMinutes(_findDropNamesForTitle(item && item.title, item && item.status), 'min');
			return rest === null ? Infinity : rest;
		}

		// Devuelve una COPIA ordenada: el array original lo mantiene el escaneo de
		// la pagina y reordenarlo romperia la correspondencia con los nodos.
		function _sortActive(items) {
			const key = getSortMode() === 'cheapest' ? _cheapestSortKey : _urgencySortKey;
			return [...(items || [])].sort((a, b) => key(a) - key(b));
		}

		// Aqui vivia checkAndHandleScriptVersion(), que al detectar un @version distinto
		// del guardado hacia lo mismo que hoy hace «Restablecer alertas»: vaciar la lista de
		// notificaciones.
		// Más en NOTAS-DEL-CODIGO.md, nota 152.

		function setInventoryExpiredFlag(value) {
			GM_setValue(SHOW_HIDE_INVENTORY_EXPIRED, value);
		}


		function getCollapseFlag() {
			const stored = GM_getValue(COLLAPSE_KEY, false);
			if (stored === undefined) return false;
			return stored;
		}

		function setCollapseFlag(value) {
			GM_setValue(COLLAPSE_KEY, value);
		}

		// Initialize flags if not existing
		if (GM_getValue(SHOW_HIDE_INVENTORY_EXPIRED) === undefined) setInventoryExpiredFlag(false);
		if (GM_getValue(COLLAPSE_KEY) === undefined) setCollapseFlag(false);

		// =============================================
		// ESTADO LOCAL DE LA APLICACION
		// =============================================

		// La clave con la que la × silenciaba la racha hasta el dia siguiente. Ya no la
		// lee nadie —el aviso se marca vista como los demas— asi que se borra una vez, en
		// vez de dejarla ahi para siempre en quien venga de una version anterior.
		try { GM_deleteValue('kick_daily_streak_reminded_window'); } catch (e) { /* noop */ }

		let keywords = getStoredKeywords();
		let cleanExpiredInventoryFlag = GM_getValue(SHOW_HIDE_INVENTORY_EXPIRED, false);
		let _notificationSoundInterval = null;

		// Fetch drops from Kick API on load
		fetchDropsFromAPI();

		// AQUI NO HAY NOTIFICACIONES DEL NAVEGADOR, y es a proposito (2026-08-08).
		// Más en NOTAS-DEL-CODIGO.md, nota 35.

		function playBeep() {
			try {
				const audio = new Audio('data:audio/mpeg;base64,//uQRAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//uQZAAP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAETEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uSZECP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5JkQI/wAABpAAAACAAADSAAAAEAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uSZECP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5JkQI/wAABpAAAACAAADSAAAAEAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uSZECP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5JkQI/wAABpAAAACAAADSAAAAEAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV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qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkxBTUUzLjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqv/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqr/+5JkQI/wAABpAAAACAAADSAAAAEAAAGkAAAAIAAANIAAAASqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//uSZECP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAEqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkxBTUUzLjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqv/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqo=');
				audio.volume = NOTIFICATION_VOLUME;
				audio.play().catch(() => { });
			} catch (ee) { /* noop */ }
		}

		function startNotificationSound() {
			if (_notificationSoundInterval) return;
			playBeep();
			_notificationSoundInterval = setInterval(() => playBeep(), NOTIFICATION_BEEP_INTERVAL_MS);
		}

		function stopNotificationSound() {
			if (_notificationSoundInterval) {
				clearInterval(_notificationSoundInterval);
				_notificationSoundInterval = null;
			}
		}

		// EL TITULO SE COMPONE EN UN SOLO SITIO, y tiene que seguir asi.
		// Más en NOTAS-DEL-CODIGO.md, nota 36.
		function _alertCount() {
			return getNotifications().filter(n => !n.seen && n.changed).length;
		}

		function _titleState() {
			const pending = _alertCount();
			return { pending, prefix: pending > 0 ? `(${pending})` : '' };
		}

		// El pitido de la racha ya no es un caso aparte.
		// Más en NOTAS-DEL-CODIGO.md, nota 153.
		function updateNotificationTitleAndSound() {
			// Fuera de /drops ni pitido ni titulo: el titulo ya es el del canal, y el
			// relevo de medianoche o de la ventana puede llegar a repintar hasta aqui.
			if (!_enDrops()) { stopNotificationSound(); return; }
			try {
				const { pending, prefix } = _titleState();

				// Update tab badge
				const alertas = _alertCount();
				const tabNotifs = document.getElementById("kick-drops-tab-notifs");
				if (tabNotifs) {
					tabNotifs.textContent = `${t.changedIcon || "🔔"} (${alertas})`;
					tabNotifs.style.color = alertas > 0 ? colors.orange : colors.gray;
				}

				// EL BUCLE ES DE LAS CAMPAÑAS, NO DE LA RACHA.
				// Más en NOTAS-DEL-CODIGO.md, nota 154.
				if (_pendientesDeCampaña() > 0) startNotificationSound();
				else stopNotificationSound();

				// Los dos plazos son los de siempre: rapido para poner la marca —hay que
				// ganarle al titulo que escribe Kick al montar la pagina— y lento para
				// quitarla, para no borrar un titulo que la SPA acabe de cambiar.
				// Más en NOTAS-DEL-CODIGO.md, nota 155.
				if (prefix) {
					setTimeout(() => { document.title = `${prefix} ${ORIGINAL_TITLE}`; }, 100);
				} else {
					setTimeout(() => {
						if (document.title.startsWith('(')) document.title = ORIGINAL_TITLE;
					}, 1000);
				}
			} catch (e) {
				console.warn('Error actualizando titulo/sonido:', e);
			}
		}

		// =============================================
		// GESTION DE DATOS DE NOTIFICACIONES
		// =============================================

		function markNotificationSeen(identifier) {
			const notifs = getNotifications();
			let changed = false;
			// Extraer titulo del key (formato: "titulo|id") para fallback por titulo
			const titleFromKey = (identifier && identifier.includes('|')) ? identifier.split('|').slice(0, -1).join('|') : identifier;
			for (const n of notifs) {
				if (n.seen) continue;
				// Match por key exacto, por titulo del key, o por titulo directo
				if (n.key === identifier || n.title === titleFromKey || n.title === identifier) {
					n.seen = true;
					n.updatedAt = Date.now();
					changed = true;
				}
			}
			if (changed) saveNotifications(notifs);
			updateNotificationTitleAndSound();
		}

		function markAllNotificationsSeen() {
			const notifs = getNotifications();
			let changed = false;
			for (const n of notifs) {
				if (!n.seen && n.changed) {
					n.seen = true;
					n.updatedAt = Date.now();
					changed = true;
				}
			}
			if (changed) saveNotifications(notifs);
			updateNotificationTitleAndSound();
		}

		// Deja solo las notificaciones que siguen casando con la lista dada.
		// Más en NOTAS-DEL-CODIGO.md, nota 156.
		function removeNotificationsNotInKeywords(list) {
			const { positive, negative } = _splitKeywords(list);
			const notifs = getNotifications();
			const filtered = [];
			for (const n of notifs) {
				// La del reto del dia no la trae ninguna keyword y no puede irse con
				// ellas: es del cofre, no de una campaña. Sin esto, tocar la lista
				// —incluso añadir una keyword que no tiene nada que ver— la borraba, y
				// volvia a nacer en la siguiente vuelta: un parpadeo sin explicacion.
				if (n.kind === 'daily') { filtered.push(n); continue; }
				const title = _fold((n.title || '').toLowerCase());
				// El aviso puede existir por algo que su TITULO no dice: el filtro de la
				// API mira tambien el nombre de la campaña.
				// Más en NOTAS-DEL-CODIGO.md, nota 157.
				const entry = _apiEntryForNotifTitle(n.title);
				const apiText = _fold((entry && entry.searchText) || '');
				const casa = kw => title.includes(_fold(kw)) || (apiText && apiText.includes(_fold(kw)));
				if (negative.some(casa)) continue;
				if (positive.some(casa)) filtered.push(n);
			}
			saveNotifications(filtered);
			updateNotificationTitleAndSound();
		}

		// =============================================
		// HELPERS GENERICOS DE UI (MODALES, BOTONES)
		// =============================================

		function createButton(label, color, onClick, inline = false) {
			const btn = document.createElement("button");
			btn.textContent = label;
			Object.assign(btn.style, {
				padding: "6px 10px",
				backgroundColor: colors.surface,
				color: color,
				border: `1px solid ${color}`,
				borderRadius: "6px",
				cursor: "pointer",
				fontSize: "12px",
				marginTop: inline ? "10px" : "0"
			});
			btn.onmouseenter = () => { btn.style.opacity = "0.8"; };
			btn.onmouseleave = () => { btn.style.opacity = "1"; };
			btn.onclick = onClick;
			return btn;
		}

		function setInertOnBodyChildrenExcept(overlay, inert) {
			if (inert) {
				// El foco se suelta ANTES de ocultar: si se queda en un boton del panel…
				// Más en NOTAS-DEL-CODIGO.md, nota 158.
				const foco = document.activeElement;
				if (foco && foco !== document.body && !overlay.contains(foco) && typeof foco.blur === 'function') {
					foco.blur();
				}
				const saved = [];
				Array.from(document.body.children).forEach((el) => {
					if (el === overlay) return;
					saved.push({ el, ariaHidden: el.getAttribute('aria-hidden'), tabIndex: el.hasAttribute('tabindex') ? el.tabIndex : null });
					try {
						el.setAttribute('aria-hidden', 'true');
						el.inert = true;
					} catch (e) { /* noop */ }
				});
				overlay._savedInert = saved;
			} else {
				const saved = overlay._savedInert || [];
				saved.forEach((s) => {
					try {
						if (s.ariaHidden === null) s.el.removeAttribute('aria-hidden');
						else s.el.setAttribute('aria-hidden', s.ariaHidden);
					} catch (e) { /* noop */ }
					try {
						if (s.tabIndex === null) s.el.removeAttribute('tabindex');
						else s.el.tabIndex = s.tabIndex;
						s.el.inert = false;
					} catch (e) { /* noop */ }
				});
				overlay._savedInert = null;
			}
		}

		function closeOverlayAnimated(overlay) {
			return new Promise((resolve) => {
				try {
					overlay.style.opacity = '0';
					const box = overlay.firstChild;
					if (box) {
						box.style.transform = 'translateY(-8px) scale(0.98)';
						box.style.opacity = '0';
					}
				} catch (e) { /* noop */ }
				setTimeout(() => {
					try {
						if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
					} catch (e) { /* noop */ }
					try { setInertOnBodyChildrenExcept(overlay, false); } catch (e) { /* noop */ }
					resolve();
				}, 220);
			});
		}

		/**
		 * attachDismissHandlers(overlay, close)
		 *
		 * Cierre por Escape y por clic fuera. Solo para los modales INFORMATIVOS —el
		 * detalle del drop y el ℹ️—: los de decision (input, confirmar, aviso) no lo
		 * llevan a proposito, porque ahi un clic fuera perderia lo escrito o dejaria la
		 * pregunta contestada a medias. Esos cierran con Escape sobre sus propios
		 * elementos, que es suficiente porque enfocan algo al abrir.
		 *
		 * Devuelve detach(), y hay que llamarlo TAMBIEN desde el boton de cerrar. El
		 * listener de Escape vive en document —no queda mas remedio: el modal de
		 * informacion no enfoca nada y el resto de la pagina esta inert, asi que no hay
		 * ningun elemento suyo que pueda recibir la tecla—, y un listener en document que
		 * no se quita sobrevive al modal y se acumula uno por cada apertura.
		 */
		function attachDismissHandlers(overlay, close) {
			const detach = () => {
				document.removeEventListener('keydown', onKey);
				overlay.removeEventListener('click', onClick);
			};
			const onKey = (ev) => {
				if (ev.key !== 'Escape') return;
				detach();
				close();
			};
			const onClick = (ev) => {
				// Solo el fondo: un clic dentro de la caja no debe cerrar.
				if (ev.target !== overlay) return;
				detach();
				close();
			};
			document.addEventListener('keydown', onKey);
			overlay.addEventListener('click', onClick);
			return detach;
		}

		// El overlay centra la caja con flex.
		// Más en NOTAS-DEL-CODIGO.md, nota 159.
		function createModalContainer() {
			const overlay = document.createElement('div');
			Object.assign(overlay.style, {
				position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
				display: 'flex', alignItems: 'center', justifyContent: 'center',
				padding: '24px', boxSizing: 'border-box',
				backgroundColor: 'rgba(0,0,0,0.6)', zIndex: '99999',
				transition: 'opacity 180ms ease', opacity: '0'
			});
			const box = document.createElement('div');
			Object.assign(box.style, {
				backgroundColor: colors.surface, color: colors.text, borderRadius: '14px',
				padding: '28px 32px', minWidth: 'min(340px, 100%)', maxWidth: '520px',
				// El padding del overlay ya reserva el margen; 100% es su area de contenido.
				maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box',
				boxShadow: '0 8px 32px rgba(0,0,0,0.5)', border: `1px solid ${colors.primary}`,
				fontFamily: 'Inter, system-ui, sans-serif', fontSize: '14px',
				transition: 'transform 180ms ease, opacity 180ms ease',
				transform: 'translateY(8px) scale(0.98)', opacity: '0'
			});
			overlay.appendChild(box);
			return { overlay, box };
		}

		function showInputModal(message, defaultValue = '') {
			return new Promise((resolve) => {
				const { overlay, box } = createModalContainer();
				const msg = document.createElement('div');
				msg.textContent = message;
				msg.style.marginBottom = '8px';
				box.appendChild(msg);

				const input = document.createElement('input');
				input.type = 'text';
				input.value = defaultValue || '';
				Object.assign(input.style, {
					width: '100%', padding: '8px', marginBottom: '10px',
					boxSizing: 'border-box', borderRadius: '4px',
					border: `1px solid ${colors.primary}`,
					background: colors.bg, color: colors.text
				});
				box.appendChild(input);

				const actions = document.createElement('div');
				actions.style.display = 'flex';
				actions.style.justifyContent = 'center';
				actions.style.gap = '8px';

				const cancelBtn = document.createElement('button');
				cancelBtn.textContent = t.cancel || 'Cancel';
				Object.assign(cancelBtn.style, {
					padding: '6px 10px', backgroundColor: colors.surface,
					color: colors.red, border: `1px solid ${colors.red}`, borderRadius: '6px', cursor: 'pointer'
				});
				cancelBtn.onclick = () => { closeOverlayAnimated(overlay).then(() => resolve(null)); };

				const okBtn = document.createElement('button');
				okBtn.textContent = t.accept || 'Accept';
				Object.assign(okBtn.style, {
					padding: '6px 10px', backgroundColor: colors.surface,
					color: colors.primary, border: `1px solid ${colors.primary}`, borderRadius: '6px', cursor: 'pointer'
				});
				okBtn.onclick = () => {
					const v = input.value;
					closeOverlayAnimated(overlay).then(() => resolve(v));
				};

				actions.appendChild(cancelBtn);
				actions.appendChild(okBtn);
				box.appendChild(actions);

				// focus trap
				const focusable = [input, cancelBtn, okBtn];
				let fi = 0;
				focusable.forEach((el, idx) => el.tabIndex = idx + 1);
				input.addEventListener('keydown', (e) => {
					if (e.key === 'Enter') { e.preventDefault(); okBtn.click(); }
					if (e.key === 'Escape') { e.preventDefault(); cancelBtn.click(); }
					if (e.key === 'Tab') {
						e.preventDefault();
						if (e.shiftKey) fi = (fi - 1 + focusable.length) % focusable.length;
						else fi = (fi + 1) % focusable.length;
						focusable[fi].focus();
					}
				});
				[cancelBtn, okBtn].forEach((el) => el.addEventListener('keydown', (e) => {
					if (e.key === 'Tab') {
						e.preventDefault();
						if (e.shiftKey) fi = (fi - 1 + focusable.length) % focusable.length;
						else fi = (fi + 1) % focusable.length;
						focusable[fi].focus();
					}
					if (e.key === 'Escape') { e.preventDefault(); cancelBtn.click(); }
				}));

				document.body.appendChild(overlay);
				try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ }
				setTimeout(() => {
					overlay.style.opacity = '1';
					try { box.style.transform = 'translateY(0) scale(1)'; box.style.opacity = '1'; } catch (e) { }
				}, 10);
				setTimeout(() => input.focus(), 120);
			});
		}

		function showConfirmModal(message) {
			return new Promise((resolve) => {
				const { overlay, box } = createModalContainer();
				const msg = document.createElement('div');
				msg.textContent = message;
				msg.style.marginBottom = '12px';
				box.appendChild(msg);

				const actions = document.createElement('div');
				actions.style.display = 'flex';
				actions.style.justifyContent = 'center';
				actions.style.gap = '8px';

				const noBtn = document.createElement('button');
				Object.assign(noBtn.style, {
					padding: '6px 10px', backgroundColor: colors.surface,
					color: colors.red, border: `1px solid ${colors.red}`, borderRadius: '6px', cursor: 'pointer'
				});
				noBtn.textContent = t.no || 'No';
				noBtn.onclick = () => { closeOverlayAnimated(overlay).then(() => resolve(false)); };

				const yesBtn = document.createElement('button');
				Object.assign(yesBtn.style, {
					padding: '6px 10px', backgroundColor: colors.surface,
					color: colors.primary, border: `1px solid ${colors.primary}`, borderRadius: '6px', cursor: 'pointer'
				});
				yesBtn.textContent = t.yes || 'Yes';
				yesBtn.onclick = () => { closeOverlayAnimated(overlay).then(() => resolve(true)); };

				actions.appendChild(noBtn);
				actions.appendChild(yesBtn);
				box.appendChild(actions);

				// focus trap
				const focusable = [noBtn, yesBtn];
				let fi = 0;
				focusable.forEach((el, idx) => el.tabIndex = idx + 1);
				focusable.forEach((el) => el.addEventListener('keydown', (e) => {
					if (e.key === 'Tab') {
						e.preventDefault();
						if (e.shiftKey) fi = (fi - 1 + focusable.length) % focusable.length;
						else fi = (fi + 1) % focusable.length;
						focusable[fi].focus();
					}
					if (e.key === 'Escape') { e.preventDefault(); noBtn.click(); }
				}));

				document.body.appendChild(overlay);
				try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ }
				setTimeout(() => {
					overlay.style.opacity = '1';
					try { box.style.transform = 'translateY(0) scale(1)'; box.style.opacity = '1'; } catch (e) { }
				}, 10);
				setTimeout(() => yesBtn.focus(), 120);
			});
		}

		// Siempre textContent: el flag html que tenia esta funcion no lo usaba
		// nadie y solo dejaba un sink de inyeccion esperando al primer llamador
		// que le pasara texto venido de la pagina.
		function showAlertModal(message) {
			return new Promise((resolve) => {
				const { overlay, box } = createModalContainer();
				const msg = document.createElement('div');
				msg.textContent = message;
				msg.style.marginBottom = '12px';
				box.appendChild(msg);

				const actions = document.createElement('div');
				actions.style.display = 'flex';
				actions.style.justifyContent = 'center';

				const okBtn = document.createElement('button');
				Object.assign(okBtn.style, {
					padding: '6px 10px', backgroundColor: colors.surface,
					color: colors.primary, border: `1px solid ${colors.primary}`, borderRadius: '6px', cursor: 'pointer'
				});
				okBtn.textContent = t.accept || 'Accept';
				okBtn.onclick = () => { closeOverlayAnimated(overlay).then(() => resolve()); };
				okBtn.addEventListener('keydown', (e) => {
					if (e.key === 'Escape') { e.preventDefault(); okBtn.click(); }
				});

				actions.appendChild(okBtn);
				box.appendChild(actions);
				okBtn.tabIndex = 1;

				document.body.appendChild(overlay);
				try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ }
				setTimeout(() => {
					overlay.style.opacity = '1';
					try { box.style.transform = 'translateY(0) scale(1)'; box.style.opacity = '1'; } catch (e) { }
				}, 10);
				setTimeout(() => okBtn.focus(), 120);
			});
		}

		// =============================================
		// COMPONENTES DE UI ESPECIFICOS
		// =============================================

		function createEditKeywordsButton(inline = false) {
			return createButton(t.editKeywords, colors.primary, () => {
				(async () => {
					const current = getStoredKeywords().join(", ");
					const input = await showInputModal(t.editPrompt + " — " + (t.negativeKeywordHint || ''), current);
					if (input !== null) {
						const newKeywords = input.split(",").map((k) => k.trim().toLowerCase()).filter((k) => k.length > 0);
						setStoredKeywords(newKeywords);
						removeNotificationsNotInKeywords(newKeywords);
						showAlertModal(t.keywordsModified + newKeywords.join(", ") + "\n" + t.reloading);
						setCollapseFlag(false);
						setTimeout(() => location.reload(), 1500);
					}
				})();
			}, inline);
		}

		function createResetKeywordsButton(inline = false) {
			return createButton(t.resetKeywords, colors.orange, () => {
				(async () => {
					const ok = await showConfirmModal(t.confirmReset);
					if (ok) {
						resetKeywords();
						resetNotifications();
						showAlertModal(t.keywordsRestored);
						setCollapseFlag(false);
						setTimeout(() => location.reload(), 1500);
					}
				})();
			}, inline);
		}

		// «Recargar drops» recarga y NADA MAS.
		// Más en NOTAS-DEL-CODIGO.md, nota 160.
		function createReloadButton(inline = false) {
			return createButton(t.reload, colors.gray, () => {
				setCollapseFlag(false);
				if (!_isCampaignsPage()) {
					location.href = _campaignsHref();
				} else {
					location.reload();
				}
			}, inline);
		}

		// Vaciar los avisos re-alerta TODO lo que casa (ver arriba): se pregunta antes.
		function createResetAlertsButton(inline = false) {
			return createButton(t.resetAlerts, colors.orange, () => {
				(async () => {
					const ok = await showConfirmModal(t.confirmResetAlerts);
					if (!ok) return;
					resetNotifications();
					setCollapseFlag(false);
					location.reload();
				})();
			}, inline);
		}

		// ---------------------------------------------
		// Barra de filtros de vista
		// ---------------------------------------------
		// Va pegada a las pestañas y no a las keywords: filtra lo que las keywords
		// ya encontraron, no cambia que se busca. Encender un chip no recarga la
		// pagina —solo repinta el panel—, que es justo lo que separa un filtro de
		// vista de una keyword.

		function _paintFilterChip(chip, on) {
			chip.style.backgroundColor = on ? colors.primary : colors.bg;
			chip.style.color = on ? colors.bg : colors.gray;
			chip.style.borderColor = on ? colors.primary : colors.border;
			chip.style.fontWeight = on ? "700" : "400";
		}

		// Repinta el panel con los arrays del ultimo escaneo. Los nombres de drop y
		// la linea de urgencia se re-inyectan aparte porque renderResults crea
		// tarjetas nuevas y esas dos cosas se cuelgan de ellas despues.
		function _rerenderPanes() {
			const results = document.getElementById("kick-drops-results");
			if (!results) return;
			renderResults(results, active, upcoming, expired);
			_updateAllCardsWithDropNames();
		}

		// Los datos llegan tarde y por DOS vias independientes —las campañas por la API
		// y el progreso del inventario por la suya—, asi que el primer pintado del panel
		// se hace casi siempre a ciegas.
		// Más en NOTAS-DEL-CODIGO.md, nota 161.
		function _refreshPanelAfterLateData() {
			// Se repinta SIEMPRE, tambien cuando no hay nada escaneado.
			// Más en NOTAS-DEL-CODIGO.md, nota 162.
			_rerenderPanes();
		}

		function clearViewFilters() {
			setViewFilters([]);
			document.querySelectorAll(".kick-view-filter").forEach(c => _paintFilterChip(c, false));
			_rerenderPanes();
		}

		function createViewFilterBar() {
			const row = document.createElement("div");
			Object.assign(row.style, {
				display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "10px"
			});
			const defs = [
				{ id: 'pending', label: "☑ " + (t.filterPending || "Something left") },
				{ id: 'soon', label: "⏳ " + (t.filterSoon || "Closing soon") },
				{ id: 'unclaimed', label: "🎁 " + (t.filterUnclaimed || "Unclaimed") },
				{ id: 'quick', label: "⚡ " + (t.filterQuick || "1 h or less") }
			];
			const on = getViewFilters();
			defs.forEach(def => {
				const chip = document.createElement("span");
				chip.className = "kick-view-filter";
				chip.setAttribute("data-filter-id", def.id);
				chip.textContent = def.label;
				chip.title = t.filterBarHint || '';
				Object.assign(chip.style, {
					padding: "2px 8px", borderRadius: "12px", fontSize: "11px",
					cursor: "pointer", transition: "all 0.15s", userSelect: "none",
					border: `1px solid ${colors.border}`
				});
				_paintFilterChip(chip, on.includes(def.id));
				chip.onclick = () => {
					const current = getViewFilters();
					const next = current.includes(def.id)
						? current.filter(x => x !== def.id)
						: current.concat(def.id);
					setViewFilters(next);
					_paintFilterChip(chip, next.includes(def.id));
					_rerenderPanes();
				};
				row.appendChild(chip);
			});
			return row;
		}

		// ---------------------------------------------
		// Barra de orden
		// ---------------------------------------------
		// Dos chips excluyentes, no un desplegable: son dos y se ve de un vistazo
		// cual manda. Comparten pintado con los filtros para que se lean como la
		// misma familia, pero se comportan como una radio.
		function createSortBar() {
			const row = document.createElement("div");
			Object.assign(row.style, {
				display: "flex", flexWrap: "wrap", gap: "4px",
				alignItems: "center", marginBottom: "10px"
			});
			const label = document.createElement("span");
			label.textContent = t.sortLabel || "Sort:";
			Object.assign(label.style, { fontSize: "11px", color: colors.gray, marginRight: "2px" });
			row.appendChild(label);

			// El tooltip va solo en "lo mas barato" porque es la unica de las dos…
			// Más en NOTAS-DEL-CODIGO.md, nota 163.
			const defs = [
				{ id: 'urgent', label: "⏳ " + (t.sortUrgent || "Closing first") },
				{ id: 'cheapest', label: "⏱ " + (t.sortCheapest || "Cheapest first"),
				  hint: t.sortCheapestHint || i18n.en.sortCheapestHint }
			];
			const current = getSortMode();
			defs.forEach(def => {
				const chip = document.createElement("span");
				chip.className = "kick-sort-mode";
				chip.setAttribute("data-sort-id", def.id);
				chip.textContent = def.label;
				if (def.hint) chip.title = def.hint;
				Object.assign(chip.style, {
					padding: "2px 8px", borderRadius: "12px", fontSize: "11px",
					cursor: "pointer", transition: "all 0.15s", userSelect: "none",
					border: `1px solid ${colors.border}`
				});
				_paintFilterChip(chip, current === def.id);
				chip.onclick = () => {
					if (getSortMode() === def.id) return;
					setSortMode(def.id);
					document.querySelectorAll(".kick-sort-mode").forEach(c => {
						_paintFilterChip(c, c.getAttribute("data-sort-id") === def.id);
					});
					_rerenderPanes();
				};
				row.appendChild(chip);
			});
			return row;
		}

		// ---------------------------------------------
		// Aviso de que falta el inventario
		// ---------------------------------------------
		// Sin /drops/progress desaparecen en silencio los ✓, los 🎁, el "te faltan"
		// y los filtros de estado dejan pasar todo. Callarselo hace que el panel
		// parezca simplemente un dia sin novedades, que es lo contrario de lo que
		// pasa: es un panel que no sabe nada de ti.
		function _updateInventoryWarning() {
			const el = document.getElementById("kick-drops-inventory-warning");
			if (!el) return;
			el.style.display = _progressInventoryReady ? "none" : "flex";
		}

		function _scheduleInventoryWarning() {
			setTimeout(_updateInventoryWarning, INVENTORY_WARN_DELAY_MS);
		}

		function createInventoryWarning() {
			const el = document.createElement("div");
			el.id = "kick-drops-inventory-warning";
			Object.assign(el.style, {
				// Arranca escondido siempre: lo enciende el temporizador, no el
				// estado del momento, para no parpadear durante el arranque.
				display: "none",
				alignItems: "center", gap: "6px",
				padding: "6px 8px", marginBottom: "6px",
				backgroundColor: colors.orange + "15",
				border: `1px solid ${colors.orange}40`,
				borderRadius: "6px", fontSize: "11px",
				color: colors.orange
			});
			const icon = document.createElement("span");
			icon.textContent = "⚠";
			el.appendChild(icon);
			el.appendChild(document.createTextNode(
				t.noInventoryData || "No inventory: what you own and what you have watched are unknown."
			));
			return el;
		}

		// El mismo aviso para la API de campañas, cuando no contesto ni tras los reintentos
		// (ver fetchDropsFromAPI). No necesita temporizador: `_apiFallo` solo se pone al
		// rendirse, asi que nunca enciende en mitad del arranque.
		function _updateApiWarning() {
			const el = document.getElementById("kick-drops-api-warning");
			if (!el) return;
			el.style.display = _apiFallo ? "flex" : "none";
		}

		function createApiWarning() {
			const el = createInventoryWarning();
			el.id = "kick-drops-api-warning";
			el.style.display = _apiFallo ? "flex" : "none";
			el.lastChild.textContent = t.noApiData || i18n.en.noApiData;
			return el;
		}

		// ---------------------------------------------
		// RECORDATORIO DE LA RACHA DIARIA
		// ---------------------------------------------
		// Más en NOTAS-DEL-CODIGO.md, nota 37.
		function _señalesDeEvento(c) {
			let n = 0;
			if (c.active_period) n++;
			if (c.featured === true) n++;
			if (c.contributes_to_streak === false) n++;
			const idle = _idleUrl(c);
			if (idle && !/\/rewards\/daily-rewards\//.test(idle)) n++;
			return n;
		}

		function _dailyWatchChallenge() {
			let diario = null;
			let menos = Infinity;
			const candidatos = (_kickChallenges || []).filter(c => c && c.recurrence === 'daily' &&
				c.condition && c.condition.type === 'watch_time_minutes');
			// Lo que Kick dice que cuenta para la racha, si lo dice de UNO solo.
			const deLaRacha = candidatos.filter(c => c.contributes_to_streak === true);
			if (deLaRacha.length === 1) return deLaRacha[0];
			for (const c of candidatos) {
				const n = _señalesDeEvento(c);
				if (n < menos) { diario = c; menos = n; }
			}
			return menos <= 1 ? diario : null;
		}

		// Los OTROS COFRES, todos los que haya: los de minutos vistos que no son el diario y
		// dan alguna señal de evento (ver _señalesDeEvento).
		// Más en NOTAS-DEL-CODIGO.md, nota 38.
		function _eventWatchChallenges() {
			const diario = _dailyWatchChallenge();
			return (_kickChallenges || []).filter(c => c && c !== diario &&
				c.condition && c.condition.type === 'watch_time_minutes' &&
				(_señalesDeEvento(c) > 0 || c.recurrence === 'weekly'));
		}

		// =============================================
		// EL MEDIDOR DE RACHA
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 39.
		const STREAK_BATTERY_URL = 'https://static.kick.com/rewards/streaks-battery.webm';

		// A SALVO ES «YA RECLAMADO», y nada mas.
		// Más en NOTAS-DEL-CODIGO.md, nota 164.
		function _rachaASalvo(c) {
			return !!c && c.status === 'claimed';
		}

		function _rachaGuardada() {
			let raw = null;
			try { raw = GM_getValue(STREAK_KEY, null); } catch (e) { return null; }
			if (!raw) return null;
			let v = null;
			try { v = JSON.parse(raw); } catch (e) { return null; }
			if (!v || !Number.isFinite(Number(v.dias))) return null;
			// De OTRO dia no sirve: la racha sube al reclamar y se cae al no hacerlo, asi
			// que un numero de ayer es justo el que enseñaria lo contrario de lo que pasa.
			if (v.dia !== _diaLocal(Date.now())) return null;
			return Number(v.dias);
		}

		// Las recargas van en el MISMO objeto, y con la misma regla del dia: un saldo de
		// ayer puede ser el de antes de gastar una, que es justo cuando importa.
		function _guardarRacha(dias, recargas) {
			const v = { dias, dia: _diaLocal(Date.now()) };
			if (Number.isFinite(recargas)) v.recargas = recargas;
			try {
				GM_setValue(STREAK_KEY, JSON.stringify(v));
			} catch (e) { /* sin guardar, se vuelve a leer la proxima vez */ }
		}

		function _recargasGuardadas() {
			let v = null;
			try { v = JSON.parse(GM_getValue(STREAK_KEY, null) || 'null'); } catch (e) { return null; }
			if (!v || v.dia !== _diaLocal(Date.now())) return null;
			const n = Number(v.recargas);
			return (v.recargas !== undefined && v.recargas !== null && Number.isFinite(n)) ? n : null;
		}

		// Las recargas que se pintan: igual que los dias, lo interceptado manda.
		function _rachaRecargas() {
			if (Number.isFinite(_kickStreakRecharges)) return _kickStreakRecharges;
			return _recargasGuardadas();
		}

		// EL RAYO AZUL, junto a «Racha xN», como en el menu de la cuenta de Kick (pedido el
		// 2026-12-01).
		// Más en NOTAS-DEL-CODIGO.md, nota 165.
		const RECHARGE_BOLT_URL = 'https://static.kick.com/gamification/streaks/recharge-bolt.svg';
		const RECHARGE_COLOR = 'rgb(50, 220, 255)';
		function _chipRecargas() {
			const n = _rachaRecargas();
			if (n === null) return null;
			const chip = document.createElement('span');
			chip.setAttribute('data-streak-recharges', String(n));
			chip.title = (t.streakRecharges || i18n.en.streakRecharges).replace('{n}', String(n));
			Object.assign(chip.style, {
				display: 'inline-flex', alignItems: 'center', gap: '2px',
				margin: '0 2px 0 6px', verticalAlign: 'middle',
				color: n > 0 ? RECHARGE_COLOR : colors.gray,
				fontWeight: '600', whiteSpace: 'nowrap'
			});
			const rayo = document.createElement('img');
			rayo.src = RECHARGE_BOLT_URL;
			rayo.alt = '';
			Object.assign(rayo.style, { width: '9px', height: '11px', objectFit: 'contain' });
			if (n === 0) rayo.style.opacity = '0.5';
			rayo.onerror = () => { rayo.replaceWith(document.createTextNode('⚡')); };
			chip.appendChild(rayo);
			chip.appendChild(document.createTextNode(String(n)));
			return chip;
		}

		// LA BATERIA VERDE, en lugar de los galones (pedido el 2026-12-08).
		// Más en NOTAS-DEL-CODIGO.md, nota 166.
		function _bateriaRacha(dias) {
			const caja = document.createElement('span');
			const encendida = Number.isFinite(dias) && dias > 0;
			caja.setAttribute('data-streak-battery', encendida ? 'on' : 'off');
			Object.assign(caja.style, {
				position: 'relative', display: 'inline-block', flexShrink: '0',
				width: '19px', height: '16px', overflow: 'hidden'
			});
			if (!encendida) Object.assign(caja.style, { filter: 'grayscale(1)', opacity: '0.5' });
			const v = document.createElement('video');
			v.src = STREAK_BATTERY_URL;
			// `muted` como propiedad Y como atributo: el navegador solo deja arrancar solo
			// un video sin sonido, y es la propiedad la que lo decide.
			v.muted = true;
			v.setAttribute('muted', '');
			v.autoplay = true;
			v.loop = true;
			v.playsInline = true;
			v.setAttribute('playsinline', '');
			v.setAttribute('disablepictureinpicture', '');
			v.setAttribute('aria-hidden', 'true');
			v.tabIndex = -1;
			Object.assign(v.style, {
				position: 'absolute', top: '-5.56%', left: '2.38%',
				height: '111.11%', width: '95.24%', maxWidth: 'none', objectFit: 'contain',
				pointerEvents: 'none'
			});
			v.onerror = () => { caja.textContent = '🔋'; caja.style.overflow = 'visible'; };
			caja.appendChild(v);
			return caja;
		}

		// Los dias que se pintan: lo recien interceptado manda sobre lo guardado.
		function _rachaDias() {
			if (Number.isFinite(_kickStreakDays)) return _kickStreakDays;
			return _rachaGuardada();
		}

		// ABRIR EL MODAL PARA LEER, Y CERRARLO.
		// Más en NOTAS-DEL-CODIGO.md, nota 40.
		const STREAK_MODAL_WAIT_MS = 6000;
		let _rachaPidiendo = false;

		function _pedirRacha() {
			if (_rachaPidiendo) return;
			if (_rachaDias() !== null) return;
			// Sin reto del dia no hay cofre que abrir, y ademas no habria donde enseñarlo.
			if (!_dailyWatchChallenge()) return;
			_rachaPidiendo = true;
			// El dialogo ya abierto cuenta: la pagina habra pedido la racha ella sola.
			const yaAbierto = !!_getOpenRewardDialog();
			if (!yaAbierto && !_openDailyRewardModal()) { _rachaPidiendo = false; return; }
			const desde = Date.now();
			const espera = setInterval(() => {
				const llego = Number.isFinite(_kickStreakDays);
				const vencido = Date.now() - desde > STREAK_MODAL_WAIT_MS;
				if (!llego && !vencido) return;
				clearInterval(espera);
				_rachaPidiendo = false;
				// Guardar y repintar NO se hace aqui: lo hace `_onStreakReady`, que es
				// por donde entra tambien la racha que llega cuando abres el cofre tu.
				// Más en NOTAS-DEL-CODIGO.md, nota 167.
				if (!yaAbierto) _closeRewardDialog(_getOpenRewardDialog());
			}, 200);
		}

		// La fila del medidor.
		// Más en NOTAS-DEL-CODIGO.md, nota 41.
		const STREAK_BEEP_KEY = "kick_drops_streak_beep";

		// Y EL FOCO VA POR SU CUENTA, con su propia marca y EN MEMORIA.
		// Más en NOTAS-DEL-CODIGO.md, nota 168.
		let _rachaEnfocada = '';

		// Las alertas de CAMPAÑA, que son las que mantienen el bucle. La de la racha se
		// cuenta para la solapa y para el titulo, pero no para el sonido.
		function _pendientesDeCampaña() {
			return getNotifications().filter(n => !n.seen && n.changed && n.kind !== 'daily').length;
		}

		// La alerta del dia si esta pendiente; null si no hay o ya la silenciaste.
		function _alertaDiariaPendiente() {
			return getNotifications().find(n =>
				n && n.kind === 'daily' && !n.seen && n.changed) || null;
		}

		function _avisarRachaUnaVez() {
			// EN RIESGO NO ES LO MISMO QUE SONANDO.
			// Más en NOTAS-DEL-CODIGO.md, nota 169.
			if (!_enDrops()) return;
			const enRiesgo = _dailyReminderState();
			if (!enRiesgo) return;
			const marca = DAILY_NOTIF_PREFIX + enRiesgo.windowKey + '|' + _diaLocal(Date.now());

			// La marca se apunta SOLO si el foco llego a ocurrir. Consumiendola a ciegas,
			// poner la casilla a media sesion no habria plantado nada hasta el episodio
			// siguiente: el intento fallido se habria contado como hecho.
			if (_rachaEnfocada !== marca && _enfocarSolapaDeAlertas()) _rachaEnfocada = marca;

			if (!_alertaDiariaPendiente()) return;
			let ya = '';
			try { ya = GM_getValue(STREAK_BEEP_KEY, '') || ''; } catch (e) { /* sin marca, suena */ }
			if (ya === marca) return;
			try { GM_setValue(STREAK_BEEP_KEY, marca); } catch (e) { /* sonara otra vez */ }
			playBeep();
		}

		// LA SOLAPA 🔔 SE PONE DELANTE, y solo aqui: al cargar y cuando la racha vuelve a estar
		// en juego.
		// Más en NOTAS-DEL-CODIGO.md, nota 42.
		function _enfocarSolapaDeAlertas() {
			if (!cleanExpiredInventoryFlag) return false;
			// Tampoco mientras dura el foco de una tarjeta pulsada en el panel (ver
			// _aplicarFocoPanel). Se devuelve false y no true a proposito: asi la racha
			// no se da por enfocada y lo vuelve a intentar en su siguiente aviso.
			if (_focoPanelVivo()) return false;
			const tabNotifs = document.getElementById("kick-drops-tab-notifs");
			const notifsPane = document.getElementById("kick-drops-notifs-pane");
			if (!tabNotifs || !notifsPane) return false;
			const solapas = ["kick-drops-tab-active", "kick-drops-tab-upcoming",
				"kick-drops-tab-expired"];
			const panes = ["kick-drops-active-pane", "kick-drops-upcoming-pane",
				"kick-drops-expired-pane"];
			for (const id of solapas) {
				const b = document.getElementById(id);
				if (!b) continue;
				b.style.borderBottom = '2px solid transparent';
				b.style.color = colors.gray;
			}
			for (const id of panes) {
				const p = document.getElementById(id);
				if (p) p.style.display = 'none';
			}
			tabNotifs.style.borderBottom = `2px solid ${colors.primary}`;
			tabNotifs.style.color = colors.primaryLight;
			notifsPane.style.display = 'block';
			return true;
		}

		function _streakMeterRow() {
			const c = _dailyWatchChallenge();
			if (!c) return null;
			const dias = _rachaDias();
			const aSalvo = _rachaASalvo(c);
			const fin = Date.parse((c.window && c.window.ends_at) || '');

			const row = document.createElement('div');
			// Para los tests: la fila se señala por lo que ES y no por su prosa, que va
			// en todos los idiomas y cambia con las horas que queden.
			row.setAttribute('data-streak-meter', '1');
			Object.assign(row.style, {
				display: 'flex', alignItems: 'center', gap: '8px',
				padding: '6px 8px', marginBottom: '8px',
				backgroundColor: colors.bg, borderRadius: '6px',
				border: `1px solid ${aSalvo ? colors.green : colors.border}`
			});

			row.appendChild(_bateriaRacha(dias));

			const texto = document.createElement('div');
			texto.style.flex = '1';
			texto.style.fontSize = '11px';
			texto.style.color = colors.gray;
			const partes = [];
			// El numero va SIEMPRE que se sepa, porque la bateria no cuenta nada: dice que
			// hay racha, no cuanta. Es lo mismo que pinta Kick, la bateria y «x78».
			partes.push((t.streakLabel || i18n.en.streakLabel) +
				(dias === null ? '' : ' x' + dias));
			// LOS MINUTOS VISTOS, que es lo unico que decia la fila y el medidor no.
			// Más en NOTAS-DEL-CODIGO.md, nota 170.
			const enJuego = _dailyReminderState();
			if (enJuego) partes.push(`${enJuego.done}/${enJuego.total} min`);
			if (Number.isFinite(fin) && fin > Date.now()) {
				partes.push((t.streakResetsIn || i18n.en.streakResetsIn)
					.replace('{t}', _formatCountdown((fin - Date.now()) / 60000)));
			}
			partes.push(aSalvo
				? (t.streakSafe || i18n.en.streakSafe)
				: (t.streakAtRisk || i18n.en.streakAtRisk));
			// «Racha xN», el rayo de las recargas pegado a ella —como en el menu de Kick—,
			// y el resto detras. Con un espacio de texto delante del rayo: sin el, quien lea
			// la fila como texto veria «x71» y «1» pegados como «x711».
			const recargas = _chipRecargas();
			if (recargas) {
				texto.textContent = '';
				texto.appendChild(document.createTextNode(partes[0] + ' '));
				texto.appendChild(recargas);
				if (partes.length > 1) texto.appendChild(document.createTextNode(' · ' + partes.slice(1).join(' · ')));
			} else {
				texto.textContent = partes.join(' · ');
			}
			if (aSalvo) texto.style.color = colors.green;
			row.appendChild(texto);

			// EL 👁️ CALLA EL RUIDO, NO EL AVISO.
			// Más en NOTAS-DEL-CODIGO.md, nota 43.
			if (_alertaDiariaPendiente()) {
				const callar = document.createElement('button');
				callar.setAttribute('data-streak-silence', '1');
				callar.textContent = t.viewIcon || '👁️';
				callar.title = t.streakSilence || i18n.en.streakSilence;
				Object.assign(callar.style, {
					backgroundColor: colors.surface, border: `1px solid ${colors.primary}`,
					color: colors.text, padding: '2px 6px', borderRadius: '4px',
					cursor: 'pointer', fontSize: '11px', flexShrink: '0'
				});
				callar.onclick = (ev) => {
					// La fila entera puede ser un boton (ver abajo): sin esto, callar el
					// aviso abriria ademas el cofre.
					ev.stopPropagation();
					ev.preventDefault();
					const alerta = _alertaDiariaPendiente();
					if (alerta) markNotificationSeen(alerta.key);
					renderNotificationsTab();
				};
				row.appendChild(callar);
			}

			// SIN NUMERO, LA FILA ES UN BOTON.
			// Más en NOTAS-DEL-CODIGO.md, nota 171.
			if (dias === null) {
				row.setAttribute('data-streak-ask', '1');
				row.style.cursor = 'pointer';
				row.title = t.streakRead || i18n.en.streakRead;
				const pedir = document.createElement('span');
				pedir.textContent = '↻';
				pedir.style.color = colors.primary;
				pedir.style.flexShrink = '0';
				row.appendChild(pedir);
				row.onclick = () => { _pedirRacha(); };
			} else {
				// CON NUMERO, LA FILA ABRE EL MODAL DEL COFRE, igual que su baldosa en el
				// inventario.
				// Más en NOTAS-DEL-CODIGO.md, nota 172.
				row.setAttribute('data-streak-open', '1');
				row.style.cursor = 'pointer';
				row.onclick = () => {
					_hideTip();
					_openDailyRewardModal(c);
				};
			}
			return row;
		}

		// LA BANDA DE UN COFRE DE EVENTO, debajo del medidor de racha (pedido el 2026-10-23 con
		// el «Trick or Treat»).
		// Más en NOTAS-DEL-CODIGO.md, nota 44.
		function _eventMeterRows() {
			const out = [];
			for (const c of _eventWatchChallenges()) {
				const done = Number(c.condition.progress) || 0;
				const total = Number(c.condition.threshold) || 0;
				if (total <= 0) continue;
				const fin = Date.parse((c.window && c.window.ends_at) || '');
				// Ventana cerrada: es el reto de ayer, igual que en la baldosa.
				if (Number.isFinite(fin) && fin <= Date.now()) continue;
				const cobrado = c.status === 'claimed';
				const listo = !cobrado && (c.status === 'claimable' || done >= total);
				if (!cobrado && !listo && c.status !== 'in_progress') continue;

				const row = document.createElement('div');
				row.setAttribute('data-event-meter', String(c.id || ''));
				Object.assign(row.style, {
					display: 'flex', alignItems: 'center', gap: '8px',
					padding: '6px 8px', marginBottom: '8px',
					backgroundColor: colors.bg, borderRadius: '6px',
					border: `1px solid ${cobrado ? colors.green : (listo ? colors.orange : colors.border)}`,
					cursor: 'pointer'
				});

				const barra = document.createElement('span');
				Object.assign(barra.style, {
					flexShrink: '0', width: '44px', height: '4px', borderRadius: '2px',
					backgroundColor: colors.border, overflow: 'hidden', display: 'inline-block'
				});
				const relleno = document.createElement('span');
				Object.assign(relleno.style, {
					display: 'block', height: '100%',
					width: `${Math.round(Math.max(0, Math.min(1, cobrado ? 1 : done / total)) * 100)}%`,
					backgroundColor: cobrado ? colors.green : colors.orange
				});
				barra.appendChild(relleno);
				row.appendChild(barra);

				const texto = document.createElement('div');
				Object.assign(texto.style, { flex: '1', fontSize: '11px', color: colors.gray });
				const partes = [c.name || (t.dailyRewardTitle || i18n.en.dailyRewardTitle)];
				if (cobrado) {
					partes.push('✓');
				} else if (listo) {
					partes.push(`${total}/${total} min`);
					partes.push('🎁 ' + (t.earnedUnclaimed || i18n.en.earnedUnclaimed));
				} else {
					partes.push(`${done}/${total} min`);
					partes.push(`${t.timeRemaining || i18n.en.timeRemaining}: ${formatHoursMinutes(total - done)}`);
				}
				if (Number.isFinite(fin)) {
					partes.push((t.streakResetsIn || i18n.en.streakResetsIn)
						.replace('{t}', _formatCountdown((fin - Date.now()) / 60000)));
				}
				texto.textContent = partes.join(' · ');
				if (cobrado) texto.style.color = colors.green;
				else if (listo) texto.style.color = colors.orange;
				row.appendChild(texto);

				row.onclick = () => {
					_hideTip();
					_openDailyRewardModal(c);
				};
				out.push(row);
			}
			return out;
		}

		// Que hacer con el reto de hoy.
		// Más en NOTAS-DEL-CODIGO.md, nota 45.
		function _dailyReminderState() {
			const c = _dailyWatchChallenge();
			if (!c || c.status !== 'in_progress') return null;
			const done = Number(c.condition.progress) || 0;
			const total = Number(c.condition.threshold) || 0;
			if (total <= 0 || done >= total) return null;
			const ends = Date.parse((c.window && c.window.ends_at) || '');
			if (Number.isFinite(ends) && ends <= Date.now()) return null;
			const windowKey = (c.window && c.window.starts_at) || '';
			return { done, total, windowKey };
		}

		// LA RACHA ES UNA ALERTA MAS, y desde el 2026-08-27 lo es de verdad: una notificacion
		// del MISMO almacen que las de campaña nueva, con su misma fila, su misma cuenta, su
		// mismo pitido en bucle y su mismo 👁️ para marcarla vista.
		// Más en NOTAS-DEL-CODIGO.md, nota 46.
		const DAILY_NOTIF_PREFIX = 'kick-daily|';

		// EL DIA DEL RELOJ DE TU MAQUINA, que NO es el dia del reto.
		// Más en NOTAS-DEL-CODIGO.md, nota 47.
		function _diaLocal(ms) {
			const d = new Date(ms);
			return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
		}

		function _syncDailyNotification() {
			// SIN DATOS NO SE DECIDE NADA. `_dailyReminderState()` devuelve null tanto
			// porque el reto ya esta hecho como porque `/challenges` todavia no ha
			// llegado, y son cosas opuestas: sin esta guarda, cada carga de pagina
			// marcaba como vista la alerta del dia antes de saber si existia.
			if (!_kickChallenges) return;
			const state = _dailyReminderState();
			const clave = state ? DAILY_NOTIF_PREFIX + state.windowKey : '';
			const notifs = getNotifications();
			let cambio = false;

			// Lo que quede de OTRA ventana ya no describe nada de hoy.
			for (const n of notifs) {
				if (!n.key || n.key.indexOf(DAILY_NOTIF_PREFIX) !== 0) continue;
				if (n.key === clave || n.seen) continue;
				n.seen = true;
				n.updatedAt = Date.now();
				cambio = true;
			}

			if (state) {
				const texto = (t.dailyStreakReminder || i18n.en.dailyStreakReminder)
					.replace('{done}', String(state.done))
					.replace('{total}', String(state.total));
				const ya = notifs.find(n => n.key === clave);
				if (!ya) {
					notifs.push({
						id: clave, title: texto, key: clave,
						// Marca la fila como la del reto del dia: es lo que lee el 👁️
						// para marcarla vista sin intentar navegar a ninguna campaña, y lo
						// que la salva de la purga al editar keywords (no casa con
						// ninguna, y no tiene por que).
						kind: 'daily',
						seen: false, changed: true,
						createdAt: Date.now(), updatedAt: Date.now()
					});
					cambio = true;
				} else {
					if (ya.title !== texto) {
						// Los minutos suben mientras ves, asi que el texto se refresca. NO
						// se vuelve a poner `seen: false` por esto: refrescar una cifra no
						// es una alerta nueva, y hacerlo la volveria a encender cada minuto
						// visto.
						ya.title = texto;
						cambio = true;
					}
					// LA SEGUNDA ALARMA: un dia nuevo del CALENDARIO vuelve a encenderla.
					// Más en NOTAS-DEL-CODIGO.md, nota 48.
					if (ya.seen) {
						const hoy = _diaLocal(Date.now());
						// `updatedAt` es el instante en que se marco vista (es lo que
						// escribe markNotificationSeen, y el refresco del texto de arriba no
						// lo toca).
						// Más en NOTAS-DEL-CODIGO.md, nota 173.
						if (!ya.seenDay) ya.seenDay = _diaLocal(Number(ya.updatedAt) || Date.now());
						if (ya.seenDay !== hoy) {
							ya.seen = false;
							ya.seenDay = '';
							ya.updatedAt = Date.now();
							cambio = true;
						}
					}
				}
			}

			if (cambio) saveNotifications(notifs);
		}

		function _updateDailyReminder() {
			// Ya no hay una tira propia que encender y apagar: la racha es una fila de la
			// pestaña 🔔, asi que actualizarla es repintar esa pestaña.
			// Más en NOTAS-DEL-CODIGO.md, nota 174.
			_scheduleWindowRollover(_dailyWatchChallenge());
			_scheduleMedianocheLocal();
			_syncDailyNotification();
			renderNotificationsTab();
			// La tarjeta del cofre vive en la rejilla de reclamados, asi que el mismo dato
			// que mueve la fila de 🔔 tiene que repintarla tambien: sin esto solo aparecia
			// cuando los retos ya estaban en memoria al pintar la rejilla, o sea casi
			// nunca al entrar directamente en la pestaña.
			if (_claimedTabIsFront()) _renderClaimedInventory();
			// Y si en los retos hay un cofre de temporada recien cobrado, lo que solto se
			// da por visto (ver _desembalarPremiosDeCofre). Va aqui porque por aqui pasan
			// los retos lleguen como lleguen: la relectura tras cobrar, el interceptor y
			// la peticion propia.
			_desembalarPremiosDeCofre();
		}

		// EL RELEVO DE VENTANA.
		// Más en NOTAS-DEL-CODIGO.md, nota 49.
		const MEDIANOCHE_MARGEN_MS = 5000;
		let _medianocheTimer = null;

		function _scheduleMedianocheLocal() {
			if (_medianocheTimer) { clearTimeout(_medianocheTimer); _medianocheTimer = null; }
			const ahora = new Date();
			const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
			const espera = (manana.getTime() - ahora.getTime()) + MEDIANOCHE_MARGEN_MS;
			_medianocheTimer = setTimeout(() => {
				_medianocheTimer = null;
				_updateDailyReminder();
			}, espera);
		}

		const ROLLOVER_MARGEN_MS = 5000;
		const ROLLOVER_REINTENTO_MS = 60000;
		const ROLLOVER_MAX_REINTENTOS = 5;
		let _rolloverTimer = null;
		let _rolloverIntentos = 0;

		function _scheduleWindowRollover(challenge) {
			if (_rolloverTimer) { clearTimeout(_rolloverTimer); _rolloverTimer = null; }
			const ends = Date.parse((challenge && challenge.window && challenge.window.ends_at) || '');
			if (!Number.isFinite(ends)) return;
			const falta = ends - Date.now();
			let espera;
			if (falta > 0) {
				// Ventana viva: se despierta justo cuando cierre.
				_rolloverIntentos = 0;
				espera = falta + ROLLOVER_MARGEN_MS;
			} else {
				// Ya cerrada y seguimos con ella: el servidor no habia rotado.
				if (_rolloverIntentos >= ROLLOVER_MAX_REINTENTOS) return;
				_rolloverIntentos++;
				espera = ROLLOVER_REINTENTO_MS;
			}
			_rolloverTimer = setTimeout(() => {
				_rolloverTimer = null;
				// Hay que vaciarlo: _ensureChallenges sale por la puerta de atras si ya
				// tiene algo guardado, y lo que tiene es justo lo caducado.
				_kickChallenges = null;
				_ensureChallenges();
			}, espera);
		}

		// Se pide a mano solo si el interceptor no lo cazo: la pagina pide este endpoint
		// por su cuenta, pero no en todas las rutas ni siempre antes que nosotros.
		function _ensureChallenges(attempt = 0) {
			if (_kickChallenges) { _updateDailyReminder(); return; }
			if (!_kickAuthToken) {
				if (attempt < 10) setTimeout(() => _ensureChallenges(attempt + 1), 1500);
				return;
			}
			GM_xmlhttpRequest({
				method: 'GET',
				url: KICK_CHALLENGES_URL,
				headers: { 'Accept': 'application/json', 'Authorization': _kickAuthToken },
				onload: function (response) {
					try {
						if (response.status !== 200) return;
						const data = JSON.parse(response.responseText);
						if (data?.data && Array.isArray(data.data)) {
							_kickChallenges = data.data;
							_updateDailyReminder();
						}
					} catch (e) { /* noop */ }
				},
				onerror: function () { /* sin reto, sin aviso: no es un fallo visible */ }
			});
		}

		// LA RACHA, COMO UNA ALERTA MAS.
		// Más en NOTAS-DEL-CODIGO.md, nota 50.

		function createInventoryCheckboxes(inline = false) {
			const container = document.createElement('div');
			Object.assign(container.style, {
				display: 'flex', flexDirection: 'column', gap: '6px',
				marginTop: inline ? '10px' : '0'
			});

			const makeCheckbox = (id, labelText, initial, onChange) => {
				const wrapper = document.createElement('label');
				wrapper.style.display = 'flex';
				wrapper.style.alignItems = 'center';
				wrapper.style.gap = '6px';
				wrapper.style.cursor = 'pointer';

				const cb = document.createElement('input');
				cb.type = 'checkbox';
				cb.id = id;
				cb.checked = !!initial;
				cb.style.width = '14px';
				cb.style.height = '14px';
				cb.style.accentColor = colors.primary;

				const txt = document.createElement('span');
				txt.textContent = labelText;
				txt.style.fontSize = '11px';
				txt.style.color = colors.text;

				cb.onchange = () => onChange(cb.checked);
				wrapper.appendChild(cb);
				wrapper.appendChild(txt);
				return wrapper;
			};

			const expiredCb = makeCheckbox('cb-hide-expired', t.hideExpired, cleanExpiredInventoryFlag, (checked) => {
				setInventoryExpiredFlag(checked);
				cleanExpiredInventoryFlag = checked;
				if (_isClaimedPage()) {
					if (checked) {
						// Al activar: primero revisa/reclama drops, luego el cofre.
						_dropsReviewInProgress = true;
						cleanInventory("expired", _finishDropsReview);
						// Y se repinta la rejilla YA.
						// Más en NOTAS-DEL-CODIGO.md, nota 175.
						_renderClaimedInventorySoon();
					} else {
						// Quitarla ya no recarga, igual que en campañas y en el inventario
						// de Twitch.
						// Más en NOTAS-DEL-CODIGO.md, nota 176.
						_restoreCheckboxHidden();
						_renderClaimedInventorySoon();
					}
				} else if (_isCampaignsPage() && !checked) {
					// Quitarla devuelve lo escondido. No hay recarga —aqui no se toco
					// nada mas que la visibilidad de unas baldosas— y el proximo barrido
					// ya no reclamara.
					_updateClaimedTilesHidden();
				} else if (_isCampaignsPage() && checked) {
					// Y en campañas, que es donde estan las barras y el boton desde el
					// rediseño.
					// Más en NOTAS-DEL-CODIGO.md, nota 51.
					_dropsReviewInProgress = true;
					cleanInventory("claim", _finishDropsReview);
					_updateClaimedTilesHidden();
				} else if (_isExpiredPage() && checked) {
					// Y en cerradas, por lo mismo: ahi tambien quedan botones de reclamar
					// (ver _finishReviewOutsideClaimed).
					// Más en NOTAS-DEL-CODIGO.md, nota 177.
					_dropsReviewInProgress = true;
					cleanInventory("claim", _finishDropsReview);
				}
			});

			container.appendChild(expiredCb);
			return container;
		}

		/**
		 * Parte un texto largo en frases. Sin lookbehind en la regex —Safari viejo la
		 * rechaza al parsear y eso no se lleva la funcion, se lleva el script entero— y
		 * contando los cierres de CJK e indico, que no llevan espacio detras.
		 * El tailandes no cierra las frases con nada: separa una de otra con un espacio, el
		 * mismo que separa sus incisos, asi que no hay forma de adivinar donde acaba una.
		 * Su texto las separa con un \n, y aqui el \n cuenta como fin de frase.
		 */
		function _splitSentences(text) {
			const out = [];
			let buf = '';
			for (let i = 0; i < text.length; i++) {
				const c = text[i];
				buf += c;
				const cjkEnd = c === '。' || c === '！' || c === '？';
				const plainEnd = (c === '.' || c === '!' || c === '?' || c === '।') &&
					(i + 1 >= text.length || /\s/.test(text[i + 1]));
				const lineEnd = c === '\n';
				if (cjkEnd || plainEnd || lineEnd) { if (buf.trim()) out.push(buf.trim()); buf = ''; }
			}
			if (buf.trim()) out.push(buf.trim());
			return out;
		}

		/** Agrupa las frases en parrafos de `perPara`, para que la prosa respire. */
		function _infoParagraphs(text, perPara) {
			const src = String(text || '');
			const sentences = _splitSentences(src);
			// Japones y chino no separan frases con espacio: unirlas con uno metaria
			// un hueco que el original no tiene. El tailandes las une con el mismo \n que
			// las separa en su texto: en pantalla se ve como el espacio que el tailandes
			// pone entre frases, y el parrafo se puede volver a partir.
			const joiner = (lang === 'ja' || lang === 'zh' || lang === 'zh-TW') ? '' : (lang === 'th' ? '\n' : ' ');
			const out = [];
			for (let i = 0; i < sentences.length; i += perPara) {
				out.push(sentences.slice(i, i + perPara).join(joiner));
			}
			// Una frase sola al final se va con el parrafo anterior.
			// Más en NOTAS-DEL-CODIGO.md, nota 178.
			if (perPara > 1 && out.length > 1 && sentences.length % perPara === 1) {
				out[out.length - 2] += joiner + out.pop();
			}
			return out.length ? out : [src];
		}

		function showInfoModal() {
			const { overlay, box } = createModalContainer();
			// Este modal es el unico con contenido de largo imprevisible (la descripcion
			// pasa de 3000 caracteres), asi que en vez de dejar que scrollee la caja
			// entera —lo que se llevaria el titulo y obligaria a bajar hasta el final
			// para encontrar el boton de cerrar— scrollea solo el cuerpo.
			Object.assign(box.style, {
				display: 'flex', flexDirection: 'column', overflowY: 'hidden',
				maxWidth: '560px', lineHeight: '1.55'
			});
			// El arabe se lee al reves: sin esto las etiquetas de la ficha quedan con
			// los dos puntos del lado que no toca.
			if (lang === 'ar') box.dir = 'rtl';

			const hairline = () => {
				const hr = document.createElement('div');
				Object.assign(hr.style, {
					height: '1px', backgroundColor: colors.border,
					margin: '14px 0', flexShrink: '0'
				});
				return hr;
			};

			// --- Cabecera fija: titulo y ficha ---
			const head = document.createElement('div');
			head.style.flexShrink = '0';

			const titleEl = document.createElement('div');
			titleEl.textContent = t.scriptInfoTitle;
			Object.assign(titleEl.style, {
				fontWeight: 'bold', fontSize: '17px', marginBottom: '12px',
				color: colors.primaryLight
			});
			head.appendChild(titleEl);

			// Ficha en dos columnas. Antes cada dato era "etiqueta en negrita + valor"
			// en la misma linea, asi que el ancho de la etiqueta empujaba al valor y
			// los cinco valores salian escalonados; en una rejilla quedan alineados.
			const meta = document.createElement('div');
			Object.assign(meta.style, {
				display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)',
				columnGap: '10px', rowGap: '5px', fontSize: '13px'
			});
			[
				{ label: t.scriptInfoName, value: "Kick Drops Highlighter + Keywords (Full + i18n)" },
				{ label: t.scriptInfoVersion, value: SCRIPT_VERSION },
				{ label: t.scriptInfoAuthor, value: "g31w0fw0rld" },
				// Contada del propio i18n y no escrita a mano: vivia como frase final de la
				// descripcion, en todos los textos, y el agrupado de dos en dos la dejaba sola.
				{ label: t.scriptInfoLanguages, value: String(Object.keys(i18n).length) },
				{ label: t.scriptInfoGitHub, value: "github.com/g31w0fw0rld/kick-drops-highlighter", isLink: true },
				{ label: "☕ Ko-fi:", value: "ko-fi.com/g31w0fw0rld", isLink: true }
			].forEach(r => {
				const label = document.createElement('div');
				label.textContent = r.label;
				Object.assign(label.style, {
					fontWeight: '600', color: colors.gray, whiteSpace: 'nowrap'
				});
				meta.appendChild(label);
				const val = document.createElement('div');
				// Sin esto la URL no parte y estira la caja mas alla de su maxWidth.
				Object.assign(val.style, { minWidth: '0', overflowWrap: 'anywhere' });
				if (r.isLink) {
					const a = document.createElement('a');
					a.href = "https://" + r.value;
					a.textContent = r.value;
					a.target = "_blank";
					a.rel = "noopener noreferrer";
					a.style.color = colors.primaryLight;
					a.style.textDecoration = "underline";
					val.appendChild(a);
				} else {
					val.textContent = r.value;
				}
				meta.appendChild(val);
			});
			head.appendChild(meta);
			head.appendChild(hairline());
			box.appendChild(head);

			// --- Cuerpo scrollable: los dos bloques de prosa ---
			const body = document.createElement('div');
			Object.assign(body.style, {
				overflowY: 'auto', minHeight: '0', paddingRight: '4px', fontSize: '13px'
			});
			[
				{ title: t.scriptInfoDescription, text: t.scriptInfoDescriptionText },
				{ title: t.scriptInfoPrivacy, text: t.scriptInfoPrivacyText }
			].forEach((s, i) => {
				const h = document.createElement('div');
				// La misma etiqueta de antes, sin los dos puntos: ya no encabeza una
				// linea, encabeza un bloque. Se quitan tambien los de ancho completo
				// del chino y el espacio previo del frances.
				h.textContent = String(s.title || '').replace(/\s*[:：]\s*$/, '');
				Object.assign(h.style, {
					fontWeight: 'bold', color: colors.primaryLight,
					marginTop: i ? '16px' : '0', marginBottom: '6px'
				});
				body.appendChild(h);
				_infoParagraphs(s.text, 2).forEach(p => {
					const para = document.createElement('div');
					para.textContent = p;
					para.style.marginBottom = '8px';
					body.appendChild(para);
				});
			});
			box.appendChild(body);
			box.appendChild(hairline());
			const detach = attachDismissHandlers(overlay, () => { closeOverlayAnimated(overlay); });
			const closeBtn = createButton(t.accept, colors.primary, () => {
				detach();
				return closeOverlayAnimated(overlay);
			});
			closeBtn.style.flexShrink = '0';
			// Centrado y a su ancho, como los botones de los demas modales —que lo
			// consiguen con su fila de acciones—. Hace falta decirlo porque `box` es
			// aqui un flex en columna: con el align-items:stretch por defecto, el
			// boton se estiraba a todo el ancho de la caja.
			closeBtn.style.alignSelf = 'center';
			box.appendChild(closeBtn);

			document.body.appendChild(overlay);
			try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ }
			setTimeout(() => {
				overlay.style.opacity = '1';
				try { box.style.transform = 'translateY(0) scale(1)'; box.style.opacity = '1'; } catch (e) { }
			}, 10);
			// Sin esto el foco se queda en el ℹ️ del panel, que setInertOnBodyChildrenExcept
			// acaba de marcar inert, y se cae a <body>. Mismo gesto que los otros modales.
			setTimeout(() => closeBtn.focus(), 120);
		}

		// =============================================
		// FLOATING PANEL (Kick green theme)
		// =============================================

		// EL ARRASTRE DEL PANEL, enganchado UNA vez al documento. buildPanel se repite en
		// cada cambio de pestaña sin recargar, y cada vuelta añadia otro mousemove y otro
		// mouseup que retenian el panel viejo. Y donde lo dejaste se recuerda (en memoria)
		// para que el panel rehecho no vuelva a la esquina.
		let _arrastre = null;      // { dx, dy } mientras se arrastra la cabecera
		let _posPanel = null;      // { left, top } donde quedo al soltarlo
		let _arrastreEnganchado = false;
		function _engancharArrastre() {
			if (_arrastreEnganchado) return;
			_arrastreEnganchado = true;
			document.addEventListener("mousemove", (e) => {
				if (!_arrastre) return;
				const panel = document.getElementById("kick-drops-panel");
				if (!panel) { _arrastre = null; return; }
				_posPanel = { left: (e.clientX - _arrastre.dx) + "px", top: (e.clientY - _arrastre.dy) + "px" };
				panel.style.left = _posPanel.left;
				panel.style.top = _posPanel.top;
				panel.style.right = "auto";
			});
			document.addEventListener("mouseup", () => { _arrastre = null; });
		}

		function buildPanel() {
			const existing = document.getElementById("kick-drops-panel");
			if (existing) existing.remove();

			const panel = document.createElement("div");
			panel.id = "kick-drops-panel";
			Object.assign(panel.style, {
				position: "fixed", top: "70px", right: "16px", zIndex: "9999",
				backgroundColor: colors.surface, color: colors.text,
				border: `1px solid ${colors.border}`, borderRadius: "12px",
				padding: "0", fontFamily: "Inter, system-ui, sans-serif",
				fontSize: "13px", boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
				maxWidth: "390px", minWidth: "300px", maxHeight: "80vh",
				display: "flex", flexDirection: "column", overflow: "hidden"
			});

			// Header with gradient (Kick green)
			const header = document.createElement("div");
			Object.assign(header.style, {
				display: "flex", alignItems: "center", justifyContent: "space-between",
				padding: "10px 14px", borderBottom: `1px solid ${colors.border}`,
				cursor: "move", userSelect: "none",
				background: `linear-gradient(135deg, ${colors.primaryDark}22, ${colors.surface})`
			});

			const titleEl = document.createElement("span");
			titleEl.textContent = "🎁 Kick Drops";
			titleEl.style.fontWeight = "bold";
			titleEl.style.fontSize = "14px";
			titleEl.style.color = colors.primaryLight;
			header.appendChild(titleEl);

			const headerBtns = document.createElement("div");
			headerBtns.style.display = "flex";
			headerBtns.style.gap = "6px";

			const infoBtn = document.createElement("span");
			infoBtn.id = "kick-drops-info-btn";
			infoBtn.textContent = "ℹ️";
			infoBtn.title = t.scriptInfoTitle || '';
			infoBtn.style.cursor = "pointer";
			infoBtn.style.fontSize = "14px";
			infoBtn.onclick = showInfoModal;
			headerBtns.appendChild(infoBtn);

			const collapseBtn = document.createElement("span");
			collapseBtn.id = "kick-drops-collapse-btn";
			const isCollapsed = getCollapseFlag();
			collapseBtn.textContent = isCollapsed ? "🔽" : "🔼";
			collapseBtn.title = isCollapsed ? (t.expandPanel || '') : (t.collapsePanel || '');
			collapseBtn.style.cursor = "pointer";
			collapseBtn.style.fontSize = "14px";
			headerBtns.appendChild(collapseBtn);

			header.appendChild(headerBtns);
			panel.appendChild(header);

			// Body
			const body = document.createElement("div");
			body.id = "kick-drops-panel-body";
			Object.assign(body.style, {
				padding: "10px 14px", overflow: "hidden", flex: "1",
				display: isCollapsed ? "none" : "flex", flexDirection: "column", minHeight: "0"
			});

			collapseBtn.onclick = () => {
				const collapsed = body.style.display === "none";
				body.style.display = collapsed ? "flex" : "none";
				collapseBtn.textContent = collapsed ? "🔼" : "🔽";
				collapseBtn.title = collapsed ? (t.collapsePanel || '') : (t.expandPanel || '');
				setCollapseFlag(!collapsed);
			};

			// Keyword chips
			const kwSection = document.createElement("div");
			kwSection.style.marginBottom = "10px";
			const kwLabel = document.createElement("div");
			kwLabel.textContent = t.currentKeywords;
			kwLabel.style.marginBottom = "6px";
			kwLabel.style.fontSize = "11px";
			kwLabel.style.color = colors.gray;
			kwSection.appendChild(kwLabel);

			const kwChips = document.createElement("div");
			kwChips.style.display = "flex";
			kwChips.style.flexWrap = "wrap";
			kwChips.style.gap = "4px";

			const currentKws = getStoredKeywords();
			currentKws.forEach(kw => {
				// Las negativas se ven distintas —borde discontinuo y en rojo— sin
				// esconder el `-`: el prefijo es la sintaxis real, y verlo es lo
				// que enseña a escribir la siguiente.
				const negative = kw.startsWith('-');
				const idleBorder = negative ? colors.red + "80" : colors.border;
				const idleColor = negative ? colors.red : colors.text;
				const chip = document.createElement("span");
				chip.textContent = kw;
				chip.title = negative
					? (t.negativeKeywordHint || '') + " · " + t.deleteKeywordTooltip
					: t.deleteKeywordTooltip;
				Object.assign(chip.style, {
					padding: "2px 8px", backgroundColor: colors.bg,
					border: `1px ${negative ? "dashed" : "solid"} ${idleBorder}`,
					borderRadius: "12px",
					fontSize: "11px", cursor: "pointer", transition: "all 0.15s",
					color: idleColor
				});
				// Las negativas ya son rojas en reposo, asi que el hover se marca
				// con opacidad: si no, no habria respuesta visual al pasar por
				// encima justo en las que mas facil es borrar por error.
				chip.onmouseenter = () => {
					chip.style.borderColor = colors.red;
					chip.style.color = colors.red;
					if (negative) chip.style.opacity = "0.6";
				};
				chip.onmouseleave = () => {
					chip.style.borderColor = idleBorder;
					chip.style.color = idleColor;
					chip.style.opacity = "1";
				};
				chip.onclick = () => {
					(async () => {
						// La pregunta entera va en el i18n, con {kw}: cada idioma cierra con su signo, el
						// de sus otras preguntas (; en griego, ؟ en arabe, ？ en chino y japones).
						const ok = await showConfirmModal(t.deleteKeywordQuestion.replace('{kw}', () => kw));
						if (ok) {
							const updated = getStoredKeywords().filter(k => k !== kw);
							setStoredKeywords(updated);
							// Quitar una negativa solo puede AÑADIR coincidencias,
							// asi que no hay nada que purgar.
							// Más en NOTAS-DEL-CODIGO.md, nota 179.
							if (!negative) removeNotificationsNotInKeywords(updated);
							setCollapseFlag(false);
							location.reload();
						}
					})();
				};
				kwChips.appendChild(chip);
			});

			// Add keyword button inline
			const addChip = document.createElement("span");
			addChip.textContent = "+";
			addChip.title = t.addKeyword + " · " + (t.negativeKeywordHint || '');
			Object.assign(addChip.style, {
				padding: "2px 8px", backgroundColor: colors.bg,
				border: `1px solid ${colors.primary}`, borderRadius: "12px",
				fontSize: "11px", cursor: "pointer", transition: "all 0.15s",
				color: colors.primary, fontWeight: "bold"
			});
			addChip.onmouseenter = () => { addChip.style.backgroundColor = colors.primary; addChip.style.color = colors.bg; };
			addChip.onmouseleave = () => { addChip.style.backgroundColor = colors.bg; addChip.style.color = colors.primary; };
			addChip.onclick = () => {
				(async () => {
					const newKeyword = await showInputModal(t.addKeyword + " — " + (t.negativeKeywordHint || ''));
					if (newKeyword) {
						const k = newKeyword.trim().toLowerCase();
						// Un "-" a secas no descarta nada y dejaria la lista con una
						// entrada muerta que ademas parece un error.
						if (k && k !== '-' && !keywords.includes(k)) {
							keywords.push(k);
							setStoredKeywords(keywords);
							removeNotificationsNotInKeywords(keywords);
							setCollapseFlag(false);
							location.reload();
						}
					}
				})();
			};
			kwChips.appendChild(addChip);

			kwSection.appendChild(kwChips);
			body.appendChild(kwSection);

			// Buttons row
			const btnRow = document.createElement("div");
			Object.assign(btnRow.style, {
				display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px"
			});
			btnRow.appendChild(createEditKeywordsButton());
			btnRow.appendChild(createResetKeywordsButton());
			btnRow.appendChild(createReloadButton());
			btnRow.appendChild(createResetAlertsButton());
			body.appendChild(btnRow);

			// Inventory checkboxes
			const invCbs = createInventoryCheckboxes();
			invCbs.style.marginBottom = "10px";
			body.appendChild(invCbs);

			// View filters
			body.appendChild(createViewFilterBar());

			// Sort mode
			body.appendChild(createSortBar());

			// Tabs: Active | Upcoming | Expired | Notifications
			const tabBar = document.createElement("div");
			Object.assign(tabBar.style, {
				display: "flex", gap: "0", marginBottom: "10px",
				borderBottom: `1px solid ${colors.border}`
			});

			const tabStyle = {
				flex: "1", padding: "6px 1px", cursor: "pointer", fontSize: "10px",
				lineHeight: "1.2",
				fontWeight: "bold", border: "none", borderBottom: `2px solid transparent`,
				backgroundColor: "transparent", color: colors.gray, textAlign: "center"
			};

			const tabActive = document.createElement("button");
			tabActive.id = "kick-drops-tab-active";
			tabActive.textContent = t.dropsActive;
			Object.assign(tabActive.style, { ...tabStyle });

			const tabUpcoming = document.createElement("button");
			tabUpcoming.id = "kick-drops-tab-upcoming";
			tabUpcoming.textContent = t.dropsUpcoming;
			Object.assign(tabUpcoming.style, { ...tabStyle });

			const tabExpired = document.createElement("button");
			tabExpired.id = "kick-drops-tab-expired";
			tabExpired.textContent = t.dropsExpired;
			Object.assign(tabExpired.style, { ...tabStyle });

			const tabNotifs = document.createElement("button");
			tabNotifs.id = "kick-drops-tab-notifs";
			tabNotifs.textContent = `${t.changedIcon || "🔔"} (0)`;
			Object.assign(tabNotifs.style, { ...tabStyle });

			tabBar.appendChild(tabActive);
			tabBar.appendChild(tabUpcoming);
			tabBar.appendChild(tabExpired);
			tabBar.appendChild(tabNotifs);
			body.appendChild(tabBar);

			// Scrollable tab content area (takes remaining space)
			const tabContent = document.createElement("div");
			Object.assign(tabContent.style, {
				flex: "1", overflowY: "auto", minHeight: "0"
			});

			// Active drops pane
			const activePane = document.createElement("div");
			activePane.id = "kick-drops-active-pane";
			tabContent.appendChild(activePane);

			// Upcoming drops pane (hidden by default)
			const upcomingPane = document.createElement("div");
			upcomingPane.id = "kick-drops-upcoming-pane";
			upcomingPane.style.display = "none";
			tabContent.appendChild(upcomingPane);

			// Expired drops pane (hidden by default)
			const expiredPane = document.createElement("div");
			expiredPane.id = "kick-drops-expired-pane";
			expiredPane.style.display = "none";
			tabContent.appendChild(expiredPane);

			// Hidden combined results container (used by renderResults internally)
			const results = document.createElement("div");
			results.id = "kick-drops-results";
			results.style.display = "none";
			tabContent.appendChild(results);

			// Notifications pane (hidden by default)
			const notifsPane = document.createElement("div");
			notifsPane.id = "kick-drops-notifs-pane";
			notifsPane.style.display = "none";
			tabContent.appendChild(notifsPane);

			// API loading indicator
			const apiLoadingEl = document.createElement("div");
			apiLoadingEl.id = "kick-drops-api-loading";
			Object.assign(apiLoadingEl.style, {
				// Visible mientras el panel pueda cambiar, no solo mientras falte la
				// API: ver _updateApiLoadingBanner. Atado a _apiDataReady no se veia
				// nunca, porque la API contesta antes de que este panel exista.
				display: _dropsScanDone ? "none" : "flex",
				alignItems: "center", gap: "6px",
				padding: "6px 8px", marginBottom: "6px",
				backgroundColor: colors.orange + "15",
				border: `1px solid ${colors.orange}40`,
				borderRadius: "6px", fontSize: "11px",
				color: colors.orange
			});
			const pulseDot = document.createElement("span");
			Object.assign(pulseDot.style, {
				display: "inline-block", width: "8px", height: "8px",
				borderRadius: "50%", backgroundColor: colors.orange,
				animation: "kick-pulse-dot 1.2s infinite"
			});
			apiLoadingEl.appendChild(pulseDot);
			// El texto va en su propio span porque cambia a mitad de vida: primero dice
			// que se esta leyendo la API y despues que se esta buscando en la pagina.
			const apiLoadingText = document.createElement("span");
			apiLoadingText.className = "kick-api-loading-text";
			apiLoadingEl.appendChild(apiLoadingText);
			if (!document.getElementById("kick-pulse-dot-style")) {
				const style = document.createElement("style");
				style.id = "kick-pulse-dot-style";
				style.textContent = "@keyframes kick-pulse-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }";
				document.head.appendChild(style);
			}
			body.appendChild(apiLoadingEl);
			_updateApiLoadingBanner();
			body.appendChild(createInventoryWarning());
			_scheduleInventoryWarning();
			body.appendChild(createApiWarning());
			// El aviso del reto del dia NO se cuelga aqui: es una alerta mas del almacen
			// (ver _syncDailyNotification), asi que lo pinta renderNotificationsTab.
			// Si el interceptor ya lo tenia, se pinta ahora; si llega despues, entra por
			// el callback. Las dos vias acaban en la misma funcion.
			_onChallengesReady = _updateDailyReminder;

			// La racha, venga de donde venga.
			// Más en NOTAS-DEL-CODIGO.md, nota 180.
			_onStreakReady = () => {
				_guardarRacha(_kickStreakDays, _kickStreakRecharges);
				renderNotificationsTab();
			};
			// Y LA QUE YA LLEGO.
			// Más en NOTAS-DEL-CODIGO.md, nota 181.
			if (Number.isFinite(_kickStreakDays)) setTimeout(() => _onStreakReady(), 0);
			_ensureChallenges();

			body.appendChild(tabContent);

			// Tab helper: activate one tab, deactivate others
			function activateTab(activeBtn, accentBorder, accentText) {
				[tabActive, tabUpcoming, tabExpired, tabNotifs].forEach(btn => {
					btn.style.borderBottom = `2px solid transparent`;
					btn.style.color = colors.gray;
				});
				activeBtn.style.borderBottom = `2px solid ${accentBorder || colors.primary}`;
				activeBtn.style.color = accentText || colors.primaryLight;
				[activePane, upcomingPane, expiredPane, notifsPane].forEach(p => p.style.display = "none");
			}

			tabActive.onclick = () => { activateTab(tabActive); activePane.style.display = "block"; };
			tabUpcoming.onclick = () => { activateTab(tabUpcoming, colors.upcoming, colors.upcomingLight); upcomingPane.style.display = "block"; };
			tabExpired.onclick = () => { activateTab(tabExpired, colors.red, colors.red); expiredPane.style.display = "block"; };
			tabNotifs.onclick = () => { activateTab(tabNotifs); notifsPane.style.display = "block"; };

			// QUE SOLAPA SALE DELANTE AL ABRIR.
			// Más en NOTAS-DEL-CODIGO.md, nota 52.
			const pendingNotifs = getNotifications().filter(n =>
				!n.seen && n.changed && n.kind !== 'daily');
			if (pendingNotifs.length > 0) {
				activateTab(tabNotifs);
				notifsPane.style.display = "block";
			} else {
				activateTab(tabActive);
				activePane.style.display = "block";
			}

			panel.appendChild(body);

			// Drag support (los listeners del documento, en _engancharArrastre)
			header.addEventListener("mousedown", (e) => {
				const rect = panel.getBoundingClientRect();
				_arrastre = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
				e.preventDefault();
			});
			_engancharArrastre();
			if (_posPanel) {
				panel.style.left = _posPanel.left;
				panel.style.top = _posPanel.top;
				panel.style.right = "auto";
			}

			document.body.appendChild(panel);
			// En cuanto TOCAS el panel —rueda, dedo o clic— el foco deja de reponerse: a
			// partir de ahi el panel es tuyo, y un repintado que te devolviera a la
			// tarjeta en mitad de un scroll seria pelearte con el. Los clics que da el
			// propio script (el de la solapa) no pasan por aqui: no generan mousedown.
			['wheel', 'touchstart', 'mousedown'].forEach(ev =>
				panel.addEventListener(ev, _soltarFocoPanel, { passive: true }));
			// Los avisos del script, una sola vez y para todo (panel, marcas de
			// pagina y filas de progreso). Va aqui y no en el arranque porque hasta
			// que el panel existe no hay ningun control con `title` que servir.
			_initOwnTooltips();
			_iniciarCapaBajoModales();
			_ajustarCapaPanel();
			return results;
		}

		// EL PANEL SE METE DEBAJO DE LOS MODALES Y LOS MENUS DE KICK, no encima.
		// Más en NOTAS-DEL-CODIGO.md, nota 53.
		const PANEL_Z = 9999;
		function _capaDeModalAbierto() {
			let minima = Infinity;
			// Y los MENUS, que van aun mas arriba: el de la cuenta y el de «Obtén KICKs» son
			// poppers de Radix colgados de <body> con `z-dropdown` = 701 (medido el
			// 2026-10-15), por encima de los dialogos.
			// Más en NOTAS-DEL-CODIGO.md, nota 182.
			const abiertos = document.querySelectorAll(
				'[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-vaul-overlay][data-state="open"], ' +
				'[data-radix-popper-content-wrapper] > [data-state="open"]');
			for (const el of abiertos) {
				if (el.closest('#kick-drops-panel')) continue;
				// La capa que cuenta es la del antepasado mas alto que la fija: es la
				// que compite con el panel, que cuelga de <body>.
				let z = NaN;
				for (let e = el; e && e !== document.body; e = e.parentElement) {
					const n = parseInt(getComputedStyle(e).zIndex, 10);
					if (Number.isFinite(n)) z = n;
				}
				if (Number.isFinite(z) && z < minima) minima = z;
			}
			return minima;
		}

		// Y LA BASE ES LA BARRA DE KICK, no 9999.
		// Más en NOTAS-DEL-CODIGO.md, nota 54.
		let _baseRecordada = null;
		function _baseDelPanel() {
			const barra = document.querySelector('nav.z-navbar') || document.querySelector('nav.fixed.top-0');
			const n = barra ? parseInt(getComputedStyle(barra).zIndex, 10) : NaN;
			if (Number.isFinite(n) && n > 1) _baseRecordada = Math.min(PANEL_Z, n - 1);
			return _baseRecordada !== null ? _baseRecordada : PANEL_Z;
		}

		function _ajustarCapaPanel() {
			// Sin documento no hay nada que ajustar: pasa cuando el arnes de pruebas
			// cierra la ventana y el desmontaje del <body> despierta al observer.
			if (!document) return;
			const panel = document.getElementById('kick-drops-panel');
			if (!panel) return;
			const base = _baseDelPanel();
			const capa = _capaDeModalAbierto();
			const z = String(capa <= base ? Math.max(0, capa - 1) : base);
			// Solo si cambia: escribir el mismo valor tambien cuenta como mutacion.
			if (panel.style.zIndex !== z) panel.style.zIndex = z;
		}

		// EL «¡RECLAMADO!» DE LA PESTAÑA RECOMPENSAS, CERRADO SOLO CON LA CASILLA PUESTA.
		// Más en NOTAS-DEL-CODIGO.md, nota 55.
		const REVELACION_CIERRE_MS = 1500;
		function _cerrarRevelacionDeRecompensa() {
			if (!document || !cleanExpiredInventoryFlag) return;
			if (!/^\/drops\/rewards(\/|$)/.test(location.pathname)) return;
			for (const video of document.querySelectorAll('[role="dialog"][data-state="open"] video[src*="/rewards/open-reveal"]')) {
				const dlg = video.closest('[role="dialog"]');
				if (!dlg || dlg.hasAttribute('data-kick-drops-autocierre')) continue;
				const icono = dlg.querySelector(':scope > button svg[data-ds-icon="Cross"]');
				const boton = icono && icono.closest('button');
				if (!boton) continue;
				dlg.setAttribute('data-kick-drops-autocierre', '1');
				setTimeout(() => {
					// Puede haberlo cerrado el usuario, o haber quitado la casilla, entre medias.
					if (!boton.isConnected || dlg.getAttribute('data-state') !== 'open') return;
					if (!cleanExpiredInventoryFlag) return;
					boton.click();
					// La marca se quita SOLO si el dialogo se cerro de verdad: si Kick reusa
					// el nodo para el siguiente «¡Reclamado!», ese tambien se cierra; si el
					// clic no lo cerro, la marca se queda y no se pulsa en bucle.
					setTimeout(() => {
						if (!dlg.isConnected || dlg.getAttribute('data-state') !== 'open') {
							dlg.removeAttribute('data-kick-drops-autocierre');
						}
					}, 1000);
				}, REVELACION_CIERRE_MS);
			}
		}

		// Solo `childList` de <body> y sin subtree: Radix y vaul montan sus portales
		// ahi, y el estilo del panel —que es lo que se toca— no despierta a este
		// observer. Se mide en el mismo callback, sin esperar a un frame: el observer ya
		// corre con el portal montado, y su `z-index` sale de las clases, no del layout.
		let _capaObs = null;
		function _iniciarCapaBajoModales() {
			if (_capaObs || !document.body) return;
			_capaObs = new MutationObserver(() => {
				_ajustarCapaPanel();
				_cerrarRevelacionDeRecompensa();
			});
			_capaObs.observe(document.body, { childList: true });
			// Y el «¡Reclamado!» ademas por reloj.
			// Más en NOTAS-DEL-CODIGO.md, nota 183.
			setInterval(_cerrarRevelacionDeRecompensa, 1000);
		}

		// =============================================
		// CAMPAIGN CARD RENDERING (Kick-style)
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 56.
		const SCROLL_MARGIN_TOP = "100px";

		function scrollToCampaignElement(node) {
			if (!node) return;
			const anchor = _scrollAnchorOf(node);
			anchor.style.scrollMarginTop = SCROLL_MARGIN_TOP;
			anchor.scrollIntoView({ behavior: "smooth", block: "start" });
			_sostenerScrollEn(anchor);
		}

		// =============================================
		// EL TITULO SE SOSTIENE MIENTRAS LA PAGINA SE ASIENTA
		// =============================================
		// El scroll suave va a la posicion que tenia el titulo AL LLAMARLO, y al llegar
		// desde otra pestaña la pagina todavia cambia de alto por encima de el: lo vimos
		// encoger 520 px un cuarto de segundo despues, y el usuario acababa una
		// sub-campaña mas abajo. Así que unos segundos se vigila donde queda el titulo
		// dentro de la pagina y, si se mueve, se vuelve a apuntar. Lo suelta cualquier
		// gesto tuyo. Más en NOTAS-DEL-CODIGO.md, nota 124.
		const SCROLL_SOSTENIDO_MS = 8000;
		const SCROLL_SOSTENIDO_PASO_MS = 100;
		const SCROLL_SOSTENIDO_GESTOS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
		let _scrollSostenido = null;   // { iv }

		function _contenedorDeScroll(node) {
			for (let el = node && node.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
				if (/auto|scroll|overlay/.test(getComputedStyle(el).overflowY || '') && el.scrollHeight > el.clientHeight) return el;
			}
			return document.scrollingElement || document.documentElement;
		}

		// Donde esta el titulo DENTRO del contenido, no en la pantalla: no cambia con el
		// scroll, solo cuando cambia lo que hay por encima. El contenedor de la pagina
		// entera (`scrollingElement`) ya se mueve con el scroll, asi que ahi la base es 0.
		function _alturaEnContenedor(anchor, sc) {
			const pagina = sc === document.scrollingElement || sc === document.documentElement;
			const base = pagina ? 0 : sc.getBoundingClientRect().top;
			return anchor.getBoundingClientRect().top - base + sc.scrollTop;
		}

		function _soltarScrollSostenido() {
			if (!_scrollSostenido) return;
			clearInterval(_scrollSostenido.iv);
			SCROLL_SOSTENIDO_GESTOS.forEach(ev => window.removeEventListener(ev, _soltarScrollSostenido, true));
			_scrollSostenido = null;
		}

		function _sostenerScrollEn(anchor) {
			_soltarScrollSostenido();
			const sc = _contenedorDeScroll(anchor);
			let altura = _alturaEnContenedor(anchor, sc);
			const hasta = Date.now() + SCROLL_SOSTENIDO_MS;
			const iv = setInterval(() => {
				if (Date.now() > hasta || !document.contains(anchor)) { _soltarScrollSostenido(); return; }
				const ahora = _alturaEnContenedor(anchor, sc);
				if (Math.abs(ahora - altura) < 2) return;
				altura = ahora;
				anchor.scrollIntoView({ behavior: "smooth", block: "start" });
			}, SCROLL_SOSTENIDO_PASO_MS);
			_scrollSostenido = { iv };
			SCROLL_SOSTENIDO_GESTOS.forEach(ev => window.addEventListener(ev, _soltarScrollSostenido, { capture: true, passive: true }));
		}

		function _scrollAnchorOf(node) {
			// DOM viejo: la cabecera del acordeon de Radix, que ya lleva el titulo dentro.
			// Más en NOTAS-DEL-CODIGO.md, nota 184.
			const header = node.querySelector('button[data-radix-collection-item]') ||
						   node.querySelector('button[aria-expanded]:not([aria-haspopup])');
			if (header) return header;
			// DOM nuevo: el titulo es el primer encabezado del nodo —el del juego en un
			// grupo, el de la sub-campaña en su tarjeta—. Y si el nodo YA es el titulo
			// (lo que devuelve _findPageNodeByCampaignName), se queda como esta.
			return _gameNameElOf(node) || node;
		}

		// =============================================
		// IR A UNA CAMPAÑA QUE ESTA EN OTRA PESTAÑA
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 57.
		const FOCUS_TARGET_TTL_MS = 30000;

		// =============================================
		// Y LA MISMA CAMPAÑA, ENFOCADA TAMBIEN EN EL PANEL
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 58.
		const PANEL_FOCUS_MS = 20000;
		const PANEL_FOCUS_ATTR = 'data-panel-focus';
		const PANEL_OF_STATUS = {
			active: { pane: 'kick-drops-active-pane', tab: 'kick-drops-tab-active', color: 'primary' },
			upcoming: { pane: 'kick-drops-upcoming-pane', tab: 'kick-drops-tab-upcoming', color: 'upcoming' },
			expired: { pane: 'kick-drops-expired-pane', tab: 'kick-drops-tab-expired', color: 'red' }
		};
		let _focoPanel = null;   // { title, status, hasta }
		let _focoPanelTimer = null;

		function _focoPanelVivo() {
			if (_focoPanel && Date.now() > _focoPanel.hasta) _soltarFocoPanel();
			return !!_focoPanel;
		}

		function _fijarFocoPanel(target) {
			_focoPanel = { title: target.title, status: target.status || 'active', hasta: Date.now() + PANEL_FOCUS_MS };
			if (_focoPanelTimer) clearTimeout(_focoPanelTimer);
			_focoPanelTimer = setTimeout(_soltarFocoPanel, PANEL_FOCUS_MS);
			_aplicarFocoPanel();
		}

		// El contorno se va con el foco: mientras se repone dice «esta es la que
		// pulsaste», y despues seria una marca sin significado.
		function _soltarFocoPanel() {
			_focoPanel = null;
			if (_focoPanelTimer) { clearTimeout(_focoPanelTimer); _focoPanelTimer = null; }
			document.querySelectorAll('[' + PANEL_FOCUS_ATTR + ']').forEach(c => {
				c.removeAttribute(PANEL_FOCUS_ATTR);
				c.style.outline = '';
				c.style.outlineOffset = '';
				c.style.backgroundImage = '';
			});
		}

		function _aplicarFocoPanel() {
			if (!_focoPanelVivo()) return false;
			const dest = PANEL_OF_STATUS[_focoPanel.status] || PANEL_OF_STATUS.active;
			const pane = document.getElementById(dest.pane);
			if (!pane) return false;
			const wanted = _fold(String(_focoPanel.title).toLowerCase());
			const tarjetas = Array.from(pane.querySelectorAll('[data-notif-title]'));
			const tituloDe = c => _fold(String(c.getAttribute('data-notif-title') || '').toLowerCase());
			// El titulo exacto primero.
			// Más en NOTAS-DEL-CODIGO.md, nota 185.
			let card = tarjetas.find(c => tituloDe(c) === wanted);
			if (!card) {
				const juego = wanted.split(' - ')[0].trim();
				const delJuego = tarjetas.filter(c => tituloDe(c).split(' - ')[0].trim() === juego);
				if (delJuego.length === 1) card = delJuego[0];
			}
			// Puede no estar: un filtro de vista que la deja fuera, o el pintado que aun no
			// la trae. No se insiste aqui; el siguiente pintado lo vuelve a intentar.
			if (!card) return false;
			if (pane.style.display === 'none') {
				const solapa = document.getElementById(dest.tab);
				if (solapa && solapa.onclick) solapa.onclick();
			}
			card.setAttribute(PANEL_FOCUS_ATTR, '1');
			// La marca tiene que distinguirse de las demas tarjetas, que ya llevan un borde
			// del mismo color: un velo del acento por encima del fondo y el contorno por
			// DENTRO, que el borde de la lista no recorta. Más en NOTAS-DEL-CODIGO.md, nota 58.
			const acento = colors[dest.color];
			card.style.outline = `2px solid ${acento}`;
			card.style.outlineOffset = '-2px';
			card.style.backgroundImage = `linear-gradient(${acento}33, ${acento}33)`;
			// El contenedor con scroll es el primer antepasado con overflow propio: la
			// lista de solapas, no el panel entero (que no desplaza).
			let sc = card.parentElement;
			while (sc && sc.id !== 'kick-drops-panel' && !/auto|scroll/.test(sc.style.overflowY || '')) sc = sc.parentElement;
			if (sc && sc.id !== 'kick-drops-panel') {
				const r = card.getBoundingClientRect();
				const c = sc.getBoundingClientRect();
				sc.scrollTop += (r.top - c.top) - Math.max(0, (sc.clientHeight - r.height) / 2);
			}
			return true;
		}

		function _setFocusTarget(campaign, desdeElPanel = false) {
			if (!campaign || !campaign.title) return;
			try {
				GM_setValue(FOCUS_TARGET_KEY, JSON.stringify({
					title: campaign.title,
					status: campaign.status || 'active',
					// Solo el clic en una tarjeta del panel pide ademas el foco en el
					// panel (ver _aplicarFocoPanel).
					panel: !!desdeElPanel,
					ts: Date.now()
				}));
			} catch (e) { /* sin destino, la navegacion sigue valiendo */ }
		}

		// Se lee UNA vez y se borra en el mismo gesto, pase lo que pase despues: un
		// destino que sobreviva a su uso vuelve a disparar el scroll en el siguiente
		// escaneo de la misma pagina.
		function _takeFocusTarget() {
			let raw = null;
			try { raw = GM_getValue(FOCUS_TARGET_KEY, null); } catch (e) { return null; }
			if (!raw) return null;
			try { GM_deleteValue(FOCUS_TARGET_KEY); } catch (e) { /* ignore */ }
			let target = null;
			try { target = JSON.parse(raw); } catch (e) { return null; }
			if (!target || !target.title) return null;
			if (!target.ts || Date.now() - target.ts > FOCUS_TARGET_TTL_MS) return null;
			return target;
		}

		// Enfoca la campaña SI ESTA EN ESTA PAGINA.
		// Más en NOTAS-DEL-CODIGO.md, nota 59.
		function _focusCampaignOnPage(campaign) {
			if (!campaign) return false;
			if (campaign.element && document.contains(campaign.element) &&
				!_isInHiddenPanel(campaign.element)) {
				scrollToCampaignElement(campaign.element);
				return true;
			}
			if (campaign.id) {
				const byId = document.getElementById(campaign.id);
				if (byId && !_isInHiddenPanel(byId)) { scrollToCampaignElement(byId); return true; }
			}
			if (!_pageShowsCampaign(campaign)) return false;
			// El titulo de la tarjeta es "<lo suyo> - <organizacion>", asi que su nombre
			// propio es lo de delante: para el grupo es el juego ("KICK") y para la
			// sub-campaña su nombre ("Football Drop: Jungle Jersey"). Los dos son un
			// encabezado de la pagina, y cada uno lleva al suyo.
			const propio = String(campaign.title || '').split(' - ')[0];
			const node = _findPageNodeByCampaignName(propio);
			if (node) { scrollToCampaignElement(node); return true; }
			return false;
		}

		// ¿Puede esta campaña estar en la pagina que hay delante?
		// Más en NOTAS-DEL-CODIGO.md, nota 60.
		function _pageShowsCampaign(campaign) {
			if (_isClaimedPage()) return false;
			const soloEste = _routeStatus();
			if (!soloEste) return true;
			return soloEste === ((campaign && campaign.status) || 'active');
		}

		function _goToCampaignTab(campaign, desdeElPanel = false) {
			const kind = TAB_OF_STATUS[campaign && campaign.status] || 'campaigns';
			// Ya estando en la pestaña que toca no hay nada que hacer: si la campaña
			// estuviera aqui, _focusCampaignOnPage ya la habria encontrado. Pulsar el
			// enlace seria recargar la pagina para acabar en el mismo sitio.
			if (_kindOfPath() === kind) return;
			const link = _tabLink(kind);
			// Se apunta el destino ANTES de navegar: despues del clic ya no corre nada
			// de aqui. Y solo si hay a donde ir, para no dejar un destino colgado
			// esperando una navegacion que no va a pasar.
			if (!link) return;
			_setFocusTarget(campaign, desdeElPanel);
			link.click();
		}

		// Se llama al terminar cada escaneo, con los nodos de la pagina ya identificados.
		// El cruce es por titulo y no por id: los ids (drop-match-N-status) se reparten
		// en cada escaneo por orden de aparicion, asi que el de antes de la recarga no
		// significa nada aqui.
		function _focusPendingCampaign(items) {
			const target = _takeFocusTarget();
			if (!target) return;
			if (target.panel) _fijarFocoPanel(target);
			// Se busca entre lo escaneado para recuperar el NODO —el destino guardado…
			// Más en NOTAS-DEL-CODIGO.md, nota 186.
			const wanted = _fold(String(target.title).toLowerCase());
			const found = (items || []).find(c =>
				c && c.element && _fold(String(c.title || '').toLowerCase()) === wanted);
			// El estado viaja con el destino y se le devuelve aqui: sin el,
			// _pageShowsCampaign no sabria de que pestaña es esta campaña y daria por
			// buena la salida por defecto ('active'), que en cerradas o en proximas
			// cerraria la busqueda por nombre justo al llegar.
			_focusCampaignOnPage(found || { title: target.title, status: target.status });
		}

		// Busca en la pagina el encabezado que se llama EXACTAMENTE asi.
		// Más en NOTAS-DEL-CODIGO.md, nota 187.
		function _findPageNodeByCampaignName(name) {
			const wanted = _fold(String(name || '').trim().toLowerCase());
			if (!wanted) return null;
			for (const h of _dropsQuery('h2, h3')) {
				// Ni lo que dibujamos nosotros ni las pestañas que Kick deja montadas y
				// escondidas: llevan los mismos encabezados y el scroll no iria a ningun
				// sitio visible.
				if (h.closest('#kick-drops-panel')) continue;
				if (_isInHiddenPanel(h)) continue;
				if (_fold((h.textContent || '').trim().toLowerCase()) !== wanted) continue;
				return h;
			}
			return null;
		}

		// =============================================
		// COMPARTIR UNA CAMPAÑA
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 61.

		function _shareTextFor(campaign) {
			const entry = _findEntryForTitle(campaign && campaign.title, campaign && campaign.status);
			// Los tramos salen de _apiDropNames, que va indexado por CATEGORIA (juego) Y
			// ESTADO, y ACUMULA las sub-campañas de ese juego que esten en ese estado.
			// Más en NOTAS-DEL-CODIGO.md, nota 188.
			const drops = (entry && entry.drops) || [];
			const lines = [campaign.title || ''];
			// _apiDateRange de aqui recibe LOS DROPS (saca min/max de sus starts_at y
			// ends_at), no la entrada entera como en el de Twitch.
			const range = campaign.dateRange || _apiDateRange(drops);
			if (range) lines.push(range);
			// Los tramos van SIN las marcas de reclamado ni de ganado: eso es tuyo, no
			// de la campaña, y a quien se lo mandas no le dice nada —o peor, le dice que
			// ya lo tiene—.
			// Más en NOTAS-DEL-CODIGO.md, nota 189.
			const seen = new Set();
			for (const d of drops) {
				const label = d.label || d.name || '';
				if (!label || seen.has(label)) continue;
				seen.add(label);
				lines.push('· ' + label);
			}
			// La pestaña donde vive: una campaña proxima esta en /drops/coming-soon, y
			// mandar a la lista de abiertas a quien recibe el texto seria mandarlo a una
			// pagina donde eso no aparece. Es la MISMA traduccion estado -> pestaña que
			// usan el clic de la tarjeta y el 👁️.
			lines.push(_tabHref(TAB_OF_STATUS[campaign.status] || 'campaigns'));
			return lines.join('\n');
		}

		// navigator.clipboard puede no estar: hace falta contexto seguro y que la
		// Permissions-Policy del sitio no lo bloquee. El respaldo con textarea +
		// execCommand esta obsoleto pero sigue funcionando en ese hueco, y aqui el clic
		// del usuario ya nos da el gesto que los dos exigen.
		function _copyToClipboard(text) {
			if (navigator.clipboard && navigator.clipboard.writeText) {
				return navigator.clipboard.writeText(text);
			}
			return new Promise((resolve, reject) => {
				try {
					const ta = document.createElement('textarea');
					ta.value = text;
					ta.setAttribute('readonly', '');
					Object.assign(ta.style, { position: 'fixed', top: '-1000px', opacity: '0' });
					document.body.appendChild(ta);
					ta.select();
					const ok = document.execCommand('copy');
					document.body.removeChild(ta);
					ok ? resolve() : reject(new Error('execCommand copy failed'));
				} catch (e) { reject(e); }
			});
		}

		// Se copia TEXTO y no una imagen de la tarjeta.
		// Más en NOTAS-DEL-CODIGO.md, nota 190.
		function _createShareButton(campaign) {
			const btn = document.createElement("span");
			btn.className = "drop-share-btn";
			btn.textContent = "🔗";
			btn.title = t.shareCopy || i18n.en.shareCopy;
			Object.assign(btn.style, {
				cursor: "pointer", fontSize: "13px", userSelect: "none",
				lineHeight: "1", transition: "opacity 0.15s"
			});
			btn.onmouseenter = () => { btn.style.opacity = "0.6"; };
			btn.onmouseleave = () => { btn.style.opacity = "1"; };
			btn.onclick = (e) => {
				// La tarjeta entera lleva su propio onclick (hacer scroll hasta la
				// campaña, o ir a la pestaña donde vive). Compartir no es eso.
				e.stopPropagation();
				e.preventDefault();
				_copyToClipboard(_shareTextFor(campaign)).then(() => {
					// La confirmacion va en el propio boton y no en un aviso aparte:
					// copiar no deja rastro visible en ningun sitio, asi que sin esto no
					// hay forma de saber si funciono.
					btn.textContent = "✓";
					btn.title = t.shareCopied || i18n.en.shareCopied;
					setTimeout(() => {
						btn.textContent = "🔗";
						btn.title = t.shareCopy || i18n.en.shareCopy;
					}, 1500);
				}).catch((err) => {
					console.warn('[Kick Drops] no se pudo copiar:', err);
					btn.textContent = "✕";
					setTimeout(() => { btn.textContent = "🔗"; }, 1500);
				});
			};
			return btn;
		}

		function renderCampaignCard(campaign, accent) {
			// `accent` may be a color string; for backward-compat a boolean means active(true)/expired(false)
			const accentColor = typeof accent === "string"
				? accent
				: (accent ? colors.primary : colors.red);
			const card = document.createElement("div");
			Object.assign(card.style, {
				backgroundColor: colors.bg, border: `1px solid ${accentColor}`,
				borderRadius: "8px", padding: "10px", marginBottom: "8px", cursor: "pointer",
				transition: "all 0.15s"
			});
			card.onmouseenter = () => { card.style.boxShadow = `0 0 12px ${accentColor}40`; };
			card.onmouseleave = () => { card.style.boxShadow = "none"; };

			// Data attributes for notification bell removal
			if (campaign.title) card.setAttribute("data-notif-title", campaign.title);
			if (campaign.id) card.setAttribute("data-notif-id", campaign.id);

			// Header with image and name
			const cardHeader = document.createElement("div");
			cardHeader.style.display = "flex";
			cardHeader.style.alignItems = "center";
			cardHeader.style.gap = "8px";
			cardHeader.style.marginBottom = "6px";

			if (campaign.imgSrc) {
				const img = document.createElement("img");
				img.src = campaign.imgSrc;
				img.style.width = "36px";
				img.style.height = "48px";
				img.style.borderRadius = "4px";
				img.style.objectFit = "cover";
				cardHeader.appendChild(img);
			}

			const titleInfo = document.createElement("div");
			const nameEl = document.createElement("div");
			nameEl.textContent = campaign.title || campaign.gameName || '';
			nameEl.style.fontWeight = "bold";
			nameEl.style.fontSize = "13px";
			titleInfo.appendChild(nameEl);

			if (campaign.studio) {
				const studioEl = document.createElement("div");
				studioEl.textContent = campaign.studio;
				studioEl.style.fontSize = "11px";
				studioEl.style.color = colors.gray;
				titleInfo.appendChild(studioEl);
			}

			if (campaign.dateRange) {
				const dateEl = document.createElement("div");
				dateEl.textContent = campaign.dateRange;
				dateEl.style.fontSize = "10px";
				dateEl.style.color = colors.gray;
				titleInfo.appendChild(dateEl);
			}

			cardHeader.appendChild(titleInfo);

			// Los iconos de la derecha, en su propio hueco. El marginLeft:auto pasa a
			// ser del contenedor y no de la campana: siendo dos sueltos, el segundo se
			// pega al primero y el bloque baila segun haya 🔔 o no.
			const cardActions = document.createElement("div");
			Object.assign(cardActions.style, {
				marginLeft: "auto", display: "flex", alignItems: "center",
				gap: "6px", flexShrink: "0"
			});

			// Changed indicator (bell icon)
			if (campaign.changed) {
				const bell = document.createElement("span");
				bell.className = "drop-bell-icon";
				bell.textContent = t.changedIcon || "🔔";
				bell.style.color = colors.orange;
				bell.style.fontSize = "14px";
				bell.style.fontWeight = "bold";
				cardActions.appendChild(bell);
			}

			// Compartir lo que todavia se puede conseguir: abiertas y proximas.
			// Más en NOTAS-DEL-CODIGO.md, nota 62.
			if (campaign.status === 'active' || campaign.status === 'upcoming') {
				cardActions.appendChild(_createShareButton(campaign));
			}

			// Puede quedar vacio: en Proximos y Cerrados no hay 🔗, y la 🔔 casi nunca
			// esta ahi. Un div vacio con marginLeft:auto no pinta nada, pero tampoco
			// tiene por que estar.
			if (cardActions.children.length > 0) cardHeader.appendChild(cardActions);

			card.appendChild(cardHeader);

			// Keywords matched chips
			if (campaign.matchedKeywords && campaign.matchedKeywords.length > 0) {
				const kwRow = document.createElement("div");
				kwRow.style.display = "flex";
				kwRow.style.flexWrap = "wrap";
				kwRow.style.gap = "3px";
				kwRow.style.marginBottom = "4px";
				campaign.matchedKeywords.forEach(kw => {
					const chip = document.createElement("span");
					chip.textContent = kw;
					Object.assign(chip.style, {
						padding: "1px 6px", backgroundColor: accentColor + "20",
						color: accentColor,
						border: `1px solid ${accentColor}40`,
						borderRadius: "8px", fontSize: "10px"
					});
					kwRow.appendChild(chip);
				});
				card.appendChild(kwRow);
			}

			// Reward items (only for active drops) - from DOM or API fallback…
			// Más en NOTAS-DEL-CODIGO.md, nota 63.
			card.onclick = () => {
				// Lo que se enfoca es LO QUE DICE LA TARJETA. Pulsar «KICK - 11 expired
				// drops» lleva al titulo del juego, y pulsar «Football Drop: Jungle
				// Jersey - KICK» lleva al de ESA sub-campaña, aunque las dos vivan en la
				// misma pagina y una este dentro de la otra.
				if (_focusCampaignOnPage(campaign)) return;
				// Y si no esta en esta pagina, vive en otra pestaña: se va alli y se
				// enfoca al llegar.
				// Más en NOTAS-DEL-CODIGO.md, nota 191.
				_goToCampaignTab(campaign, true);
			};

			return card;
		}

		// =============================================
		// RENDER RESULTS IN PANEL
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 64.
		function _apiDateRange(drops) {
			let min = Infinity, max = -Infinity;
			for (const d of (drops || [])) {
				const s = Date.parse(d.starts_at || '');
				const e = Date.parse(d.ends_at || '');
				if (Number.isFinite(s)) min = Math.min(min, s);
				if (Number.isFinite(e)) max = Math.max(max, e);
			}
			const fmt = (ms) => new Date(ms).toLocaleDateString(intlLang, {
				day: 'numeric', month: 'short', year: 'numeric'
			});
			if (min === Infinity && max === -Infinity) return '';
			if (min === Infinity) return fmt(max);
			if (max === -Infinity) return fmt(min);
			return `${fmt(min)} - ${fmt(max)}`;
		}

		function _apiItemsFor(status, seen, seenSubNames, seenSubNamesTodos) {
			if (!_apiDataReady) return [];
			const notifs = getNotifications();
			const out = [];
			for (const [key, entry] of Object.entries(_apiDropNames)) {
				if (!entry || entry.status !== status) continue;
				if (!entry.drops || entry.drops.length === 0) continue;
				const title = entry.displayTitle || _juegoDeClave(key);
				// `seen` y `seenSubNames` llegan doblados desde renderResults (ver _fold), asi
				// que la entrada de la API se dobla tambien: si no, una tilde de diferencia
				// entre las dos fuentes saca la campaña dos veces.
				// Más en NOTAS-DEL-CODIGO.md, nota 65.
				if (seen.has(_claveApi(_fold(title.toLowerCase()), status))) continue;
				// Segunda clave, para las campañas que el titulo no puede cruzar: si
				// esta entrada ES la unica sub-campaña de un grupo que YA esta delante
				// como tarjeta del DOM, no vuelve a entrar.
				// Más en NOTAS-DEL-CODIGO.md, nota 192.
				if (seenSubNames && seenSubNames.size &&
					(entry.drops || []).some(d => seenSubNames.has(_fold(_collapse(d.campaignName).toLowerCase())))) continue;
				// Y LA MISMA PREGUNTA PARA LOS GRUPOS DE VARIAS: si TODAS las campañas de…
				// Más en NOTAS-DEL-CODIGO.md, nota 66.
				const suyas = (entry.drops || []).map(d => _fold(_collapse(d.campaignName).toLowerCase()));
				if (entry.keyIsCategory && seenSubNamesTodos && seenSubNamesTodos.size && suyas.length &&
					suyas.every(n => seenSubNamesTodos.has(n))) continue;
				// Y una CERRADA que ya reclamaste tampoco entra, porque la pagina no la tiene
				// en cerradas: la tiene en Reclamados.
				// Más en NOTAS-DEL-CODIGO.md, nota 67.
				if (status === 'expired' && _progressInventoryReady &&
					entry.drops.every(d => _isDropClaimed(d) === true)) continue;
				const n = notifs.find(x => x.title === title);
				out.push({
					title, studio: '', id: '', key: title + '|api', status,
					// La campana sale igual que en una tarjeta escaneada: el cambio
					// no depende de en que pestaña estes.
					changed: !!(n && !n.seen && n.changed),
					idx: -1, imgSrc: entry.imgSrc || '', dateRange: _apiDateRange(entry.drops),
					// Sobre el texto con el que SE FILTRO, no sobre el titulo (ver el
					// comentario de `searchText` en fetchDropsFromAPI). Se cae al titulo
					// solo por si alguna entrada vieja no lo trae.
					matchedKeywords: _matchedPositiveKeywords(entry.searchText || title.toLowerCase()),
					rewards: [], element: null,
					// Marca que esta tarjeta no tiene nodo en esta pagina: al pulsarla
					// se va a la pestaña donde vive, en vez de intentar un scroll a
					// algo que no existe.
					fromApi: true
				});
			}
			return out;
		}

		function renderResults(resultsContainer, activeItems, upcomingItems, expiredItems) {
			// Lo escaneado manda y la API completa.
			// Más en NOTAS-DEL-CODIGO.md, nota 68.
			const scanned = new Set(
				[].concat(activeItems || [], upcomingItems || [], expiredItems || [])
					.map(i => _claveApi(_fold(String(i.title || '').toLowerCase()), i.status))
			);
			// Y contra las sub-campañas de esas mismas tarjetas, que es lo unico que…
			// Más en NOTAS-DEL-CODIGO.md, nota 69.
			const scannedSubNames = new Set(
				[].concat(activeItems || [], upcomingItems || [], expiredItems || [])
					.filter(i => (i.subNames || []).length === 1)
					.reduce((acc, i) => acc.concat(i.subNames), [])
					.map(n => _fold(String(n).toLowerCase()))
			);
			// Y TODOS los nombres de sub-campaña que hay delante, sin el corte de arriba.
			// Más en NOTAS-DEL-CODIGO.md, nota 193.
			const scannedSubNamesTodos = new Set(
				[].concat(activeItems || [], upcomingItems || [], expiredItems || [])
					.reduce((acc, i) => acc.concat(i.subNames || []), [])
					.map(n => _fold(String(n).toLowerCase()))
			);
			activeItems = (activeItems || []).concat(_apiItemsFor('active', scanned, scannedSubNames, scannedSubNamesTodos));
			upcomingItems = (upcomingItems || []).concat(_apiItemsFor('upcoming', scanned, scannedSubNames, scannedSubNamesTodos));
			expiredItems = (expiredItems || []).concat(_apiItemsFor('expired', scanned, scannedSubNames, scannedSubNamesTodos));
			// Render into separate panes (Active tab / Upcoming tab / Expired tab)
			const activePane = document.getElementById("kick-drops-active-pane");
			const upcomingPane = document.getElementById("kick-drops-upcoming-pane");
			const expiredPane = document.getElementById("kick-drops-expired-pane");
			const tabActive = document.getElementById("kick-drops-tab-active");
			const tabUpcoming = document.getElementById("kick-drops-tab-upcoming");
			const tabExpired = document.getElementById("kick-drops-tab-expired");

			const totalActive = activeItems.length;
			const totalUpcoming = upcomingItems.length;
			const totalExpired = expiredItems.length;

			// Los filtros de vista solo recortan Activos.
			const shownActive = _applyViewFilters(activeItems);

			// Update tab labels with counts. Cuando un filtro esconde algo se dice
			// "(3/12)": un contador a secas convertiria un filtro que se quedo
			// encendido de la sesion anterior en "hoy no hay nada".
			if (tabActive) {
				tabActive.textContent = shownActive.length === totalActive
					? `${t.dropsActive} (${totalActive})`
					: `${t.dropsActive} (${shownActive.length}/${totalActive})`;
			}
			if (tabUpcoming) tabUpcoming.textContent = `${t.dropsUpcoming} (${totalUpcoming})`;
			if (tabExpired) tabExpired.textContent = `${t.dropsExpired} (${totalExpired})`;

			const fillPane = (pane, items, accent, hiddenByFilter) => {
				if (!pane) return;
				pane.innerHTML = "";
				if (items.length === 0) {
					// "No hay" y "lo escondiste tu" son cosas distintas y el mensaje
					// lo dice, con la salida a mano.
					const msg = document.createElement("div");
					msg.textContent = hiddenByFilter
						? "\u2699 " + (t.noResultsFiltered || "Nothing matches the active filters.")
						: "\u2713 " + t.noResults;
					msg.style.color = colors.gray;
					msg.style.fontSize = "12px";
					msg.style.padding = "12px 0 4px";
					msg.style.textAlign = "center";
					pane.appendChild(msg);
					if (hiddenByFilter) {
						const clear = document.createElement("div");
						clear.textContent = t.clearFilters || "Clear filters";
						Object.assign(clear.style, {
							color: colors.primary, cursor: "pointer", fontSize: "11px",
							textAlign: "center", textDecoration: "underline",
							paddingBottom: "12px"
						});
						clear.onclick = clearViewFilters;
						pane.appendChild(clear);
					}
				} else {
					items.forEach(c => {
						pane.appendChild(renderCampaignCard(c, accent));
					});
				}
			};

			// El orden elegido, y solo en Activos: en Proximos no hay nada que se
			// acabe ni que te falte, y en Cerrados ya se acabo.
			const sortedActive = _sortActive(shownActive);

			fillPane(activePane, sortedActive, colors.primary, totalActive > 0 && shownActive.length === 0);
			fillPane(upcomingPane, upcomingItems, colors.upcoming, false);
			fillPane(expiredPane, expiredItems, colors.red, false);
			// Las tarjetas son nuevas en cada pintado: el foco del panel se vuelve a poner.
			_aplicarFocoPanel();
		}

		// =============================================
		// NOTIFICATIONS TAB (inside panel)
		// =============================================

		function removeBellFromCard(notifTitle, notifId) {
			["kick-drops-active-pane", "kick-drops-upcoming-pane", "kick-drops-expired-pane"].forEach(paneId => {
				const pane = document.getElementById(paneId);
				if (pane) {
					pane.querySelectorAll("[data-notif-title]").forEach(card => {
						const cardTitle = card.getAttribute("data-notif-title") || "";
						const cardId = card.getAttribute("data-notif-id") || "";
						if ((notifTitle && cardTitle === notifTitle) || (notifId && cardId === notifId)) {
							const bell = card.querySelector(".drop-bell-icon");
							if (bell) bell.remove();
						}
					});
				}
			});
			// El mismo 🔔 puesto sobre la tarjeta de la pagina: marcarla como vista
			// lo quita de los dos sitios, no solo del panel.
			document.querySelectorAll(".drop-page-bell").forEach(bell => {
				const bellTitle = bell.getAttribute("data-notif-title") || "";
				const bellId = bell.getAttribute("data-notif-id") || "";
				if ((notifTitle && bellTitle === notifTitle) || (notifId && bellId === notifId)) {
					bell.remove();
				}
			});
		}

		function removeAllBellsFromCards() {
			["kick-drops-active-pane", "kick-drops-upcoming-pane", "kick-drops-expired-pane"].forEach(paneId => {
				const pane = document.getElementById(paneId);
				if (pane) {
					pane.querySelectorAll(".drop-bell-icon").forEach(bell => bell.remove());
				}
			});
			document.querySelectorAll(".drop-page-bell").forEach(bell => bell.remove());
		}

		function renderNotificationsTab() {
			const notifsPane = document.getElementById("kick-drops-notifs-pane");
			if (!notifsPane) return;
			notifsPane.innerHTML = "";

			const notifs = getNotifications();
			// LA RACHA YA NO ES UNA FILA.
			// Más en NOTAS-DEL-CODIGO.md, nota 194.
			const pending = notifs.filter(n => !n.seen && n.changed && n.kind !== 'daily');
			// La cuenta SI la incluye, y sale de _alertCount para que la solapa diga lo
			// mismo desde los dos sitios que la escriben.
			const alertas = _alertCount();

			// Update tab label with count
			const tabNotifs = document.getElementById("kick-drops-tab-notifs");
			if (tabNotifs) {
				tabNotifs.textContent = `${t.changedIcon || "🔔"} (${alertas})`;
				if (alertas > 0) {
					tabNotifs.style.color = colors.orange;
				}
			}

			// EL MEDIDOR VA ANTES DEL CORTE, y eso es deliberado: cuando la racha esta…
			// Más en NOTAS-DEL-CODIGO.md, nota 195.
			const medidor = _streakMeterRow();
			if (medidor) notifsPane.appendChild(medidor);
			// Y PEGADAS DEBAJO, las bandas de los cofres de evento (ver _eventMeterRows).
			// Pegadas porque hablan de lo mismo —el cofre del dia— y separadas del medidor
			// solo lo justo para leerse como dos filas.
			const bandas = _eventMeterRows();
			if (bandas.length) {
				if (medidor) medidor.style.marginBottom = '4px';
				bandas.forEach((b, i) => {
					if (i < bandas.length - 1) b.style.marginBottom = '4px';
					notifsPane.appendChild(b);
				});
			}

			// El corte va por las FILAS y no por la cuenta: con la racha pendiente pero…
			// Más en NOTAS-DEL-CODIGO.md, nota 196.
			if (pending.length === 0) {
				const emptyMsg = document.createElement("div");
				// Su propia clave: noResults habla de campa\u00f1as que no casan con tus
				// keywords, y lo que esta vacio aqui son las alertas, no la busqueda.
				emptyMsg.textContent = "\u2713 " + (t.noNotifications || i18n.en.noNotifications);
				emptyMsg.style.color = colors.gray;
				emptyMsg.style.fontSize = "12px";
				emptyMsg.style.textAlign = "center";
				emptyMsg.style.padding = "12px 0";
				notifsPane.appendChild(emptyMsg);
				updateNotificationTitleAndSound();
				_avisarRachaUnaVez();
				return;
			}

			// Mark all as viewed button
			const markAllRow = document.createElement("div");
			Object.assign(markAllRow.style, {
				display: "flex", justifyContent: "flex-end", marginBottom: "8px"
			});
			const markAllBtn = document.createElement("button");
			markAllBtn.textContent = t.markAllAsViewed;
			Object.assign(markAllBtn.style, {
				backgroundColor: colors.surface, border: `1px solid ${colors.primary}`,
				color: colors.text, padding: "4px 8px", borderRadius: "4px",
				cursor: "pointer", fontSize: "11px"
			});
			markAllBtn.onclick = () => {
				markAllNotificationsSeen();
				removeAllBellsFromCards();
				renderNotificationsTab();
			};
			markAllRow.appendChild(markAllBtn);
			notifsPane.appendChild(markAllRow);

			// Notification rows
			// La del dia va primera: es lo unico de esta pestaña que caduca hoy. El
			// resto, por titulo, como siempre.
			pending.sort((a, b) => {
				if ((a.kind === 'daily') !== (b.kind === 'daily')) return a.kind === 'daily' ? -1 : 1;
				return a.title.localeCompare(b.title);
			}).forEach(n => {
				const row = document.createElement("div");
				// QUE CLASE DE AVISO ES. No lo lee el script: lo leen los tests, para
				// poder senalar la fila del reto del dia por lo que ES y no por su
				// prosa, que va traducida a todos los idiomas y cambia con los minutos vistos.
				row.setAttribute("data-notif-kind", n.kind || "campaign");
				Object.assign(row.style, {
					display: "flex", alignItems: "center", gap: "8px",
					padding: "6px 8px", marginBottom: "4px",
					backgroundColor: colors.bg, borderRadius: "6px",
					border: `1px solid ${colors.border}`
				});

				const titleDiv = document.createElement("div");
				titleDiv.textContent = n.title;
				titleDiv.style.flex = "1";
				titleDiv.style.fontSize = "12px";
				titleDiv.style.overflow = "hidden";
				titleDiv.style.textOverflow = "ellipsis";
				titleDiv.style.whiteSpace = "nowrap";
				row.appendChild(titleDiv);

				const viewBtn = document.createElement("button");
				viewBtn.textContent = t.viewIcon || "👁️";
				viewBtn.title = t.viewed;
				Object.assign(viewBtn.style, {
					backgroundColor: colors.surface, border: `1px solid ${colors.primary}`,
					color: colors.text, padding: "4px 8px", borderRadius: "4px",
					cursor: "pointer", fontSize: "11px", flexShrink: "0"
				});
				viewBtn.onclick = () => {
					// La del reto del dia se marca y se acaba: no hay campaña a la que ir
					// ni 🔔 que quitar de ninguna tarjeta, asi que todo lo de abajo o no
					// aplica o te sacaria de la pagina sin motivo.
					if (n.kind === 'daily') {
						markNotificationSeen(n.key || n.title);
						renderNotificationsTab();
						return;
					}
					const notifTitle = n.title;
					const notifId = (n.key && n.key.includes("|")) ? n.key.split("|")[1] : (n.id || "");
					markNotificationSeen(n.key || n.title);
					removeBellFromCard(notifTitle, notifId);

					// Si el drop no esta en la pestaña que miras, se va a la SUYA —no
					// siempre a campañas: una campaña cerrada vive en /drops/expired— y se
					// enfoca al llegar, cruzando la recarga por GM_setValue igual que el
					// clic en la tarjeta (ver _goToCampaignTab).
					const notifStatus = n.status || 'active';
					const notifKind = TAB_OF_STATUS[notifStatus] || 'campaigns';
					if (_kindOfPath() !== notifKind) {
						const link = _tabLink(notifKind);
						if (link) {
							_setFocusTarget({ title: notifTitle, status: notifStatus });
							link.click();
						} else {
							// Fallback: navigate directly
							location.href = _campaignsHref();
						}
					} else {
						// Scroll the page to the actual campaign header on /drops/campaigns
						let pageScrolled = false;
						if (notifId) {
							const target = document.getElementById(notifId);
							if (target) {
								scrollToCampaignElement(target);
								pageScrolled = true;
							}
						}
						// Also scroll the floating panel to the matching card
						// (skip if page scroll succeeded and there's no separate panel card,
						// to avoid fighting the page scroll)
						if (!pageScrolled) {
							const panes = ["kick-drops-active-pane", "kick-drops-expired-pane"];
							for (const paneId of panes) {
								const pane = document.getElementById(paneId);
								if (!pane) continue;
								const cards = pane.querySelectorAll("[data-notif-id], [data-notif-title]");
								let matched = false;
								for (const card of cards) {
									if ((notifId && card.getAttribute("data-notif-id") === notifId) ||
										(notifTitle && card.getAttribute("data-notif-title") === notifTitle)) {
										card.scrollIntoView({ behavior: "smooth", block: "center" });
										matched = true;
										break;
									}
								}
								if (matched) break;
							}
						}
					}

					// Re-render this tab
					renderNotificationsTab();
				};
				row.appendChild(viewBtn);
				notifsPane.appendChild(row);
			});

			updateNotificationTitleAndSound();

			// Auto-switch to notifications tab when there are pending notifications.
			// Salvo si se acaba de llegar desde una tarjeta del panel: lo que se pidio con
			// ese clic es ver ESA campaña, y saltar a 🔔 se la llevaria de delante.
			if (pending.length > 0 && !_focoPanelVivo()) {
				const tabActiveBtn = document.getElementById("kick-drops-tab-active");
				const tabUpcomingBtn = document.getElementById("kick-drops-tab-upcoming");
				const tabExpiredBtn = document.getElementById("kick-drops-tab-expired");
				const activeP = document.getElementById("kick-drops-active-pane");
				const upcomingP = document.getElementById("kick-drops-upcoming-pane");
				const expiredP = document.getElementById("kick-drops-expired-pane");
				if (tabActiveBtn && tabExpiredBtn && tabNotifs && activeP && expiredP && notifsPane) {
					[tabActiveBtn, tabUpcomingBtn, tabExpiredBtn, tabNotifs].forEach(btn => {
						if (!btn) return;
						btn.style.borderBottom = `2px solid transparent`;
						btn.style.color = colors.gray;
					});
					tabNotifs.style.borderBottom = `2px solid ${colors.primary}`;
					tabNotifs.style.color = colors.primaryLight;
					activeP.style.display = "none";
					if (upcomingP) upcomingP.style.display = "none";
					expiredP.style.display = "none";
					notifsPane.style.display = "block";
				}
			}

			_avisarRachaUnaVez();
		}

		// =============================================
		// LOGICA CENTRAL (CORE)
		// =============================================

		let active = [];
		let upcoming = [];
		let expired = [];
		let seenTitles = new Set();
		let idx = 0;
		let reseted = false;

		// Los campos que entran en el snapshot son los que definen "la campaña
		// cambio".
		// Más en NOTAS-DEL-CODIGO.md, nota 197.
		function _snapshotFieldsOf(drop) {
			return {
				name: drop.name || '',
				minutes: drop.minutes || 0,
				starts_at: drop.starts_at || '',
				ends_at: drop.ends_at || ''
			};
		}

		function buildDataSnapshot(displayTitle) {
			const entry = _findEntryForTitle(displayTitle);
			if (!entry || !entry.drops || entry.drops.length === 0) {
				return JSON.stringify({ title: displayTitle.toLowerCase() });
			}
			// Sort drops by name for consistent comparison
			const sortedDrops = [...entry.drops]
				.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
				.map(_snapshotFieldsOf);
			return JSON.stringify({ drops: sortedDrops });
		}

		/**
		 * highlightAndLinkDrops()
		 *
		 * Main scanning function adapted for Kick.com DOM structure.
		 *
		 * Kick's campaign page uses:
		 * - h1 elements containing "Campanas abiertas" / "Closed campaigns" etc. as section headers
		 * - [data-orientation="vertical"] containers as accordion groups
		 * - Accordion buttons with game name (.text-base.font-bold), studio, dates, and image
		 * - Nested sub-campaigns inside each accordion
		 * - Reward items as li elements with img, name span, and time span
		 */
		function highlightAndLinkDrops() {
			// QUE secciones rehace este escaneo.
			// Más en NOTAS-DEL-CODIGO.md, nota 198.
			const rs = _routeStatus();
			const sections = rs === 'upcoming' ? ['upcoming']
				: rs === 'active' ? ['active', 'expired']
				: ['active', 'upcoming', 'expired'];
			const mine = (suffix) => sections.some(sec => suffix.endsWith('-' + sec));

			if (sections.includes('active')) active = [];
			if (sections.includes('upcoming')) upcoming = [];
			if (sections.includes('expired')) expired = [];
			seenTitles = new Set();
			reseted = false;
			idx = 0;
			// Clear previous drop-match IDs to allow re-scanning (needed when API data
			// arrives after first DOM scan). El id lleva la seccion en el sufijo
			// (drop-match-3-active), asi que sirve para no tocar las de otra pestaña
			// —que en el DOM nuevo siguen montadas, solo escondidas—.
			document.querySelectorAll('[id^="drop-match-"]').forEach(el => {
				if (mine(el.id)) el.removeAttribute('id');
			});
			// Las marcas de la pagina (⏳ y 🔔) se borran enteras y se vuelven a…
			// Más en NOTAS-DEL-CODIGO.md, nota 199.
			document.querySelectorAll('.kick-drop-page-mark').forEach(el => {
				if (mine(el.getAttribute('data-notif-id') || '')) el.remove();
			});

			// STEP 1: Find all h1 section headers to determine open/upcoming/closed boundaries
			const allH1s = _dropsQuery('h1');

			let closedHeaderEl = null;
			let openHeaderEl = null;
			let upcomingHeaderEl = null;

			allH1s.forEach(h1 => {
				const text = _fold(h1.textContent.trim().toLowerCase());
				if (CLOSED_HEADER_TEXTS.some(ct => text === _fold(ct.toLowerCase()))) {
					closedHeaderEl = h1;
				}
				if (OPEN_HEADER_TEXTS.some(ot => text === _fold(ot.toLowerCase()))) {
					openHeaderEl = h1;
				}
				if (UPCOMING_HEADER_TEXTS.some(ut => text === _fold(ut.toLowerCase()))) {
					upcomingHeaderEl = h1;
				}
			});

			// STEP 2a: DOM nuevo — grupos planos, un div por juego.
			// Más en NOTAS-DEL-CODIGO.md, nota 200.
			const newGameGroups = _dropsQuery(SEL_GAME_GROUP)
				.filter(n => !_isInHiddenPanel(n));
			newGameGroups.forEach(group => {
				processCampaignNode(group, Infinity, Infinity);
			});

			// STEP 2b: Find all accordion containers (campaign groups)
			// Kick uses [data-orientation="vertical"] for accordion groups
			const accordionGroups = _dropsQuery('[data-orientation="vertical"]');

			// Determine section boundaries by Y position (DOM-walk is primary; these are fallbacks)
			const closedHeaderY = closedHeaderEl ? closedHeaderEl.getBoundingClientRect().top : Infinity;
			const upcomingHeaderY = upcomingHeaderEl ? upcomingHeaderEl.getBoundingClientRect().top : Infinity;

			accordionGroups.forEach((group, groupIndex) => {
				// Find accordion items (buttons with [data-state])
				const accordionButtons = group.querySelectorAll('button[data-state], [data-state="open"], [data-state="closed"]');

				// If no accordion buttons, try finding direct campaign containers
				if (accordionButtons.length === 0) {
					// Try alternative: look for campaign containers inside group
					const campaignDivs = group.querySelectorAll(SEL_SURFACE + ', [class*="bg-surface"]');
					campaignDivs.forEach(div => {
						processCampaignNode(div, closedHeaderY, upcomingHeaderY);
					});
					return;
				}

				accordionButtons.forEach(btn => {
					// The parent accordion item contains all campaign data
					const accordionItem = btn.closest('[data-state]') || btn.parentElement;
					if (!accordionItem) return;

					processCampaignNode(accordionItem, closedHeaderY, upcomingHeaderY);
				});
			});

			// If no accordion groups found, try a flat scan approach.
			// Más en NOTAS-DEL-CODIGO.md, nota 70.
			if (accordionGroups.length === 0 && newGameGroups.length === 0) {
				// Fallback: scan all elements that look like campaign containers
				const fallbackNodes = _dropsQuery('[data-state], ' + SEL_SURFACE);
				fallbackNodes.forEach(node => {
					if (_isInHiddenPanel(node)) return;
					processCampaignNode(node, closedHeaderY, upcomingHeaderY);
				});
			}

			// Render results in the floating panel
			const resultsContainer = document.getElementById("kick-drops-results");
			if (resultsContainer) {
				renderResults(resultsContainer, active, upcoming, expired);
			}

			// Show notification popup
			renderNotificationsTab();

			// Si vienes de pulsar una tarjeta que vivia en otra pestaña, aqui es donde se
			// cobra: los nodos de esta pagina ya estan identificados y se puede buscar el
			// destino. Va despues de renderResults a proposito, para que el panel ya este
			// pintado cuando la pagina se mueva.
			_focusPendingCampaign(active.concat(upcoming, expired));
		}

		/**
		 * processCampaignNode()
		 *
		 * Extract campaign data from a single accordion item / campaign node.
		 * Adapted for Kick.com's HTML structure.
		 */
		function processCampaignNode(node, closedHeaderY, upcomingHeaderY) {
			if (!(node instanceof HTMLElement)) return;
			if (node.id && node.id.startsWith('drop-match-')) return;
			// Nada que viva fuera del area de drops, venga por donde venga. Los que
			// llaman ya preguntan acotado, asi que esto es un cierre y no el filtro:
			// aqui pasan TODOS los nodos que se marcan, y es la unica linea que no hay
			// que acordarse de repetir al añadir un selector nuevo (ver _dropsRoot).
			if (!_inDropsRoot(node)) return;
			// Nada de las pestañas que Kick deja montadas y escondidas: son campañas
			// de OTRA seccion (ver _isInHiddenPanel).
			if (_isInHiddenPanel(node)) return;
			// Y nada de la pestaña de reclamados.
			// Más en NOTAS-DEL-CODIGO.md, nota 201.
			if (_isClaimedPage()) return;

			// Kick anida las sub-campañas dentro del bloque del juego.
			// Más en NOTAS-DEL-CODIGO.md, nota 202.
			if (_isNewCampaignCard(node)) return;

			let titleText = '';
			let studioText = '';
			let dateRange = '';
			let imgSrc = '';

			const gameNameEl = _gameNameElOf(node);
			if (gameNameEl) {
				titleText = gameNameEl.textContent.trim();
			}
			if (gameNameEl && gameNameEl.tagName === 'DIV' && gameNameEl.classList.contains('break-words')) {
				return;
			}

			studioText = _studioTextOf(node, gameNameEl);
			dateRange = _dateRangeOf(node);

			// Category image: img with h-[67px] w-[50px] rounded, or first img in button
			const imgEl = node.querySelector('img.rounded, img[class*="h-[67px]"], img[class*="w-[50px]"]') ||
				node.querySelector('button img') ||
				node.querySelector('img');
			if (imgEl) {
				imgSrc = imgEl.src;
			}

			// If no title found, try generic approach
			if (!titleText) {
				const boldEls = node.querySelectorAll('span[class*="font-bold"], div[class*="font-bold"], p[class*="font-bold"]');
				if (boldEls.length > 0) {
					titleText = boldEls[0].textContent.trim();
				}
			}

			if (!titleText) return;

			// Combine title + studio for keyword matching
			const searchText = (titleText + " " + studioText).toLowerCase();
			// Si el texto de la fila no encuentra ninguna positiva, todavia puede casar por
			// algo que la fila no enseña —el nombre de la campaña—, y eso lo sabe la API (ver
			// _apiEntryForCard).
			// Más en NOTAS-DEL-CODIGO.md, nota 71.
			let apiEntry = null;
			if (!_matchesKeywords(searchText)) {
				if (_hasNegativeKeyword(searchText)) return;
				apiEntry = _apiEntryForCard(titleText);
				if (!apiEntry) return;
			}

			// Display title includes studio when present
			const displayTitle = studioText ? titleText + " - " + studioText : titleText;

			// A que seccion pertenece la campaña ('active' | 'upcoming' | 'expired').
			// Más en NOTAS-DEL-CODIGO.md, nota 72.
			const routeStatus = _routeStatus();
			let status = routeStatus || 'active';
			const classifyByHeader = (text) => {
				const h = _fold(text.trim().toLowerCase());
				if (CLOSED_HEADER_TEXTS.some(ct => h === _fold(ct.toLowerCase()))) return 'expired';
				if (UPCOMING_HEADER_TEXTS.some(ut => h === _fold(ut.toLowerCase()))) return 'upcoming';
				if (OPEN_HEADER_TEXTS.some(ot => h === _fold(ot.toLowerCase()))) return 'active';
				return null;
			};
			let walker = node.parentElement;
			while (walker) {
				// Check previous siblings for h1 headers
				let sibling = walker.previousElementSibling;
				while (sibling) {
					const h1 = sibling.tagName === 'H1' ? sibling : sibling.querySelector('h1');
					if (h1) {
						const matched = classifyByHeader(h1.textContent);
						if (matched) status = matched;
						// Found the nearest h1, stop walking
						walker = null;
						break;
					}
					// Also check if the sibling itself contains the section header div
					const sectionH1s = sibling.querySelectorAll ? sibling.querySelectorAll('h1') : [];
					for (const sh of sectionH1s) {
						const matched = classifyByHeader(sh.textContent);
						if (matched) {
							status = matched;
							walker = null;
							break;
						}
					}
					if (walker === null) break;
					sibling = sibling.previousElementSibling;
				}
				if (walker) walker = walker.parentElement;
			}
			// Fallback: Y-position approach if DOM walk didn't find a classifying h1.
			// Más en NOTAS-DEL-CODIGO.md, nota 203.
			if (!routeStatus && status === 'active') {
				const nodeY = node.getBoundingClientRect().top;
				if (closedHeaderY !== Infinity && nodeY >= closedHeaderY) {
					status = 'expired';
				} else if (upcomingHeaderY !== Infinity && nodeY >= upcomingHeaderY) {
					status = 'upcoming';
				}
			}

			const isExpired = status === 'expired';
			const isUpcoming = status === 'upcoming';

			if (isExpired && !reseted) {
				seenTitles = new Set();
				reseted = true;
			}

			// Use displayTitle as a dedup key (since we don't have indices like Twitch)
			const dedupKey = displayTitle + '_' + status;
			if (seenTitles.has(dedupKey)) return;
			seenTitles.add(dedupKey);

			const id = `drop-match-${idx++}-${status}`;

			node.id = id;
			// Apply highlight styles to the individual campaign node (not the parent container)…
			// Más en NOTAS-DEL-CODIGO.md, nota 204.
			const innerCard = _isNewGameGroup(node)
				? node
				: (node.querySelector(SEL_SURFACE) || node);
			const nodeStyle = isExpired ? EXPIRED_STYLE : (isUpcoming ? UPCOMING_STYLE : ACTIVE_STYLE);
			innerCard.setAttribute('style', (innerCard.getAttribute('style') || '') + ';' + nodeStyle);

			// Extract reward items from sub-campaigns (only for active drops)
			const rewards = [];
			if (!isExpired) {
				const rewardItems = node.querySelectorAll('li');
				rewardItems.forEach(li => {
					const nameSpan = li.querySelector('span.text-sm.font-semibold, span[class*="font-semibold"]');
					const timeSpan = li.querySelector(SEL_TIME_SPAN);
					const rwImg = li.querySelector('img');
					if (nameSpan) {
						rewards.push({
							name: nameSpan.textContent.trim(),
							time: timeSpan ? timeSpan.textContent.trim() : '',
							imgSrc: rwImg ? rwImg.src : ''
						});
					}
				});
			}

			// Matched keywords.
			// Más en NOTAS-DEL-CODIGO.md, nota 205.
			const matchedKeywords = _matchedPositiveKeywords(
				apiEntry ? (apiEntry.searchText || searchText) : searchText);

			// Update/create notification (using API data instead of HTML snapshots).
			// Only ACTIVE campaigns may notify. Upcoming campaigns must never raise an alert
			// until they actually go live; if one carries a stale notification (e.g. it was
			// previously misclassified as open, or it transitioned active -> upcoming), drop it.
			let changedFlag = false;
			const computedKey = displayTitle + '|' + id;
			if (isUpcoming) {
				// PERO EL AVISO ES DEL JUEGO, NO DE LA CAMPAÑA: un juego con una abierta y…
				// Más en NOTAS-DEL-CODIGO.md, nota 206.
				const viva = _apiDataReady ? _findEntryForTitle(displayTitle, 'active') : null;
				const tieneAbierta = !!viva && viva.status === 'active';
				const notifs = getNotifications();
				const filtered = notifs.filter(n => {
					const suya = n.title === displayTitle || (n.key && n.key.split('|')[0] === displayTitle);
					if (!suya || tieneAbierta) return true;
					return !_apiDataReady && !!n.seen;
				});
				if (filtered.length !== notifs.length) saveNotifications(filtered);
			}
			if (status === 'active') {
				const notifs = getNotifications();
				let existingNotif = notifs.find((n) => n.key === computedKey) || notifs.find((n) => n.title === displayTitle);
				if (_apiDataReady) {
					// Si la campaña ya no tiene drops activos en la API (expiró), no notificar cambio
					const entry = _findEntryForTitle(displayTitle);
					if (!entry || !entry.drops || entry.drops.length === 0) {
						if (existingNotif) changedFlag = !existingNotif.seen && existingNotif.changed;
					} else {
					const dataSnapshot = buildDataSnapshot(displayTitle);
					if (existingNotif) {
						// Siempre actualizar key/id por si cambio el orden del DOM
						const keyChanged = existingNotif.key !== computedKey;
						existingNotif.id = id;
						existingNotif.key = computedKey;
						if (existingNotif.dataSnapshot !== dataSnapshot) {
							existingNotif.changed = true;
							existingNotif.seen = false;
							existingNotif.dataSnapshot = dataSnapshot;
							existingNotif.updatedAt = Date.now();
							changedFlag = true;
							saveNotifications(notifs);
						} else {
							if (keyChanged) saveNotifications(notifs);
							changedFlag = !existingNotif.seen && existingNotif.changed;
						}
					} else {
						const newN = {
							id: id, title: displayTitle, key: computedKey,
							status: status,
							dataSnapshot: dataSnapshot,
							seen: false, changed: true,
							createdAt: Date.now(), updatedAt: Date.now()
						};
						notifs.push(newN);
						saveNotifications(notifs);
						changedFlag = true;
					}
					}
				} else if (existingNotif) {
					changedFlag = !existingNotif.seen && existingNotif.changed;
				} else {
					// No API data y no existia snapshot previo → drop nuevo detectado
					const newN = {
						id: id, title: displayTitle, key: computedKey,
						status: status,
						dataSnapshot: '',
						seen: false, changed: true,
						createdAt: Date.now(), updatedAt: Date.now()
					};
					notifs.push(newN);
					saveNotifications(notifs);
					changedFlag = true;
				}
			}

			// Marcas sobre la propia tarjeta de Kick, para que la prisa y el cambio
			// se vean haciendo scroll y no solo dentro del panel.
			// Más en NOTAS-DEL-CODIGO.md, nota 207.
			if (gameNameEl && gameNameEl.parentElement) {
				const pageMark = (text, color, tooltip, extraClass) => {
					const el = document.createElement('span');
					el.className = 'kick-drop-page-mark' + (extraClass ? ' ' + extraClass : '');
					el.textContent = text;
					if (tooltip) el.title = tooltip;
					// Los mismos atributos que la tarjeta del panel: es lo que
					// permite que "marcar como vista" quite el 🔔 de los dos sitios.
					el.setAttribute('data-notif-title', displayTitle);
					el.setAttribute('data-notif-id', id);
					Object.assign(el.style, {
						marginLeft: '8px', fontSize: '12px', fontWeight: '700',
						color: color, whiteSpace: 'nowrap'
					});
					gameNameEl.insertAdjacentElement('afterend', el);
				};
				if (changedFlag) {
					pageMark(t.changedIcon || '🔔', colors.orange, t.changes_detected || '', 'drop-page-bell');
				}
				if (status === 'active') {
					const drops = _findDropNamesForTitle(displayTitle, status);
					const urgency = _computeUrgency(drops);
					if (urgency) {
						// Cuando corre prisa, las dos cosas van juntas en la misma
						// marca: el cierre sin el coste no dice si merece la pena
						// empezar.
						let txt = `⏳ ${_formatCountdown(urgency.minutesLeft)}`;
						if (urgency.needed !== null) {
							txt += ` · ${t.urgentNeed || 'you still need'} ${formatHoursMinutes(urgency.needed)}`;
						}
						pageMark(txt, _urgencyColor(urgency), _urgencyText(urgency));
					} else {
						// Y cuando no corre prisa, el coste solo, en gris: el reloj
						// de arena es del aviso de cierre y aqui no hay cierre que
						// avisar. El 0 se calla porque ya lo dice el 🎁 del panel:
						// ahi no falta tiempo, falta un clic.
						const rest = _remainingMinutes(drops, 'max');
						if (rest !== null && rest > 0) {
							pageMark(`⏱ ${formatHoursMinutes(rest)}`, colors.gray,
								t.remainingToFinish || 'what you still need to get everything here');
						}
					}
				}
			}

			const item = {
				title: displayTitle, studio: studioText, id, changed: changedFlag,
				key: computedKey, status,
				idx, imgSrc, dateRange, matchedKeywords, rewards,
				// Con que reconocerse en la API cuando el titulo no basta
				// (ver _subCampaignNamesOf y la deduplicacion de renderResults).
				subNames: _subCampaignNamesOf(node),
				element: node
			};
			(isExpired ? expired : (isUpcoming ? upcoming : active)).push(item);
		}

		// =============================================
		// EL REPINTADO DE KICK SE LLEVA EL MARCADO
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 73.
		const REPAINT_DEBOUNCE_MS = 400;
		let _repaintObserver = null;
		let _repaintTimer = null;

		// ¿Este nodo lo pusimos nosotros? El panel y la rejilla viven fuera de la lista,
		// pero las marcas de pagina van pegadas al titulo de cada campaña.
		function _esNodoPropio(n) {
			if (!n || n.nodeType !== 1) return true;   // texto y comentarios: nada que reponer
			if (n.classList && n.classList.contains('kick-drop-page-mark')) return true;
			if (n.id === 'kick-drops-panel' || n.id === 'kick-claimed-inventory') return true;
			return !!(n.closest && n.closest('#kick-drops-panel, #kick-claimed-inventory'));
		}

		function _mutacionAjena(muts) {
			for (const m of muts) {
				for (const n of m.addedNodes) if (!_esNodoPropio(n)) return true;
				for (const n of m.removedNodes) if (!_esNodoPropio(n)) return true;
			}
			return false;
		}

		function _startRepaintObserver() {
			if (_repaintObserver) return;
			// Y RECLAMADOS TAMBIEN, que es donde mas duele.
			// Más en NOTAS-DEL-CODIGO.md, nota 74.
			if (!_routeStatus() && !_isClaimedPage()) return;
			const raiz = _dropsRoot();
			if (!raiz) return;
			_repaintObserver = new MutationObserver((muts) => {
				if (!_mutacionAjena(muts)) return;
				if (_repaintTimer) clearTimeout(_repaintTimer);
				_repaintTimer = setTimeout(() => {
					_repaintTimer = null;
					// La pestaña puede haber cambiado durante la espera, asi que el
					// reparto se decide AQUI y no al arrancar el observer: el mismo
					// observer sirve a las cuatro pestañas y en cada una hay que reponer
					// otra cosa.
					if (_isClaimedPage()) {
						console.log('[Kick Drops] repintado detectado, re-pintando la rejilla', location.pathname);
						try {
							_renderClaimedInventorySoon();
						} catch (e) {
							console.warn('[Kick Drops] Fallo al re-pintar la rejilla', e);
						}
						if (_repaintObserver) _repaintObserver.takeRecords();
						return;
					}
					if (!_routeStatus()) return;
					// Se dice, y no es ruido: si esto sale en bucle, el observer se esta
					// viendo a si mismo y el `takeRecords()` de abajo no esta cortando.
					console.log('[Kick Drops] repintado detectado, re-marcando', location.pathname);
					try {
						highlightAndLinkDrops();
						_updateAllCardsWithDropNames();
					} catch (e) {
						console.warn('[Kick Drops] Fallo al re-marcar tras el repintado', e);
					}
					// Lo que acabamos de generar NO cuenta como repintado de Kick.
					if (_repaintObserver) _repaintObserver.takeRecords();
				}, REPAINT_DEBOUNCE_MS);
			});
			_repaintObserver.observe(raiz, { childList: true, subtree: true });
		}

		// =============================================
		// CLAIMED INVENTORY SECTION (from intercepted API)
		// =============================================

		// Fetch claimed inventory — uses intercepted data if available, else GM_xmlhttpRequest with captured auth token
		// UNA PETICION A /drops/progress EN VUELO, COMO MUCHO.
		// Más en NOTAS-DEL-CODIGO.md, nota 208.
		const PROGRESS_TIMEOUT_MS = 20000;
		let _progresoEnVuelo = false;
		let _progresoOtraVez = false;

		function _fetchClaimedInventory(force = false) {
			// If interceptor already captured the data, just render.
			// Más en NOTAS-DEL-CODIGO.md, nota 209.
			if (!force && _claimedInventoryReady) {
				_renderClaimedInventory();
				return;
			}

			// Need auth token to fetch explicitly
			if (!_kickAuthToken) {
				console.warn('[Kick Drops] No auth token captured yet — cannot fetch claimed inventory');
				return;
			}

			if (_progresoEnVuelo) {
				if (force) _progresoOtraVez = true;
				return;
			}
			_progresoEnVuelo = true;
			const fin = () => {
				_progresoEnVuelo = false;
				if (_progresoOtraVez) {
					_progresoOtraVez = false;
					_fetchClaimedInventory(true);
				}
			};

			GM_xmlhttpRequest({
				method: 'GET',
				url: KICK_DROPS_PROGRESS_URL,
				timeout: PROGRESS_TIMEOUT_MS,
				headers: {
					'Accept': 'application/json',
					'Authorization': _kickAuthToken
				},
				onload: function (response) {
					try {
						if (response.status !== 200) {
							console.warn('[Kick Drops] Non-200 status:', response.status, response.responseText?.substring(0, 200));
							return;
						}
						const data = JSON.parse(response.responseText);
						if (data?.data && Array.isArray(data.data)) {
							_interceptedAllCampaigns = data.data;
							_interceptedClaimedCampaigns = data.data.filter(c =>
								c.rewards && c.rewards.some(r => r.claimed)
							);
							_claimedInventoryReady = true;
							_progressInventoryReady = true;
							// Los indices y el subrayado de los badges se rehacen en
							// cualquier vista; la seccion de reclamados solo tiene
							// donde insertarse en el inventario.
							_onProgressData();
							if (_isClaimedPage()) {
								_renderClaimedInventory();
							}
						}
					} catch (e) { console.warn('[Kick Drops] Error parsing claimed inventory:', e); }
					finally { fin(); }
				},
				onerror: function (e) { console.warn('[Kick Drops] Error fetching claimed inventory:', e); fin(); },
				ontimeout: function () { console.warn('[Kick Drops] /drops/progress no contesto en ' + (PROGRESS_TIMEOUT_MS / 1000) + ' s'); fin(); },
				onabort: fin
			});
		}

		// Asegura que la data de /drops/progress este cargada estando en la vista de
		// campañas, donde la propia pagina no la pide (solo la pide el inventario) y
		// sin ella no se puede saber que drops estan ya reclamados.
		// Más en NOTAS-DEL-CODIGO.md, nota 210.
		function _ensureProgressData(attempt = 0) {
			if (_progressInventoryReady) { _onProgressData(); return; }
			if (_kickAuthToken) { _fetchClaimedInventory(); return; }
			if (attempt >= 5) return;
			setTimeout(() => _ensureProgressData(attempt + 1), 2000);
		}

		// Relative time helper (e.g., "hace 3 días", "el mes pasado")
		function _timeAgo(dateStr) {
			if (!dateStr) return '';
			try {
				const diff = Date.now() - new Date(dateStr).getTime();
				const seconds = Math.floor(diff / 1000);
				const minutes = Math.floor(seconds / 60);
				const hours = Math.floor(minutes / 60);
				const days = Math.floor(hours / 24);
				const months = Math.floor(days / 30);
				const years = Math.floor(days / 365);

				const rtf = new Intl.RelativeTimeFormat(intlLang, { numeric: 'auto' });
				if (years > 0) return rtf.format(-years, 'year');
				if (months > 0) return rtf.format(-months, 'month');
				if (days > 0) return rtf.format(-days, 'day');
				if (hours > 0) return rtf.format(-hours, 'hour');
				if (minutes > 0) return rtf.format(-minutes, 'minute');
				return rtf.format(-seconds, 'second');
			} catch (e) { return dateStr; }
		}

		// La ✓ del pie de cada baldosa. Sale de la rejilla y se comparte con la
		// tarjeta del cofre diario, que la reusa en su estado "reclamado".
		function _checkmarkSvg() {
			const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			svg.setAttribute('width', '20');
			svg.setAttribute('height', '20');
			svg.setAttribute('viewBox', '0 0 24 24');
			svg.setAttribute('fill', 'none');
			svg.setAttribute('class', W_TEXT_SUBTLE);
			const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
			path.setAttribute('d', 'M19.707 8.207 10 17.914l-6.207-6.207 1.414-1.414L10 15.086l8.293-8.293 1.414 1.414Z');
			path.setAttribute('fill', 'currentColor');
			path.setAttribute('clip-rule', 'evenodd');
			path.setAttribute('fill-rule', 'evenodd');
			svg.appendChild(path);
			return svg;
		}

		// EL COFRE DIARIO COMO UNA BALDOSA MAS (2026-08-22)…
		// Más en NOTAS-DEL-CODIGO.md, nota 75.
		const DAILY_CHEST_IDLE_URL = 'https://static.kick.com/rewards/daily-rewards/idle';

		// Los tres estados de la tarjeta son los tres de la API (el detalle de cada uno, en
		// _dailyReminderState):
		// Más en NOTAS-DEL-CODIGO.md, nota 76.
		function _dailyChestCard() {
			return _chestCard(_dailyWatchChallenge(), {
				id: 'kick-daily-chest-card',
				nombre: t.dailyRewardTitle || 'Daily reward',
				video: _idleUrl(_dailyWatchChallenge()) || DAILY_CHEST_IDLE_URL
			});
		}

		// LOS COFRES DE EVENTO, UNA BALDOSA CADA UNO (2026-10-23).
		// Más en NOTAS-DEL-CODIGO.md, nota 77.
		function _eventChestCards() {
			return _eventWatchChallenges().map(c => _chestCard(c, {
				id: 'kick-event-chest-' + String(c.id || '').replace(/[^\w-]/g, ''),
				nombre: c.name || t.dailyRewardTitle || 'Daily reward',
				video: _idleUrl(c)
			})).filter(Boolean);
		}

		// La URL del video del cofre en reposo, sin extension: Kick le pone `.webm`.
		function _idleUrl(c) {
			return (c && c.animations && c.animations.idle_url) || '';
		}

		// Pone en lugar de la <img> el video del cofre, con su mismo ajuste y
		// su misma geometria. Primero el .webm, que es el que usa Kick; el .mp4 —que
		// tambien esta en el CDN— para el navegador que no lo lea.
		function _videoDeCofre(img, base) {
			const v = document.createElement('video');
			v.muted = true;
			v.loop = true;
			v.autoplay = true;
			v.playsInline = true;
			v.setAttribute('muted', '');
			v.setAttribute('playsinline', '');
			v.setAttribute('aria-hidden', 'true');
			v.className = img.className;
			v.style.cssText = img.style.cssText;
			for (const [ext, tipo] of [['webm', 'video/webm'], ['mp4', 'video/mp4']]) {
				const s = document.createElement('source');
				s.src = base + '.' + ext;
				s.type = tipo;
				v.appendChild(s);
			}
			img.replaceWith(v);
			return v;
		}

		function _chestCard(c, op) {
			if (!c || !c.condition) return null;
			const done = Number(c.condition.progress) || 0;
			const total = Number(c.condition.threshold) || 0;
			if (total <= 0) return null;

			const claimed = c.status === 'claimed';
			// Cumplido y sin cobrar es "se puede", diga lo que diga el status: entre el
			// ultimo minuto y el `claimable` hay un hueco en el que la API todavia dice
			// in_progress. Es el mismo hueco que cubre el aviso.
			const claimable = !claimed && (c.status === 'claimable' || done >= total);
			if (!claimed && !claimable && c.status !== 'in_progress') return null;

			// VENTANA YA CERRADA: no se pinta nada, este cobrado o no.
			// Más en NOTAS-DEL-CODIGO.md, nota 78.
			const ends = Date.parse((c.window && c.window.ends_at) || '');
			if (Number.isFinite(ends) && ends <= Date.now()) return null;

			const card = document.createElement('div');
			card.id = op.id;
			card.className = `${W_SURFACE} flex flex-col rounded-lg overflow-hidden`;

			// La carta, o la miniatura si no hay carta.
			// Más en NOTAS-DEL-CODIGO.md, nota 211.
			const won = (claimed && c.winner && (c.winner.card_url || c.winner.thumbnail_url)) || '';
			// LAS DOS VAN ENTERAS (`contain`), y desde el 2026-09-17 tambien la carta que
			// toca.
			// Más en NOTAS-DEL-CODIGO.md, nota 212.
			const { caja: imgWrapper, img } = _cuadroDeImagen('contain');
			img.alt = op.nombre;
			// Si la carta que toco no carga, el cofre: mejor eso que un hueco negro.
			const ponerCofre = () => { if (op.video) _videoDeCofre(img, op.video); };
			if (won) {
				img.src = /^https?:/i.test(won) ? won : KICK_CDN_BASE + won;
				img.onerror = () => { img.onerror = null; _ajustarImagen(img, 'contain'); ponerCofre(); };
			} else {
				ponerCofre();
			}

			// LA BARRA DE PROGRESO, con el marcado exacto de Kick (verificado en…
			// Más en NOTAS-DEL-CODIGO.md, nota 213.
			if (!claimed && !claimable) {
				const frac = Math.max(0, Math.min(1, done / total));
				const bar = document.createElement('div');
				bar.className = 'absolute right-0 bottom-0 left-0 h-1 w-full translate-y-1/2 overflow-hidden rounded-lg bg-outline-region';
				// Los mismos atributos que Kick, para que un lector de pantalla lea lo
				// mismo en las dos. Ojo con `role="progressbar"`: el barrido de
				// reclamados CUENTA las barras de la pestaña para saber si es el
				// escaparate, asi que las nuestras hay que descontarlas (ver isTrophyCase).
				bar.setAttribute('role', 'progressbar');
				bar.setAttribute('aria-valuemin', '0');
				bar.setAttribute('aria-valuemax', '1');
				bar.setAttribute('aria-valuenow', String(frac));
				bar.setAttribute('aria-valuetext', Math.round(frac * 100) + '%');
				bar.setAttribute('data-state', 'loading');
				bar.setAttribute('data-value', String(frac));
				bar.setAttribute('data-max', '1');
				const fill = document.createElement('div');
				fill.className = 'h-full w-full origin-left rounded-lg bg-primary-base';
				fill.style.transform = `scaleX(${frac})`;
				bar.appendChild(fill);
				imgWrapper.appendChild(bar);
			}
			card.appendChild(imgWrapper);

			const info = document.createElement('div');
			info.className = 'flex flex-col gap-1 p-3';

			const topRow = document.createElement('div');
			topRow.className = 'flex items-center justify-between';
			const left = document.createElement('span');
			left.className = `${W_TEXT_SUBTLE} text-xs`;
			left.textContent = claimed ? _timeAgo(c.claimed_at || '')
				: (claimable ? '' : formatHoursMinutes(total - done));
			topRow.appendChild(left);
			const badge = document.createElement('div');
			badge.className = `flex items-center justify-center rounded ${W_SURFACE_HIGH} px-1.5 py-0.5 text-xs text-white font-medium min-w-[20px]`;
			badge.textContent = claimed ? '1' : `${Math.min(done, total)}/${total}`;
			topRow.appendChild(badge);
			info.appendChild(topRow);

			const nameP = document.createElement('p');
			nameP.className = 'text-sm font-bold text-white line-clamp-2 break-words';
			nameP.textContent = op.nombre;
			info.appendChild(nameP);
			card.appendChild(info);

			const sep = document.createElement('div');
			sep.className = `${W_SEPARATOR} h-px w-full`;
			card.appendChild(sep);

			const footer = document.createElement('div');
			if (claimed) {
				footer.className = 'flex items-center justify-center py-2';
				footer.appendChild(_checkmarkSvg());
			} else if (claimable) {
				footer.className = 'flex items-center justify-center p-2';
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.className = 'bg-primary-base w-full rounded px-2 py-1.5 text-xs font-semibold text-black';
				btn.textContent = t.dailyRewardClaim || 'Claim';
				btn.addEventListener('click', () => {
					// Se apaga en cuanto se pulsa: la secuencia tarda un par de segundos
					// en abrir el modal y sin esto se puede pulsar dos veces.
					btn.disabled = true;
					btn.style.opacity = '0.6';
					if (!_claimDailyRewardNow(c)) { btn.disabled = false; btn.style.opacity = ''; }
				});
				footer.appendChild(btn);
			} else {
				footer.className = 'flex items-center justify-center gap-1 px-2 py-2';
				const nota = document.createElement('span');
				nota.className = `${W_TEXT_SUBTLE} text-center text-xs`;
				// Solo con la casilla puesta: sin ella nadie va a reclamarlo por ti, y la
				// frase seria justo lo contrario de lo que pasa. La baldosa se queda —los
				// minutos que faltan siguen siendo ciertos—, callada.
				nota.textContent = cleanExpiredInventoryFlag ? (t.dailyRewardAuto || '') : '';
				footer.appendChild(nota);
			}
			card.appendChild(footer);

			// LA BALDOSA ABRE EL MODAL DEL COFRE SIEMPRE, este el reto como este.
			// Más en NOTAS-DEL-CODIGO.md, nota 79.
			if (!claimed && !claimable) {
				card.title = `${t.timeRemaining}: ${formatHoursMinutes(total - done)}`;
			}
			card.style.cursor = 'pointer';
			card.addEventListener('click', (e) => {
				if (e.target.closest('button, a')) return;
				_hideTip();
				_openDailyRewardModal(c);
			});
			return card;
		}

		// EL RECUADRO CUADRADO DE UNA BALDOSA, con su imagen dentro y FUERA DEL FLUJO.
		// Más en NOTAS-DEL-CODIGO.md, nota 80.
		function _cuadroDeImagen(ajuste) {
			const caja = document.createElement('div');
			caja.className = `relative aspect-square ${W_SURFACE_HIGH}`;
			caja.style.position = 'relative';
			caja.style.aspectRatio = '1 / 1';
			caja.style.overflow = 'hidden';
			const img = document.createElement('img');
			img.loading = 'lazy';
			_ajustarImagen(img, ajuste);
			img.style.position = 'absolute';
			img.style.top = '0';
			img.style.left = '0';
			img.style.width = '100%';
			img.style.height = '100%';
			caja.appendChild(img);
			return { caja, img };
		}

		// `contain` deja ver la imagen entera y `cover` la recorta para llenar. Se cambia
		// en una sola llamada porque va en dos sitios —la clase y el estilo— y el cofre lo
		// cambia sobre la marcha cuando la carta que toco no carga.
		function _ajustarImagen(img, ajuste) {
			img.className = 'w-full h-full object-' + ajuste;
			img.style.objectFit = ajuste;
		}

		function _renderClaimedInventory() {
			if (!_claimedInventoryReady || !_claimedTabIsFront()) return;
			// NO se sale por «cero drops reclamados»: desde que el cofre diario es una
			// baldosa mas, la rejilla puede tener algo que enseñar sin un solo drop
			// cobrado —una cuenta nueva, o cualquiera antes de su primer reclamo—.
			// Más en NOTAS-DEL-CODIGO.md, nota 214.

			// Remove previous render
			const existing = document.getElementById('kick-claimed-inventory');
			if (existing) existing.remove();

			// Collect all claimed rewards from all campaigns into a flat list
			const allClaimed = [];
			for (const campaign of _interceptedClaimedCampaigns) {
				for (const reward of (campaign.rewards || [])) {
					if (reward.claimed) {
						allClaimed.push({
							reward,
							claimedAt: reward.claimed_at || reward.updated_at || campaign.updated_at || ''
						});
					}
				}
			}
			// La tarjeta del cofre diario, si toca.
			// Más en NOTAS-DEL-CODIGO.md, nota 215.
			const chestCards = [_dailyChestCard(), ..._eventChestCards()].filter(Boolean);
			if (allClaimed.length === 0 && !chestCards.length) return;

			// El API no expone fecha de reclamo, pero devuelve las rewards en un
			// orden estable. Solo invertimos ese orden para mostrarlas del más
			// reciente al más antiguo (no se ordena por fecha porque no hay).
			allClaimed.reverse();

			// Donde insertar nuestra rejilla.
			// Más en NOTAS-DEL-CODIGO.md, nota 81.
			let reclamadoSection = null;
			for (const h1 of _dropsQuery('h1')) {
				const txt = h1.textContent.trim().toLowerCase();
				if (txt === 'reclamado' || txt === 'claimed') {
					reclamadoSection = h1.closest('.flex.w-full.shrink-0.grow-0') || h1.parentElement;
					break;
				}
			}
			if (!reclamadoSection) {
				const groups = _dropsQuery(SEL_GAME_GROUP)
					.filter(n => !n.parentElement || !_isInHiddenPanel(n.parentElement));
				reclamadoSection = groups.length > 0 ? groups[groups.length - 1] : null;
			}
			// Y con CERO reclamados no hay ningun grupo del que colgarse: la pestaña
			// trae solo el estado vacio de Kick («No claimed campaigns yet»).
			// Más en NOTAS-DEL-CODIGO.md, nota 216.
			if (!reclamadoSection) {
				for (const vacio of _dropsQuery('[data-testid="empty-state-root"]')) {
					const bloque = vacio.closest('.flex.w-full.shrink-0.grow-0') || vacio;
					// Se pregunta por el PADRE del bloque y no por el bloque: al pintar la
					// rejilla lo escondemos nosotros, asi que preguntando por el se
					// perderia el ancla en el siguiente repintado y la rejilla no volveria.
					if (bloque.parentElement && _isInHiddenPanel(bloque.parentElement)) continue;
					reclamadoSection = bloque;
					break;
				}
			}
			if (!reclamadoSection) {
				reclamadoSection = _dropsQuery('[data-orientation="vertical"]')[0]?.parentElement;
			}
			if (!reclamadoSection) return;

			const insertParent = reclamadoSection.parentElement;
			if (!insertParent) return;

			// Build section
			const section = document.createElement('div');
			section.id = 'kick-claimed-inventory';
			section.className = 'flex w-full shrink-0 grow-0 flex-col gap-3';

			// Encabezado de la seccion.
			// Más en NOTAS-DEL-CODIGO.md, nota 217.
			const header = document.createElement('h1');
			header.className = 'font-semibold text-white lg:text-xl text-base';
			header.textContent = t.claimedInventoryTitle || 'Claimed';
			section.appendChild(header);

			// Rewards grid (Twitch-style cards)
			const grid = document.createElement('div');
			grid.className = 'grid gap-4';
			grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(160px, 1fr))';

			// Primera, como la mas reciente: es la de hoy, y la unica que puede pedir
			// algo (el boton de reclamar).
			chestCards.forEach(card => grid.appendChild(card));

			for (const { reward, claimedAt } of allClaimed) {
				const card = document.createElement('div');
				card.className = `${W_SURFACE} flex flex-col rounded-lg overflow-hidden`;

				// Image
				const { caja: imgWrapper, img } = _cuadroDeImagen('cover');
				img.alt = reward.name || '';
				img.src = reward.image_url ? KICK_CDN_BASE + reward.image_url : '';
				card.appendChild(imgWrapper);

				// Info section: time + count + name
				const info = document.createElement('div');
				info.className = 'flex flex-col gap-1 p-3';

				// Row: time ago + count badge
				const topRow = document.createElement('div');
				topRow.className = 'flex items-center justify-between';

				const timeSpan = document.createElement('span');
				timeSpan.className = `${W_TEXT_SUBTLE} text-xs`;
				timeSpan.textContent = _timeAgo(claimedAt);
				topRow.appendChild(timeSpan);

				const badge = document.createElement('div');
				badge.className = `flex items-center justify-center rounded ${W_SURFACE_HIGH} px-1.5 py-0.5 text-xs text-white font-medium min-w-[20px]`;
				badge.textContent = '1';
				topRow.appendChild(badge);

				info.appendChild(topRow);

				// Reward name
				const nameP = document.createElement('p');
				nameP.className = 'text-sm font-bold text-white line-clamp-2 break-words';
				nameP.textContent = reward.name || '';
				info.appendChild(nameP);

				card.appendChild(info);

				// Separator
				const sep = document.createElement('div');
				sep.className = `${W_SEPARATOR} h-px w-full`;
				card.appendChild(sep);

				// Checkmark footer
				const footer = document.createElement('div');
				footer.className = 'flex items-center justify-center py-2';
				footer.appendChild(_checkmarkSvg());
				card.appendChild(footer);

				grid.appendChild(card);
			}

			section.appendChild(grid);

			// Insert after "Reclamado" section
			if (reclamadoSection.nextSibling) {
				insertParent.insertBefore(section, reclamadoSection.nextSibling);
			} else {
				insertParent.appendChild(section);
			}

			// Y AHORA se esconde lo de Kick, no antes.
			// Más en NOTAS-DEL-CODIGO.md, nota 82.
			_hideKickClaimedBlocks();
		}

		// Esconde los grupos de Kick de la pestaña de reclamados, dejando fuera lo nuestro.
		// Más en NOTAS-DEL-CODIGO.md, nota 83.
		function _hideKickClaimedBlocks() {
			if (!_claimedTabIsFront()) return;
			_dropsQuery(SEL_GAME_GROUP).forEach(group => {
				if (group.closest('#kick-claimed-inventory')) return;
				group.dataset.kickHidden = '1';
				group.style.display = 'none';
			});
			_hideKickClaimedFilters();
			// Y el estado vacio de Kick, que solo esta ahi cuando no tienes ni un drop
			// reclamado.
			// Más en NOTAS-DEL-CODIGO.md, nota 218.
			_dropsQuery('[data-testid="empty-state-root"]').forEach(vacio => {
				const bloque = vacio.closest('.flex.w-full.shrink-0.grow-0') || vacio;
				if (bloque.dataset.kickHidden) return;
				bloque.dataset.kickHidden = '1';
				bloque.style.display = 'none';
			});
		}

		// Y con ellos los filtros por juego de Kick (All / Rust / PUBG…).
		// Más en NOTAS-DEL-CODIGO.md, nota 84.
		function _hideKickClaimedFilters() {
			_dropsQuery('[role="group"]').forEach(group => {
				if (group.closest('#kick-drops-panel')) return;
				if (group.closest('#kick-claimed-inventory')) return;
				if (!group.querySelector('[role="radio"]')) return;
				if (_isInHiddenPanel(group)) return;
				// Se esconde el ENVOLTORIO y no el grupo: lleva su propio `py-2`, asi que
				// escondiendo solo el grupo queda el hueco de la fila donde estaba. Y solo
				// si de verdad no contiene nada mas, para no llevarse por delante algo
				// que Kick meta ahi mañana.
				const parent = group.parentElement;
				const row = (parent && parent.children.length === 1) ? parent : group;
				if (row.dataset.kickHidden) return;
				row.dataset.kickHidden = '1';
				row.style.display = 'none';
			});
		}

		// Este SI pregunta al documento entero, y no es un descuido: deshace lo nuestro.
		// Más en NOTAS-DEL-CODIGO.md, nota 219.
		function _restoreKickClaimedBlocks() {
			document.querySelectorAll('[data-kick-hidden]').forEach(el => {
				delete el.dataset.kickHidden;
				el.style.display = '';
			});
		}

		// RECOGER LO QUE DEJO PUESTO LA REJILLA.
		// Más en NOTAS-DEL-CODIGO.md, nota 85.
		function _tearDownClaimedGrid() {
			const grid = document.getElementById('kick-claimed-inventory');
			if (grid) grid.remove();
			_restoreKickClaimedBlocks();
		}

		// =============================================
		// TOOLTIP + MODAL: TIEMPO RESTANTE EN DROPS EN PROGRESO
		// =============================================

		// campaignName -> { progress_units, rewards: [...] }
		// Indexar por reward.name colisiona: una sola campaña tiene varias rewards
		// con el mismo `name` y distinto `required_units` (e.g.
		// Más en NOTAS-DEL-CODIGO.md, nota 220.
		let _kickCampaigns = {};

		// El nombre tampoco distingue ediciones AQUI, y es el mismo punto ciego que en…
		// Más en NOTAS-DEL-CODIGO.md, nota 86.
		function _buildKickProgressMap() {
			_kickCampaigns = {};
			const veces = {};
			const vivas = {};
			for (const c of _interceptedAllCampaigns) {
				if (!c || !c.name) continue;
				veces[c.name] = (veces[c.name] || 0) + 1;
				if (_campanaVigente(c)) vivas[c.name] = (vivas[c.name] || 0) + 1;
			}
			for (const c of _interceptedAllCampaigns) {
				if (!c || !c.name) continue;
				// Nombre compartido: solo se queda la que sea LA UNICA vigente de las
				// que lo comparten. Sin esa, ninguna.
				if (veces[c.name] > 1 && !(_campanaVigente(c) && vivas[c.name] === 1)) continue;
				_kickCampaigns[c.name] = {
					progress_units: Number(c.progress_units) || 0,
					rewards: (c.rewards || []).filter(r => r && !r.claimed)
				};
			}
		}

		// Desde 24 h, con DIAS: «157h 22m» obligaba a dividir de cabeza, y pasa a
		// «6d 13h 22m».
		// Más en NOTAS-DEL-CODIGO.md, nota 221.
		function formatHoursMinutes(totalMinutes) {
			const m = Math.max(0, Math.round(totalMinutes));
			const d = Math.floor(m / 1440);
			const h = Math.floor((m % 1440) / 60);
			const mm = m % 60;
			const partes = [];
			if (d > 0) partes.push(`${d}d`);
			if (h > 0) partes.push(`${h}h`);
			if (mm > 0 || partes.length === 0) partes.push(`${mm}m`);
			return partes.join(' ');
		}

		// Lee el tiempo que muestra el LI y dice QUE tiempo es.
		// Más en NOTAS-DEL-CODIGO.md, nota 222.
		function _parseKickLiTime(li) {
			const statusSpan = li.querySelector(SEL_TEXT_SUBTLE);
			const txt = statusSpan ? (statusSpan.textContent || '').toLowerCase() : '';
			let h = 0, m = 0;
			const mHours = txt.match(/(\d+(?:[.]\d+)?)\s*(?:hours?|horas?|stunden?|heures?|ore|godzin|h\b)/);
			if (mHours) h = parseFloat(mHours[1].replace(',', '.'));
			const mMin = txt.match(/(\d+)\s*(?:minutes?|minutos?|min\b)/);
			if (mMin) m = parseInt(mMin[1], 10);
			const minutes = (h <= 0 && m <= 0) ? 0 : Math.round(h * 60) + m;
			return { minutes, isTotal: txt.includes('%') };
		}

		// Parse the visible percentage from "7% de 1 h" — used as a fallback when the API
		// hasn't been intercepted yet.
		// Más en NOTAS-DEL-CODIGO.md, nota 87.
		function _parseKickLiFraction(li) {
			const bar = li.querySelector('[role="progressbar"]');
			if (!bar) return NaN;
			const raw = bar.getAttribute('data-value') != null
				? bar.getAttribute('data-value') : bar.getAttribute('aria-valuenow');
			const v = Number(raw);
			if (!Number.isFinite(v)) return NaN;
			const max = Number(bar.getAttribute('data-max') || bar.getAttribute('aria-valuemax') || 1) || 1;
			return max > 0 ? v / max : NaN;
		}

		function _parsePercentFromKickLi(li) {
			const statusSpan = li.querySelector(SEL_TEXT_SUBTLE);
			const txt = statusSpan ? (statusSpan.textContent || '') : '';
			const m = txt.match(/(\d+(?:[.]\d+)?)\s*%/);
			return m ? parseFloat(m[1].replace(',', '.')) : NaN;
		}

		// El nombre que hay que devolver es el de la SUB-CAMPAÑA, no el del juego:
		// Más en NOTAS-DEL-CODIGO.md, nota 88.
		function _findCampaignNameForKickLi(li) {
			const container = li.closest(SEL_CARD_BORDER) || li.closest(SEL_SURFACE);
			if (!container) return '';
			const nameEl = container.querySelector('.text-base.font-bold') ||
				container.querySelector('h2.font-bold') ||
				container.querySelector('h3.font-bold') ||
				container.querySelector('[class*="font-bold"]');
			return nameEl ? nameEl.textContent.trim() : '';
		}

		// El nombre de la recompensa de un `<li>`.
		// Más en NOTAS-DEL-CODIGO.md, nota 223.
		function _rewardNameOfLi(li) {
			const el = li && li.querySelector &&
				li.querySelector('p.text-sm.font-bold, [class*="font-bold"], span.line-clamp-3');
			return el ? _collapse(el.textContent) : '';
		}

		// ---------------------------------------------
		// LA BALDOSA PELADA: UNA RECOMPENSA YA RECLAMADA
		// ---------------------------------------------
		// Más en NOTAS-DEL-CODIGO.md, nota 89.
		function _isClaimedRewardLi(li) {
			if (!_progressInventoryReady) return false;
			// Los dos nombres salen del DOM y el indice se construyo desde la API, asi
			// que van doblados por los dos lados (ver _fold): una «Poké Ball» de un lado
			// y una «Poke Ball» del otro dejaban la baldosa sin reconocer.
			const name = _fold(_rewardNameOfLi(li).toLowerCase());
			if (!name) return false;
			const camp = _fold(_collapse(_findCampaignNameForKickLi(li)).toLowerCase());
			const claimed = camp ? _claimedRewardNames[camp] : null;
			return !!claimed && claimed.has(name);
		}

		// Esconde en la pestaña de CAMPAÑAS lo que ya esta reclamado, que es lo que la casilla
		// promete («ocultar completados») y hasta el 2026-08-22 no hacia aqui:
		// Más en NOTAS-DEL-CODIGO.md, nota 90.
		function _updateClaimedTilesHidden() {
			if (!_isCampaignsPage()) return;
			if (!cleanExpiredInventoryFlag) { _restoreKickClaimedBlocks(); return; }
			if (!_progressInventoryReady) return;
			for (const group of _dropsQuery(SEL_GAME_GROUP)) {
				if (_isInHiddenPanel(group)) continue;
				for (const li of group.querySelectorAll('li')) {
					if (li.dataset.kickHidden) continue;
					if (!_isClaimedRewardLi(li)) continue;
					li.dataset.kickHidden = '1';
					li.style.display = 'none';
				}
				for (const card of group.querySelectorAll(SEL_CARD_BORDER)) {
					if (!_isNewCampaignCard(card)) continue;
					const tiles = Array.from(card.querySelectorAll('li'));
					if (tiles.length === 0 || !tiles.every(li => li.dataset.kickHidden)) continue;
					// Sin ninguna baldosa a la vista queda un titulo «Available rewards» encima
					// de una fila vacia, y el marco de color alrededor de un hueco del alto de
					// las baldosas que ya no estan.
					// Más en NOTAS-DEL-CODIGO.md, nota 91.
					const list = tiles[0].closest('ul');
					if (!list) continue;
					// El bloque es el padre del <ul> SOLO si de verdad lleva el encabezado
					// dentro: asi, si Kick cambia el anidamiento, se esconde la fila a secas
					// en vez de subir un nivel a ciegas y llevarse media tarjeta.
					// Más en NOTAS-DEL-CODIGO.md, nota 224.
					const parent = list.parentElement;
					const block = (parent && parent !== card && parent.querySelector('h2, h4')) ? parent : list;
					if (block.dataset.kickHidden) continue;
					block.dataset.kickHidden = '1';
					block.style.display = 'none';
				}
			}
		}

		// =============================================
		// LOS AVISOS SON DEL SCRIPT, NO DEL SITIO
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 92.
		const TIP_ID = 'kick-drops-tip';
		const TIP_STASH_ATTR = 'data-kick-tip';
		// Al raton se le da un cuarto de segundo: sin retardo, cruzar el panel
		// enciende y apaga ocho cajas seguidas. Por teclado sale al instante, porque
		// llegar tabulando ya es intencion.
		const TIP_DELAY_MS = 250;
		const TIP_GAP = 10;      // hueco entre la caja y aquello a lo que se ancla
		const TIP_MARGIN = 8;    // margen que se respeta al borde de la ventana
		// Donde vive un aviso nuestro.
		// Más en NOTAS-DEL-CODIGO.md, nota 225.
		const TIP_SCOPE = '#kick-drops-panel, #kick-claimed-inventory, .kick-drop-page-mark, [data-drop-tooltip-attached], .kick-live-badge';
		// Un control con aviso es el que tiene `title`... o el que lo tiene guardado,
		// porque mientras la caja esta arriba el atributo no esta.
		const TIP_SELECTOR = `[title], [${TIP_STASH_ATTR}]`;

		let _tipEl = null;
		let _tipAnchor = null;
		let _tipPending = null;
		let _tipTimer = null;
		let _tipBound = false;

		function _ensureTipNode() {
			if (_tipEl && document.body.contains(_tipEl)) return _tipEl;
			const el = document.createElement('div');
			el.id = TIP_ID;
			// Es un aviso, y decirlo cuesta un atributo: asi un lector de pantalla
			// no lo lee como un parrafo suelto que aparece de la nada.
			el.setAttribute('role', 'tooltip');
			Object.assign(el.style, {
				position: 'fixed', top: '0', left: '0', zIndex: '999999',
				background: colors.surface, color: colors.text,
				border: `1px solid ${colors.primary}`, borderRadius: '6px',
				padding: '8px 10px', fontSize: '12px', lineHeight: '1.35',
				fontFamily: 'Inter, system-ui, sans-serif',
				boxShadow: '0 4px 16px rgba(0,0,0,0.55)',
				// Varios avisos son frases de dos oraciones (el de los filtros, el de
				// "lo mas barato"): con el `nowrap` de antes saldrian en una linea
				// infinita fuera de la pantalla.
				maxWidth: '300px', whiteSpace: 'normal',
				// La caja no puede robarle el hover al control ni taparle el clic.
				pointerEvents: 'none', opacity: '0',
				transition: 'opacity 120ms ease'
			});
			document.body.appendChild(el);
			_tipEl = el;
			return el;
		}

		// El peso 600 se reserva para los avisos que son UN VALOR —"Tiempo restante:
		// 16m", el "30 min" de un badge—, no para la prosa. Es la unica diferencia
		// entre los dos tipos de aviso, y vive en el texto y no en la caja: dos cajas
		// distintas en el mismo panel se leerian como dos cosas distintas.
		function _tipIsValue(text) {
			return /\d/.test(text) && text.length <= 40;
		}

		// Coloca la caja.
		// Más en NOTAS-DEL-CODIGO.md, nota 226.
		function _positionTip(anchor) {
			const el = _ensureTipNode();
			const panel = anchor.closest('#kick-drops-panel');
			const box = el.getBoundingClientRect();
			const a = anchor.getBoundingClientRect();
			const vw = document.documentElement.clientWidth;
			const vh = document.documentElement.clientHeight;
			let left, top;
			if (panel) {
				const p = panel.getBoundingClientRect();
				left = p.left - box.width - TIP_GAP;
				if (left < TIP_MARGIN) left = p.right + TIP_GAP;
				top = a.top + a.height / 2 - box.height / 2;
			} else {
				left = a.left + a.width / 2 - box.width / 2;
				top = a.top - box.height - TIP_GAP;
				if (top < TIP_MARGIN) top = Math.min(a.bottom + TIP_GAP, vh - box.height - TIP_MARGIN);
			}
			left = Math.max(TIP_MARGIN, Math.min(left, vw - box.width - TIP_MARGIN));
			top = Math.max(TIP_MARGIN, Math.min(top, vh - box.height - TIP_MARGIN));
			el.style.left = `${left}px`;
			el.style.top = `${top}px`;
		}

		// El texto de una fila de progreso se calcula al apuntarla, porque los
		// minutos que faltan cambian mientras ves el stream. Se devuelve tambien para
		// que el `title` guardado se actualice: asi el respaldo no se queda con una
		// cifra de hace media hora.
		function _tipDynamicText(anchor) {
			if (!anchor || anchor.dataset.dropTooltipAttached !== 'true') return '';
			const progress = _resolveKickProgress(anchor, anchor.dataset.dropRewardName || '');
			if (!progress) return '';
			const remaining = Math.max(0, progress.required - progress.current);
			return `${t.timeRemaining}: ${formatHoursMinutes(remaining)}`;
		}

		function _showTip(anchor) {
			// El panel se repinta entero con innerHTML en cada filtro, cada orden y
			// cada dato que llega, asi que el control apuntado puede haber dejado de
			// existir durante el cuarto de segundo de espera.
			if (!anchor || !anchor.isConnected) return;
			const text = _tipDynamicText(anchor) ||
				anchor.getAttribute('title') || anchor.getAttribute(TIP_STASH_ATTR) || '';
			if (!text) return;
			const el = _ensureTipNode();
			el.textContent = text;
			el.style.fontWeight = _tipIsValue(text) ? '600' : '400';
			// El `title` se GUARDA, no se borra: es el respaldo si esto falla y el
			// nombre accesible del control. Y se esconde mientras la caja esta
			// arriba para no tener los dos avisos a la vez.
			anchor.setAttribute(TIP_STASH_ATTR, text);
			anchor.removeAttribute('title');
			_tipAnchor = anchor;
			el.style.opacity = '1';
			_positionTip(anchor);
		}

		function _hideTip() {
			if (_tipTimer) { clearTimeout(_tipTimer); _tipTimer = null; }
			_tipPending = null;
			if (_tipAnchor) {
				const stashed = _tipAnchor.getAttribute(TIP_STASH_ATTR);
				if (stashed) {
					_tipAnchor.title = stashed;
					_tipAnchor.removeAttribute(TIP_STASH_ATTR);
				}
				_tipAnchor = null;
			}
			if (_tipEl) _tipEl.style.opacity = '0';
		}

		function _tipTargetFrom(node) {
			if (!node || !node.closest) return null;
			const el = node.closest(TIP_SELECTOR);
			return el && el.closest(TIP_SCOPE) ? el : null;
		}

		function _tipEnter(target) {
			if (!target) { if (_tipAnchor || _tipPending) _hideTip(); return; }
			if (target === _tipAnchor || target === _tipPending) return;
			_hideTip();
			_tipPending = target;
			_tipTimer = setTimeout(() => { _tipPending = null; _showTip(target); }, TIP_DELAY_MS);
		}

		// Una sola vez y por delegacion: no hay nada que reenganchar cuando el panel
		// se repinta, y un control nuevo hereda el aviso gratis por tener `title`.
		function _initOwnTooltips() {
			if (_tipBound) return;
			_tipBound = true;
			// `mouseover` salta en CADA elemento al que se entra, tambien en los que
			// no llevan aviso: por eso cierra la caja el simple hecho de salir del
			// control, sin necesidad de un mouseout aparte.
			document.addEventListener('mouseover', (e) => _tipEnter(_tipTargetFrom(e.target)));
			// Con el puntero fuera del documento ya no hay mouseover que la cierre.
			document.addEventListener('mouseleave', _hideTip);
			// focusin/focusout y NUNCA focus/blur: los de arriba burbujean.
			document.addEventListener('focusin', (e) => {
				const target = _tipTargetFrom(e.target);
				_hideTip();
				if (target) _showTip(target);
			});
			document.addEventListener('focusout', _hideTip);
			// Con la pagina en movimiento la caja se queda flotando fuera de sitio, y
			// tras un clic estorba (el control ya hizo lo suyo).
			window.addEventListener('scroll', _hideTip, { passive: true, capture: true });
			window.addEventListener('resize', _hideTip, { passive: true });
			document.addEventListener('click', _hideTip, true);
		}

		// =============================================
		// CANALES PARTICIPANTES: QUIEN ESTA EN VIVO
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 93.
		const LIVE_TTL_MS = 60000;
		const LIVE_CONCURRENCIA = 4;
		// EL FRENO, porque v2 no tiene consulta por lotes y hay campañas con cientos de…
		// Más en NOTAS-DEL-CODIGO.md, nota 94.
		const LIVE_ESPACIADO_MS = 150;
		const LIVE_PRESUPUESTO_TICK = 60;
		const LIVE_PAUSA_429_MS = 120000;
		let _proximoHueco = 0;
		let _livePausaHasta = 0;
		const LIVE_COLOR = '#53FC18';
		const OFFLINE_COLOR = '#6B6B6B';
		// Rutas de Kick con la misma forma que un canal (`/algo`) que no lo son.
		const KICK_RUTAS_NO_CANAL = new Set(['drops', 'browse', 'following', 'categories', 'category',
			'search', 'dashboard', 'settings', 'subscriptions', 'terms-of-service', 'privacy-policy',
			'community-guidelines', 'dmca-policy', 'help', 'kick-community-guidelines']);
		const _estadoCanalKick = {}; // slug -> { estado: 'live'|'offline'|'unknown', viewers, t }
		const _enVueloKick = {};
		let _liveActivas = 0;
		const _liveCola = [];

		// El hueco de 150 ms entre peticiones. Es una funcion aparte porque lo piden DOS
		// sitios: el arranque de cada consulta y el respaldo a la ruta completa, que es
		// una segunda peticion dentro de la misma consulta y sin esto salia pegada a la
		// primera.
		function _turnoDePeticion() {
			const ahora = Date.now();
			const espera = Math.max(0, _proximoHueco - ahora);
			_proximoHueco = Math.max(ahora, _proximoHueco) + LIVE_ESPACIADO_MS;
			return new Promise(res => setTimeout(res, espera));
		}

		function _conCupo(fn) {
			return new Promise((resolve) => {
				const arrancar = () => {
					_liveActivas++;
					_turnoDePeticion().then(() => {
						fn().then(resolve, () => resolve(null)).finally(() => {
							_liveActivas--;
							const siguiente = _liveCola.shift();
							if (siguiente) siguiente();
						});
					});
				};
				if (_liveActivas < LIVE_CONCURRENCIA) arrancar(); else _liveCola.push(arrancar);
			});
		}

		// Exportable al panel: no toca el DOM. `maxEdad` 0 obliga a pedirlo de nuevo, que
		// es lo que hace el refresco del minuto; con el valor por defecto sirve la cache.
		function estadoKick(slug, maxEdad = LIVE_TTL_MS) {
			slug = String(slug || '').toLowerCase();
			const c = _estadoCanalKick[slug];
			if (c && Date.now() - c.t < maxEdad) return Promise.resolve(c);
			if (_enVueloKick[slug]) return _enVueloKick[slug];
			const p = _conCupo(async () => {
				// La pausa se mira AQUI, al salir, y no al encolar: lo que ya estaba en la
				// cola cuando llego el 429 tampoco tiene que salir.
				if (Date.now() < _livePausaHasta) return { conservar: true };
				const base = location.origin + '/api/v2/channels/' + encodeURIComponent(slug);
				// Lo que vale para las dos rutas: 429 para todo, 5xx y red son pasajeros
				// y conservan lo sabido, y cualquier otro no-ok —un 404: el canal no
				// existe— lanza y acaba en «?».
				const pedir = async (url) => {
					let r;
					try {
						r = await fetch(url, { credentials: 'include', headers: { 'Accept': 'application/json' } });
					} catch (e) { return { conservar: true }; }
					if (r.status === 429) {
						_livePausaHasta = Date.now() + LIVE_PAUSA_429_MS;
						console.warn('[Kick Drops] 429 en el estado de canales: pausa de 2 min');
						return { conservar: true };
					}
					if (r.status >= 500) return { conservar: true };
					if (!r.ok) throw new Error('HTTP ' + r.status);
					return { json: await r.json().catch(() => null) };
				};

				// LA RUTA LIGERA, `/livestream`: solo el directo.
				// Más en NOTAS-DEL-CODIGO.md, nota 227.
				const ligera = await pedir(base + '/livestream');
				if (ligera.conservar) return ligera;
				const d = ligera.json;
				if (d && typeof d === 'object' && 'data' in d) {
					if (!d.data) return { estado: 'offline', viewers: 0 };
					const v = Number(d.data.viewers ?? d.data.viewer_count);
					// La categoria del directo AHORA: `category` es un objeto con `id`
					// (medido el 2026-10-17: doge -> {id: 6, name: "Overwatch", …}).
					const cat = d.data.category;
					return { estado: 'live', viewers: Number.isFinite(v) ? v : 0,
						categorias: cat && cat.id != null ? [String(cat.id)] : [] };
				}

				// Respaldo, solo si la ligera contesta con otra forma: el canal completo,
				// una peticion mas para ESE canal. Si Kick cambiara la ligera, el script
				// seguiria funcionando, al coste de la ruta pesada.
				await _turnoDePeticion();
				if (Date.now() < _livePausaHasta) return { conservar: true };
				const completa = await pedir(base);
				if (completa.conservar) return completa;
				const c = completa.json;
				if (!c || typeof c !== 'object' || !('livestream' in c)) throw new Error('sin livestream');
				// Aqui la categoria va en una LISTA, `livestream.categories` (medido el
				// mismo dia: [{id: 6, name: "Overwatch", …}]).
				return c.livestream
					? { estado: 'live', viewers: Number(c.livestream.viewer_count) || 0,
						categorias: (c.livestream.categories || []).map(x => x && x.id)
							.filter(x => x != null).map(String) }
					: { estado: 'offline', viewers: 0 };
			}).then((e) => {
				// Un fallo pasajero (429, 5xx, red) conserva lo que ya se sabia, con su
				// hora vieja, para que el refresco lo vuelva a intentar el primero.
				// Más en NOTAS-DEL-CODIGO.md, nota 228.
				const previo = _estadoCanalKick[slug];
				if (e && e.conservar) {
					if (previo) { delete _enVueloKick[slug]; return previo; }
					e = null;
				}
				// Un fallo se guarda con su hora como cualquier otro estado: si no, la
				// siguiente pasada lo volveria a pedir enseguida, y un canal que da 404
				// haria un bucle. Lo reintenta el refresco del minuto.
				const res = Object.assign(e || { estado: 'unknown', viewers: 0 }, { t: Date.now() });
				_estadoCanalKick[slug] = res;
				delete _enVueloKick[slug];
				return res;
			});
			_enVueloKick[slug] = p;
			return p;
		}

		// En vivo primero, de mas a menos espectadores; despues los que no emiten, por
		// orden alfabetico; y al final lo que no se sabe.
		function _ordenarPorDirecto(items, estadoDe, nombreDe) {
			const rango = (e) => !e || e.estado === 'unknown' ? 2 : (e.estado === 'live' ? 0 : 1);
			return items.map((it, i) => ({ it, i, e: estadoDe(it) })).sort((a, b) =>
				rango(a.e) - rango(b.e)
				|| (rango(a.e) === 0 ? b.e.viewers - a.e.viewers : 0)
				|| String(nombreDe(a.it)).localeCompare(String(nombreDe(b.it)), undefined, { sensitivity: 'base' })
				|| a.i - b.i
			).map(x => x.it);
		}

		// La cifra corta del idioma del script («9,3 mil»), la misma que pinta Kick en su
		// barra de recomendados; la exacta va en el aviso.
		function _cifraCorta(n) {
			try { return new Intl.NumberFormat(intlLang, { notation: 'compact', maximumFractionDigits: 1 }).format(n); }
			catch (e) { return String(n); }
		}
		function _cifraLarga(n) {
			try { return new Intl.NumberFormat(intlLang).format(n); } catch (e) { return String(n); }
		}

		// Se escribe SOLO lo que cambia: hay un observer de childList mirando, y escribir
		// el mismo texto tambien es una mutacion (ver la nota del observer que se ve a si
		// mismo). Con el aviso arriba, el texto vive en el escondite y no en `title`.
		function _pintarMarcaDirecto(b, e) {
			let texto, fondo, color, borde, aviso;
			if (!e) {
				texto = '…'; fondo = 'transparent'; color = colors.gray; borde = colors.border;
				aviso = t.liveTipChecking;
			} else if (e.estado === 'live') {
				texto = '● ' + _cifraCorta(e.viewers); fondo = LIVE_COLOR; color = '#000000'; borde = LIVE_COLOR;
				aviso = String(t.liveTipLive).replace('{n}', _cifraLarga(e.viewers));
			} else if (e.estado === 'offline') {
				texto = t.liveBadgeOffline; fondo = OFFLINE_COLOR; color = '#ffffff'; borde = OFFLINE_COLOR;
				aviso = t.liveTipOffline;
			} else {
				texto = '?'; fondo = 'transparent'; color = colors.gray; borde = colors.gray;
				aviso = t.liveTipUnknown;
			}
			const estado = e ? e.estado : 'pending';
			if (b.getAttribute('data-live') !== estado) b.setAttribute('data-live', estado);
			if (b.textContent !== texto) b.textContent = texto;
			Object.assign(b.style, { backgroundColor: fondo, color, borderColor: borde });
			const donde = b.hasAttribute(TIP_STASH_ATTR) ? TIP_STASH_ATTR : 'title';
			if (b.getAttribute(donde) !== aviso) b.setAttribute(donde, aviso);
		}

		function _slugDeEnlace(a) {
			if (a.target === '_blank') return null;
			let u;
			try { u = new URL(a.getAttribute('href') || '', location.href); } catch (e) { return null; }
			if (u.origin !== location.origin || !RE_CHANNEL_PATH.test(u.pathname)) return null;
			const slug = u.pathname.replace(/^\/|\/$/g, '').toLowerCase();
			return KICK_RUTAS_NO_CANAL.has(slug) ? null : slug;
		}

		function _textoSinMarca(a) {
			return [...a.childNodes]
				.filter(n => !(n.nodeType === 1 && n.classList.contains('kick-live-badge')))
				.map(n => n.textContent).join('').trim();
		}

		// Las filas de canal de cada dialogo abierto: { slug, enlace, fila, nombre } por
		// canal, y la lista que las contiene (null con un solo canal: no hay que ordenar).
		function _filasDeCanalEn(dlg) {
			const porSlug = new Map();
			for (const a of dlg.querySelectorAll('a[href]')) {
				const slug = _slugDeEnlace(a);
				if (!slug) continue;
				// Si la fila trae dos enlaces al canal (foto y nombre), la marca va en el
				// que tiene texto, que es el nombre.
				const previo = porSlug.get(slug);
				if (!previo || (!_textoSinMarca(previo) && _textoSinMarca(a))) porSlug.set(slug, a);
			}
			const enlaces = [...porSlug.values()];
			if (!enlaces.length) return null;
			let lista = null;
			if (enlaces.length > 1) {
				lista = enlaces[0].parentElement;
				while (lista && !enlaces.every(a => lista.contains(a))) lista = lista.parentElement;
			}
			const filas = enlaces.map((a) => {
				let fila = a;
				if (lista) while (fila.parentElement && fila.parentElement !== lista) fila = fila.parentElement;
				return { slug: _slugDeEnlace(a), enlace: a, fila, nombre: _textoSinMarca(a) };
			});
			return { lista, filas };
		}

		// EL ESTADO DE UN CANAL PARA LA CAMPAÑA DE ESTE DIALOGO.
		// Más en NOTAS-DEL-CODIGO.md, nota 229.
		function _estadoEnDialogo(slug, categoriaId) {
			const e = _estadoCanalKick[slug];
			if (!e || e.estado !== 'live' || categoriaId == null) return e;
			if (!Array.isArray(e.categorias) || !e.categorias.length) return e;
			return e.categorias.includes(String(categoriaId)) ? e : { estado: 'offline', viewers: 0, t: e.t };
		}

		function _ponMarcaEnFila(f, categoriaId) {
			let b = [...f.enlace.children].find(n => n.classList.contains('kick-live-badge'));
			if (!b) {
				b = document.createElement('span');
				b.className = 'kick-live-badge';
				const enFlex = /flex/.test(getComputedStyle(f.enlace).display);
				Object.assign(b.style, {
					display: 'inline-block', flex: '0 0 auto', fontSize: '11px', fontWeight: '700',
					lineHeight: '16px', padding: '1px 7px', borderRadius: '9px', whiteSpace: 'nowrap',
					border: '1px solid transparent', cursor: 'default', verticalAlign: 'middle',
					marginLeft: enFlex ? 'auto' : '8px', marginRight: '8px'
				});
				// Si el corazon de seguir cayera DENTRO del enlace, la marca va delante.
				const boton = [...f.enlace.children].find(n => n.tagName === 'BUTTON');
				f.enlace.insertBefore(b, boton || null);
			}
			_pintarMarcaDirecto(b, _estadoEnDialogo(f.slug, categoriaId));
		}

		// Ultimo reordenado de cada lista, para el ritmo de las listas largas.
		const _ultimoOrden = new WeakMap();
		function _ordenarFilasDeCanal(lista, filas, categoriaId) {
			// Con todo el dato en mano se ordena enseguida. Mientras faltan respuestas, solo
			// cada 2 s: con una lista corta eso es esperar al final —saltarian a medida que
			// llegan—, y con una de cientos, al paso de una peticion cada 150 ms, seria
			// medio minuto sin orden; asi los que estan en vivo van subiendo por tandas.
			const pendientes = filas.some(f => !_estadoCanalKick[f.slug] || _enVueloKick[f.slug]);
			if (pendientes && Date.now() - (_ultimoOrden.get(lista) || Date.now()) < 2000) {
				if (!_ultimoOrden.has(lista)) _ultimoOrden.set(lista, Date.now());
				return;
			}
			_ultimoOrden.set(lista, Date.now());
			const setOrder = (el, v) => { if (el.style.order !== String(v)) el.style.order = String(v); };
			const display = getComputedStyle(lista).display;
			const cambiaDisplay = !/flex|grid/.test(display);
			if (cambiaDisplay) {
				lista.style.display = 'flex';
				lista.style.flexDirection = 'column';
			}
			const deFila = new Set(filas.map(f => f.fila));
			const hijos = [...lista.children];
			const primera = hijos.findIndex(h => deFila.has(h));
			hijos.forEach((h, i) => { if (!deFila.has(h)) setOrder(h, i < primera ? 0 : 100000); });
			_ordenarPorDirecto(filas, f => _estadoEnDialogo(f.slug, categoriaId), f => f.nombre || f.slug)
				.forEach((f, i) => {
					setOrder(f.fila, i + 1);
					// En una columna flex con altura tope las filas encogerian para caber
					// en vez de desbordar hacia el scroll.
					if (cambiaDisplay && f.fila.style.flexShrink !== '0') f.fila.style.flexShrink = '0';
				});
		}

		let _canalesObs = null;
		let _canalesTimer = null;
		let _canalesRefresco = null;

		function _programarPasadaCanales() {
			if (_canalesTimer) return;
			_canalesTimer = setTimeout(() => { _canalesTimer = null; _pasadaCanalesEnDirecto(); }, 200);
		}

		// =============================================
		// EL LISTADO POR CATEGORIA: TODOS LOS DIRECTOS DEL JUEGO EN POCAS PETICIONES
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 95.
		const LIVE_LISTADO_URL = 'https://web.kick.com/api/v1/livestreams';
		const LIVE_MAX_PAGINAS = 20; // 2.000 directos, ~2,5 MB: de ahi en adelante, uno a uno
		const _listadoCategoria = {}; // categoriaId -> { t, completo, ok }
		const _listadoEnVuelo = {};
		let _avisoListado = false;

		// La campaña del dialogo: la que mas canales comparte con el, si comparte al
		// menos la mitad. Su `category.id`, o null si no lo trae (o si empatan dos
		// campañas de categorias distintas).
		function _categoriaDeCanales(slugs) {
			let mejor = 0, ids = new Set();
			for (const c of _campañasCanales) {
				let n = 0;
				for (const s of slugs) if (c.slugs.has(s)) n++;
				if (n > mejor) { mejor = n; ids = new Set([c.categoriaId]); }
				else if (n === mejor && n > 0) ids.add(c.categoriaId);
			}
			if (mejor * 2 < slugs.length || ids.size !== 1) return null;
			return [...ids][0] || null;
		}

		// Exportable al panel. Pide el listado de la categoria (con cache de un minuto y
		// una sola peticion en vuelo por categoria) y deja el estado de cada `slug` pedido
		// en la misma cache que estadoKick: en vivo si sale, «Desconectado» si el listado
		// se completo sin el, y sin tocar si no se completo.
		function estadoCategoriaKick(categoriaId, slugs, maxEdad = LIVE_TTL_MS) {
			const previo = _listadoCategoria[categoriaId];
			if (previo && Date.now() - previo.t < maxEdad) return Promise.resolve(previo);
			if (_listadoEnVuelo[categoriaId]) return _listadoEnVuelo[categoriaId];
			const buscados = slugs.map(s => String(s).toLowerCase());
			const p = (async () => {
				const vivos = new Map();
				let cursor = null, completo = false, paginas = 0;
				while (paginas < LIVE_MAX_PAGINAS) {
					await _turnoDePeticion();
					if (Date.now() < _livePausaHasta) break;
					const url = LIVE_LISTADO_URL + '?category_id=' + encodeURIComponent(categoriaId) +
						'&sort=viewer_count_desc&limit=100' + (cursor ? '&after=' + encodeURIComponent(cursor) : '');
					let r;
					try {
						r = await fetch(url, { headers: Object.assign({ 'Accept': 'application/json' },
							_kickAuthToken ? { 'Authorization': _kickAuthToken } : {}) });
					} catch (e) { break; }
					if (r.status === 429) {
						_livePausaHasta = Date.now() + LIVE_PAUSA_429_MS;
						console.warn('[Kick Drops] 429 en el listado de directos: pausa de 2 min');
						break;
					}
					if (!r.ok) break;
					const j = await r.json().catch(() => null);
					const d = j && j.data;
					const lista = d && Array.isArray(d.livestreams) ? d.livestreams : null;
					if (!lista) break;
					paginas++;
					for (const st of lista) {
						const slug = String((st && st.channel && st.channel.slug) || '').toLowerCase();
						// El primero que sale es el de mas espectadores: va ordenado.
						if (slug && !vivos.has(slug)) vivos.set(slug, Number(st.viewer_count) || 0);
					}
					cursor = d.pagination && d.pagination.next_cursor;
					if (!cursor || !lista.length) { completo = true; break; }
					// Si ya salieron todos, lo que queda no puede cambiar nada.
					if (buscados.every(s => vivos.has(s))) { completo = true; break; }
				}
				return { vivos, completo, paginas };
			})().then((res) => {
				const ahora = Date.now();
				if (!res.paginas && !_avisoListado) {
					_avisoListado = true;
					console.warn('[Kick Drops] El listado de directos por categoria no contesto; se sigue canal a canal');
				}
				for (const s of buscados) {
					if (res.vivos.has(s)) {
						// Lo que el listado da en vivo se CONFIRMA con el directo del canal
						// (ver la nota de LIVE_LISTADO_URL); solo si el canal no contesta
						// vale lo que dijo el listado.
						const v = res.vivos.get(s);
						estadoKick(s, 0).then((e) => {
							if (!e || e.estado === 'unknown') {
								_estadoCanalKick[s] = { estado: 'live', viewers: v,
									categorias: [String(categoriaId)], t: Date.now() };
							}
							_programarPasadaCanales();
						});
					} else if (res.completo) _estadoCanalKick[s] = { estado: 'offline', viewers: 0, t: ahora };
				}
				const entrada = { t: ahora, completo: res.completo, ok: res.paginas > 0 };
				_listadoCategoria[categoriaId] = entrada;
				delete _listadoEnVuelo[categoriaId];
				return entrada;
			});
			_listadoEnVuelo[categoriaId] = p;
			return p;
		}

		// Cuanto se espera a la API de campañas antes de rendirse e ir canal a canal:
		// sin ella no hay categoria, y empezar por la ruta cara para luego cambiar seria
		// gastar justo lo que esto viene a ahorrar.
		const LIVE_ESPERA_API_MS = 5000;
		const _vistoDialogo = new WeakMap();

		function _dialogosConCanales() {
			const out = [];
			for (const dlg of document.querySelectorAll('[role="dialog"]')) {
				const r = _filasDeCanalEn(dlg);
				if (!r) continue;
				if (!_vistoDialogo.has(dlg)) _vistoDialogo.set(dlg, Date.now());
				const slugs = r.filas.map(f => f.slug);
				out.push(Object.assign(r, { dlg, slugs, categoriaId: _categoriaDeCanales(slugs) }));
			}
			return out;
		}

		// SOLO EN CAMPAÑAS ABIERTAS (pedido el 2026-10-05).
		// Más en NOTAS-DEL-CODIGO.md, nota 230.
		function _directoAplica() {
			return (_kindOfActiveTab() || _kindOfPath()) === 'campaigns';
		}

		function _pasadaCanalesEnDirecto() {
			const dialogos = _directoAplica() ? _dialogosConCanales() : [];
			for (const r of dialogos) {
				const esperandoApi = !r.categoriaId && !_apiDataReady &&
					Date.now() - _vistoDialogo.get(r.dlg) < LIVE_ESPERA_API_MS;
				if (esperandoApi) setTimeout(_programarPasadaCanales, 1000);
				const listado = r.categoriaId ? _listadoCategoria[r.categoriaId] : null;
				const listando = r.categoriaId ? !!_listadoEnVuelo[r.categoriaId] : false;
				if (r.categoriaId && !listado && !listando) {
					estadoCategoriaKick(r.categoriaId, r.slugs).then(_programarPasadaCanales);
				}
				for (const f of r.filas) {
					_ponMarcaEnFila(f, r.categoriaId);
					// Canal a canal solo lo que no tiene NINGUN dato, y solo cuando no hay
					// listado que lo vaya a resolver: sin categoria, o con el listado ya
					// vuelto sin el (incompleto o fallido). Lo demas lo renueva el minuto.
					const tocaUnoAUno = r.categoriaId ? (listado && !listando) : !esperandoApi;
					if (tocaUnoAUno && !_estadoCanalKick[f.slug] && !_enVueloKick[f.slug]) {
						estadoKick(f.slug).then(_programarPasadaCanales);
					}
				}
				if (r.lista) _ordenarFilasDeCanal(r.lista, r.filas, r.categoriaId);
			}
			const hay = dialogos.length > 0;
			if (hay && !_canalesRefresco) {
				_canalesRefresco = setInterval(_refrescarCanales, LIVE_TTL_MS);
			} else if (!hay && _canalesRefresco) {
				clearInterval(_canalesRefresco);
				_canalesRefresco = null;
			}
		}

		// El refresco del minuto. Los dialogos con categoria vuelven a pedir su listado;
		// los que el listado no resuelve, y los dialogos sin categoria, van canal a canal
		// con el tope de LIVE_PRESUPUESTO_TICK, los de dato mas viejo primero.
		function _refrescarCanales() {
			const dialogos = _directoAplica() ? _dialogosConCanales() : [];
			if (!dialogos.length) { clearInterval(_canalesRefresco); _canalesRefresco = null; return; }
			if (document.hidden || Date.now() < _livePausaHasta) return;
			const edad = s => (_estadoCanalKick[s] ? _estadoCanalKick[s].t : 0);
			const unoAUno = (slugs) => [...new Set(slugs)].filter(s => !_enVueloKick[s])
				.sort((a, b) => edad(a) - edad(b))
				.slice(0, LIVE_PRESUPUESTO_TICK)
				.forEach(s => estadoKick(s, 0).then(_programarPasadaCanales));
			const sueltos = [];
			for (const r of dialogos) {
				if (!r.categoriaId) { sueltos.push(...r.slugs); continue; }
				estadoCategoriaKick(r.categoriaId, r.slugs, 0).then((entrada) => {
					_programarPasadaCanales();
					// Los que este listado no ha tocado (no se completo): canal a canal.
					unoAUno(r.slugs.filter(s => edad(s) < entrada.t));
				});
			}
			if (sueltos.length) unoAUno(sueltos);
		}

		// Lo que escribe este bloque —la marca y su texto— no cuenta como cambio: si
		// contara, cada marca pintada pediria otra pasada.
		function _esMutacionPropia(m) {
			if (m.target && m.target.closest && m.target.closest('.kick-live-badge')) return true;
			const nodos = [...m.addedNodes, ...m.removedNodes];
			return nodos.length > 0 && nodos.every(n => n.nodeType === 1 && n.classList.contains('kick-live-badge'));
		}

		function _startCanalesEnDirecto() {
			if (_canalesObs || !document.body) return;
			_canalesObs = new MutationObserver((muts) => {
				// Fuera de /drops no hay dialogo de canales, y cada pasada recorre todos
				// los enlaces de la pagina (ver _dropsRoot): con el chat de un canal, sin parar.
				if (!_enDrops() || muts.every(_esMutacionPropia)) return;
				_programarPasadaCanales();
			});
			_canalesObs.observe(document.body, { childList: true, subtree: true });
			_programarPasadaCanales();
		}

		// El coste del tramo a partir de la barra (`f`) y de los minutos que faltan segun el
		// texto de Kick (`faltan`), para cuando no hay API.
		// Más en NOTAS-DEL-CODIGO.md, nota 96.
		function _kickTierFromBar(faltan, f) {
			const resto = 1 - f;
			const desde = Math.ceil((faltan - 1) / resto);
			const hasta = Math.floor((faltan + 1) / resto);
			const encaja = c => Math.ceil(c * resto - 1e-7) === faltan;
			// El error de `f` en float32 es de ~6e-8, que en lo visto son c × 6e-8 minutos.
			const vistoEntero = c => Math.abs(f * c - Math.round(f * c)) <= Math.max(1e-4, c * 2e-7);
			const centro = (faltan - 0.5) / resto;
			const elegir = (acepta) => {
				for (const paso of [60, 30, 15, 5]) {
					let mejor = null;
					for (let c = Math.ceil(desde / paso) * paso; c <= hasta; c += paso) {
						if (!encaja(c) || !acepta(c)) continue;
						if (mejor === null || Math.abs(c - centro) < Math.abs(mejor - centro)) mejor = c;
					}
					if (mejor !== null) return mejor;
				}
				return null;
			};
			const tramo = elegir(vistoEntero);
			if (tramo !== null) return tramo;
			const redondo = elegir(() => true);
			if (redondo !== null) return redondo;
			return Math.round((faltan / resto) / 5) * 5;
		}

		function _resolveKickProgress(li, rewardName) {
			const parsed = _parseKickLiTime(li);
			const campaignName = _findCampaignNameForKickLi(li);
			const campaign = campaignName ? _kickCampaigns[campaignName] : null;

			// Sin campaña del API y con el formato nuevo (que solo dice lo que falta), lo visto
			// sale de la BARRA.
			// Más en NOTAS-DEL-CODIGO.md, nota 97.
			if (!campaign && !parsed.isTotal) {
				const f = _parseKickLiFraction(li);
				if (!Number.isFinite(f) || f <= 0 || f >= 1 || parsed.minutes <= 0) return null;
				const total = _kickTierFromBar(parsed.minutes, f);
				if (total <= parsed.minutes) return null;
				return {
					current: total - parsed.minutes,
					required: total,
					rewardName: rewardName || '',
					// Sin API no hay `image_url`: el modal se cae a la <img> del propio
					// <li>, que es la misma imagen.
					imageUrl: '',
					campaignName
				};
			}

			// `current` = `progress_units` de la campaña (minutos vistos acumulados).
			// Más en NOTAS-DEL-CODIGO.md, nota 98.
			let current = campaign ? campaign.progress_units : 0;

			// Fallback sin API: reconstruir lo visto desde el % visible. Solo aplica
			// al formato viejo, que es el unico que trae total y porcentaje juntos.
			if (!campaign && parsed.isTotal) {
				const pct = _parsePercentFromKickLi(li);
				if (Number.isFinite(pct)) current = Math.round(parsed.minutes * (pct / 100));
			}

			// Total estimado a partir del DOM: directo si el texto es el total, o
			// visto + faltante si el texto es lo que falta.
			const domTarget = parsed.minutes > 0
				? (parsed.isTotal ? parsed.minutes : current + parsed.minutes)
				: 0;

			// El total bueno es el `required_units` del API; el estimado del DOM solo
			// sirve para elegir CUAL de los tiers es este LI.
			// Más en NOTAS-DEL-CODIGO.md, nota 231.
			let candidates = campaign
				? (campaign.rewards || []).filter(r => Number(r.required_units) > 0)
				: [];
			if (rewardName && candidates.length) {
				const byName = candidates.filter(r => r.name === rewardName);
				if (byName.length) candidates = byName;
			}

			let matched = null;
			if (candidates.length === 1) {
				matched = candidates[0];
			} else if (candidates.length > 1 && domTarget > 0) {
				matched = candidates.reduce((best, r) => (
					!best || Math.abs(Number(r.required_units) - domTarget) <
							Math.abs(Number(best.required_units) - domTarget) ? r : best
				), null);
			}

			const required = matched ? Number(matched.required_units) : domTarget;
			if (required <= 0) return null;

			return {
				current,
				required,
				// El nombre del tier tambien sale del API cuando el DOM no lo da: sus
				// clases cambian cada tanto y el selector se queda sin match, y con el
				// tier ya identificado no hace falta el DOM.
				rewardName: rewardName || (matched ? (matched.name || '') : ''),
				imageUrl: matched && matched.image_url ? KICK_CDN_BASE + matched.image_url : '',
				campaignName
			};
		}

		// Mismo techo de altura que createModalContainer, y por lo mismo: aqui la lista de
		// recompensas de una campana grande tambien puede pasar de la ventana.
		function createKickModal() {
			const overlay = document.createElement('div');
			Object.assign(overlay.style, {
				position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
				display: 'flex', alignItems: 'center', justifyContent: 'center',
				padding: '24px', boxSizing: 'border-box',
				backgroundColor: 'rgba(0,0,0,0.6)', zIndex: '999999',
				transition: 'opacity 180ms ease', opacity: '0'
			});
			const box = document.createElement('div');
			Object.assign(box.style, {
				backgroundColor: colors.surface, color: colors.text, borderRadius: '14px',
				padding: '24px 28px', minWidth: 'min(320px, 100%)', maxWidth: '480px',
				maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box',
				boxShadow: '0 8px 32px rgba(0,0,0,0.5)', border: `1px solid ${colors.primary}`,
				fontFamily: 'Inter, system-ui, sans-serif', fontSize: '14px',
				transition: 'transform 180ms ease, opacity 180ms ease',
				transform: 'translateY(8px) scale(0.98)', opacity: '0'
			});
			overlay.appendChild(box);
			return { overlay, box };
		}

		function openKickDropModal(li, rewardName) {
			const progress = _resolveKickProgress(li, rewardName);
			if (!progress) return;
			const remaining = Math.max(0, progress.required - progress.current);
			const pct = progress.required > 0
				? Math.round((progress.current / progress.required) * 100)
				: 0;

			const { overlay, box } = createKickModal();

			// Header con imagen + título + subtítulo "Detalle del drop"
			// (mismo layout que el modal de Twitch).
			const header = document.createElement('div');
			Object.assign(header.style, { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' });
			const liImg = li.querySelector('img');
			const imgSrc = progress.imageUrl || (liImg ? liImg.src : '');
			if (imgSrc) {
				const img = document.createElement('img');
				img.src = imgSrc;
				Object.assign(img.style, {
					width: '56px', height: '56px', borderRadius: '8px', objectFit: 'cover',
					border: `1px solid ${colors.border}`
				});
				header.appendChild(img);
			}
			const titleWrap = document.createElement('div');
			const title = document.createElement('div');
			title.textContent = progress.rewardName || progress.campaignName || t.dropDetails;
			Object.assign(title.style, { fontSize: '16px', fontWeight: '700', color: colors.text });
			titleWrap.appendChild(title);
			const subtitle = document.createElement('div');
			subtitle.textContent = t.dropDetails;
			Object.assign(subtitle.style, { fontSize: '11px', color: colors.gray, marginTop: '2px' });
			titleWrap.appendChild(subtitle);
			header.appendChild(titleWrap);
			box.appendChild(header);

			const lineProgress = document.createElement('div');
			lineProgress.style.marginBottom = '6px';
			lineProgress.innerHTML = `<span style="color:${colors.gray}">${t.progress}:</span> <span style="font-weight:600">${progress.current} / ${progress.required} ${t.minutesShort} · ${pct}%</span>`;
			box.appendChild(lineProgress);

			const lineRemaining = document.createElement('div');
			lineRemaining.style.marginBottom = '12px';
			lineRemaining.innerHTML = `<span style="color:${colors.gray}">${t.timeRemaining}:</span> <span style="font-weight:700;color:${colors.primary}">${formatHoursMinutes(remaining)}</span>`;
			box.appendChild(lineRemaining);

			// Sección "Recompensas:" — espeja a Twitch. En Kick cada tier es una
			// recompensa individual (no hay benefitEdges separados), así que la
			// lista contiene solo el reward del tier hovereado.
			if (progress.rewardName) {
				const rewardsTitle = document.createElement('div');
				rewardsTitle.textContent = `${t.rewards}:`;
				Object.assign(rewardsTitle.style, { color: colors.gray, fontSize: '12px', marginBottom: '4px' });
				box.appendChild(rewardsTitle);
				const ul = document.createElement('ul');
				Object.assign(ul.style, { margin: '0 0 12px 0', paddingLeft: '18px' });
				const liEl = document.createElement('li');
				liEl.textContent = progress.rewardName;
				liEl.style.fontSize = '13px';
				ul.appendChild(liEl);
				box.appendChild(ul);
			}

			const actions = document.createElement('div');
			Object.assign(actions.style, { display: 'flex', justifyContent: 'flex-end', gap: '8px' });
			const closeBtn = document.createElement('button');
			closeBtn.textContent = t.accept || 'OK';
			Object.assign(closeBtn.style, {
				padding: '6px 12px', backgroundColor: colors.surface,
				color: colors.primary, border: `1px solid ${colors.primary}`,
				borderRadius: '6px', cursor: 'pointer', fontWeight: '600'
			});
			const detach = attachDismissHandlers(overlay, () => { closeOverlayAnimated(overlay); });
			closeBtn.onclick = () => { detach(); closeOverlayAnimated(overlay); };
			actions.appendChild(closeBtn);
			box.appendChild(actions);

			document.body.appendChild(overlay);
			// Este modal solo enfoca el boton de cerrar y no tiene bucle de Tab propio
			// (a diferencia de los de input y confirmacion): la contencion del foco la da
			// el inert, que deja sin foco todo lo que hay detras.
			// Más en NOTAS-DEL-CODIGO.md, nota 232.
			try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ }
			requestAnimationFrame(() => {
				overlay.style.opacity = '1';
				box.style.transform = 'translateY(0) scale(1)';
				box.style.opacity = '1';
			});
			setTimeout(() => closeBtn.focus(), 100);
		}

		function attachKickDropTooltipAndModal(li, rewardName) {
			if (!li || li.dataset.dropTooltipAttached === 'true') return;
			li.dataset.dropTooltipAttached = 'true';
			li.style.cursor = 'pointer';
			// El aviso ya no se engancha aqui: lo pinta el motor por delegacion
			// leyendo el `title`, igual que los del panel (ver _initOwnTooltips).
			// Más en NOTAS-DEL-CODIGO.md, nota 233.
			if (rewardName) li.dataset.dropRewardName = rewardName;
			const progress = _resolveKickProgress(li, rewardName);
			if (progress) {
				const remaining = Math.max(0, progress.required - progress.current);
				li.title = `${t.timeRemaining}: ${formatHoursMinutes(remaining)}`;
			}
			li.addEventListener('click', (e) => {
				if (e.target.closest('a, button, input')) return;
				// Si no hay progreso resoluble, dejar pasar el click a Kick en vez de
				// tragarselo con un preventDefault que no abre nada.
				if (!_resolveKickProgress(li, rewardName)) return;
				e.preventDefault();
				e.stopPropagation();
				_hideTip();
				openKickDropModal(li, rewardName);
			});
		}

		// Register progress-data callback for the document-start interceptor
		_onProgressDataReady = _onProgressData;

		// If progress data was already intercepted before load fired, build the map now
		if (_progressInventoryReady && _interceptedAllCampaigns.length > 0) {
			_onProgressData();
		}

		// Register callback so the fetch interceptor (outside load listener) can trigger render
		_onClaimedDataReady = _renderClaimedInventory;

		// If data was already intercepted before load fired, render now
		if (_claimedInventoryReady && _interceptedClaimedCampaigns.length > 0 && _isClaimedPage()) {
			setTimeout(() => _renderClaimedInventory(), 1000);
		}

		// =============================================
		// INVENTORY CLEANUP (cleanInventory)
		// =============================================

		// Localized texts for claimed/unavailable drop detection
		const CLAIMED_TEXTS = [
			"pedido", "claimed", "beansprucht", "réclamé", "resgatado",
			"востребовано", "talep edildi", "受け取り済み", "수령 완료", "odebrano",
			"lunastettu", "đã nhận", "已领取", "تم المطالبة", "दावा किया गया", "diklaim"
		];

		// Localized texts for the "Expired" section heading on the Kick inventory page.
		// Matched case-insensitively against the exact trimmed text of the <h1>.
		const EXPIRED_HEADER_TEXTS = [
			"expiró", "expired", "abgelaufen", "expiré", "expirou", "expirado",
			"scaduto", "истекшие", "süresi dolan", "期限切れ", "만료됨",
			"wygasłe", "vanhentunut", "hết hạn", "已过期", "已過期",
			"انتهت صلاحيته", "समाप्त हो गया", "kedaluwarsa", "หมดอายุ"
		];

		// =============================================
		// DETECCION DEL BOTON DE RECLAMAR (agnostica al idioma)
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 99.
		const CLAIM_BUTTON_TEXTS = ["pedir", "claim"];

		// Se avisa una sola vez por sesion: si el DOM de Kick cambia y la deteccion se
		// vuelve ambigua, queda rastro en consola para ajustarla con el DOM real.
		let _claimAmbiguityWarned = false;

		/**
		 * findClaimButtonInDropItem(item)
		 *
		 * Devuelve el boton de reclamar de un drop, o null si no se puede identificar con
		 * confianza. NO adivina: ante varios candidatos sin senal prefiere no reclamar,
		 * porque un click errado dentro del bucle de auto-claim es peor que no reclamar.
		 */
		// Los botones sobre los que se puede actuar dentro de un drop. Vive aparte porque
		// lo comparten las DOS puertas de entrada al reclamo: la barra completa y, en
		// cerradas, la etiqueta del boton (ver findClaimButtonByLabel).
		function _actionableButtonsIn(item) {
			if (!item) return [];
			return Array.from(item.querySelectorAll('button')).filter(btn => {
				if (btn.disabled) return false;
				if (btn.getAttribute('aria-disabled') === 'true') return false;
				if (btn.dataset.kickInjected === 'true') return false; // botones nuestros (❌)
				return true;
			});
		}

		// EL BOTON QUE SE DECLARA, SIN BARRA QUE LO RESPALDE.
		// Más en NOTAS-DEL-CODIGO.md, nota 100.
		const SEL_CLAIM_PRIMARY = SEL_BOTON_PRIMARIO;

		// Se avisa UNA vez por sesion: un boton en una recompensa de campaña cerrada que
		// no case con ninguna de las dos señales es exactamente el fallo de arriba
		// repitiendose con otra marca, y sin esto vuelve a verse como «no hace nada».
		let _avisoCerradasSinSenal = false;

		function findClaimButtonNoBar(item) {
			const botones = _actionableButtonsIn(item);
			if (botones.length === 0) return null;
			const porEtiqueta = botones.find(btn => btn.matches('[aria-label*="claim" i]'));
			if (porEtiqueta) return porEtiqueta;
			const primario = botones.find(btn => btn.matches(SEL_CLAIM_PRIMARY));
			if (primario) return primario;
			if (!_avisoCerradasSinSenal) {
				_avisoCerradasSinSenal = true;
				console.warn('[Kick Drops] recompensa de campaña cerrada con boton sin señal reconocible:',
					botones.map(b => b.getAttribute('aria-label') || (b.textContent || '').trim()));
			}
			return null;
		}

		function findClaimButtonInDropItem(item) {
			if (!item) return null;

			const candidates = _actionableButtonsIn(item);
			if (candidates.length === 0) return null;

			// 1. aria-label en ingles: la senal verificada (ver nota de arriba). El flag "i"
			//    del selector sustituye al par Claim/claim que se duplicaba antes.
			const labelled = candidates.find(btn => btn.matches('[aria-label*="claim" i]'));
			if (labelled) return labelled;

			// 2. El boton primario de Kick, que no se traduce. Va antes del descarte
			//    porque es una señal positiva y no una deduccion (ver SEL_CLAIM_PRIMARY).
			const primario = candidates.find(btn => btn.matches(SEL_CLAIM_PRIMARY));
			if (primario) return primario;

			// 3. Por descarte: si la barra del drop esta completa y hay un unico boton
			//    accionable, ese es el de reclamar. Es lo que sostuvo el reclamo en
			//    español mientras el criterio 1 fallaba en silencio.
			if (candidates.length === 1) return candidates[0];

			// 4. Respaldo por texto (solo los idiomas verificados en el sitio).
			if (CLAIM_BUTTON_TEXTS.length > 0) {
				const byText = candidates.find(btn => {
					const txt = (btn.textContent || '').trim().toLowerCase();
					return txt && CLAIM_BUTTON_TEXTS.some(ct => txt.includes(ct));
				});
				if (byText) return byText;
			}

			if (!_claimAmbiguityWarned) {
				_claimAmbiguityWarned = true;
				console.warn(
					'[Kick Drops Highlighter] Drop listo para reclamar con',
					candidates.length,
					'botones y ninguna senal reconocible; no se reclama automaticamente.'
				);
			}
			return null;
		}

		/**
		 * claimDropButton(btn, delaySlot)
		 *
		 * Marca y programa el click, escalonado para no disparar N peticiones a la vez.
		 * Devuelve true si programo el click; false si ese boton ya se habia atendido.
		 */
		// Reclamado un drop, el dato que tenemos en memoria dice lo contrario de lo que acaba
		// de pasar: /drops/progress se pidio ANTES y ahi esa recompensa sigue por cobrar.
		// Más en NOTAS-DEL-CODIGO.md, nota 101.
		const PROGRESS_REFETCH_MS = 3000;
		let _progressRefetchTimer = null;

		function _scheduleProgressRefetch() {
			if (_progressRefetchTimer) clearTimeout(_progressRefetchTimer);
			_progressRefetchTimer = setTimeout(() => {
				_progressRefetchTimer = null;
				_fetchClaimedInventory(true);
			}, PROGRESS_REFETCH_MS);
		}

		// ¿LE FALTA AL DROP LA CUENTA DEL JUEGO VINCULADA?
		// Más en NOTAS-DEL-CODIGO.md, nota 102.
		function _faltaVincularCuenta(li) {
			if (!li || !_progressInventoryReady) return false;
			const camp = _fold(_collapse(_findCampaignNameForKickLi(li)).toLowerCase());
			if (!camp) return false;
			const mismas = _interceptedAllCampaigns.filter(c =>
				c && _fold(_collapse(c.name).toLowerCase()) === camp);
			return mismas.length > 0 &&
				mismas.every(c => !!c.connect_url && c.user_app_connected === false);
		}

		// Se dice en consola una vez por campaña: es lo unico que distingue «no reclamo
		// porque falta la cuenta» de «no encontro el boton».
		const _avisadoSinVincular = new Set();

		function claimDropButton(btn, delaySlot) {
			if (!btn || btn.dataset.kickAutoClicked) return false;
			// Sin marcar el boton: cuando vincules la cuenta y llegue el progress nuevo,
			// el siguiente barrido tiene que poder pulsarlo.
			const li = btn.closest('li');
			if (_faltaVincularCuenta(li)) {
				const camp = _findCampaignNameForKickLi(li);
				if (!_avisadoSinVincular.has(camp)) {
					_avisadoSinVincular.add(camp);
					console.log('[Kick Drops] no se reclama', JSON.stringify(_rewardNameOfLi(li)),
						'de', JSON.stringify(camp), ': la campaña pide vincular la cuenta y no lo esta');
				}
				return false;
			}
			btn.dataset.kickAutoClicked = "true";
			setTimeout(() => {
				// Si la casilla se quito entre medias no se pulsa, y se le quita la marca:
				// volver a ponerla tiene que poder reclamarlo. Todas las llamadas salen
				// del barrido, que solo reclama con la casilla puesta.
				if (!cleanExpiredInventoryFlag) { delete btn.dataset.kickAutoClicked; return; }
				btn.click();
				_scheduleProgressRefetch();
			}, delaySlot * 200);
			return true;
		}

		// LO QUE ESCONDE LA CASILLA, con su propia marca. No vale `data-kick-hidden`:
		// esa la usa ademas la rejilla de reclamados para tapar la lista de Kick
		// (_hideKickClaimedBlocks), y devolver todo lo que la lleve al quitar la casilla
		// resucitaria esa lista debajo de la nuestra.
		const CHECKBOX_HIDDEN_ATTR = 'data-kick-hidden-casilla';
		function _hideByCheckbox(el) {
			if (!el || el.hasAttribute(CHECKBOX_HIDDEN_ATTR)) return;
			el.setAttribute(CHECKBOX_HIDDEN_ATTR, '1');
			el.style.display = 'none';
		}
		function _restoreCheckboxHidden() {
			document.querySelectorAll('[' + CHECKBOX_HIDDEN_ATTR + ']').forEach(el => {
				el.removeAttribute(CHECKBOX_HIDDEN_ATTR);
				el.style.display = '';
			});
		}

		/**
		 * cleanInventory()
		 *
		 * Handles auto-claim of completed drops, hiding fully-claimed campaigns,
		 * selective per-campaign hiding via ❌ buttons, and hiding previously deleted campaigns.
		 *
		 * Drop states in Kick inventory:
		 * - In progress: has progressbar[data-state="loading"], shows "63% de 2 h"
		 * - Ready to claim: has progressbar[data-state="complete"] + el boton que devuelve
		 *   findClaimButtonInDropItem() (identificado sin depender del idioma)
		 * - Already claimed: NO progressbar, span text is "Pedido"/"Claimed"
		 *
		 * `type` tiene tres valores y el tercero es nuevo:
		 *   "expired"  -> reclama Y oculta (lo de siempre, en la pestaña de reclamados)
		 *   "claim"    -> reclama y NO oculta nada
		 *   ""         -> ni una cosa ni la otra (checkbox apagado); solo el tooltip
		 *                 de progreso y los ❌ que el usuario ya habia puesto
		 *
		 * El modo "claim" existe por el rediseño: las barras de progreso y el boton de
		 * reclamar se fueron de la pestaña de reclamados —que ahora es solo el
		 * escaparate de lo ya conseguido— a la de campañas. Para que el auto-claim
		 * siga existiendo hay que barrer tambien ahi, pero SIN la parte de ocultar:
		 * esconder campañas abiertas en la pagina de campañas abiertas no es lo que
		 * pide el checkbox, y encima pelearia con el resaltado verde.
		 */
		function cleanInventory(type = "expired", onDone = null) {
			let attempts = 0;
			const maxAttempts = 15;
			const interval = 600;
			// EL MODO SE LEE EN CADA VUELTA, no se fija al arrancar, por lo mismo que la
			// pestaña de abajo: el intervalo vive 9 s y la casilla se puede quitar dentro
			// de esa ventana.
			// Más en NOTAS-DEL-CODIGO.md, nota 234.
			const modo = () => ((type === "expired" || type === "claim") && !cleanExpiredInventoryFlag) ? "" : type;
			// LA PESTAÑA PARA LA QUE SE ARRANCO ESTE BARRIDO.
			// Más en NOTAS-DEL-CODIGO.md, nota 103.
			const tabAlArrancar = _kindOfPath();
			// Se congela con la pestaña, y por el mismo motivo que ella: describe la
			// pagina que se tenia delante al arrancar el barrido.
			const enCerradas = (tabAlArrancar === 'expired');
			let doneCalled = false;
			const finish = () => {
				if (doneCalled) return;
				doneCalled = true;
				if (typeof onDone === 'function') { try { onDone(); } catch (e) { /* ignore */ } }
			};

			const checker = setInterval(() => {
				attempts++;
				const tipo = modo();
				const doClaim = (tipo === "expired" || tipo === "claim");

				// Y se comprueba ANTES de tocar nada: el cambio de pestaña ocurre entre dos
				// vueltas, asi que la primera vuelta de despues tiene que salirse sin haber
				// escondido ni reclamado.
				// Más en NOTAS-DEL-CODIGO.md, nota 235.
				if (_kindOfPath() !== tabAlArrancar) {
					clearInterval(checker);
					finish();
					return;
				}

				// La pestaña /drops/claimed es, ENTERA, lo ya reclamado: no trae ni…
				// Más en NOTAS-DEL-CODIGO.md, nota 104.
				const isTrophyCase = _isClaimedPage() &&
					_dropsQuery('[role="progressbar"]')
						.filter(b => !b.closest('#kick-claimed-inventory')).length === 0;

				// En el escaparate, esconder lo de Kick NO se decide aqui.
				// Más en NOTAS-DEL-CODIGO.md, nota 236.
				const gridPainted = !!document.getElementById('kick-claimed-inventory');
				if (isTrophyCase && !gridPainted) _restoreKickClaimedBlocks();
				const doHide = isTrophyCase ? false : (tipo === "expired");

				// En CAMPAÑAS lo que sobra no es la campaña, es la recompensa que ya
				// cobraste; va por su cuenta y no por `doHide`, que aqui es false a
				// proposito (ver _updateClaimedTilesHidden). Se repite en cada intento
				// porque /drops/progress puede llegar despues del primero.
				_updateClaimedTilesHidden();

				// Hide the whole "Expiró" section (heading + all campaigns under it).
				// Más en NOTAS-DEL-CODIGO.md, nota 237.
				if (doHide) {
					_dropsQuery('h1').forEach((h1) => {
						const text = _fold((h1.textContent || '').trim().toLowerCase());
						if (!text) return;
						if (!EXPIRED_HEADER_TEXTS.some(t => text === _fold(t))) return;
						const section = h1.parentElement;
						if (section) _hideByCheckbox(section);
					});
				}

				// Find all campaign accordion containers in the inventory.
				// Fuera lo que cuelgue de una pestaña oculta: son campañas de otra
				// seccion y reclamar o esconder ahi es actuar sobre lo que el usuario
				// no esta viendo.
				const campaignContainers = _dropsQuery(SEL_SURFACE)
					.filter(n => !_isInHiddenPanel(n));

				if (campaignContainers.length === 0 && attempts >= maxAttempts) {
					clearInterval(checker);
					finish();
					return;
				}

				if (campaignContainers.length === 0) return;

				let claimIndex = 0;

				campaignContainers.forEach(function (container) {
					// Skip containers inside our custom claimed inventory section
					if (container.closest('#kick-claimed-inventory')) return;

					// La unidad de este barrido es el JUEGO, igual que la tarjeta del
					// panel.
					// Más en NOTAS-DEL-CODIGO.md, nota 238.
					if (_isNewCampaignCard(container)) return;

					// Bloque que se esconde al ocultar una campaña: en el DOM viejo el
					// acordeon de Radix que envuelve al juego, y en el nuevo —donde no hay
					// acordeon— el propio grupo, que es este mismo nodo.
					const hideTarget = () => container.closest('[data-orientation="vertical"]') || container;

					// El ❌ ("eliminar del inventario") y el ocultado de lo ya descartado vivian
					// aqui, colgados de la cabecera de cada grupo de Kick.
					// Más en NOTAS-DEL-CODIGO.md, nota 105.
					const dropItems = container.querySelectorAll('li');
					if (dropItems.length === 0) return;

					let allClaimedOrComplete = true;
					let hasClaimableButton = false;

					dropItems.forEach(function (li) {
						const progressBar = li.querySelector('[role="progressbar"]');
						const statusSpan = li.querySelector(SEL_TEXT_SUBTLE);
						const statusText = statusSpan ? statusSpan.textContent.trim().toLowerCase() : '';

						if (progressBar) {
							const state = progressBar.getAttribute('data-state');
							if (state === 'complete') {
								// Ready to claim - auto-click the claim button (deteccion
								// agnostica al idioma, ver findClaimButtonInDropItem)
								const claimBtn = findClaimButtonInDropItem(li);
								if (doClaim) {
									if (claimDropButton(claimBtn, claimIndex)) {
										claimIndex++;
										hasClaimableButton = true;
									}
								}
								// Cuenta como completo para esconder SOLO si se puede
								// cobrar.
								// Más en NOTAS-DEL-CODIGO.md, nota 239.
								if (!claimBtn || _faltaVincularCuenta(li)) allClaimedOrComplete = false;
							} else {
								// loading/indeterminate = in progress
								allClaimedOrComplete = false;
								// Attach hover-tooltip + click-modal showing remaining time…
								// Más en NOTAS-DEL-CODIGO.md, nota 240.
								const rewardName = _rewardNameOfLi(li);
								attachKickDropTooltipAndModal(li, rewardName);
							}
						} else {
							// No progressbar - check if already claimed via text
							const isClaimed = CLAIMED_TEXTS.some(ct => statusText.includes(ct));
							if (isClaimed && doHide) {
								// Hide individual claimed drop items
								_hideByCheckbox(li);
							}
							// Y EN CERRADAS, SIN BARRA, EL BOTON DECIDE SOLO.
							// Más en NOTAS-DEL-CODIGO.md, nota 241.
							if (!isClaimed && doClaim && enCerradas) {
								const btnSinBarra = findClaimButtonNoBar(li);
								if (claimDropButton(btnSinBarra, claimIndex)) {
									claimIndex++;
									hasClaimableButton = true;
									// Queda dicho en consola: es lo unico que distingue
									// «no encontro el boton» de «no llego a mirar».
									console.log('[Kick Drops] cerradas: reclamando',
										btnSinBarra.getAttribute('aria-label') ||
										(btnSinBarra.textContent || '').trim());
								}
							}
							if (!isClaimed) {
								// Unknown state, don't consider fully complete
								allClaimedOrComplete = false;
							}
						}
					});

					// En el escaparate no hay estado que leer: el grupo entero cuenta
					// como reclamado (ver isTrophyCase).
					if (isTrophyCase) allClaimedOrComplete = true;

					// Hide fully-claimed campaigns when checkbox is active
					if (doHide && allClaimedOrComplete && !hasClaimableButton && dropItems.length > 0) {
						const accordion = hideTarget();
						if (accordion && accordion.parentElement) {
							_hideByCheckbox(accordion);
						}
					}
				});

				// Fallback: drops listos para reclamar que quedaron fuera del barrido por
				// contenedor (los que no cuelgan de .bg-surface-base). Se ancla en la barra
				// completa, que no se traduce, en vez de en el texto del boton: ese texto
				// era justo lo que dejaba fuera a todos los idiomas salvo es/en.
				if (doClaim) {
					let fallbackSlot = claimIndex;
					_dropsQuery('[role="progressbar"][data-state="complete"]').forEach(function (bar) {
						// El <li> acota la busqueda a un solo drop. Si no hay <li> se sube al
						// bloque de la campana; ahi puede haber varios botones, y en ese caso
						// findClaimButtonInDropItem se abstiene en vez de arriesgar el click.
						const item = bar.closest('li') || bar.closest('[class*="bg-surface"]');
						if (!item || item.closest('#kick-claimed-inventory')) return;
						// Ni un click dentro de una pestaña escondida: es una campaña que
						// el usuario no esta viendo y el boton podria ni responder.
						if (_isInHiddenPanel(item)) return;
						if (claimDropButton(findClaimButtonInDropItem(item), fallbackSlot)) {
							fallbackSlot++;
						}
					});
				}

				if (attempts >= maxAttempts) {
					clearInterval(checker);
					// Fetch and render claimed inventory section after cleanup finishes
					_fetchClaimedInventory();
					finish();
				}
			}, interval);
		}

		// =============================================
		// RECOMPENSA DIARIA (cofre / daily reward)
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 106.
		let _dailyRewardBusy = false;
		let _dropsReviewInProgress = false;

		// Se llama en cada punto de finalizacion real de la revision de drops.
		function _finishDropsReview() {
			_dropsReviewInProgress = false;
			setTimeout(_checkDailyReward, 1500);
		}

		// El cofre esta en DOS sitios distintos segun el ancho, y no son el mismo nodo:
		// Más en NOTAS-DEL-CODIGO.md, nota 107.
		function _findDailyRewardButton() {
			const iconos = document.querySelectorAll(
				'video[src*="static.kick.com/rewards"], svg path[d^="M6 7.33301"]');
			let navbar = null, fila = null;
			for (const icono of iconos) {
				const b = icono.closest('button');
				// Nuestra propia baldosa lleva el cofre de Kick como imagen: si algun
				// dia lo lleva en SVG, este guardia evita que el script se pulse a si
				// mismo y se quede esperando un dialogo que nadie va a abrir.
				if (!b || b.closest('#kick-drops-panel, #kick-claimed-inventory')) continue;
				if (b.getClientRects().length) return b;
				if (b.getAttribute('aria-haspopup') === 'dialog') navbar = navbar || b;
				else fila = fila || b;
			}
			return navbar || fila;
		}

		// ¿Se puede cobrar la recompensa de hoy?
		// Más en NOTAS-DEL-CODIGO.md, nota 108.
		function _dailyRewardAvailable(btn) {
			if (btn && btn.querySelector('video[src*="static.kick.com/rewards"]')) {
				return !!btn.querySelector('video[src*="reward-available"]');
			}
			return [_dailyWatchChallenge(), ..._eventWatchChallenges()].some((c) => {
				if (!c || c.status !== 'claimable') return false;
				// Y no el de ayer: pasada la ventana, lo que queda en memoria es el reto
				// viejo, y cobrar ahi no cobra nada.
				const ends = Date.parse((c.window && c.window.ends_at) || '');
				return !(Number.isFinite(ends) && ends <= Date.now());
			});
		}

		// El dialogo Radix del cofre reusa el mismo icono (path M6 7.33301) en su header, y
		// desde los eventos lleva ademas el carrusel con el video de cada cofre.
		// Más en NOTAS-DEL-CODIGO.md, nota 109.
		function _getOpenRewardDialog() {
			const dialogs = document.querySelectorAll('div[role="dialog"][data-state="open"]');
			for (const d of dialogs) {
				if (d.querySelector('svg path[d^="M6 7.33301"]') ||
					d.querySelector('[data-carousel-slide] video[src*="static.kick.com/rewards/"]')) {
					return d;
				}
			}
			return null;
		}

		// EL MODAL YA NO TRAE UN SOLO COFRE (2026-10-23).
		// Más en NOTAS-DEL-CODIGO.md, nota 110.
		function _botonesDeReclamar(dialog) {
			return Array.from(dialog.querySelectorAll('button'))
				.filter(b => b.matches(SEL_BOTON_PRIMARIO));
		}

		function _botonHabilitado(b) {
			return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
		}

		// El boton del reto `c`.
		// Más en NOTAS-DEL-CODIGO.md, nota 242.
		function _indiceDiapositiva(dialog, c) {
			const idle = c && c.animations && c.animations.idle_url;
			if (!idle) return -1;
			const slides = dialog.querySelectorAll('[data-carousel-slide]');
			for (let i = 0; i < slides.length; i++) {
				const suyo = Array.from(slides[i].querySelectorAll('video[src]'))
					.some(v => v.getAttribute('src').startsWith(idle));
				if (suyo) return i;
			}
			return -1;
		}

		function _botonDelReto(dialog, c) {
			const botones = _botonesDeReclamar(dialog);
			const i = _indiceDiapositiva(dialog, c);
			if (i >= 0 && botones[i]) return botones[i];
			return botones.find(_botonHabilitado) || botones[0] || null;
		}

		// PONE DELANTE LA DIAPOSITIVA DEL COFRE `i` (pedido el 2026-10-23: pulsar el…
		// Más en NOTAS-DEL-CODIGO.md, nota 111.
		const CARRUSEL_ESPERA_MS = 450;
		function _enfocarDiapositiva(dialog, i) {
			const slides = dialog.querySelectorAll('[data-carousel-slide]');
			const slide = slides[i];
			if (!slide) return;
			const activa = () => Array.from(slides).findIndex(s => s.getAttribute('data-active') === 'true');
			if (activa() === i) return;
			const carrusel = slide.parentElement;
			if (carrusel) {
				try {
					const izquierda = slide.offsetLeft - slides[0].offsetLeft;
					if (typeof carrusel.scrollTo === 'function') carrusel.scrollTo({ left: izquierda, behavior: 'smooth' });
					else carrusel.scrollLeft = izquierda;
				} catch (e) { /* las flechas lo intentan */ }
			}
			let pasos = 0;
			const flechas = () => {
				if (!slide.isConnected) return;
				const ahora = activa();
				if (ahora === i || ahora < 0 || pasos >= slides.length) return;
				const tecla = ahora < i ? 'ArrowRight' : 'ArrowLeft';
				const flecha = dialog.querySelector('button[aria-keyshortcuts="' + tecla + '"]');
				if (!flecha || flecha.disabled) return;
				pasos++;
				try { flecha.click(); } catch (e) { return; }
				setTimeout(flechas, CARRUSEL_ESPERA_MS);
			};
			setTimeout(flechas, CARRUSEL_ESPERA_MS);
		}

		// Pulsa un «Reclamar» del carrusel.
		// Más en NOTAS-DEL-CODIGO.md, nota 243.
		function _pulsarReclamar(dialog, boton) {
			const i = _botonesDeReclamar(dialog).indexOf(boton);
			if (i >= 0 && boton.closest('[hidden]')) _enfocarDiapositiva(dialog, i);
			boton.click();
		}

		// EL AUTOMATICO COBRA TODOS LOS COFRES LISTOS EN LA MISMA APERTURA (2026-11-17).
		// Más en NOTAS-DEL-CODIGO.md, nota 112.
		const COBRO_PASO_MS = 300;
		const COBRO_ESPERA_MAX_MS = 8000;
		const COBRO_ENFOQUE_MAX_MS = 2500;
		const COBRO_RESPIRO_MS = 1500;
		const COBRO_CIERRE_MS = 1800;

		function _cobrarCofresListos(dialog, alTerminar) {
			const pulsados = new Set();
			const tope = _botonesDeReclamar(dialog).filter(_botonHabilitado).length;
			const dialogo = () => _getOpenRewardDialog() || dialog;
			const oculto = (b) => !!b.closest('[hidden]');

			const siguiente = () => {
				if (pulsados.size >= tope) return null;
				const listos = _botonesDeReclamar(dialogo()).filter(b => _botonHabilitado(b) && !pulsados.has(b));
				return listos.find(b => !oculto(b)) || listos[0] || null;
			};

			// Trae a la vista el pie de `boton` y llama a `listo` cuando se ve, o cuando se
			// acaba la espera.
			const traerALaVista = (boton, listo) => {
				if (!oculto(boton)) { listo(); return; }
				const d = dialogo();
				const i = _botonesDeReclamar(d).indexOf(boton);
				if (i >= 0) _enfocarDiapositiva(d, i);
				let esperado = 0;
				const espera = setInterval(() => {
					esperado += COBRO_PASO_MS;
					if (!oculto(boton) || !boton.isConnected || esperado >= COBRO_ENFOQUE_MAX_MS) {
						clearInterval(espera);
						listo();
					}
				}, COBRO_PASO_MS);
			};

			const cobrar = () => {
				const boton = siguiente();
				if (!boton) { setTimeout(alTerminar, COBRO_CIERRE_MS); return; }
				pulsados.add(boton);
				traerALaVista(boton, () => {
					if (!boton.isConnected || !_botonHabilitado(boton)) { cobrar(); return; }
					try { boton.click(); } catch (e) { /* ignore */ }
					console.log('Kick Drops Highlighter: cofre reclamado (' + pulsados.size + ' de ' + tope + ').');
					let esperado = 0;
					const espera = setInterval(() => {
						esperado += COBRO_PASO_MS;
						if (!boton.isConnected || !_botonHabilitado(boton)) {
							clearInterval(espera);
							setTimeout(cobrar, COBRO_RESPIRO_MS);
						} else if (esperado >= COBRO_ESPERA_MAX_MS) {
							clearInterval(espera);
							alTerminar();
						}
					}, COBRO_PASO_MS);
				});
			};
			cobrar();
		}

		// La X: el icono `Cross` del sistema de diseño desde el 2026-11-17 (el mismo que ya
		// se pulsa en la revelacion de /drops/rewards), y el path de antes. Sin ninguna de
		// las dos se cae a Escape, que es por donde se cerraba ese dia: el path viejo ya
		// no estaba y la X nueva no lleva `sr-only`.
		function _closeRewardDialog(dialog) {
			if (!dialog) return;
			let closeBtn = null;
			const xPath = dialog.querySelector('svg[data-ds-icon="Cross"], svg path[d^="M28 6.99204"]');
			if (xPath) closeBtn = xPath.closest('button');
			if (!closeBtn) {
				dialog.querySelectorAll('button').forEach((b) => {
					if (!closeBtn && /close|cerrar/i.test(b.querySelector('span.sr-only')?.textContent || '')) {
						closeBtn = b;
					}
				});
			}
			if (closeBtn) { try { closeBtn.click(); return; } catch (e) { /* ignore */ } }
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		}

		// Aparte del modal, Kick lanza un toast de sonner ("Daily Reward Unlocked!
		// Más en NOTAS-DEL-CODIGO.md, nota 244.
		function _dismissDailyRewardToast() {
			document.querySelectorAll('li[data-sonner-toast]').forEach((toast) => {
				if (!toast.querySelector('svg path[d^="M6 7.33301"]')) return;
				// La X y el primario, en las dos marcas (ver _closeRewardDialog y
				// SEL_BOTON_PRIMARIO). El toast nuevo, si es que cambio, NO se ha visto: solo
				// sale al desbloquearse la recompensa.
				let closeBtn = null;
				const xPath = toast.querySelector('svg[data-ds-icon="Cross"], svg path[d^="M28 6.99204"]');
				if (xPath) closeBtn = xPath.closest('button');
				if (!closeBtn) {
					// Fallback: el ultimo boton que no sea el primario de reclamo.
					const others = Array.from(toast.querySelectorAll('button'))
						.filter(b => !b.matches(SEL_BOTON_PRIMARIO));
					closeBtn = others[others.length - 1] || null;
				}
				if (closeBtn) { try { closeBtn.click(); } catch (e) { /* ignore */ } }
			});
		}

		function _checkDailyReward() {
			if (!cleanExpiredInventoryFlag) return; // atado a "reclamacion automatica"
			if (_dailyRewardBusy) return;
			// Ni el cofre se abre fuera de /drops: seria un modal encima del directo.
			if (!_enDrops()) return;

			// El toast se limpia en cada ciclo, aunque la recompensa ya este reclamada o
			// en cuenta regresiva: puede haber quedado de un reclamo anterior. Va antes
			// del guard de la revision de drops porque cerrarlo no navega ni roba foco.
			_dismissDailyRewardToast();

			// Esperar a que termine la revision de drops (escaneo/navegacion/auto-claim).
			if (_dropsReviewInProgress) return;

			// Y si YA hay un dialogo del cofre abierto, esta vuelta no hace nada: lo
			// normal es que lo hayas abierto tu desde la baldosa, y el automatico
			// pulsaria el mismo boton —que en Radix lo cerraria— para acabar cerrandolo
			// el mismo al no encontrar dialogo. Se espera al siguiente ciclo.
			if (_getOpenRewardDialog()) return;

			// El boton puede no estar: en movil, con el menu de la cuenta cerrado, la
			// fila del cofre no existe todavia. Eso NO es "no hay cofre", asi que aqui ya
			// no se corta: la puerta la decide `_dailyRewardAvailable`, que en ese caso
			// pregunta al reto del dia en vez de al boton.
			const chestBtn = _findDailyRewardButton();
			if (!_dailyRewardAvailable(chestBtn)) return;

			_dailyRewardBusy = true;
			// Mismo camino que el clic en la baldosa, los dos pasos del movil incluidos.
			if (!_openDailyRewardModal()) { _dailyRewardBusy = false; return; }

			let attempts = 0;
			// ~6 s. Eran 3, que bastaban cuando el camino era un solo clic; en movil hay
			// que sumarle abrir el menu y esperar a que React monte la fila.
			const maxAttempts = 24;
			const poll = setInterval(() => {
				attempts++;
				const dialog = _getOpenRewardDialog();
				if (dialog) {
					clearInterval(poll);
					if (_botonesDeReclamar(dialog).some(_botonHabilitado)) {
						_cobrarCofresListos(dialog, () => {
							_closeRewardDialog(_getOpenRewardDialog() || dialog);
							_dismissDailyRewardToast();
							_dailyRewardBusy = false;
							// Lo que hay en memoria es de antes de cobrar: sin releer, la
							// baldosa seguiria ofreciendo el boton y, en movil —donde la
							// puerta es el reto y no el video—, el siguiente ciclo volveria
							// a abrir el menu y el drawer para nada.
							_refetchChallengesSoon();
						});
					} else {
						// Deshabilitado (cuenta regresiva o ya reclamado): cerrar y reintentar luego.
						_closeRewardDialog(dialog);
						_dailyRewardBusy = false;
					}
					return;
				}
				if (attempts >= maxAttempts) {
					clearInterval(poll);
					_closeRewardDialog(_getOpenRewardDialog());
					_dailyRewardBusy = false;
				}
			}, 250);
		}

		// Reclamar el cofre A MANO, desde el boton de su tarjeta en la rejilla.
		// Más en NOTAS-DEL-CODIGO.md, nota 113.
		function _claimDailyRewardNow(reto) {
			if (_dailyRewardBusy) return false;
			const chestBtn = _findDailyRewardButton();
			if (!chestBtn && !document.querySelector(KICK_ACCOUNT_BTN)) return false;

			_dailyRewardBusy = true; // que el ciclo automatico no se meta en medio
			// Por el mismo camino que la baldosa: en movil, por el menu (ver
			// _openDailyRewardModal), para que salga el drawer y no el dialogo de escritorio.
			if (!_openDailyRewardModal()) { _dailyRewardBusy = false; return false; }

			let attempts = 0;
			const maxAttempts = 24; // ~6 s: en movil hay que sumarle abrir el menu
			const poll = setInterval(() => {
				attempts++;
				const dialog = _getOpenRewardDialog();
				if (dialog) {
					clearInterval(poll);
					const claimBtn = _botonDelReto(dialog, reto || _dailyWatchChallenge());
					if (_botonHabilitado(claimBtn)) {
						try { _pulsarReclamar(dialog, claimBtn); } catch (e) { /* ignore */ }
						console.log('Kick Drops Highlighter: recompensa diaria reclamada a mano.');
					}
					_dailyRewardBusy = false;
					_refetchChallengesSoon();
					return;
				}
				if (attempts >= maxAttempts) {
					clearInterval(poll);
					_dailyRewardBusy = false;
				}
			}, 250);
			return true;
		}

		// ABRIR EL MODAL DEL COFRE Y NADA MAS.
		// Más en NOTAS-DEL-CODIGO.md, nota 114.
		const KICK_ACCOUNT_BTN = 'button[data-testid="navbar-account"]';

		// Abre el modal del cofre y NO reclama nada.
		// Más en NOTAS-DEL-CODIGO.md, nota 115.
		function _openDailyRewardModal(reto) {
			const abierto = _abrirModalDelCofre();
			if (abierto && reto) _enfocarCofreAlAbrir(reto);
			return abierto;
		}

		// El modal tarda en montar —y en movil va detras del menu—, asi que se espera a
		// que aparezca CON su carrusel. ~6 s, lo mismo que el reclamo automatico.
		function _enfocarCofreAlAbrir(reto) {
			let intentos = 0;
			const espera = setInterval(() => {
				intentos++;
				const dialog = _getOpenRewardDialog();
				if (dialog && dialog.querySelector('[data-carousel-slide]')) {
					clearInterval(espera);
					const i = _indiceDiapositiva(dialog, reto);
					if (i >= 0) _enfocarDiapositiva(dialog, i);
				} else if (intentos >= 40) {
					clearInterval(espera);
				}
			}, 150);
		}

		function _abrirModalDelCofre() {
			if (_getOpenRewardDialog()) return true;

			const directo = _findDailyRewardButton();
			const visible = (el) => !!(el && el.getClientRects().length);
			const cuenta = document.querySelector(KICK_ACCOUNT_BTN);
			if (directo && (visible(directo) || !visible(cuenta))) {
				try { directo.click(); } catch (e) { return false; }
				return true;
			}

			if (!cuenta) return false;
			try { cuenta.click(); } catch (e) { return false; }

			// Lo que se espera aqui es LA FILA del menu, no cualquier cofre: el boton de
			// escritorio oculto sigue en el DOM y `_findDailyRewardButton` lo preferiria
			// mientras la fila no se pinte. La fila es la que no lleva `aria-haspopup`.
			const filaDelMenu = () => {
				for (const p of document.querySelectorAll('svg path[d^="M6 7.33301"]')) {
					const b = p.closest('button');
					if (b && b.getAttribute('aria-haspopup') !== 'dialog'
						&& !b.closest('#kick-drops-panel, #kick-claimed-inventory')) return b;
				}
				return null;
			};
			let intentos = 0;
			const espera = setInterval(() => {
				intentos++;
				const fila = filaDelMenu();
				if (fila) {
					clearInterval(espera);
					try { fila.click(); } catch (e) { /* si no se deja, no hay nada que hacer */ }
				} else if (intentos >= 20) {
					// ~2 s. Si el menu no trajo la fila, se deja abierto y se calla: el
					// usuario ya lo tiene delante y ahi esta lo que buscaba.
					clearInterval(espera);
				}
			}, 100);
			return true;
		}

		// Volver a pedir /challenges despues de un reclamo, para que la tarjeta pase a
		// "reclamado" —con la ✓ y lo que toco— sin recargar la pagina.
		// Más en NOTAS-DEL-CODIGO.md, nota 245.
		const CHALLENGES_REFETCH_MS = 3000;
		let _challengesRefetchTimer = null;

		function _refetchChallengesSoon() {
			if (_challengesRefetchTimer) clearTimeout(_challengesRefetchTimer);
			_challengesRefetchTimer = setTimeout(() => {
				_challengesRefetchTimer = null;
				// Hay que vaciarlo: _ensureChallenges sale por la puerta de atras si ya
				// hay algo dentro.
				_kickChallenges = null;
				_ensureChallenges();
			}, CHALLENGES_REFETCH_MS);
		}

		// LO QUE SUELTA UN COFRE DE TEMPORADA, DADO POR VISTO (pedido el 2026-11-26).
		// Más en NOTAS-DEL-CODIGO.md, nota 116.
		const DESEMBALADOS_KEY = "kick_drops_unboxed_claims";
		const DESEMBALAR_REINTENTO_MS = 20000;
		const DESEMBALAR_RECIENTE_MS = 5 * 60 * 1000;
		let _desembalandoAhora = false;
		const _desembalarReintentado = new Set();

		function _clavesDesembaladas() {
			try {
				const v = JSON.parse(GM_getValue(DESEMBALADOS_KEY, '[]'));
				return Array.isArray(v) ? v : [];
			} catch (e) { return []; }
		}

		function _apuntarDesembalados(retos) {
			const claves = _clavesDesembaladas();
			for (const c of retos) {
				const k = c.id + '|' + c.claimed_at;
				if (!claves.includes(k)) claves.push(k);
			}
			try { GM_setValue(DESEMBALADOS_KEY, JSON.stringify(claves.slice(-30))); } catch (e) { /* se reintenta la proxima vez */ }
		}

		// El fichero de una miniatura, sin host ni parametros: la misma imagen llega con
		// la URL completa en un sitio y con otra forma en otro.
		function _ficheroDeImagen(url) {
			return String(url || '').split(/[?#]/)[0].split('/').pop() || '';
		}

		function _desembalarPremiosDeCofre() {
			if (!cleanExpiredInventoryFlag || !_kickAuthToken || _desembalandoAhora) return;
			const hechos = _clavesDesembaladas();
			const pendientes = _eventWatchChallenges().filter(c => c && c.id && c.status === 'claimed' &&
				c.claimed_at && !hechos.includes(c.id + '|' + c.claimed_at));
			if (!pendientes.length) return;
			_desembalandoAhora = true;
			const fin = () => { _desembalandoAhora = false; };
			GM_xmlhttpRequest({
				method: 'GET',
				url: KICK_BOXED_URL,
				headers: { 'Accept': 'application/json', 'Authorization': _kickAuthToken },
				onload: function (response) {
					let cajas = null;
					try {
						if (response.status === 200) cajas = JSON.parse(response.responseText)?.data?.rewards;
					} catch (e) { /* abajo */ }
					// Sin respuesta legible no se apunta nada: se reintenta con los retos
					// siguientes.
					if (!Array.isArray(cajas)) { fin(); return; }
					const ganados = new Set(pendientes.map(c => c.winner && c.winner.id).filter(Boolean));
					const imagenes = new Set(pendientes.map(c => _ficheroDeImagen(c.winner && c.winner.thumbnail_url)).filter(Boolean));
					const ids = cajas.filter(x => x && x.id && (
						x.source === 'gamification_reward_chest' ||
						(x.reward_id && ganados.has(x.reward_id)) ||
						imagenes.has(_ficheroDeImagen(x.thumbnail_url))
					)).map(x => x.id);
					if (!ids.length) {
						const recientes = pendientes.filter(c => {
							const k = c.id + '|' + c.claimed_at;
							return !_desembalarReintentado.has(k) &&
								Date.now() - Date.parse(c.claimed_at) < DESEMBALAR_RECIENTE_MS;
						});
						if (recientes.length) {
							recientes.forEach(c => _desembalarReintentado.add(c.id + '|' + c.claimed_at));
							setTimeout(() => { fin(); _desembalarPremiosDeCofre(); }, DESEMBALAR_REINTENTO_MS);
							return;
						}
						// Nada en caja: ya lo desembalaste tu, o Kick no lo guardo ahi.
						_apuntarDesembalados(pendientes);
						fin();
						return;
					}
					GM_xmlhttpRequest({
						method: 'POST',
						url: KICK_UNBOX_URL,
						headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'Authorization': _kickAuthToken },
						data: JSON.stringify({ ids }),
						onload: function (r) {
							if (r.status >= 200 && r.status < 300) {
								_apuntarDesembalados(pendientes);
								console.log('Kick Drops Highlighter: premio de cofre de temporada dado por visto (' +
									ids.length + ', ' + pendientes.map(c => c.name).join(', ') + ').');
							} else {
								console.warn('Kick Drops Highlighter: Kick no acepto marcar el premio del cofre como visto (' +
									r.status + '). Se queda en caja hasta que entres en Recompensas.');
							}
							fin();
						},
						onerror: fin
					});
				},
				onerror: fin
			});
		}

		// =============================================
		// CICLO DE VIDA / INICIALIZACION
		// =============================================
		// Más en NOTAS-DEL-CODIGO.md, nota 117.
		function _claimedPageWork() {
			cleanInventory(cleanExpiredInventoryFlag ? 'expired' : '', _finishDropsReview);
			_renderClaimedInventorySoon();
			// El mismo vigilante que en las pestañas que marcan: aqui lo que se repone es
			// la rejilla (ver _startRepaintObserver).
			_startRepaintObserver();
		}

		// La rejilla necesita DOS cosas que llegan cuando quieren: la respuesta de
		// /drops/progress y un grupo de Kick del que colgarse.
		// Más en NOTAS-DEL-CODIGO.md, nota 118.
		const CLAIMED_GRID_TRIES = 12;
		const CLAIMED_GRID_POLL_MS = 1000;

		function _renderClaimedInventorySoon(tries = 0) {
			// DOS MOTIVOS PARA NO PINTAR, Y SOLO UNO ES DEFINITIVO.
			// Más en NOTAS-DEL-CODIGO.md, nota 119.
			if (!_isClaimedPage()) return;
			if (!_claimedTabIsFront()) {
				if (tries < CLAIMED_GRID_TRIES) {
					setTimeout(() => _renderClaimedInventorySoon(tries + 1), CLAIMED_GRID_POLL_MS);
				}
				return;
			}
			if (_claimedInventoryReady) _renderClaimedInventory();
			else _fetchClaimedInventory();
			if (document.getElementById('kick-claimed-inventory')) return;
			if (tries >= CLAIMED_GRID_TRIES) return;
			setTimeout(() => _renderClaimedInventorySoon(tries + 1), CLAIMED_GRID_POLL_MS);
		}


		function waitForDropsFunction() {
			// La ruta se guarda NORMALIZADA y tal cual esta, sin traducirla a una
			// canonica: antes se reescribia a "/drops/all-campaigns" o
			// "/drops/inventory", y con tres rutas nuevas esa traduccion haria que
			// onUrlChange viera un cambio de pagina que no hubo (o al contrario).
			actualPath = _normalizePath(location.pathname);

			// Build the floating panel
			const resultsContainer = buildPanel();

			// Marca el inicio de la revision de drops; el cofre esperara a que termine.
			_dropsReviewInProgress = true;

			// ---------------------------------------------
			// AQUI YA NO SE CAMBIA DE PESTAÑA
			// ---------------------------------------------
			// Más en NOTAS-DEL-CODIGO.md, nota 120.
			const tab = _isClaimedPage() ? 'claimed'
				: _isComingSoonPage() ? 'comingSoon'
				: _isCampaignsPage() ? 'campaigns'
				: _isExpiredPage() ? 'expired'
				: null;
			console.log('[Kick Drops] pestaña:', tab || 'DESCONOCIDA', location.pathname);

			if (tab === 'claimed') { _claimedPageWork(); return; }
			// UNA PESTAÑA QUE NO CONOCEMOS NO SE ESCANEA.
			// Más en NOTAS-DEL-CODIGO.md, nota 121.
			if (!tab) {
				_dropsScanDone = true;
				_updateApiLoadingBanner();
				_ensureProgressData();
				_finishDropsReview();
				return;
			}
			_startDropsPolling();
		}

		// Colapsa todos los acordeones de campaña que esten abiertos para que la
		// lista de /all-campaigns arranque compacta.
		// Más en NOTAS-DEL-CODIGO.md, nota 246.
		function collapseAllCampaignAccordions() {
			// querySelectorAll deduplica aunque un boton matchee ambos selectores.
			// Acotado al area de drops: esto CLICKEA, y fuera de ahi hay acordeones de
			// Kick que no son nuestros (ver _dropsRoot).
			const openButtons = _dropsQuery(
				'button[data-radix-collection-item][data-state="open"], ' +
				'[data-orientation="vertical"] button[data-state="open"][aria-expanded="true"]'
			);
			openButtons.forEach(btn => {
				try { btn.click(); } catch (e) { /* ignore */ }
			});
		}

		// Cierre de la revision cuando NO hay que volver a la pestaña de reclamados.
		// Más en NOTAS-DEL-CODIGO.md, nota 122.
		function _finishReviewOutsideClaimed() {
			if (_isCampaignsPage() || _isExpiredPage()) {
				cleanInventory(cleanExpiredInventoryFlag ? 'claim' : '', _finishDropsReview);
			} else {
				_finishDropsReview();
			}
		}

		// Escanea la pestaña que hay delante y cierra la revision. Ya no hay parada
		// de recorrido que distinguir: se quito el recorrido (ver waitForDropsFunction).
		function _startDropsPolling() {
			// Empieza un escaneo: el panel vuelve a ser provisional. Se pone aqui y no al
			// arrancar el script porque esto se puede repetir sin recargar.
			_dropsScanDone = false;
			_updateApiLoadingBanner();
			let attempts = 0;
			const maxAttempts = 10;
			let waitForDrops = setInterval(() => {
				// Si te fuiste de /drops a media busqueda, no se escanea la pagina a la que
				// llegaste: su <main> pasaria por el ambito de drops (ver _dropsRoot).
				if (!_enDrops()) {
					clearInterval(waitForDrops);
					_dropsScanDone = true;
					_finishDropsReview();
					return;
				}
				let found = 0;
				const seenTitlesLocal = new Set();

				// Kick campaign detection: look for accordion items with game names
				// Try multiple selector strategies for Kick's DOM
				const campaignNodes = _dropsQuery(
					'[data-orientation="vertical"] [data-state], ' +
					'[data-orientation="vertical"] button, ' +
					SEL_SURFACE
				);

				campaignNodes.forEach((node) => {
					// Sin el filtro de pestaña oculta esta cuenta se falsea sola: en…
					// Más en NOTAS-DEL-CODIGO.md, nota 247.
					if (_isInHiddenPanel(node)) return;
					const gameNameEl = _gameNameElOf(node);
					if (!gameNameEl) return;
					const text = gameNameEl.textContent.trim().toLowerCase();
					// El mismo criterio que el escaneo, negativas incluidas.
					// Más en NOTAS-DEL-CODIGO.md, nota 123.
					if (!_matchesKeywords(text)) {
						if (_hasNegativeKeyword(text)) return;
						if (!_apiEntryForCard(text)) return;
					}
					if (seenTitlesLocal.has(text)) return;
					seenTitlesLocal.add(text);
					found++;
				});

				if (found >= 1) {
					clearInterval(waitForDrops);
					// Lo que el panel vaya a decir ya esta decidido: fuera el cartel.
					_dropsScanDone = true;
					_updateApiLoadingBanner();
					// El escaneo va acotado: el intervalo ya esta cortado, asi que una
					// excepcion aqui —leyendo una forma de DOM que no esperabamos— se
					// llevaria por delante todo lo que viene despues, incluido el
					// auto-claim. Se anota el fallo y se sigue.
					try {
						highlightAndLinkDrops();
						_updateAllCardsWithDropNames();
						// Los badges ya estan puestos, ahora se pide lo que falta para
						// marcar los que ya estan reclamados; al llegar se repintan solos.
						_ensureProgressData();
					} catch (e) {
						console.warn('[Kick Drops] Fallo al escanear', location.pathname, e);
					}
					// Kick repinta la lista cuando pulsas uno de sus chips de juego, y el
					// marcado no sobrevive: hay que reponerlo.
					_startRepaintObserver();
					// El colapso solo en la pestaña de campañas, que es la unica con
					// acordeones que abrir. Antes habia aqui una segunda condicion, "no
					// colapses si venimos de ver un drop concreto", que ya no existe
					// porque esa navegacion no sobrevivia a la recarga de la pestaña.
					if (_isCampaignsPage()) {
						// Pequeno delay para que se asienten las mutaciones de DOM del
						// escaneo (ids/badges) antes de togglear los acordeones.
						setTimeout(collapseAllCampaignAccordions, 150);
					}
					// Escaneo terminado -> auto-claim y despues el cofre.
					_finishReviewOutsideClaimed();
				} else {
					attempts++;
					// Este contador de puntos se escribe en el contenedor de resultados,
					// que es display:none, asi que NO SE VE.
					// Más en NOTAS-DEL-CODIGO.md, nota 248.
					const resultsContainer = document.getElementById("kick-drops-results");
					if (resultsContainer && !resultsContainer.querySelector('#searching-status')) {
						const el = document.createElement("div");
						el.id = "searching-status";
						resultsContainer.appendChild(el);
					}
					const searchEl = document.getElementById("searching-status");
					if (searchEl) {
						searchEl.textContent = `${t.searching}${".".repeat(attempts)}`;
					}
					if (attempts >= maxAttempts) {
						clearInterval(waitForDrops);
						if (searchEl) searchEl.remove();
						// Se acabo de buscar: el cartel naranja se va y deja hablar a las
						// solapas, que es lo que de verdad explica que no haya nada.
						_dropsScanDone = true;
						_updateApiLoadingBanner();
						// Al RENDIRSE si hay que pintar el panel, y eso es otra cosa que…
						// Más en NOTAS-DEL-CODIGO.md, nota 249.
						_rerenderPanes();
						// Sin campañas que casen con las keywords, pero el auto-claim
						// corre igual: reclama lo que tengas hecho, no lo que casa con
						// una keyword. Ahi termina la revision.
						_finishReviewOutsideClaimed();
					}
				}
			}, 500);
		}


		// =============================================
		// URL CHANGE OBSERVER (SPA navigation)
		// =============================================

		let actualPath = "";

		function _salirDeDrops() {
			const panel = document.getElementById("kick-drops-panel");
			if (panel) panel.style.display = "none";
			stopNotificationSound();
			_hideTip();
			_soltarScrollSostenido();
		}

		function _volverADrops() {
			const panel = document.getElementById("kick-drops-panel");
			if (panel) panel.style.display = "flex";
			updateNotificationTitleAndSound();
		}

		function onUrlChange(callback) {
			const pushState = history.pushState;
			const replaceState = history.replaceState;

			history.pushState = function () {
				pushState.apply(history, arguments);
				callback();
			};
			history.replaceState = function () {
				replaceState.apply(history, arguments);
				callback();
			};

			window.addEventListener("popstate", callback);
		}

		onUrlChange(() => {
			const newPath = _normalizePath(location.pathname);
			if (newPath !== actualPath) {
				const veniaDeFuera = !_enDrops(actualPath);
				actualPath = newPath;
				// Lo primero, recoger lo de la pestaña que se deja: la rejilla y los
				// bloques que escondio. Va ANTES del reparto porque lo que se haga a
				// continuacion tiene que encontrar la pagina como la dejo Kick.
				_tearDownClaimedGrid();
				// Fuera de /drops (un canal, el inicio): el panel se esconde y el pitido
				// se calla. No se desmonta nada: al volver se enseña tal cual, y una
				// pestaña que se escanea lo rehace de todos modos.
				if (!_enDrops(newPath)) { _salirDeDrops(); return; }
				if (veniaDeFuera) _volverADrops();
				// Este camino SI corre: cambiar de pestaña en Kick no siempre recarga la
				// pagina, y cuando no lo hace es esto lo unico que vuelve a escanear.
				// Más en NOTAS-DEL-CODIGO.md, nota 250.
				if (_isClaimedPage(newPath)) {
					// Revision de drops del inventario; el cofre espera a que termine.
					// Va por _claimedPageWork y no por cleanInventory a secas para que
					// volviendo a mano a reclamados la rejilla se pinte igual: es el
					// unico sitio que la reintenta hasta que la SPA monta el panel.
					_dropsReviewInProgress = true;
					_claimedPageWork();
				} else if (_kindOfPath(newPath)) {
					// Campañas, proximas y cerradas: las tres se escanean igual, y la
					// ruta es la que decide de que color se marca (ver _routeStatus).
					waitForDropsFunction();
				}
			}
		});

		// Start
		waitForDropsFunction();
		_startCanalesEnDirecto();

		// Recompensa diaria (cofre): el chequeo al cargar NO se agenda con un timeout
		// ciego, sino que lo dispara _finishDropsReview() cuando termina la revision de
		// drops (ver waitForDropsFunction / _startDropsPolling).
		// Más en NOTAS-DEL-CODIGO.md, nota 251.
		setInterval(_checkDailyReward, 3 * 60 * 1000);

		// Auto-refresh every 15 minutes. Solo en /drops: si te fuiste a un canal sin
		// recargar, recargar aqui cortaba el directo (ver _enDrops).
		setInterval(() => {
			if (!_enDrops()) return;
			location.reload();
		}, 15 * 60 * 1000);
	});
})();
