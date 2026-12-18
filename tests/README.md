# Arnés de regresión

Arranca **el userscript de verdad** dentro de jsdom, sobre un DOM de Kick, y comprueba lo
que deja pintado: los ids `drop-match-*`, el color del borde, las tarjetas del panel, los
botones que pulsa. Se miran **efectos observables**, los que ve el usuario, y no
funciones internas: así un refactor no rompe los tests y un cambio de comportamiento sí.

No hay framework. Cada test es un fichero que se ejecuta solo, imprime lo que encontró y
termina en un veredicto —`TODO OK` / `todo en verde` o la lista de `FALLOS`— **con el código
de salida a juego**: 1 si falla algo. Hasta el 2026-09-26 no era así: diecisiete imprimían
`FALLOS` y salían en 0 igual, y cuatro no tenían veredicto y solo se leían, así que un bucle
que mirara el código de salida los daba por buenos pasara lo que pasara. Al revisar una
suite, lo que cuenta es ese código; y si se busca en las salidas, la palabra es `FALLOS`
(y `FALLA` en los que listan comprobación a comprobación), no solo una de las dos.

## Correr

```sh
cd tests
npm install          # solo jsdom
node test-chips-share.js
```

Cada test tarda entre 15 y 30 s: el script espera a que el DOM se asiente y los tiempos
son reales, no simulados. `waitMs` en cada test es lo que hay que subir si algo sale vacío.

El arnés **cierra la ventana de jsdom** en cuanto tiene el informe. Hace falta para que el
proceso termine: el script deja intervalos puestos y jsdom los mantiene vivos, así que un
test que ya imprimió «TODO OK» se quedaba corriendo para siempre. No se veía como un fallo
sino como lentitud —el 2026-08-22 había catorce procesos de esta sesión a la vez, el más
viejo de hora y media, peleándose por la CPU con el que se acababa de lanzar—. La
excepción es `dejarAbierta: true`, para el único informe que trae un gancho **vivo** —la ×
de la racha, que se pulsa después de recibirlo—: ahí no se puede cerrar, y el test que la
pide tiene que salir él mismo.

## Qué cubre cada uno

| Test | Qué vigila |
|---|---|
| `test-centro-de-recompensas.js` | Drops en el **Centro de recompensas** (`/rewards-hub/drops`, 2026-12-17), con tres grupos reales de ese día y la API de esas tres campañas: el `@match` cubre las tres pestañas; abiertas en verde y la cerrada en rojo por el estado que da la API a cada grupo; sin API, solo lo que lleva «Participar»; la entrada por una ruta vieja de `/drops` que salta con `replaceState`; el clic en una cerrada que el filtro de Kick esconde marca «Caducado» y solo esa casilla, deja el filtro cerrado y hace scroll a ella, y si ya se ve no toca el filtro; con la casilla, el «Pedir» real de una cerrada se pulsa; una cerrada cobrada entera sigue en cerradas (con el aviso de inventario apagado como control de que el progreso llegó); y desde Inventario el clic en una tarjeta pulsa la pestaña Drops y deja el destino apuntado |
| `test-centro-dialogo-y-cofre.js` | Lo que el **Centro de recompensas** rompió sin que se viera: el directo del diálogo «Detalles» se consulta solo si el grupo cuyo botón lo abrió (por su `aria-controls`, que es el `id` del diálogo) está abierto, con API y sin ella; un diálogo sin `id` no consulta; el cobro automático no pulsa el avatar de la cuenta ni la fila del cofre aunque esté el menú de móvil; el clic en la banda de un cofre lleva al Resumen; y sin número de racha el medidor no ofrece el ↻, que abría un modal que ahí no existe. Control negativo con `KICK_SCRIPT` sobre una copia sin el arreglo: falla en los cinco |
| `test-sesion-tardia.js` | En el Centro la página ya no pide `/drops/progress`: lo pide el script con la sesión que copia de las peticiones de Kick. Si la sesión llega cuando el arranque ya se rindió (a los 14 s), se pide entonces una vez y el aviso de «sin inventario» se apaga; con la sesión al cargar hay una sola petición, y sin sesión ninguna y el aviso sigue. Sirve el inventario por `progresoGM` del arnés, la vía del script. Control negativo con `KICK_SCRIPT` sobre una copia sin el arreglo: falla en A |
| `test-campaigns.js` | La página con una campaña **abierta** de verdad: verde, título con estudio, la fecha de la tarjeta y no la del párrafo de la pestaña, y la copia oculta sin filtrarse |
| `test-campanas-dom-nuevo.js` | La pestaña de campañas con el DOM de **septiembre** (tokens `bg-surface-bg-*`), que hasta aquí solo se probaba en reclamados y cerradas: tres grupos a la vez, uno con las doce recompensas reclamadas —con la casilla se van sus baldosas y su «Recompensas disponibles», el grupo del juego se queda—, el emote y el emblema de las campañas de KICK con su coste en el panel y el ⏱ de lo más caro en la página, los filtros por juego de Kick **a la vista** en esta pestaña, y sin API el tramo reconstruido desde barras casi a cero (`0.0013333` → 1500 min, no 1501). Pasa con el script de hoy: es un guardarraíl, con sensibilidad comprobada contra una copia sin las clases nuevas y otra sin el redondeo a múltiplos de 5 |
| `test-campanas-reclamado-a-medias.js` | La sub-campaña reclamada **a medias** en el DOM de septiembre (Starseries, 5 tickets «Pedido» y 6 en curso): con la casilla se van los cinco y solo ellos, «Recompensas disponibles» se queda, la marca es «⏱ 28h 2m» (el ticket de 35 h), y con la API diciendo que no hay nada cobrado no se esconde nada —el «Pedido» de la baldosa no decide—. Sin API, el aviso repite el texto de Kick y el modal del ticket de 10 h dice `417 / 600 min` —lo visto es el tramo menos lo que Kick dice que falta, para que el «3h 3m» coincida con su baldosa—: es la barra más alta (70 %), y contra la 1.3.21 salía `422 / 605` porque se dividía por 1 − f el minuto que Kick redondea hacia arriba |
| `test-volcados-2026-09-26.js` | Las **cinco pestañas** con el DOM del 2026-09-26, leídas de `docs/dom-*-2026-09-26.html` tal cual con `panelesDeVolcado` —sin copia recortada—, así que cada una trae también los paneles que Kick deja montados y ocultos. Campañas: los cuatro juegos en verde, nada marcado en los paneles ocultos, «Conectar» clonado al pie donde lo hay, y la casilla reclamando la única recompensa pendiente. Próximas: «Just Chatting» en azul por su estudio, sin plazo, y «Return Of The King» sin marcar porque sin API el nombre de su campaña no cuenta. Cerradas: tres en rojo y el cobro de lo ya desbloqueado. Reclamados con datos y la casilla puesta: la página se queda como la sirve Kick —sin rejilla propia, los siete bloques y su filtro a la vista, nada marcado— (hasta el 2026-12-17 se comprobaba lo contrario, la rejilla del script encima). Rewards: sin clasificar. Es un guardarraíl; contra 1.3.22 fallan solo las dos comprobaciones del traslado al pie |
| `test-botones-al-pie.js` | En escritorio, los botones de la cabecera de la tarjeta al pie junto a «Más detalles»: el «Participar» de abajo es el de Kick y no se duplica, «Conectar» se clona con su mismo destino y `max-lg:hidden`, la cabecera queda con `lg:hidden`, y el clon vuelve —uno— cuando React repinta el pie. jsdom no hace media queries, así que se comprueba lo que el script declara; y el abrir en pestaña nueva no tiene test porque jsdom no genera clics `isTrusted` |
| `test-ficha-idiomas.js` | «Saber más» en los 16 idiomas, con el i18n real y las propias funciones del script: la ficha trae la fila **Idiomas** contada de `Object.keys(i18n)` —etiqueta en los 16, traducida y con los dos puntos de «Autor»—, ninguna descripción termina ya en «16 idiomas.», y el agrupado de dos en dos no deja una frase sola al final (el control, sin la guarda, la deja en 15 idiomas). Y abre la ficha de verdad: dice `Idiomas:16` |
| `test-progreso-campanas.js` | El progreso en la pestaña de campañas: el aviso al apuntar y el modal al pulsar, en los dos tramos; el `title` guardado y devuelto; los chips y la marca ⏳ que sobreviven a que llegue `/drops/progress`; el tramo elegido por NOMBRE y no por cercanía de minutos; y el respaldo que reconstruye el progreso **sin API**, desde la barra |
| `test-cierre-y-tiempo-en-dias.js` | Desde 24 h el tiempo va **con días** —«Tiempo restante: 6d 13h 22m» en el aviso y en el modal, «cierra en 2 d 15 h · te faltan 1d 11h» en la urgencia— y el 🎁 de la urgencia cuenta solo lo que cierra en ese plazo, no lo ganado en otra campaña de la misma tarjeta que cierra dentro de un mes |
| `test-reclamacion-automatica.js` | Que se pulse el botón «Claim» de la tarjeta, y sólo con la casilla marcada: encendida, apagada y **marcada a mitad de sesión** (el fallo del 2026-08-22, que sólo reclamaba al recargar) |
| `test-ocultar-reclamado.js` | Que la recompensa ya reclamada desaparezca de la página con la casilla marcada, y **sólo esa**: la del mismo fixture sin reclamar se queda (la baldosa pelada es idéntica, así que decidirlo por la forma del DOM fallaría), la casilla apagada no esconde nada, y marcarla a mitad de sesión también esconde |
| `test-comingsoon.js` | Resaltado azul en `/drops/coming-soon`, y que su 🔗 enlace a **esa** pestaña y no a la de abiertas |
| `test-api-panel.js` | Las tres secciones llenas desde la API, sin duplicar lo escaneado, y el 🔗 de una próxima compartida **desde abiertas** |
| `test-panel-vacio.js` | Cuatro rutas sin campañas: el panel no se queda mudo —cada solapa trae tarjetas o el «✓ No se encontraron…», y las tres cuentas—, las dos cerradas de la API salen por cualquier pestaña, y GTA, sin imagen de categoría, cae a la de su recompensa. Esos dos últimos no se medían: el test leía `paneMessage` y `expiredImgs`, que el harness no devolvía, y como no tenía veredicto nadie lo vio. Sensibilidad comprobada contra una copia sin esa caída de imagen: falla solo la comprobación de GTA |
| `test-chips-share.js` | El caso real: `rage` dentro de «averageaden» tiene que sacar su etiqueta; 🔗 solo en abiertas |
| `test-cartel-buscando.js` | El cartel naranja del panel, mirado **a mitad de vuelo**: visible mientras busca, fuera al acabar |
| `test-expired.js` | La ruta `/drops/expired` con su DOM real: las cerradas que casan van en **rojo** |
| `test-cambio-pestana.js` | Navegando de verdad (pushState): que se marque al **llegar** a cerradas y a abiertas, y que enfoque una **sub-campaña** |
| `test-foco-en-la-pagina.js` | Estando YA en la pestaña: cada tarjeta deja **su propio título** arriba —no el bloque que lo contiene— y no cambia de pestaña |
| `test-foco-entre-pestanas.js` | Pulsar una tarjeta de otra pestaña: ida (destino guardado + pestaña correcta) y vuelta (scroll + destino consumido), en cerradas y en próximas |
| `test-foco-mismo-juego.js` | Que la búsqueda por nombre **no cruce de pestaña**: con el grupo «Rust» delante en abiertas, próximas y reclamados, pulsar otra campaña de Rust lleva a **su** pestaña en vez de enfocar el grupo que hay aquí. Con control positivo: dentro de su propia pestaña, la sub-campaña se sigue encontrando por nombre |
| `test-fuera-del-dom.js` | Que **solo** se lea dentro del `<main>` de drops: con las tres pestañas vacías, ni la barra lateral en el panel ni una marca fuera |
| `test-casa-por-la-campana.js` | La campaña que casa por algo que la fila no enseña: se marca, dice por qué, avisa, y no se borra al añadir otra keyword — con el cruce exacto y la negativa mandando |
| `test-boton-recargar-no-borra.js` | Que «Recargar drops» **no** vacíe los avisos —con la lista vacía, el siguiente escaneo re-alerta todo lo que casa— y que «Restablecer alertas» sí, pero **solo tras confirmar**: con «No» no se borra nada. Lee el almacén con el gancho vivo `botones` del arnés |
| `test-foco-panel-tras-pestana.js` | Que al llegar desde una tarjeta del panel el panel abra su solapa y marque esa tarjeta —aunque haya avisos que se lo llevarían a 🔔—, también cuando la tarjeta de llegada se titula distinto («KICK - 11 expired drops» → «KICK»); y que sin la marca de «vino del panel» no se marque nada. El desplazamiento no se mide: jsdom no hace layout |
| `test-racha-diaria.js` | El recordatorio del cofre diario: sale sin empezar y a medias, calla cumplido / con `status` desconocido / con otro tipo de reto, y la × lo silencia solo hasta mañana |
| `test-cofre-evento.js` | Los cofres de **evento** (2026-10-23, «Trick or Treat») y el modal en carrusel: con el reto del evento primero en la API la racha sigue midiendo el diario, la banda informativa del evento sale en 🔔 pegada al medidor con su nombre y sus minutos —también sin `active_period`, en los dos órdenes—, un diario marcado `featured` no sale como evento, el automático cobra el diario aunque el primer «Reclamar» sea el del evento, deshabilitado, y pulsar la banda del evento deja delante la diapositiva de ESE cofre (el arnés imita las flechas del carrusel de Kick, que mueven `data-active` y el `hidden` de los pies). Los casos de la baldosa del cofre se fueron con la rejilla de Reclamados el 2026-12-17 |
| `test-recargas-y-cofre-semanal.js` | Dos cosas del 2026-12-01, con las respuestas medidas ese día. **Las recargas**: el rayo del medidor lleva la cifra de `recharge.balance` pegada a «Racha xN» y su aviso, queda guardada con la racha y se pinta desde lo guardado de hoy (no de ayer); con saldo 0 sale igual, y por la ruta vieja, que no las trae, no sale. **El semanal** («Weekly Reward», `recurrence: "weekly"`, 600 min): tiene su banda con el reinicio en días aunque su cofre fuera el del diario —no depende del vídeo—, y con el diario re-vestido (otra animación) y un evento sin destacar delante en la API, el medidor mide el que dice `contributes_to_streak: true`. Con el script publicado (1.3.38) falla en doce comprobaciones: en el último caso el medidor medía el evento (20/180) |
| `test-cofre-modal-2026-11-17.js` | El modal del cofre con los botones del **sistema de diseño** de Kick (2026-11-17): los «Reclamar» ya no llevan `bg-primary-base` sino `data-variant="primary"`, y la X es el icono `Cross`. El marcado es el esqueleto del modal real de ese día con los dos cofres listos. El automático con el diario listo y el evento no cobra el diario (pie oculto: trae su diapositiva) y cierra por la X nueva; con **los dos listos los cobra los dos en la misma apertura** —el que se ve primero y el otro cuando Kick quita el pie cobrado, que el arnés simula— y relee el reto DESPUÉS del último cobro (por su hora: lo pintado no distingue, el arnés ya sirve los cobrados desde el arranque). Contra 1.3.34 fallan los dos; una copia que cobra uno por vuelta y otra sin la relectura fallan cada una lo suyo. Los dos casos del botón de la baldosa —reclamar a mano el suyo y no tomar otro diálogo por el cofre— se fueron con la rejilla de Reclamados el 2026-12-17 |
| `test-cofre-movil.js` | El cofre cuando Kick lo baja al menú de la cuenta, que en móvil es el único sitio donde está: que el **automático**, con el menú **cerrado** —donde la fila no existe—, da los dos pasos (avatar, esperar a que React la monte, pulsarla) y cobra cuando el reto está `claimable`, y que a medias no toca nada. Los casos de la baldosa se fueron con la rejilla de Reclamados el 2026-12-17 |
| `test-grupo-sin-estudio.js` | El grupo cuyos dos `<p>` traen el contador: su título sale sin estudio, y el gemelo de la API se va **solo si es 1:1** |
| `test-badges-proximas.js` | Los badges de recompensa en **próximas** —lo que reparte y lo que cuesta— y que ahí NO salga la línea de urgencia; abiertos conserva las dos |
| `test-proximas-sin-regalo.js` | Una campaña **próxima** no lleva 🎁 aunque `/drops/progress` la dé por ganada —por la propia edición o por los ids de una anterior, los dos a la vez—; la misma campaña en abiertos sí lo lleva. Contra 1.3.26 falla |
| `test-panel-bajo-modales.js` | El panel se mete **debajo** del modal abierto de Kick: 9999 antes, una capa por debajo del modal (600 con el 601 medido el 2026-10-15) y 9999 al cerrarse; el centro de OneTrust montado y oculto no lo mueve. Y los **menús** de Radix —el de la cuenta, el de KICKs: popper con `z-dropdown` 701— lo dejan en 700; un tooltip (`delayed-open`) por debajo de eso no cuenta. Con la barra de Kick (`nav.z-navbar` a 301) el panel vive en **300** —el menú móvil y la búsqueda móvil cuelgan de barras a 301 y 402—, y sigue en 300 cuando la búsqueda móvil **desmonta** esa barra (opción `quitar` del arnés): la base se recuerda. Contra 1.3.26 falla la foto con el modal, contra 1.3.28 la del menú y la de la barra, y contra una copia sin la memoria, la de la búsqueda |
| `test-cerrar-reclamado-recompensas.js` | El «¡Reclamado!» a pantalla completa de `/drops/rewards` se cierra solo con la casilla puesta: su botón con el icono `Cross` se pulsa **una** vez y el diálogo se va. Sin la casilla, o en la pestaña de campañas, se queda como lo pinta Kick. Usa `dialogoRadix`, que cierra el portal al pulsar y apunta el clic. Y montado **dentro de un contenedor que ya existía** (`dialogoEn`), que es lo que se sospecha del portal de pantalla completa de Kick en móvil: ahí a `<body>` no se le añade nada y solo lo ve el sondeo de cada segundo. Contra 1.3.27 falla el primer caso, y contra una copia sin el sondeo, el del portal |
| `test-cofre-movil-real.js` | El móvil de verdad (`cofre: 'movil-real'`): el avatar a la vista **y** el botón del cofre de escritorio montado pero oculto. El automático tiene que ir por la fila del menú, no pulsar el botón oculto, que abre el diálogo de escritorio a pantalla completa (reportado el 2026-10-15). Control: en escritorio el automático sigue yendo por su botón. Contra 1.3.28 falla el automático; el caso de la baldosa se fue con la rejilla de Reclamados el 2026-12-17 |
| `test-expiradas-reclamadas.js` | La cerrada con todo reclamado se va del panel (la página la tiene en Reclamados); la que aún debe algo se queda, y sin inventario no se esconde nada |
| `test-tooltip-propio.js` | La caja de aviso del script: sale con su texto, peso 600 solo para los valores, y el `title` se guarda mientras está arriba y vuelve al salir |
| `test-tooltips-cabecera.js` | Los tres controles que solo son un icono —ℹ️, el chevrón y la ✕ de la racha—: cada uno dice lo suyo, y el del chevrón cambia según si el clic va a contraer o a desplegar |
| `test-icono-incrustado.js` | Que el `@icon` vaya **incrustado** como `data:image/png;base64,…` y que el base64 decodifique a un PNG cuadrado de verdad. No comprueba una URL: existe porque un `@icon` remoto hizo que **OpenUserJS rechazara con un 500** la release 1.1.1 de `alienware-arena-arp-tracker` («unsupported file type: undefined») mientras GitHub y GreasyFork la aceptaban sin queja — o sea que el fallo solo se ve en el tercer destino y después de haber pusheado. Que la URL responda 200 con tipo de imagen **no basta**: el favicon de AWA pasaba esas comprobaciones. |
| `test-proximas-no-borra-aviso.js` | Pasar por próximas no borra el aviso de un juego que también tiene una campaña abierta —el título es del juego y sale igual en las dos pestañas—: si estaba visto, sigue visto a la vuelta, sin 🔔 ni pitido. Con y sin API; control con el mismo viaje por cerradas, y un juego que **solo** tiene próxima sí pierde su aviso viejo. Contra 1.3.43 fallan A y B |
| `test-fuera-de-drops-dormido.js` | Fuera de `/drops` —navegación interna a un canal—: panel escondido, pitido callado y la recarga de los 15 minutos sin navegar (`intervaloManual` + `dispararIntervalos`). De vuelta, panel y pitido otra vez, y la recarga sí navega: es el control positivo. Contra 1.3.43 fallan los tres de fuera |
| `test-api-campanas-reintentos.js` | La API de campañas que no contesta: tres reintentos con espera creciente y el aviso del panel solo al rendirse. Si vuelve al tercer intento (`apiFallos: 2`), la próxima llega al panel y no hay aviso; control con la API sana a la primera. Contra 1.3.43 fallan A y B |
| `test-quitar-keyword-conserva-avisos.js` | Borrar una keyword desde su chip se lleva solo los avisos que ya no cubre ninguna otra (`quitarKeyword`); el que sigue cubierto se queda, y el control sin tocar la lista dice que lo que se ve es del chip. Contra 1.3.43 se borra el cubierto |
| `test-solapa-avisos-vacia.js` | La 🔔 vacía dice «Sin alertas» y no el mensaje de las solapas de campañas; control con un aviso pendiente, que se lista. Contra 1.3.43 sale «No se encontraron campanas…» |
| `test-arrastre-panel-se-recuerda.js` | El panel arrastrado (`arrastrar`) sigue donde lo dejaste cuando un cambio de pestaña lo rehace; control sin arrastrar, que se queda en su esquina. Contra 1.3.43 vuelve a la esquina |

El cofre lo monta **solo** quien lo pide, porque no vive en el `<main>` de drops y en los volcados de
escritorio de `docs/` no aparece. Cuatro variantes, y las diferencias son las que deciden quién puede
reclamar: `cofre: 'disponible'` (el botón del navbar con el vídeo del CTA, la única señal que mira el
automático en escritorio), `'cuenta'` (el mismo en cuenta atrás), `'movil'` (no hay botón en la barra: Kick
baja el cofre a una fila del menú de la cuenta, y aquí el menú ya está **abierto**) y `'movil-cerrado'` (el
caso de verdad: sólo el avatar, y la fila **no existe en el DOM** hasta pulsarlo). Las dos de móvil montan el
marcado **real** del volcado —`fixture-menu-movil.html` y `fixture-navbar-account.html`, saneadas de la
cuenta— y no uno inventado: el menú trae diez filas más y la del cofre no es la primera, así que con un menú
de dos filas un buscador que se agarrara a la posición pasaría por bueno.

Al pulsar el cofre, el arnés abre un diálogo como el de Kick —con su primario de reclamar y su X—, que en
móvil es un **drawer de vaul** y no el Radix de escritorio. Y ese diálogo **se cierra de verdad**, por la X y
por Escape. Eso último no es decorado: «el modal se queda abierto» es la única cosa que separa el reclamo a
mano del automático, y con un diálogo que no se pudiera cerrar los dos se verían igual.

Los dos gestos van por **delegación** en `document` y con retardo a propósito —120 ms el menú, 150 ms el
diálogo—, no enganchados al nodo: en móvil la fila no existe cuando se monta la página, y sin ese retardo un
script que no sondeara pasaría el test igual.

**El script arranca una sola vez, y hay que mantenerlo así.** Todo él vive dentro de un
`addEventListener("load", …)`, y jsdom lanza su propio `load` además del que disparaba el
arnés: hasta el 2026-08-12 arrancaba **dos veces**, con dos juegos completos de variables.
No se veía —el panel no se duplica porque se busca por id— hasta que un contador propio de
cada arranque empezó a contar el doble. Ahora el arnés espera a que jsdom termine de cargar
con nadie escuchando, y solo entonces evalúa el script y dispara un único `load`. Quitar el
sintético y fiarse del de jsdom **no** vale: con los temporizadores de los casos anteriores
encima, ese evento llega tarde y el caso sale vacío sin que nada esté roto.

Todas las páginas del arnés llevan **la barra lateral de Kick fuera del `<main>`**, con su
menú y dos canales recomendados. No es decorado: es el sitio del que salió el falso positivo
del 2026-08-07 —un canal recomendado pintado de verde y metido en el panel como campaña
abierta—, y sin ella el fallo no se puede ver, porque los volcados de `docs/` son solo el
`<main>`.

`navigateTo` acepta **una lista de pasos**, para poder hacer el viaje de ida y vuelta: hay
fallos que solo aparecen al volver. Y acepta `reactSwap: true`, que es el modo fiel: en vez de
vaciar el contenedor con `innerHTML` —lo que se lleva por delante también lo que inyecta el
script— reproduce lo que hace React, que **reutiliza** los nodos coincidentes y deja donde
estaban los ajenos. La diferencia no es teórica: con el modo viejo,
`test-rejilla-entre-pestanas.js` (borrado el 2026-12-17 con la rejilla) pasaba en verde teniendo el fallo dentro, porque el arnés
hacía la limpieza que venía a comprobar. Lo que ese modelo **no** reproduce es el
`display:none` que se queda en un nodo de Kick reutilizado; ahí los nodos son nuevos.

`hub: { grupos, filtro }` monta el **Centro de recompensas** en vez de las pestañas de `/drops`: la barra de Resumen / Inventario / Drops con `aria-current`, y en Drops el buscador, el orden y el botón del filtro, con la lista de los `grupos` cuyo `estado` esté en `filtro`. El filtro imita al de Kick —un popover que se abre con el botón, dos `fieldset` de casillas de Ark UI, y la lista que se rehace al marcar una casilla conservando los nodos que siguen—, y el informe trae `filtro.log` con cada cosa pulsada. Los grupos salen de un fixture con `gruposDeFixture`.

`KICK_SCRIPT=<ruta>` hace que el arnés cargue OTRO fichero. Es para las comprobaciones de
sensibilidad: correr el mismo test contra una copia sin el arreglo y ver que falla.

## Los fixtures

`fixture-campaigns-active.html` sale de `docs/dom-campaigns-2026-08.html`, que es el primer
volcado con una campaña **abierta** en la página rediseñada (PUBG, 2026-08-21). Lleva a
propósito el párrafo descriptivo de la pestaña —el del `text-neutral-300`— **fuera** del
grupo y delante de él, tal y como está en la página: es la trampa que documenta
`_dateRangeOf`, porque ese selector se consulta primero y en el DOM viejo era la fecha.

`fixture-campaigns-progress.html` y `fixture-campaigns-claim.html` salen de los dos volcados
del 2026-08-22, los primeros con un canal emitiendo: el de PUBG con los dos tramos en curso
(27% y 13%, «22 min to unlock» / «52 min to unlock») y el mismo con el primero ya completo
—barra en `data-state="complete"` y su botón `aria-label="Claim … reward"`—. Son el único DOM
que tiene el par barra-con-progreso + botón de reclamar: hasta ese día no había ninguno.

`fixture-campaigns-after-claim.html` es el tercero de esa tanda, tomado justo después de
reclamar: la recompensa cobrada se queda como una **baldosa pelada** —imagen, nombre y nada
más: ni barra, ni botón, ni texto de estado— al lado de la que sigue viva al 67%. Es el DOM
que prueba que Kick NO retira lo reclamado de la pestaña de campañas, y también el que
impide el atajo tentador: sin barra no significa reclamado —en `fixture-campaigns-active.html`
las dos recompensas están igual de peladas por tener el contador a cero—, así que lo único
que puede decidirlo es `/drops/progress`.

`fixture-hub-drops-2026-12-17.html` son tres grupos de Drops del **Centro de recompensas**, sacados de la página el 2026-12-17 con el filtro en activas y caducadas: Rust y Return Of The King abiertos y Counter-Strike 2 cerrado, con todo «Pedido». Es el `outerHTML` de cada grupo con tres cambios que dice su cabecera —SVG vaciados, sin cadenas de consulta y sin el estilo de la capa de fondo—, comprobado trozo a trozo contra un SHA-256 calculado en la página. `api-hub-2026-12-17.json` son esas tres campañas como las daba `/drops/campaigns` ese día, recortadas a los campos que lee el script; dos de los ids son sustitutos (lo dice su `_nota`).

`fixture-claimed-panel.html` y `fixture-group.html` salen de `docs/dom-claimed-2026-08.html`,
y `fixture-expired-panel.html` de `docs/dom-expired-2026-08.html`: volcados reales de esas
pestañas, recortados por balanceo de `<div>` y sin retocar por dentro. Se revisaron buscando rastros de cuenta
—usuario, correo, token, avatar— y no hay ninguno: lo único con pinta de identificador son
los ULID de los nombres de fichero de las imágenes de recompensa en el CDN, que son de la
recompensa y no de nadie.
