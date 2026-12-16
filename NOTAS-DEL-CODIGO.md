# Notas del código de kick-drops-highlighter

Estos son los comentarios largos del script: el porqué de cada decisión, con lo que se midió y la fecha.
Vivían dentro del `.user.js` hasta la 1.3.40, cuando el fichero se acercó al límite de OpenUserJS, que no
acepta un script de más de 1 MiB (1.048.576 bytes). En el código queda la primera frase de cada uno y una
línea «Más en NOTAS-DEL-CODIGO.md, nota N»; aquí está el comentario entero, tal cual estaba.

Cada nota dice junto a qué línea de código va, para encontrarla aunque cambien los números de línea.
Los comentarios cortos siguen en el script.

El 2026-12-14 vino la segunda tanda, para hacer sitio a los 21 idiomas que faltaban de la lista
de Kick (de 16 a 37): las notas 125 en adelante son los comentarios que aún tenían cinco líneas o
más. Los títulos de sección (raya, título, raya) se quedan en el código y se mueve lo que va debajo.
En el mismo cambio la sangría del script pasó de cuatro espacios a un tabulador, que ahorró otros
93 KB sin quitar nada.

## Nota 1

Junto a: `` const KICK_CHALLENGES_URL = 'https://web.kick.com/api/v1/gamification/challenges'; ``

```text
El reto diario del cofre (la "racha"). Es la MISMA peticion que hace la propia
pagina para pintar el modal, asi que casi siempre llega gratis por el interceptor
y solo se pide a mano si no ha pasado. Verificado con una respuesta real
(2026-08-11), un solo reto:

  { condition: { progress: 0, threshold: 60, type: "watch_time_minutes" },
    recurrence: "daily", status: "in_progress",
    window: { starts_at: "2026-08-11T00:00:00Z", ends_at: "2026-08-12T00:00:00Z" },
    drop_table: [{ rarity, weighting } ...], id }

Es la fuente que hacia falta y que el DOM NO da: el cofre de la barra usa el
mismo video `idle` cuando ya reclamaste y cuando todavia te falta tiempo, asi que
desde la pagina esos dos estados son indistinguibles. Aqui se distinguen solos.

`threshold - progress` es EXACTAMENTE lo que el modal de Kick escribe en su cuenta
atras: con 58 de 60 el modal decia "Mirá 2 minutos más para reclamar" (comprobado
el 2026-08-11 con las dos cosas delante). O sea que no hay que leer ese texto
nunca, que es lo que interesa: esa frase esta traducida a los 16 idiomas de Kick y
sacarle el numero con una expresion regular seria atarse a como redacte cada uno.

Y el `status` NO se mueve mientras acumulas: 0, 14 y 58 de 60 son los tres
`in_progress`. Por eso lo que apaga el aviso al llegar al umbral es comparar
progress con threshold, no esperar a que el status cambie de nombre.

`window` es el dia tal y como lo cuenta Kick (UTC), no el del reloj de tu
maquina: se usa como clave del "ya te lo dije hoy" para que no se desfase con el
reto de verdad en husos donde el dia local empieza antes.

Y no es una diferencia teorica: `ends_at` ES el plazo para reclamar que Kick
escribe en el modal. Con `ends_at: 2026-08-12T00:00:00Z` el modal decia "Reclamá
antes de 11 ago, 18:00" en UTC−6, o sea el mismo instante. Con la fecha local, el
dia del reto y el del calendario se habrian separado seis horas.
```

## Nota 2

Junto a: `` let _kickStreakDays = null; ``

```text
LA RACHA, Y SOLO EL NUMERO DE DIAS.

El reto de `/challenges` NO la trae. Medido el 2026-09-22 volcando la respuesta
entera: de primer nivel solo `data` y `message`, y dentro del reto solo
`condition`, `recurrence`, `status`, `window`, `drop_table` e `id`. O sea que no
habia un campo hermano tirandose sin que nadie lo supiera: el dato no esta ahi.

Donde si esta es en `/api/v1/gamification/users/<id>/streak`, que contesta
exactamente `{"data":{"length_days":1},"message":"success"}` (verificado el mismo
dia, dos veces). Esa ruta lleva TU ID en el camino, y de aqui no sale: no se lee,
no se guarda y no se compone la URL a mano —la pide la propia pagina al abrir el
modal del cofre y esto solo mira el cuerpo, que es un numero suelto—. Es la misma
promesa que ya hace la ficha del script sobre los datos de la cuenta.

KICK LA CAMBIO DE SITIO Y DE FORMA (visto el 2026-11-24, la racha dejo de salir).
Ahora es `/api/v1/gamification/streak?window_size=7` —sin id en el camino— y la
pide la pagina AL CARGAR, no solo al abrir el cofre. Contesta:

  { data: { current_streak: 64,
            recharge: { balance, gap, unavailable_reason },
            window: { start, end, cells: [{ status, streak_number }],
                      previous_cells: [...] } },
    message: "success" }

(medido en la cache de React Query de la pagina, clave
`["Gamification","getSelfStreakDetails",<id>,{window_size:7}]`). El numero es
`current_streak`. Se siguen aceptando la ruta y el campo viejos, por lo mismo que
las dos generaciones de clases (ver CLS_SURFACE): no se sabe si el cambio llega a
todas las cuentas a la vez.
```

## Nota 3

Junto a: `` let _kickStreakRecharges = null; ``

```text
LAS RECARGAS DE RACHA, el rayo azul que Kick pinta junto a la racha en el menu de la
cuenta («Rachas  x71  ⚡1»). Vienen en la MISMA respuesta que la racha, en
`data.recharge` (medido el 2026-12-01):

  recharge: { balance: 1, gap: null, unavailable_reason: "already_claimed_today" }

`balance` es el numero del rayo. Para que sirven lo dice la propia Kick en sus textos
(`Navbar.gamification.StreakSave`): cuando pierdes la racha te enseña «¡Perdiste tu
racha!» y «Usa xN recargas para recuperar tu racha al instante y seguir justo donde lo
dejaste», con un boton «Recargar» que llama `POST /v1/gamification/streak/recharge`. Y
son un premio mas: `streak_recharge` es uno de los tipos de recompensa de su lista.

`gap` y `unavailable_reason` NO se usan: con la racha a salvo son `null` y «ya
reclamada hoy», y nunca se ha visto una respuesta con la racha perdida. Lo unico que
se pinta es el saldo, que es lo que pinta Kick. Y aqui no se gasta ninguna: eso es
escribir en tu cuenta, y lo hace su boton, no este script.
```

## Nota 4

Junto a: `` const DROPS_ROUTES = { ``

```text
=============================================
RUTAS DE /drops (Kick rehizo la seccion en agosto de 2026)
=============================================
Antes habia dos paginas —`/drops/all-campaigns` (abiertas + proximas +
cerradas, en secciones separadas por <h1>) e `/drops/inventory`—. Ahora son
TRES pestañas con ruta propia:
  /drops/campaigns    -> campañas abiertas
  /drops/coming-soon  -> campañas proximas
  /drops/claimed      -> lo ya reclamado (el inventario de antes)
Y no hay pestaña de cerradas: las campañas que terminan desaparecen de la
web, asi que la pestaña "Drops Cerrados" del panel se queda sin fuente.

Se siguen aceptando las rutas viejas ademas de las nuevas: no consta que
esten muertas, el cambio pudo llegar por despliegue progresivo, y cuesta
una entrada en la lista.

La comparacion es por ruta COMPLETA y no por includes(): '/drops/campaigns'
y '/drops/all-campaigns' se contienen mutuamente por trozos, asi que un
includes() clasificaria la vieja como la nueva.
```

## Nota 5

Junto a: `` const CLS_SURFACE = ['bg-surface-base', 'bg-surface-bg-default']; ``

```text
---------------------------------------------
LAS DOS GENERACIONES DE CLASES DE KICK
---------------------------------------------
En septiembre de 2026 Kick renombro entera su escala de tokens de diseño,
metiendole un segmento `bg`/`fg` (fondo / primer plano):

    bg-surface-base                 -> bg-surface-bg-default
    bg-surface-highest              -> bg-surface-bg-highest
    border-outline-decorative       -> border-surface-fg-decorative
    text-surface-onSurfaceSecondary -> text-surface-fg-subtle

No fue un retoque suelto: de las clases de Kick que este script usaba, las
OCHO desaparecieron a la vez —cero apariciones en los volcados nuevos—. Y
como de esas clases cuelga TODO el escaneo de la pagina, el script se quedo
sin encontrar un solo nodo: ni marcaba campañas ni tenia donde anclar la
rejilla de reclamados. El panel siguio bien porque se llena de la API, que no
toca el DOM; por eso el sintoma parecia dos fallos y era uno.

Lo que NO cambio, verificado extrayendo la misma campaña de los volcados de
agosto y de septiembre y comparando el esqueleto sin `class`: el marcado es
identico, etiqueta por etiqueta. O sea que esto es un renombre y nada mas, y
por eso el arreglo puede ser un cambio de nombres en vez de una relectura de
la pagina.

Se aceptan LAS DOS y no se sustituye una por otra, por dos motivos:
  · no se sabe si el despliegue de Kick es simultaneo para todo el mundo, y
    un usuario que todavia reciba el marcado viejo se quedaria sin script;
  · un selector que acepta ambas no hay que volver a tocarlo cuando el
    despliegue termine, mientras que uno que solo acepte el nuevo obliga a
    acertar la fecha.
El coste es una lista de dos elementos por token. Cuando el DOM viejo ya no
exista en ninguna parte, se borra el primer elemento de cada lista y ya.
```

## Nota 6

Junto a: `` const SEL_BOTON_PRIMARIO = '.bg-primary-base, [data-variant="primary"]'; ``

```text
EL BOTON PRIMARIO DE KICK, EN SUS DOS GENERACIONES (2026-11-17).

Kick paso sus botones a un componente de su sistema de diseño que ya no se
describe con clases sino con atributos:

  antes  <button class="… state-layer-base bg-primary-base text-primary-onPrimary …">
  ahora  <button data-scope="button" data-part="root" data-slot="button"
                 data-variant="primary" data-size="md" class="min-w-0 flex-1">

Visto en el modal del cofre —los dos «Reclamar» del carrusel— y en el «Pedir» de
un drop de la pestaña de campañas, el mismo dia. De ESA clase colgaban el reclamo
del cofre diario y del de evento —el modal se abria, no se encontraba ningun
«Reclamar» y se cerraba sin cobrar, en cada vuelta— y la señal estructural del
reclamo de drops en cerradas (ver SEL_CLAIM_PRIMARY).

La clase NO ha desaparecido del CSS de Kick —un nodo con `bg-primary-base` sigue
saliendo verde—, asi que lo que pintamos nosotros con ella (la baldosa del cofre)
no se toca. Lo que cambio es que su boton ya no la lleva.

Se aceptan las dos, por lo mismo que CLS_SURFACE: cuando el marcado viejo ya no
exista, se borra `.bg-primary-base` de la lista y ya.
```

## Nota 7

Junto a: `` const TAB_SEGMENT_HINTS = { ``

```text
---------------------------------------------
QUE PESTAÑA ES ESTA
---------------------------------------------
La pestaña se decide por la URL y no por el `a[data-state="active"]` del
DOM: el subrayado de Kick es el mismo atributo que lleva el item "Drops"
de la barra lateral, y confundirlos daria una seccion entera mal
clasificada. La URL es la fuente que ya usaba el resto del script.

Pero NO se compara solo contra la lista de rutas escritas a mano: eso hacia
que el script dependiera de acertar el nombre exacto del segmento, y un
fallo ahi no degrada, ROMPE. Con la ruta sin reconocer, `_isClaimedPage()`
devuelve false en la propia pestaña de reclamados y a partir de ahi todo lo
que cuelga de ella se cae en silencio: el recorrido cree estar en campañas y
vuelve alli en vez de a donde estabas, y la rejilla de reclamados no se
pinta nunca porque su primera linea es un `if (!_isClaimedPage()) return`.

Asi que la ruta conocida es solo el primer criterio; si no casa, se clasifica
el ULTIMO SEGMENTO por palabra clave. Eso sobrevive a un renombrado, a un
prefijo de idioma (/es/drops/...) y a que Kick añada o quite un guion.
El orden importa: se prueba de arriba abajo y la primera que case gana.
"expired" va ANTES que "campaigns" porque un segmento como
"expired-campaigns" tiene que caer del lado de cerradas.
```

## Nota 8

Junto a: `` function _isInHiddenPanel(node) { ``

```text
---------------------------------------------
PESTAÑAS OCULTAS
---------------------------------------------
El detalle que mas duele del DOM nuevo: Kick deja MONTADAS las pestañas que
no estan activas y solo las esconde con style="display: none !important".
Estando en /drops/campaigns, el DOM trae ademas el panel de proximas y el
de reclamados, con tarjetas de la MISMA forma que las visibles. Un
querySelectorAll suelto por '.bg-surface-base' mezcla las tres: campañas ya
reclamadas se pintarian de verde como abiertas, entrarian al panel y harian
sonar la alarma de "nueva campaña".

Se mira el style INLINE y no getComputedStyle: es exactamente lo que Kick
escribe, no fuerza layout y no confunde con lo que este fuera del viewport.
`.style.display` devuelve "none" aunque venga con !important (la prioridad
va aparte, en getPropertyPriority).
```

## Nota 9

Junto a: `` function _dropsRoot() { ``

```text
---------------------------------------------
AMBITO DEL ESCANEO
---------------------------------------------
Todo lo que se lee de la pagina se lee DENTRO del <main> de drops. Fuera de el
esta el resto de Kick —la barra lateral con los canales recomendados, la
cabecera, el buscador—, y ahi no hay campañas: lo que se encuentre es un falso
positivo con todas las consecuencias, porque el escaneo no solo lee, tambien
escribe (borde de color, id drop-match-*, 🔔, ⏳) y en la pestaña de reclamados
llega a esconder bloques y a pulsar botones.

Reportado el 2026-08-07 con /drops/campaigns VACIA: el panel decia "Abiertos (1)"
con una tarjeta "AverageAden" y ese canal de la barra lateral salia con el borde
verde de campaña abierta. La cadena era esta y hace falta entenderla entera,
porque el fallo NO estaba en el selector que encontro el canal:

  1. sin campañas, los dos selectores buenos (el grupo `.rounded-2xl` y el
     acordeon viejo) no devuelven nada;
  2. eso activa el barrido de respaldo por `[data-state], .bg-surface-base`, que
     no estaba acotado y recorria el documento ENTERO;
  3. en la barra lateral, el item "Drops" del menu lleva el mismo `data-state`
     que la pestaña activa —ya estaba documentado arriba, en _kindOfPath— y las
     tarjetas de canal llevan `bg-surface-base` y el nombre en `font-bold`, que
     es todo lo que processCampaignNode necesita para darlas por campaña;
  4. "AverageAden" casa con la keyword `rage` por dentro, que es el
     comportamiento correcto y buscado (ver _matchesKeywords), solo que aplicado
     donde no tocaba.

Por eso el acotado se pone AQUI y no en el selector: el respaldo seguira
haciendo falta el dia que Kick vuelva a cambiar las clases, y la regla que no
puede saltarse es la del ambito.

El <main> es el ancla porque es el area de contenido de la SPA —la barra lateral
y la cabecera son hermanas suyas, no hijas— y porque se llama igual en las cuatro
pestañas. Los dialogos y los toast de Kick SI viven fuera (Radix los cuelga del
body), asi que lo que los busca sigue preguntando al documento a proposito.
```

## Nota 10

Junto a: `` function _tabLink(kind) { ``

```text
---------------------------------------------
ENLACES DE LAS PESTAÑAS
---------------------------------------------
/drops es una SPA, asi que para cambiar de pestaña se CLICKEA su enlace en vez
de tocar location: un location.href recarga la pagina entera y perderia el
estado ya escaneado. Y cuando hace falta una navegacion dura se usa el href del
propio enlace —asi el destino es siempre el que esta vivo en ese DOM, y no una
ruta adivinada que podria dar en un 404—.

El enlace se busca por el MISMO criterio que clasifica la pagina (_kindOfPath),
no por un href literal: si el segmento de Kick cambia, un selector exacto
devuelve null y el recorrido se queda sin manera de moverse.
```

## Nota 11

Junto a: `` const JOIN_STYLE_ID = "kick-drops-join-style"; ``

```text
=============================================
LOS BOTONES DE LA CABECERA, AL PIE (solo escritorio)
=============================================
Cada tarjeta de campaña abierta lleva arriba a la derecha sus acciones
—"Participar" siempre, "Conectar" cuando la campaña pide vincular cuenta— y
abajo "Más detalles". En escritorio quedan lejos unas de otras; aqui se juntan
todas en el pie y la cabecera se esconde. En movil no se toca nada: Kick ya
pone ahi "Participar" junto a "Más detalles" y deja "Conectar" arriba.

"Participar" NO se clona: Kick ya trae dos (a /category/<juego>/drops) y
enseña uno u otro segun el ancho —el de la cabecera con `max-lg:hidden`, el
del pie con `lg:hidden`—. Basta con dejar ver tambien en escritorio el del pie,
que sigue siendo el suyo, con su href y su React.

"Conectar" si: solo existe en la cabecera (en el volcado del 2026-09-23 es un
<a> externo, logitechgplay.com, sin clase de breakpoint). Se clona al pie y,
si algun dia llega como <button>, el clon le reenvia el clic al original.

EL CORTE ESCRITORIO/MOVIL LO DECIDE KICK, no una media query nuestra: el clon
lleva `max-lg:hidden` y la cabecera `lg:hidden`, dos clases que su hoja ya
define porque las usa en estas mismas tarjetas. Asi cambian de lado justo en
su breakpoint, sea el que sea, sin tener que adivinarlo.

Los selectores van por token exacto de clase —el `.lg\:hidden`—, porque
[class*="lg:hidden"] casaria tambien con "max-lg:hidden".
```

## Nota 12

Junto a: `` const RE_CHANNEL_PATH = /^\/[A-Za-z0-9_-]+\/?$/; ``

```text
=============================================
CANALES, CATEGORIA Y "PARTICIPAR": EN PESTAÑA NUEVA
=============================================
Lo mismo que hace el modal de canales del script de Twitch. En Kick, los canales
del dialogo de "Más detalles" (<a href="/solrac">), su "Descubre ahora"
(<a href="/category/<juego>">) y "Participar" (/category/<juego>/drops) navegan
en la misma pestaña con el router de Kick, y volver a /drops es recargar la
pagina entera —y con ella el barrido del script— para seguir mirando la lista.

Va por delegacion en `window` y en fase de CAPTURA: llega antes que el
manejador de React (que escucha en la raiz) y antes que el del <a> de Kick, asi
que el stopPropagation le quita la navegacion interna. Y window.open, no
`target`: "Descubre ahora" es un <button> DENTRO del <a>, y ahi el navegador no
sigue el enlace por si solo —lo hace React—, asi que cambiarle el target no
abriria nada.

Solo clics de verdad (`isTrusted`): el script pulsa enlaces el mismo —las
pestañas, el cofre— y esos tienen que seguir navegando donde estaban. Y sin
modificadores: ctrl/cmd/shift-clic ya abren pestaña o ventana, que decida el
navegador. Los enlaces externos ("Sobre este Drop", "Conectar") ya traen
target="_blank" de Kick y no pasan por aqui.
```

## Nota 13

Junto a: `` function _routeStatus() { ``

```text
=============================================
LECTURA DE TARJETAS: DOM VIEJO Y DOM NUEVO
=============================================
El rediseño de agosto de 2026 cambio la forma de una campaña, no solo su
ruta. Antes cada juego era un acordeon de Radix UI
([data-orientation="vertical"] con botones [data-state]) y sus
sub-campañas colgaban dentro. Ahora son divs planos, sin acordeon:

  div.<superficie>.rounded-2xl                  <- GRUPO del juego
    div > div > img[alt=juego]                       banner h-[67px] w-[50px]
             h2.text-2xl.font-bold.lg:text-base      nombre del juego ("Rust")
             p...lg:hidden                           estudio ("Facepunch Studios")
             p...max-lg:hidden                       contador ("12 claimed drops")
    div.<borde-tarjeta>.<superficie>              <- TARJETA de sub-campaña (xN)
      img.size-6[alt=organizacion]
      h2.text-sm.font-bold                            nombre de la sub-campaña
      span.bg-secondary-base                          etiqueta ("Watch to redeem")
      p.<texto-tenue>.text-sm                         ventana de fechas
      ul > li ...                                     rewards

Los nombres entre <> van asi porque Kick los renombro en septiembre de 2026
y el script acepta las dos generaciones; los pares concretos estan en
CLS_SURFACE / CLS_CARD_BORDER / CLS_TEXT_SUBTLE, con el porque al lado.
Este esqueleto se verifico identico en los volcados de agosto y septiembre:
lo unico que cambio fueron los nombres de clase.

Tres trampas de este DOM, todas verificadas contra el volcado real:

1. El GRUPO y la TARJETA llevan los dos la clase de superficie, que es como el
   escaneo encuentra campañas. Sin distinguirlos, cada sub-campaña se
   duplica como tarjeta propia del panel (el mismo problema que resolvia
   el guard de `break-words` en el DOM viejo).
2. El nombre del juego ya no es `.text-base.font-bold` sino un <h2> con
   `lg:text-base`, que es OTRO token de clase: `.text-base` no casa.
3. `.text-neutral-300` ya NO es la fecha. Ahora es el parrafo descriptivo
   de la pestaña, que vive FUERA de las tarjetas; la ventana de fechas
   bajo a la tarjeta de sub-campaña.

Un grupo de juego del DOM nuevo. Se piden las DOS clases: la tarjeta de
sub-campaña tambien lleva la clase de superficie, pero no es `rounded-2xl`.
Seccion del panel que alimenta la pestaña actual, o null si la ruta no lo
dice (DOM viejo, donde las secciones se separaban por <h1> en una sola pagina).
```

## Nota 14

Junto a: `` function _subCampaignNamesOf(node) { ``

```text
Nombres de las SUB-CAMPAÑAS de un grupo. Es la otra clave con la que una
tarjeta del DOM puede reconocerse en la API, y hace falta porque el cruce
por titulo no siempre existe: cuando la campaña no trae `category` —13 de
24 el 2026-08-05— la clave de la API es el nombre de la campaña («ED'S
DROP») mientras la fila enseña el del juego («KICK»), asi que la MISMA
campaña sale dos veces en el panel, la tarjeta del DOM y la entrada de la
API. Visto el 2026-08-20: «Expiradas (3)» con solo dos campañas reales.
Este nombre SI esta en las dos fuentes: aqui como <h2> de la tarjeta de
sub-campaña, y en la API como `campaign.name`, que se guarda en
`drops[].campaignName`.

El selector es estructural y no por texto. Dentro de un grupo hay tres
formas de <h2> —el juego (`text-2xl … lg:text-base`), la sub-campaña
(`text-sm`) y el encabezado de recompensas (`text-lg`)— y reconocer el de
recompensas por su texto pediria acertarlo en 16 idiomas («Rewards»,
«Recompensas», «Claimed rewards»).

Si un rediseño cambia esas clases esto devuelve lista vacia, el cruce no
ocurre y el panel se queda como estaba: la degradacion es hacia el
duplicado, nunca hacia esconder una campaña que si habria que mostrar.

Y ESO PASO EL 2026-11-24, por la ETIQUETA y no por la clase: Kick renumero
los encabezados de la tarjeta —el juego sigue en <h2>, la sub-campaña bajo a
<h3 class="text-sm font-bold"> y «Recompensas disponibles» a <h4>—. Con solo
el `h2` esto devolvia lista vacia y «Return Of The King» salio DOS veces en
abiertos: es la unica campaña de ese dia cuyo estudio se llama igual que el
juego, asi que su fila se titula «Return Of The King» a secas (ver
_studioTextOf) mientras la API la llama «Return Of The King - Return Of The
King», y el titulo no las cruza; solo las cruzaba esto. Se aceptan las dos
generaciones, como los tokens de clase (ver CLS_SURFACE).
```

## Nota 15

Junto a: `` function _gameNameElOf(node) { ``

```text
Elemento que lleva el nombre del JUEGO dentro de un nodo de campaña.
El orden importa y no es intercambiable:
  1. `.text-base.font-bold` es el DOM viejo, y en el nuevo no casa con
     nada (el h2 del juego trae `lg:text-base`), asi que va primero sin
     riesgo de robarle el turno al selector nuevo.
  2. `h2.font-bold` es el DOM nuevo. Dentro de un grupo hay tres h2 con
     `font-bold` (juego, sub-campaña y "Claimed rewards"); querySelector
     devuelve el primero en orden de documento, que es el del juego.
  3. El respaldo generico, que es lo que salvaba al DOM nuevo hasta hoy
     pero devolvia el nombre de la sub-campaña en las tarjetas.
```

## Nota 16

Junto a: `` function _studioTextOf(node, gameNameEl) { ``

```text
Estudio / organizacion. En el DOM nuevo el escritorio muestra el contador
("12 claimed drops") donde antes iba el estudio, y el estudio queda en el
<p> de movil: sigue en el DOM y textContent lo lee igual aunque no se vea.
Los dos <p> se distinguen por token EXACTO de clase — `lg:hidden` es el
estudio, `max-lg:hidden` el contador—: un [class*="lg:hidden"] casaria
con los dos, porque "max-lg:hidden" contiene "lg:hidden".

Importa mas de lo que parece: el titulo que se compone aqui ("Rust -
Facepunch Studios") es la clave con la que _findEntryForTitle cruza la
tarjeta contra el `${categoria} - ${organizacion}` de la API. Sin estudio,
el cruce se degrada al nombre del juego solo.
```

## Nota 17

Junto a: `` const sameText = studioP && counterP && ``

```text
Distinguir los tokens exactos era necesario pero NO suficiente.
Verificado el 2026-08-20 en el grupo KICK del volcado de expiradas:
los DOS <p> traen el contador ("11 expired drops"), porque KICK es
su propia organizacion y ahi no hay estudio que leer en ningun
sitio. En Old School RuneScape son "Jagex" / "1 expired drop" y en
PUBG "KRAFTON" / "1 active drop". Asi que cuando los dos dicen lo
MISMO, ese texto es el contador y esta fila no tiene estudio.

Se comparan los dos textos en vez de buscar un numero o la palabra
"drops": la prueba es estructural y no depende del idioma de la UI.
```

## Nota 18

Junto a: `` function _fold(s) { ``

```text
---------------------------------------------
Comparacion sin acentos
---------------------------------------------
El mismo nombre se escribe con tilde y sin ella segun quien lo teclee: la
fila de la pagina dice «Pokémon» y la entrada de la API «Pokemon». Con la
keyword `pokemon` eso marcaba unas campañas y no otras, sin nada visible
que lo explicara. Se compara sin diacriticos por el mismo motivo por el que
se compara en minusculas: la tilde es ortografia del titulo, no parte de lo
que el usuario quiso filtrar.

Y no solo el filtro: el MISMO criterio rige el cruce entre la pagina y la API
—titulos, alias, marcas, encabezados de seccion, nombres de recompensa—, que
es donde una tilde de diferencia no deja de marcar una campaña sino que la
pierde: la tarjeta no encuentra su entrada, la deduplicacion no la reconoce y
la misma campaña sale dos veces, o el aviso no encuentra su campaña. Un cruce
que compare con mas rigor que el filtro es un cruce que falla justo donde el
filtro acerto.

Solo TILDES DE VOCALES. La ñ no se toca: 'ñ' y 'n' son letras distintas y
verlas casar seria raro, mientras que «Pokemon»/«Pokémon» son la misma palabra
mal copiada. Se consigue borrando la marca solo cuando cuelga de una vocal.

NFD separa cada letra de su tilde y el rango U+0300-U+036F son las tildes ya
sueltas, asi que 'é' queda en 'e'. Y se RECOMPONE al salir (NFC) para que lo
devuelto sea la cadena de entrada menos las tildes de vocales y nada mas: la ñ
vuelve a ser un solo caracter y el hangul y el CJK salen intactos. Sin ese
segundo paso el texto seguia descompuesto y CRECIA —'한' pasa a tres jamo—, lo
que le daba ventaja a un titulo coreano en la puntuacion por longitud de
_titleScore. De paso, una cadena que llegue ya descompuesta casa con la misma
cadena compuesta, que antes no casaba.

Se aplica SOLO al comparar, nunca al guardar ni al enseñar: la keyword se
sigue almacenando tal como se escribio, el chip de la tarjeta la devuelve con
su tilde y los titulos se pintan como los escribe cada fuente. Los datos que
se PERSISTEN quedan fuera a proposito (buildDataSnapshot, _domTitleByGameId):
doblarlos cambiaria cadenas ya guardadas y el primer arranque tras actualizar
veria «cambios» donde no hay ninguno.
```

## Nota 19

Junto a: `` let _dropsScanDone = false; ``

```text
---------------------------------------------
EL CARTEL NARANJA DEL PANEL
---------------------------------------------
Dice que lo que ves todavia no es definitivo, y no se veia NUNCA. Estaba atado
solo a la API: se creaba con `display: _apiDataReady ? "none" : "flex"`, y la
API contesta en unos cientos de milisegundos mientras el panel se construye
despues, asi que al nacer _apiDataReady ya era true y salia escondido de
fabrica. Lo unico que quedaba a la vista era el cartel del centro y, al final,
el texto de cada solapa.

Ahora vive mientras dura el escaneo, que es todo el rato que el panel puede
cambiar, y cambia de texto cuando la API entra: "leyendo la API" primero,
"buscando" despues. Hacen falta los dos textos, no vale con dejar el primero:
en cuanto la API contesta —casi siempre antes de que el escaneo acabe— seguir
diciendo que se esta leyendo la API seria mentira.

No choca con el cartel del centro: ese dice que el script esta trabajando y
tapa la pagina; este vive dentro del panel y explica por que las solapas estan
vacias o incompletas. Lo que se descarto fue un tercer texto, el contador de
puntos, que repetia al del centro (ver _startDropsPolling).
```

## Nota 20

Junto a: `` let _apiWithCategory = 0; ``

```text
Cuantas campañas traen `category`, que es de donde sale el NOMBRE DEL JUEGO
—la mitad del texto contra el que se comparan las keywords, y la imagen de la
tarjeta—. No es curiosidad: la API da 403 desde fuera del navegador, asi que
esto es lo unico que dice si el campo sigue ahi.

Se cuenta sobre TODAS las campañas y no sobre la primera. Importa: mirando solo
la primera parecio que Kick habia quitado el campo, y lo que pasaba es que esa
campaña concreta no lo traia. Verificado el 2026-08-05: llegaba en 13 de 24.

Las que no lo traen se quedan con el nombre de la sub-campaña, que es el
respaldo de siempre. NO se intenta sacar el juego de `url`: es una nota de
prensa (`about.kick.com/news-and-press/7-kicks-drop-is-here-watch-earn-...`),
asi que sus palabras son copy de marketing y meterlas en el texto que se
compara solo puede disparar una keyword —o una negativa— por accidente.
```

## Nota 21

Junto a: `` const key = _claveApi(categoryName || campaignName, status); ``

```text
Key by category name (game name) so every sub-campaign that shares
the same game lands in a single entry. A game like Rust ships many
sub-campaigns (Wallpaper Pack, Team X + Y, ...) that the DOM groups
under one "Rust - Facepunch Studios" accordion, so ACCUMULATE their
drops here instead of overwriting — otherwise only the last
sub-campaign's badge would survive.
LA CLAVE ES EL JUEGO **Y SU ESTADO**.

Un juego agrupa sus sub-campañas en una sola entrada, que es lo
que hace falta para que no se pierda ninguna. Pero esas
sub-campañas no tienen por que estar en el mismo estado, y la
entrada se pinta como UNA tarjeta en UNA sola solapa: las de los
otros estados no tenian donde salir.

Primero se intento que mandara la mas viva y se tiraran los
tramos de los demas estados (1.3.17, reportado con PUBG: la
tarjeta abierta listaba recompensas de jornadas ya cerradas).
Eso quito la mentira pero dejo el agujero: lo cerrado de un juego
abierto no salia en ningun sitio. Y se noto en la cuenta —«al
pasar de caducadas a activas baja el numero de caducadas»,
2026-09-20—, porque la pagina de cerradas SI lista esas tarjetas
y la de campañas no, asi que la solapa de cerrados del panel
decia una cosa distinta segun donde estuvieras.

Con el estado dentro de la clave, PUBG tiene dos entradas —una
abierta y otra cerrada—, cada una con sus recompensas, y las dos
salen esten donde esten, que es lo que el panel viene a hacer.
El filtro de 1.3.17 sobra: ningun tramo puede caer ya en una
entrada de otro estado.

Lo que NO cambia es lo que ve el resto del script. Los tres
buscadores de entrada (`_apiEntryForCard`, `_findEntryForTitle`,
`_apiEntryForNotifTitle`) devuelven LA MAS VIVA de las que casan,
que es exactamente el objeto que habia antes: cruzar con la fila
del DOM, marcar la pagina y avisar siguen viendo lo mismo.
```

## Nota 22

Junto a: `` searchText ``

```text
El MISMO texto contra el que se acaba de filtrar. Se
guarda porque si no, la tarjeta no puede decir por que
esta ahi: las etiquetas se calculaban sobre el titulo
que se muestra, y el filtro mira ademas el nombre de la
campaña. Una campaña que casaba solo por ahi salia en el
panel SIN NINGUNA ETIQUETA, o sea sin explicacion, y eso
es indistinguible de un fallo del filtro.

Visto de verdad: la keyword "rage" casa dentro de
"ave-rage-aden $5 Stake.com Bonus" —el nombre de la
campaña— mientras el titulo era "Slots & Casino -
Stake.com", donde "rage" no aparece.
```

## Nota 23

Junto a: `` function _apiEntryForCard(gameName) { ``

```text
---------------------------------------------
LA FILA QUE CASA POR ALGO QUE NO ESTA EN LA FILA
---------------------------------------------
El filtro de la API mira `campaña + categoria + organizacion` y el de la pagina
solo el titulo de la fila, asi que una campaña que casa por el NOMBRE DE LA
CAMPAÑA salia en el panel y la pagina la dejaba sin marcar. Es el caso que este
mismo fichero ya documentaba mas arriba: «rage» dentro de «ave-rage-aden $5
Stake.com Bonus», con la fila diciendo «Slots & Casino - Stake.com», donde
«rage» no aparece por ningun lado. Y no era solo el marcado: esa campaña no
generaba aviso nunca, y al tocar la lista de keywords su aviso se borraba solo.

El cruce se exige EXACTO y a proposito NO se usa _findEntryForTitle, que casa
por subcadena en los dos sentidos: aflojar el filtro de la pagina con una regla
laxa marcaria filas de mas, que es peor que la falta que arregla.

Y solo valen las claves que SON el nombre del juego (`keyIsCategory`). Cuando
`category` falta, la clave es el nombre de la campaña —«ED'S DROP»— y compararla
con el juego de la fila —«KICK»— no seria identidad sino coincidencia. La
consecuencia hay que decirla: las campañas sin categoria NO se rescatan por
aqui, se quedan como estaban. Cerrar ese hueco pide otra clave (el id de
subcategoria, que esta en la URL del banner de la fila y en `category.id`), y
eso es otro trabajo.
```

## Nota 24

Junto a: `` if (!_matchesKeywords(entry.searchText || titleLower)) continue; ``

```text
Mismo criterio que el escaneo de la pagina, negativas incluidas:
una campaña descartada no puede colarse por la puerta de atras
de la API y hacer sonar la alarma.

Se juzga por el texto CON EL QUE ESA ENTRADA PASO el filtro y no por el
titulo que se muestra. Con el titulo, una campaña que casa por el nombre
de la campaña —«rage» en «ave-rage-aden $5 Stake.com Bonus», titulo
«Slots & Casino - Stake.com»— no avisaba NUNCA: entraba al panel por una
puerta y se le cerraba la otra. Las negativas siguen aplicandose, que es
lo que protege esta puerta.
```

## Nota 25

Junto a: `` const panes = [ ``

```text
Los badges van tambien en PROXIMAS. Son lo que la campaña reparte y lo que
cuesta cada tramo, o sea lo unico que hace falta para decidir si te
interesa antes de que abra —y en una proxima no hay nada mas que decidir—.
Ahi salen siempre limpios, sin ✓ ni 🎁: una campaña que no ha empezado no
tiene nada reclamado ni ganado, asi que _isDropClaimed y _isDropEarned dan
false y el badge se queda con el nombre y su coste. No se fuerza a mano
precisamente por eso: si algun dia una de esas marcas apareciera aqui,
seria porque /drops/progress lo dice, y entonces hay que verlo.

La LINEA DE URGENCIA no va. Dice «cierra en …» y sobre algo que aun no ha
abierto se lee como una prisa que no existe; el «te faltan» es peor todavia,
porque no puedes ver nada. Y no es un caso teorico: la campaña de PUBG del
2026-08-21 abre mañana y cierra 63 h despues, o sea DENTRO de las 72 h que
_computeUrgency considera urgentes, asi que sin este corte la tarjeta de
proximas diria «⏳ cierra en 63 h · te faltan 1 h» el dia antes de empezar.

Cerradas sigue sin badges, que es otra decision: ahi lo que haria falta no
es el coste sino si quedo algo ganado y sin recoger —el texto de esa pestaña
dice que eso se puede reclamar aunque la ventana haya cerrado— y esos dos
datos no son el mismo trabajo.
El `status` de cada panel va con el: es el que le dice al buscador de
entradas de cual de las dos de ese juego —la abierta o la proxima— tiene que
sacar los tramos (ver `_findEntryForTitle`).
```

## Nota 26

Junto a: `` let _claimedRewardIds = new Set(); ``

```text
=============================================
DROPS YA RECLAMADOS (cruce con /drops/progress)
=============================================

El cruce es por id de reward y solo por id: /drops/campaigns y
/drops/progress devuelven el MISMO ULID para la misma reward, asi que no
hace falta adivinar por nombre. Y adivinar seria peligroso: una campaña
repite el mismo nombre en varios tramos ("x1 entry" a 60, 120, 180... en
ED'S DROP; "Darkness Jersey" a 600, 1200 y 1800 en las Football Drop).

Auditado el 2026-08-08 contra el fallo que se arreglo en Twitch, donde los
cinco tramos de una campaña de Overwatch compartian UN SOLO benefit.id y
reclamar el de 2 h marcaba los cinco. Aqui no puede pasar por dos razones,
y conviene no romper ninguna de las dos:
  1. `claimed` NO se deduce: viene en cada reward de /drops/progress, o sea
     por tramo. El Set solo lo transporta al reward homonimo del otro
     endpoint.
  2. El identificador que se usa es el `id` propio de la reward. Kick trae
     ademas `external_id` —el candidato natural a repetirse entre tramos,
     como el benefit.id de Twitch— y este script NO lo lee en ningun sitio.
Si algun dia se cruzara por `external_id` o por nombre, volveria el fallo de
Twitch, y con el se desviarian tambien el 🎁, el filtro de pendientes, el
orden por lo mas barato y la cuenta de "te faltan": los cuatro preguntan por
esto mismo.
```

## Nota 27

Junto a: `` let _claimedRewardNames = {}; ``

```text
Lo mismo pero indexado por NOMBRE, agrupado por sub-campaña. Hace falta para
la pagina: los `<li>` de recompensa no traen el id de la reward por ningun
lado —solo imagen y nombre—, asi que el cruce por id, que es el bueno, ahi no
se puede hacer. El nombre solo desempata DENTRO de su sub-campaña, que es
justo el alcance con el que se usa: una campaña puede repetir el mismo nombre
en varios tramos (las tres "Darkness Jersey" de las Football Drop), pero en la
pagina esos tramos son baldosas distintas de la MISMA fila, asi que si uno
esta reclamado y otro no, aqui no hay forma de distinguirlos y se esconderian
los dos. Se asume: perder una baldosa repetida es menos grave que dejar
colgada la que ya tienes, que es lo que se pidio esconder. Para lo que decide
de verdad —el ✓ del panel, el 🎁, los filtros— se sigue usando el id.

Y el nombre de la CAMPAÑA tampoco distingue ediciones, que es de donde salia
el fallo gordo: con lo cobrado en la edicion del año pasado se escondian sus
dos baldosas de este —una de ellas sin reclamar—, o sea la campaña entera. Por
eso el indice se construye solo con las vigentes y unicas; ver
_buildClaimedRewardIndex, que explica por que se acota asi y no por id.
```

## Nota 28

Junto a: `` function _campanaVigente(c) { ``

```text
Una campaña de /drops/progress que TODAVIA no cerro.

Se miran las DOS señales que manda, y basta una para darla por cerrada: el
`status` —que llega literalmente `"expired"`— y `ends_at`. Verificado el
2026-09-06 con la respuesta real, guardada en
`docs/api-drops-progress-expired-2026-09.json`: sus catorce campañas traen
`id`, `status`, `starts_at` y `ends_at`, y las catorce son `expired` con la
fecha ya pasada, asi que las dos señales coinciden y ninguna hay que
deducirla. Se leen las dos porque no cuesta nada y son independientes: un
`status` que no conozcamos no deja esto ciego mientras haya fecha.

De ese volcado salen ademas dos cosas que valen para todo el fichero: que el
`id` de la campaña SI existe aqui —pero no en el DOM, que es lo que obliga a
cruzar por nombre— y que `external_id` es del socio («11563»,
«2026pgs9drops_18100453») mientras que `id` es un ULID de Kick, que es
justamente por lo que este script no lee nunca `external_id`.

Sin ninguna de las dos se toma por vigente, que es la direccion segura para
lo de abajo: deja el nombre en duda en vez de resolverlo a favor de una.
```

## Nota 29

Junto a: `` const vivas = {}; ``

```text
QUE CAMPAÑAS PUEDE ESTAR MIRANDO LA PAGINA, y cuantas comparten nombre.

El indice por nombre tiene el mismo punto ciego que tenia el cruce por
benefit en Twitch: una campaña que vuelve cada temporada se llama IGUAL
en las dos ediciones, y sus recompensas tambien. `/drops/progress` trae
las viejas —de ahi sale la pestaña de reclamados—, asi que lo cobrado el
año pasado escondia la baldosa de este.

No se acota por id porque el DOM no da ninguno: los `<li>` de recompensa
solo traen imagen y nombre, y el nombre de la campaña sale de la tarjeta
que los contiene (`_findCampaignNameForKickLi`). Asi que se acota con lo
que hay, y son DOS reglas con distinto peso:

  · UNICIDAD, que es la que sostiene esto. Si un nombre aparece en mas
    de una campaña, no distingue nada y no se indexa ninguna: no se
    esconde, que es la regla de siempre —lo que no se puede juzgar se
    deja a la vista—.
  · VIGENCIA, que afina cuando se puede: este barrido corre SOLO en la
    pestaña de campañas, que enseña las abiertas, asi que una edicion ya
    cerrada no puede ser la que esta en pantalla y descartarla deja el
    nombre libre para la de este año, que si se esconde bien.

Que la segunda sirve esta VERIFICADO con la respuesta real (2026-09-06):
/drops/progress manda `status`, `starts_at` y `ends_at` por campaña. Se
llego a dar por lo contrario mirando el fixture de
`test-expiradas-reclamadas` —sus campañas van con `name`, `progress_units`
y `rewards` y nada mas—, pero eso es un fixture recortado a lo que ese
test usa, no la forma del dato.

Las dos reglas se quedan igual, porque cubren cosas distintas: la unicidad
sostiene el caso aunque un dia dejen de llegar las fechas, y no cuesta
nada. El test lleva las dos formas, con fechas y sin ellas.
```

## Nota 30

Junto a: `` function _isDropEarned(drop) { ``

```text
Ganado y sin reclamar. Mismo criterio de "sin datos, null" que el reclamado:
un drop no marcado no es un drop del que se sepa que no esta listo.

Y NUNCA en una campaña que aun no abrio. El 🎁 dice «pulsa y es tuyo», y en
proximas no hay nada que pulsar: Kick no deja reclamar antes del arranque.
Reportado el 2026-10-15 con «Counter-Strike 2 - Stake Pulse» en proximas,
con varios tickets en naranja y 🎁. No se sabe cual de los dos caminos lo
mete en el indice —que /drops/progress traiga la edicion proxima con
progreso, o que comparta ids de recompensa con una edicion anterior, que es
lo que hace una campaña semanal—, y por eso el corte va aqui y no al montar
el indice: aqui cubre los dos. Lo que decide es la fecha del propio tramo
(`starts_at`, que cae a la de la campaña), no la pestaña en la que se pinta:
una proxima vista desde abiertas sigue sin poder reclamarse.
```

## Nota 31

Junto a: `` if (_dropsScanDone && _isCampaignsPage()) highlightAndLinkDrops(); ``

```text
Repinta el panel entero, no solo las tarjetas: el progreso es lo que hace
juzgables "lo mas barato" y los filtros de estado, asi que hasta ahora no
habia con que ordenar ni con que filtrar.

Y en la pestaña de campañas se rehace ADEMAS el escaneo de la pagina, que
es lo unico que vuelve a pintar las marcas (⏳ / ⏱ / 🔔) sobre las tarjetas
de Kick: el panel se repinta aqui, pero las marcas solo dentro de
highlightAndLinkDrops. Sin esto se quedan con la cuenta de ANTES de que
llegara /drops/progress —o sea, con lo visto a cero— y la misma campaña
dice dos cosas distintas a la vez. Visto el 2026-08-22 con PUBG a 28 min
vistos de 60: la marca de la tarjeta decia "te faltan 1h" y la tarjeta del
panel, tres centimetros mas a la derecha, "te faltan 32m".

Se exige `_dropsScanDone` porque el interceptor corre en document-start:
sin esa guarda, el progreso que llega antes del primer escaneo dispararia
un escaneo sobre una pagina todavia sin montar, que vaciaria las tres
secciones y dejaria el panel en blanco hasta el escaneo de verdad.

Y el orden importa, que costo una regresion el mismo dia: el escaneo
termina llamando a `renderResults` A SECAS, y esa funcion crea tarjetas
NUEVAS, asi que los badges de recompensas y la linea de urgencia —que se
cuelgan despues, en `_updateAllCardsWithDropNames`— se quedan fuera. Con
el escaneo como unica salida, la tarjeta del panel perdia sus dos chips y
su «te faltan». Por eso el repintado normal va SIEMPRE y despues.
```

## Nota 32

Junto a: `` let needed = null; ``

```text
De las que cierran EN ese plazo se sacan DOS numeros, porque responden a
preguntas distintas y confundirlos es lo que hacia enganosa la linea:
  needed    = la mas cara -> lo que cuesta llevarse TODO lo que queda.
              Es el numero que se enseña: el minuto no cuenta si te
              dejas recompensas por el camino.
  minNeeded = la mas barata -> lo unico que decide si todavia se puede
              sacar algo. Si la mas barata no entra, ninguna entra, y
              por eso es la que manda en "no da tiempo".
Como el contador es por campaña y no por tramo, reclamar uno no reinicia
nada: el resto de cada tramo se mide siempre contra los mismos minutos
vistos. Se ignoran las de resto 0 (ganadas y sin reclamar): ahi no falta
tiempo, falta pulsar, y eso se cuenta aparte.
```

## Nota 33

Junto a: `` function _passesViewFilter(id, drops) { ``

```text
=============================================
FILTROS DE VISTA: QUE TARJETAS SE ENSEÑAN
=============================================

Una lente sobre el panel, no una segunda lista de keywords: no tocan el
resaltado de la pagina, ni las marcas de la tarjeta, ni las
notificaciones. Por eso se pueden encender y apagar sin consecuencias y
sin recargar.

Se combinan en Y —todos los encendidos tienen que cumplirse—, que es lo
que se espera al ir sumando condiciones.

Solo actuan sobre Activos a proposito: en Proximos no hay nada que cierre
ni que reclamar, y en Cerrados ya no queda ninguna decision que tomar.

REGLA DE ORO: lo que no se puede juzgar NO se esconde. _isDropClaimed y
_isDropEarned devuelven null hasta que llega /drops/progress; si eso
contara como "no cumple", el panel apareceria vacio durante el arranque y
pareceria roto justo cuando el usuario acaba de entrar.
```

## Nota 34

Junto a: `` function _remainingMinutes(drops, mode) { ``

```text
=============================================
LO QUE TE QUEDA Y EN QUE ORDEN
=============================================

Minutos de visualizacion que te faltan de una campaña. Dos lecturas del
mismo dato, porque son dos preguntas distintas y cada una tiene su sitio:
  'max' = lo que cuesta llevarte TODO lo que queda, o sea el tramo
          pendiente mas caro. Es lo que enseña la ⏱ de la tarjeta.
  'min' = lo que cuesta sacar algo, o sea el tramo pendiente mas barato.
          Es lo que ordena "lo mas barato".

El mas caro y no la suma de los pendientes, porque el contador de Kick es
por campaña: los minutos que llevas cuentan para todos sus tramos a la vez.

Ninguna de las dos mira fechas: es lo que cuesta, corra prisa o no. El
"te faltan" del aviso de cierre es otra cuenta y va por su lado.

Tres valores con tres significados distintos, y hay que respetarlos:
  null = no se sabe (sin inventario) o no queda nada pendiente
  0    = ya te lo ganaste y solo falta pulsar
  >0   = minutos de visualizacion que te faltan
```

## Nota 35

Junto a: `` function playBeep() { ``

```text
AQUI NO HAY NOTIFICACIONES DEL NAVEGADOR, y es a proposito (2026-08-08).
Habia dos, la nativa (Notification API) y GM_notification de respaldo, y con
ellas el permiso que el script pedia nada mas cargar. Se quitaron las tres
cosas: el aviso ya se da DENTRO de la pagina —la campana de la solapa, el
contador en el titulo de la pestaña y el pitido— y eso no necesita permiso,
no se acumula en el centro de notificaciones del sistema ni sigue sonando
cuando el navegador esta cerrado. Con ellas se fue `_lastNotifiedPending`,
que solo servia para no repetir el aviso nativo.

Si vuelve a hacer falta un aviso fuera de la pestaña, que sea una decision
nueva y no el respaldo de otra cosa: pedir permiso al cargar es de las pocas
cosas que un userscript hace que el usuario no puede deshacer sin ir a los
ajustes del sitio.

=============================================
FUNCIONES DE AUDIO / NOTIFICACION SONORA
=============================================
```

## Nota 36

Junto a: `` function _alertCount() { ``

```text
EL TITULO SE COMPONE EN UN SOLO SITIO, y tiene que seguir asi. Hay dos cosas que
quieren aparecer ahi —los drops pendientes y la racha del dia— y cada una se
entera de lo suyo por su cuenta. Escribiendo cada una directamente en
document.title se pisan: la de drops restaura el titulo original en cuanto sus
pendientes bajan a cero, asi que borraria la marca de la racha sin saber que
existia. Por eso las dos pasan por aqui y el titulo se REARMA entero desde
ORIGINAL_TITLE.
CUANTAS ALERTAS HAY. Se calcula aqui y solo aqui porque lo leen dos sitios que
tienen que decir lo MISMO —la etiqueta de la solapa 🔔 y el repintado de su
pestaña—, y con la cuenta escrita dos veces basta que una se quede sin la racha
para que la solapa marque (0) con una alerta dentro.

La racha del dia ya no se cuenta aparte: desde el 2026-08-27 es una
notificacion mas del almacen (ver _syncDailyNotification), asi que entra sola en
este filtro. La funcion se queda porque la leen dos sitios que tienen que decir
lo MISMO —la etiqueta de la solapa 🔔 y el repintado de su pestaña—, y con la
cuenta escrita dos veces basta que una se desvie para que la solapa marque (0)
con una alerta dentro.
```

## Nota 37

Junto a: `` function _señalesDeEvento(c) { ``

```text
---------------------------------------------
RECORDATORIO DE LA RACHA DIARIA
---------------------------------------------
Kick regala un cofre al día por ver 60 minutos de stream, y encadenarlos da
racha. Kick ya avisa de lo que hay que RECLAMAR —toast, cofre encendido, y
ademas este script lo reclama solo—, asi que ese aviso no se repite aqui: lo
que no avisa nadie es lo de ANTES, que el dia va corriendo y no has puesto
ningun stream. Eso es lo que rompe la racha, y es lo unico que dice esto.

El aviso es una tira dentro del panel, no una notificacion del sistema (ver
por que se quitaron, mas arriba). Se va sola en cuanto el reto se completa, y
la × la calla hasta el dia siguiente.

El reto que nos importa de todos los que devuelva la API. Se pide por los tres
campos y no por el primero del array: `recurrence` para no coger uno semanal,
y `condition.type` porque un reto de otra clase (seguir a alguien, chatear)
tendria umbral en otra unidad y el "te faltan N min" seria mentira.

Y que no sea un COFRE DE EVENTO (2026-10-23, el «Trick or Treat» de Halloween).
El del evento es tambien `daily` y tambien de minutos vistos —180 en vez de 60—,
asi que los dos primeros filtros lo dejan pasar.

NINGUN CAMPO SUELTO DICE «EVENTO», y eso ya se pago una vez. Con Halloween el
evento traia `active_period` (la semana que dura) y el diario no, y era lo unico
que se miraba. El 2026-11-15 el «Sunset Reward Case» (GTA VI) llego SIN el: ya no
viene en ningun reto (volcado en
docs/api-challenges-event-no-active-period-2026-11-15.json), y el cofre de
evento se esfumo de la baldosa y de la banda sin un error. El diario seguia
bien solo porque la API lo devuelve primero.

Asi que se cuentan las tres SEÑALES que ha dado un evento y ninguna ha dado el
diario, y es el diario el reto que MENOS tenga:
  · `active_period`, la de Halloween;
  · `featured: true`, en los dos eventos vistos y nunca en el diario. Dice donde
    lo pone Kick en el carrusel, no que sea un evento: por eso no decide sola;
  · un cofre animado que no es el del diario. El diario lleva siempre el de
    `rewards/daily-rewards/` y cada evento el suyo (`halloween-2610`,
    `gta-vi-2611`): es lo que hace que su modal se vea distinto.
Con empate manda el orden de la API, que hasta hoy ha dado siempre el diario
primero. Y con dos señales o mas no es el diario aunque no quede otro: un evento
que llegue solo no puede ponerse a medir la racha.

Y UNA CUARTA SEÑAL, DE KICK Y CON TODAS LAS LETRAS (visto el 2026-12-01):
`contributes_to_streak`. Llega en los tres retos de ese dia —`true` el diario,
`false` el Sunset Reward Case y el Weekly Reward— y dice justo lo que aqui se
deducia. Cuando un reto lo trae a `true`, ese es el diario y no se cuenta nada
mas (ver _dailyWatchChallenge); a `false`, es una señal mas de que no lo es. Las
otras tres se quedan para la respuesta que no lo traiga.
```

## Nota 38

Junto a: `` function _eventWatchChallenges() { ``

```text
Los OTROS COFRES, todos los que haya: los de minutos vistos que no son el diario y
dan alguna señal de evento (ver _señalesDeEvento). Solo los de minutos vistos
porque son los unicos cuyo progreso sabe pintar la baldosa, y con alguna señal
para que un reto de otra clase que no conocemos no salga como evento por
eliminacion. NO entran en la racha ni en su aviso: la racha es del cofre diario,
y ninguno de estos la salva ni la rompe.

EL SEMANAL ENTRA AQUI (2026-12-01): «Weekly Reward», `recurrence: "weekly"`, 600
minutos de lunes a lunes (ventana `2026-11-30T00:00Z` -> `2026-12-07T00:00Z`), con
su propio cofre (`rewards/weekly-rewards-2612/`). No es un evento, pero se pinta y
se cobra igual que uno: baldosa con su nombre y su video, banda bajo el medidor
con el «se reinicia en 5d …», y el automatico lo cobra con los demas. Ese dia ya
entraba solo por su video, que no es el del diario; se nombra aparte para que no
dependa de eso —un semanal con la animacion del diario se habria quedado fuera
sin un error—.
```

## Nota 39

Junto a: `` const STREAK_BATTERY_URL = 'https://static.kick.com/rewards/streaks-battery.webm'; ``

```text
=============================================
EL MEDIDOR DE RACHA
=============================================
Lo que el modal del cofre enseña arriba —los galones y el «x1 day»— traido a la
pestaña 🔔 del panel, junto a cuando se reinicia y si la racha de hoy esta a
salvo. Pedido el 2026-09-21: el aviso de la racha ya vive ahi, y el numero que
dice CUANTO llevas encadenado estaba en el unico sitio del que el aviso queria
sacarte.

Las tres cosas salen de tres fuentes distintas, y conviene no mezclarlas:
  · los DIAS, de `/gamification/streak` —antes `/gamification/users/<id>/streak`—
    (ver _kickStreakDays);
  · el REINICIO, de `window.ends_at` del reto, que es el mismo instante que Kick
    escribe en su modal (verificado el 2026-08-11, ver KICK_CHALLENGES_URL);
  · y A SALVO, del `status` del reto.

Los CINCO galones eran la escala fija de Kick y NO venian en ninguna respuesta:
un adorno de su UI. Se pintaban como escala —cuantos de cinco— con el numero de
verdad escrito al lado.

CAMBIADOS POR LA BATERIA DE KICK el 2026-12-08, a peticion del usuario. Kick ya
no pinta los cinco galones: el menu de la cuenta enseña, bajo «Rachas», una
bateria verde animada y «x78» (y al lado el rayo de las recargas, ver
_chipRecargas), y la ventana de siete dias con `streak-claimed.svg` y
`streak-upcoming.svg`. La bateria es un <video>, no una imagen —medido ese dia en
el menu abierto—:

  <div class="relative h-4 w-[19px] shrink-0 overflow-hidden">
    <video src="https://static.kick.com/rewards/streaks-battery.webm" autoplay loop
           playsinline class="absolute top-[-5.56%] left-[2.38%] h-[111.11%]
           w-[95.24%] max-w-none object-contain"></video></div>
  <span class="text-sm font-semibold text-lime-100">x78</span>

El webm es de 600×600 y Kick lo recorta en esa caja; se copia la caja tal cual.
No hay version fija: `streaks-battery.png`, `.svg`, `.webp` y `.gif` dan error.
La cifra va en rgb(175, 250, 167). Sin numero, o con racha 0, la bateria va en
gris: verde afirmaria una racha que no se sabe o que no hay.
```

## Nota 40

Junto a: `` const STREAK_MODAL_WAIT_MS = 6000; ``

```text
ABRIR EL MODAL PARA LEER, Y CERRARLO.

La racha solo viaja cuando la pagina abre el modal del cofre, asi que si no la
has abierto hoy no hay nada que interceptar. La alternativa era componer la URL
nosotros, y eso obliga a conocer tu id de cuenta; se descarto por eso y no por
dificultad (decision del 2026-09-22).

Desde el 2026-11-24 la pagina la pide tambien al cargar (ver _kickStreakDays),
asi que este camino pasa a ser el RESPALDO: casi siempre el numero ya llego
solo y la fila no llega a ser pulsable. Se queda para cuando no sea asi.

Es la unica cosa de todo el script que abre una ventana, asi que va con tres
frenos:
  · LO PIDES TU. No lo dispara ningun render ni ningun temporizador: lo dispara
    el clic en la fila del medidor, que para eso lleva cursor y aviso.
  · UNA VEZ AL DIA. El numero se guarda con el dia local, y mientras valga la
    fila ni siquiera es pulsable: no hay nada que volver a leer.
  · DE UNA EN UNA. Mientras haya un intento en marcha, otro clic no hace nada.
    Si el intento falla —no hay cofre, el modal no monta, la peticion no pasa—
    la fila se queda como estaba y se puede volver a pulsar.

Y no reclama nada: usa `_openDailyRewardModal`, que es el camino que NO pulsa el
primario del dialogo (el que si lo pulsa es `_claimDailyRewardNow`).
```

## Nota 41

Junto a: `` const STREAK_BEEP_KEY = "kick_drops_streak_beep"; ``

```text
La fila del medidor. Devuelve null cuando no hay reto del dia: sin el no hay ni
reinicio que contar ni racha que estar a salvo, y un medidor suelto no dice nada.
=============================================
EL AVISO DE LA RACHA: UNA VEZ POR EPISODIO
=============================================
La racha dejo de tener fila propia (ver renderNotificationsTab) y con ella se
fue la forma de callarla: el medidor se queda en «en riesgo» hasta que la
salves, lo apagues o no. Asi que lo que se puede descartar es el RUIDO —el
pitido y la cuenta— y no el aviso, que es justo lo que se pidio el 2026-09-22.

Y si el ruido no se puede apagar viendo la fila, el bucle deja de ser
proporcionado: repetir cada 5 s durante la hora que cuesta ganar el cofre es
castigo, no recordatorio. Suena UNA vez por episodio, y un episodio es
    <la ventana del reto> + <el dia de tu calendario>
que son exactamente los dos instantes en que la racha vuelve a estar en juego:
a las 18:00 en UTC−6 se abre la ventana nueva, y a medianoche local amanece con
el reto de ayer todavia sin hacer (ver `_diaLocal` y la segunda alarma de
_syncDailyNotification, que reabre la marca de visto por lo mismo).

LA MARCA SE GUARDA, y eso NO es un detalle: el script recarga la pagina sola
cada 15 minutos (ver el `setInterval` del final). Con la marca solo en memoria,
«una vez por episodio» se habria convertido en un pitido cada cuarto de hora —el
bucle otra vez, mas lento y mas dificil de relacionar con su causa—. Lo unico
que se guarda es esa marca: la clave de la ventana y el dia local, ni un dato
mas.
```

## Nota 42

Junto a: `` function _enfocarSolapaDeAlertas() { ``

```text
LA SOLAPA 🔔 SE PONE DELANTE, y solo aqui: al cargar y cuando la racha vuelve a
estar en juego. NO en cada repintado —eso dejaria las otras tres solapas sin
poder usarse, porque cualquier dato que llegara te devolveria aqui— y no sin la
casilla de cerrados/completados puesta.

Esa casilla es la que decide, y no es arbitrario: con ella el script ya te cobra
el cofre solo, asi que lo unico que queda en tus manos es ver los 60 minutos, y
es lo unico por lo que tiene sentido plantarse. Sin ella no gestiona tu cofre y
no le toca insistir.
Devuelve si de verdad enfoco algo, que es lo que su llamador necesita saber
para no dar por hecho un intento que no se hizo.
```

## Nota 43

Junto a: `` if (_alertaDiariaPendiente()) { ``

```text
EL 👁️ CALLA EL RUIDO, NO EL AVISO. Sale solo mientras la alerta del dia
sigue sonando; pulsarlo le quita el pitido y la cuenta de la solapa y del
titulo, y el medidor se queda exactamente igual, en «en riesgo», hasta que
la racha este a salvo de verdad (decidido el 2026-09-22).

Y no calla para siempre: al abrirse la ventana nueva o al amanecer otro dia
de calendario, la marca de visto caduca y vuelve a sonar una vez (ver la
segunda alarma en _syncDailyNotification y _avisarRachaUnaVez). Callarlo
por la noche y perder la racha al dia siguiente es justo lo que se reporto
el 2026-09-21.
```

## Nota 44

Junto a: `` function _eventMeterRows() { ``

```text
LA BANDA DE UN COFRE DE EVENTO, debajo del medidor de racha (pedido el
2026-10-23 con el «Trick or Treat»). Es SOLO INFORMATIVA, y eso es lo que la
separa del medidor: un evento no salva ni rompe la racha, asi que no avisa, no
suena, no planta el panel en 🔔 y no lleva 👁️ que callar. Dice lo que dice su
baldosa —cuanto llevas de cuanto y cuanto te falta— para tenerlo a la vista
desde cualquier pestaña, y cuando se reinicia, que es cuando ese dia se pierde.

La barrita de la izquierda hace de los galones del medidor: el evento no tiene
escala fija de dias, tiene minutos, y una barra los cuenta mejor.

No lleva textos nuevos: el nombre es el que da Kick (ver _eventChestCards) y el
resto reutiliza claves que ya estan en los 16 idiomas.

Pulsarla abre el modal del cofre, como la baldosa y el medidor: solo abre.
```

## Nota 45

Junto a: `` function _dailyReminderState() { ``

```text
Que hacer con el reto de hoy. Los tres estados de Kick estan verificados
(2026-08-11, siguiendo un reto de principio a fin):

  in_progress  acumulando. Es el UNICO que avisa, y no cambia de nombre en todo
               el trayecto: 0, 14 y 58 de 60 son los tres `in_progress`.
  claimable    los 60 cumplidos, esperando el clic. NO se avisa: de esto ya te
               avisa Kick (toast propio y el cofre de la barra encendido con
               `reward-available-CTA.webm`, que es lo que mira _checkDailyReward)
               y encima el script lo reclama solo si tienes la casilla puesta.
  claimed      cobrado. Trae dos campos que los otros no: `claimed_at` y
               `winner{card_url, id, rarity}`, o sea QUE te toco. El cofre de la
               barra vuelve a ser el SVG sin video.

Podria aparecer un cuarto (un "perdido" para el dia que se cierra sin reclamar) y
entraria ya callado, porque solo `in_progress` habla. Al reves —avisar salvo que
diga "reclamado"— un nombre nuevo daria la lata a diario.

Las otras dos comprobaciones NO son redundantes con el status:

  · progress vs threshold cubre el instante en que los 60 estan cumplidos y el
    status todavia no ha pasado a `claimable`. Sin ella, ahi diria "60 de 60".
  · la ventana ya cerrada cubre la pestaña que se queda abierta. `_kickChallenges`
    vive en memoria y esto es un sitio de ver streams: cruzada la hora de cierre
    —las 18:00 de este ejemplo, ver `ends_at` mas arriba— el reto en memoria pasa
    a ser de un dia que ya no se puede ganar, y sin este corte el aviso seguiria
    pidiendote que corras por algo que ya no esta.
```

## Nota 46

Junto a: `` const DAILY_NOTIF_PREFIX = 'kick-daily|'; ``

```text
LA RACHA ES UNA ALERTA MAS, y desde el 2026-08-27 lo es de verdad: una
notificacion del MISMO almacen que las de campaña nueva, con su misma fila, su
misma cuenta, su mismo pitido en bucle y su mismo 👁️ para marcarla vista. Antes
era una fila aparte con recuadro propio, una × para callarla y un pitido de UNA
vez: tres comportamientos distintos para algo que el panel presenta como una
alerta mas. Lo unico que la sigue distinguiendo es que su 👁️ no lleva a ninguna
parte, porque no hay campaña a la que ir.

La clave lleva LA VENTANA del reto, y de ahi sale gratis el «se resetea cada
dia»: cerrada la ventana, el reto nuevo trae otra `starts_at`, o sea otra clave,
o sea una alerta nueva que vuelve a sonar aunque ayer la marcaras vista.

Y se marca sola cuando el reto deja de estar pendiente —lo completaste, lo
cobraste o se cerro la ventana—: seguir sonando con los 60 minutos ya hechos
seria pedirte un clic por algo que ya no puedes perder.
```

## Nota 47

Junto a: `` function _diaLocal(ms) { ``

```text
EL DIA DEL RELOJ DE TU MAQUINA, que NO es el dia del reto.

La ventana de Kick va de medianoche UTC a medianoche UTC, asi que en UTC−6
ruedа a las 18:00 de la tarde. Los dos «dias» se solapan seis horas, y en esas
seis horas caben dos cosas que parecen la misma y no lo son: marcar el aviso
visto «esta noche» silencia la ventana que muere MAÑANA A LAS 18:00.

Reportado el 2026-09-21: «ayer la marque como visto y no lo vi, y hoy se me
olvido». Es exactamente eso. El aviso hizo lo que se le pidio —callarse— y la
racha se perdio igual, porque entre el clic y el cierre de la ventana pasaba un
dia entero de calendario sin que nadie volviera a decir nada.

Se compara en el huso de tu maquina y no en UTC a proposito: lo que se quiere
reproducir es «amaneci y sigue sin estar hecho», y amanecer es local.
```

## Nota 48

Junto a: `` if (ya.seen) { ``

```text
LA SEGUNDA ALARMA: un dia nuevo del CALENDARIO vuelve a encenderla.

La marca de «visto» dice «ya me he enterado», y eso caduca: si ha
amanecido otra vez y el reto sigue sin hacerse, no te has enterado de
lo de hoy, te enteraste de lo de ayer. Sin esto, el unico despertador
era el cambio de VENTANA —que en UTC−6 llega a las 18:00— y para
entonces la racha ya se perdio (ver `_diaLocal`).

Suena UNA vez por dia de calendario como mucho: se apunta el dia en
que se marco vista y solo se reabre cuando ese dia ya no es hoy. Y
solo mientras el reto siga pendiente, porque esta rama entera vive
dentro de `if (state)`: completado o cobrado, no hay nada que decir.
```

## Nota 49

Junto a: `` const MEDIANOCHE_MARGEN_MS = 5000; ``

```text
EL RELEVO DE VENTANA. A la hora de cierre (las 18:00 en UTC−6, ver `ends_at`) el
reto de hoy muere y Kick abre el de mañana. Lo que hay en `_kickChallenges` se
queda viejo, y sin esto la tira se callaba —por el corte de ventana cerrada— y ya
no volvia hasta recargar: o sea que el dia siguiente empezaba sin recordatorio en
cualquier pestaña que llevara abierta desde antes.

Va con UN temporizador puesto al instante exacto del cierre, no sondeando cada
pocos minutos: la hora la dice la propia API, asi que preguntar en bucle solo
seria ruido para acertar lo que ya sabemos.

El margen de 5 s es porque el que rota es el servidor: pidiendolo en el mismo
segundo puede contestar todavia con el reto viejo. Si aun asi llega cerrado se
reintenta, espaciado y contado —hasta 5 veces—: sin tope, un servidor que no
rotara nos dejaria pidiendolo cada minuto para siempre.
EL DESPERTADOR DE MEDIANOCHE, que es la pareja del relevo de ventana.

La re-alerta del dia nuevo (ver `_syncDailyNotification`) se decide al repintar,
y en una pestaña que lleva abierta desde ayer no repinta nadie: el unico
temporizador que habia se despierta al CERRAR la ventana del reto, o sea a las
18:00 en UTC−6, que es justo lo tarde que este arreglo viene a evitar. Con este,
el aviso vuelve solo en cuanto cambia el dia del calendario.

Va con UN temporizador puesto al instante exacto, no sondeando: la medianoche se
sabe, y preguntar cada pocos minutos solo seria ruido para acertar lo que ya
sabemos. Se rearma en cada `_updateDailyReminder`, que es lo que corre despues.

Los 5 s de margen son para no caer justo en el filo del cambio de dia y que
`_diaLocal` siga devolviendo el de ayer por un puñado de milisegundos.
```

## Nota 50

Junto a: `` function createInventoryCheckboxes(inline = false) { ``

```text
LA RACHA, COMO UNA ALERTA MAS. Vivia en una tira encima de las solapas, y desde
ahi decia dos cosas a la vez sin querer: que era urgente —estaba encima de todo,
siempre a la vista— y que no era una alerta, porque el contador 🔔 no la contaba.
Reportado el 2026-08-22: el aviso del cofre salia pegado a la solapa de abiertos,
que es justo donde no pasa nada de eso. Ahora es una fila de la pestaña 🔔, con
su cuenta, y va PRIMERA porque es lo unico de ahi que caduca hoy.

Se construye con el estado ya resuelto en vez de crear el nodo vacio y llenarlo
luego: la pestaña se repinta entera en cada cambio, asi que un nodo persistente
que hubiera que encender y apagar seria un estado mas que mantener en sincronia.
```

## Nota 51

Junto a: `` _dropsReviewInProgress = true; ``

```text
Y en campañas, que es donde estan las barras y el boton desde el
rediseño. Sin esto, marcar la casilla aqui solo guardaba el ajuste:
el barrido que reclama ya habia terminado con la casilla apagada y
no volvia a correr hasta la siguiente carga, asi que el drop
completo se quedaba sin reclamar hasta que recargabas. Reportado el
2026-08-22 con PGS 9 Comic Boom: la casilla marcada, el boton
«Claim» delante, y nada.

Va en modo "claim" —reclama y no oculta nada— por lo mismo que
_finishReviewOutsideClaimed: esconder campañas abiertas en la
pagina de campañas abiertas no es lo que pide la casilla.

Apagarla no lleva recarga: aqui no se escondio nada que haya que
devolver, y lo unico que cambia es que el proximo barrido no
reclamara.
```

## Nota 52

Junto a: `` const pendingNotifs = getNotifications().filter(n => ``

```text
QUE SOLAPA SALE DELANTE AL ABRIR. Solo la deciden los avisos de CAMPAÑA,
como hasta ahora. La racha no entra aqui aunque cuente como aviso pendiente:
su foco lo decide `_avisarRachaUnaVez`, que sabe dos cosas que este punto no
puede saber —si la casilla de cerrados/completados esta puesta, y si la racha
sigue en riesgo—, y ademas llega cuando `/challenges` ya ha contestado, que
al construir el panel casi nunca es el caso.

Dejarla aqui tambien la habria enfocado sin la casilla y habria dejado de
hacerlo al silenciarla, que son las dos cosas que el 2026-09-22 se pidieron
al reves.
```

## Nota 53

Junto a: `` const PANEL_Z = 9999; ``

```text
EL PANEL SE METE DEBAJO DE LOS MODALES Y LOS MENUS DE KICK, no encima.

Reportado el 2026-10-15, en movil y en escritorio: con «Mas detalles» o el
cofre abiertos, el velo oscuro de Kick cubria la pagina pero no el panel, que
seguia brillando por encima y en movil tapaba parte del modal. Medido ese
mismo dia en escritorio con «Mas detalles»: el dialogo de Radix y su velo van
con `z-index: 601` (la clase `z-dialog`), los dos colgados de <body>, y el
panel con 9999. Radix ya lo marca `aria-hidden` y le quita los clics; lo
unico que faltaba era el orden de las capas.

No se copia el 601: es un token de Kick y puede cambiar. Se lee del modal
abierto y el panel se pone UNA capa por debajo, asi que el velo lo sombrea
como al resto de la pagina, y sigue por encima de todo lo demas. Al cerrarse
vuelve a 9999.

Se cuentan los dialogos de Radix (escritorio) y los drawers de vaul (movil, ver
la nota del cofre), y solo ABIERTOS: los dos dicen su estado en `data-state`.
Kick deja montado y oculto el centro de privacidad de OneTrust con
`role="dialog"` y sin `data-state`, asi que ese no mueve nada.
```

## Nota 54

Junto a: `` let _baseRecordada = null; ``

```text
Y LA BASE ES LA BARRA DE KICK, no 9999. Reportado el 2026-10-15 en movil: el menu
de la cuenta y la busqueda se abrian por debajo del panel. Medido ese dia con un
iframe de 380 px: el menu movil es un `.z-modal` (501) DENTRO de la barra, que es
`nav.z-navbar` con 301 y la que compite con el panel; la busqueda movil es otra
barra, `nav` con `z-[402]`. Con los dialogos (601) y los menus de escritorio
(701), todo lo que Kick abre desde arriba vive de 301 para arriba.

Asi que el panel se pone una capa por debajo de la barra: queda por encima del
contenido de la pagina y por debajo de cualquier cosa que Kick abra. Se lee de la
barra y no se copia. Sin barra a la vista —el arnes de pruebas— la base sigue
siendo 9999, y lo de los modales de arriba se queda de red por si algun dia Kick
abre algo por debajo de su barra.

Y SE RECUERDA. Al abrir la busqueda en movil Kick DESMONTA la barra normal y
monta la de busqueda en su lugar (por eso en la medicion la barra vieja salio
0x0: ya no estaba). Sin memoria, justo con la busqueda abierta no habia barra
que leer y el panel volvia a 9999, encima de los resultados —reportado el mismo
dia, ya con esto puesto—. La base vista una vez vale mientras dure la pagina.
```

## Nota 55

Junto a: `` const REVELACION_CIERRE_MS = 1500; ``

```text
EL «¡RECLAMADO!» DE LA PESTAÑA RECOMPENSAS, CERRADO SOLO CON LA CASILLA PUESTA.

Pedido el 2026-10-15 con captura: en /drops/rewards, al cobrar, Kick tapa la
pantalla con un dialogo a pantalla completa —un video en bucle, «¡Reclamado!» y
la recompensa— que solo se va con su X. Con la reclamacion automatica puesta
nadie esta mirando, asi que el script lo cierra el mismo, y solo ahi: sin la
casilla, o en otra pestaña, el dialogo se queda como lo pinta Kick.

Se reconoce sin depender del idioma: es un dialogo de Radix abierto con el
video `/rewards/open-reveal` dentro (el `aria-label` del boton dice «Salir» en
español y cambia con el idioma). El boton es el que lleva el icono `Cross` del
sistema de diseño de Kick; si no se encuentra, no se pulsa nada.

Se espera un momento antes de pulsar, para que la recompensa llegue a verse si
alguien SI estaba mirando, y se marca el dialogo para no pulsarlo dos veces:
el observer se despierta con cada portal que monta o desmonta Kick.
```

## Nota 56

Junto a: `` const SCROLL_MARGIN_TOP = "100px"; ``

```text
=============================================
CAMPAIGN CARD RENDERING (Kick-style)
=============================================

Deja el TITULO de la campaña pegado al borde de arriba.

Lo que NO se hace es centrar el nodo de la campaña. En el DOM nuevo un grupo de
juego mide varias pantallas —el de KICK trae 11 sub-campañas con sus
recompensas—, asi que centrarlo deja el titulo muy por encima del borde
superior: acabas en mitad de la lista, sin ver a que campaña llegaste. Ese era
el sintoma de "no enfoca el texto, enfoca el medio del div".

El margen es el mismo `scroll-margin-top` que ya llevan las campañas
resaltadas, y hace falta ponerlo aparte porque el ancla es el titulo y no el
nodo resaltado: la cabecera de Kick es fija, asi que sin el, "arriba del todo"
queda justo debajo de ella.
```

## Nota 57

Junto a: `` const FOCUS_TARGET_TTL_MS = 30000; ``

```text
=============================================
IR A UNA CAMPAÑA QUE ESTA EN OTRA PESTAÑA
=============================================
Cada seccion es una pestaña con pagina propia —abiertas, proximas, cerradas— y
el panel las lista las tres juntas. Asi que pulsar una tarjeta muchas veces
significa "llevame a otra pagina", y llegar no basta: hay que dejarte delante
de la campaña, igual que cuando ya esta en la pestaña que miras.

Las pestañas de Kick RECARGAN la pagina. Ese es el detalle que manda: el clic
que apunta el destino es el mismo que mata la ejecucion que lo apunto. Ya hubo
aqui un intento con una variable en memoria, y no fallaba a veces —no podia
funcionar nunca—. Por eso el destino va a GM_setValue, que es lo unico que
cruza al otro lado.

Se guarda con marca de tiempo y caduca: si la navegacion no llega a ocurrir
(cierras la pestaña, Kick devuelve un error), un destino olvidado haria saltar
el scroll en una visita cualquiera de mañana, sin que nadie lo hubiera pedido.
```

## Nota 58

Junto a: `` const PANEL_FOCUS_MS = 20000; ``

```text
=============================================
Y LA MISMA CAMPAÑA, ENFOCADA TAMBIEN EN EL PANEL
=============================================
Pulsas una tarjeta del panel que vive en otra pestaña, el script te lleva alli
y enfoca la campaña en la pagina. Pero las pestañas de Kick RECARGAN, asi que el
panel se construye de cero: su lista vuelve arriba, a la solapa que toque (🔔 si
hay avisos), y la tarjeta que acabas de pulsar ya no esta a la vista. Pedido el
2026-10-02: que el panel tambien vuelva a ella. Es el mismo mecanismo que el del
script de Twitch.

NO SE PONE UNA VEZ: SE REPONE DURANTE UN RATO. El panel se repinta varias veces
al llegar —el escaneo, la API, el progreso— y cada repintado crea las tarjetas
de nuevo y deja la lista donde caiga. Asi que el foco vive unos segundos y cada
pintado lo vuelve a aplicar (al final de renderResults y de
_updateAllCardsWithDropNames). Se suelta antes si tocas el panel.

Lo que hace, y nada mas: abrir la solapa de la tarjeta, desplazar la lista del
panel hasta dejarla en medio y marcarla. La lista se desplaza a mano y no con
scrollIntoView, que movería tambien la PAGINA y le quitaria el sitio a la
campaña que se acaba de enfocar alli.

LA MARCA SE CAMBIO EL 2026-12-11, porque no se veia. Era un contorno de 2 px
del color de la solapa, por fuera: el mismo verde del borde que llevan TODAS
las tarjetas abiertas, asi que la marcada parecia una mas. Y como la lista la
deja arriba del todo cuando no cabe centrada, el borde de la lista recortaba
el contorno por arriba. Visto en el navegador: la tarjeta SI subia y llevaba
`data-panel-focus`, pero el usuario no veia ningun foco. Ahora lleva un velo
del acento por encima del fondo —`backgroundImage`, que se pinta sobre el
`backgroundColor` de la tarjeta sin tocarlo, y se quita con el foco— y el
contorno va por dentro (`outlineOffset: -2px`), donde nada lo recorta.
```

## Nota 59

Junto a: `` function _focusCampaignOnPage(campaign) { ``

```text
Enfoca la campaña SI ESTA EN ESTA PAGINA. Devuelve si lo consiguio, para que
quien llame sepa si todavia hace falta cambiar de pestaña.

Los tres intentos van de lo mas preciso a lo mas general, y el tercero es el
que faltaba: una SUB-CAMPAÑA de la pestaña que ya tienes delante no tiene nodo
escaneado propio —la pagina las agrupa por juego y solo el grupo se marca—,
asi que los dos primeros fallaban y se acababa mandando a "cambiar de pestaña"
a alguien que ya estaba en ella. El resultado era pulsar «Football Drop:
Jungle Jersey - KICK» estando en cerradas y no ir a ningun sitio.

Y el tercero es tambien el que se pasaba de listo, que es el fallo de ahora:
busca un ENCABEZADO QUE SE LLAME ASI, y el nombre propio de un grupo es el del
JUEGO. Un juego con campañas en dos estados —lo normal en las de KICK, que
tiene abiertas y cerradas a la vez— escribe el mismo «KICK» en las dos
paginas, asi que pulsar la cerrada estando en abiertas encontraba el titulo
del grupo ABIERTO, hacia scroll hasta el y daba por hecho el trabajo: nunca se
cambiaba de pestaña. Se veia como "a veces el clic no lleva a ningun sitio", y
el "a veces" era justo esto: falla solo cuando la pagina que tienes delante
trae el mismo nombre de juego. Comprobado tambien en reclamados, que agrupa
por juego igual.

Por eso el nombre solo vale EN LA PAGINA DONDE VIVE la campaña (_pageShowsCampaign).
Los dos primeros intentos no necesitan esa cautela: el nodo escaneado es de
ESTA pagina por construccion. Lo que si se les añade es que el nodo se VEA:
Kick deja montadas las pestañas inactivas con display:none, y a un nodo
escondido no se llega haciendo scroll —seria decir que si con la pantalla
igual—, asi que ahi es mejor contestar que no esta y cambiar de pestaña.
```

## Nota 60

Junto a: `` function _pageShowsCampaign(campaign) { ``

```text
¿Puede esta campaña estar en la pagina que hay delante? Es una pregunta de
RUTA, no de DOM: en el diseño de ahora cada pestaña lista un solo estado, asi
que una cerrada no puede estar en abiertas por mucho que el juego se llame
igual en las dos.

Dos salidas antes de comparar:
  · Reclamados no lista ninguno de los tres estados —son las recompensas que ya
    recogiste, agrupadas por juego—, asi que ahi la respuesta es no siempre.
    Sin esto, estando en reclamados el clic se quedaba enfocando el grupo del
    mismo juego en vez de llevarte a la campaña.
  · Sin estado de ruta (_routeStatus a null) es el DOM VIEJO, donde las tres
    secciones convivian en /drops/all-campaigns: ahi cualquier campaña puede
    estar en la pagina y la busqueda por nombre sigue valiendo como hasta hoy.
```

## Nota 61

Junto a: `` function _shareTextFor(campaign) { ``

```text
=============================================
COMPARTIR UNA CAMPAÑA
=============================================
El enlace es LA PESTAÑA DONDE VIVE la campaña —abiertas o proximas, segun su
estado— y no la campaña. No es pereza: en Kick una campaña NO TIENE DIRECCION,
y esto se comprobo por cuatro vias que no dependen unas de otras, asi que no
hace falta volver a intentarlo:

  1. En el volcado del DOM de /drops/campaigns no hay ni un `href` de campaña.
     Los unicos enlaces de una campaña son los dos botones "Participate", y
     apuntan a /category/<slug>/drops — la pagina del JUEGO, no de la campaña.
  2. "More details" no es un enlace: es un disparador de dialogo de Radix
     (`aria-haspopup="dialog"`, `aria-controls="radix-..."`). El detalle de una
     campaña es un modal, y los modales de Radix no tocan la URL.
  3. En todo el JS que carga la pagina hay UNA sola lectura de parametro de
     URL —`searchParams.get("region")`— y esta en un script de terceros, no en
     la app de Kick. Ningun parametro que abra una campaña.
  4. La documentacion oficial (KickEngineering/KickDevDocs): `drops-faqs.md`
     enumera todos los sitios donde un espectador ve un drop —categoria,
     directo, inventario y "All Campaigns page"— y una pagina por campaña NO
     esta en la lista; `drops/public-api.md` documenta `campaign_id` solo como
     FILTRO de la API de reclamos de la organizacion, sin ninguna URL de web.

O sea que aqui no hay equivalente al /drops/campaigns?dropID=<id> de Twitch,
que funciona porque su pagina si lee ese parametro. Y hay un campo que ENGAÑA:
`campaign.url` NO es la campaña, es una nota de prensa
(about.kick.com/news-and-press/...), ver el comentario de fetchDropsFromAPI.

Lo mas especifico que Kick reconoce es la pagina de categoria, la misma a la
que va su "Participate": se podria armar con `category.slug` de la API. Se
decidio NO usarla —el enlace va a la lista— y queda dicho aqui para que la
proxima vez sea una decision y no un descubrimiento. Ojo si se retoma:
`category` solo llega en parte de las campañas (13 de 24 el 2026-08-05), asi
que habria que decidir tambien que hacer con las que no lo traen.
```

## Nota 62

Junto a: `` if (campaign.status === 'active' || campaign.status === 'upcoming') { ``

```text
Compartir lo que todavia se puede conseguir: abiertas y proximas. Una
proxima es justo lo que interesa avisar con tiempo —el texto lleva la
fecha de apertura y lo que va a repartir—, y su enlace va a SU pestaña,
no a la de abiertas (ver _shareTextFor).

Las cerradas no. Mandan a alguien a por algo que ya no puede conseguir, y
el texto ni lo diria: lleva fechas, no un "esto ya acabo". De paso se cae
un fallo real: _shareTextFor saca los tramos con _findEntryForTitle, que
casa por aproximacion contra el nombre del juego, asi que una campaña
cerrada de un juego que ademas tiene una abierta se llevaria los tramos DE
LA ABIERTA bajo el titulo de la cerrada.
```

## Nota 63

Junto a: `` card.onclick = () => { ``

```text
Reward items (only for active drops) - from DOM or API fallback
if (isActive) {
    if (campaign.rewards && campaign.rewards.length > 0) {
        const rwRow = document.createElement("div");
        rwRow.style.display = "flex";
        rwRow.style.flexWrap = "wrap";
        rwRow.style.gap = "4px";
        rwRow.style.marginBottom = "4px";
        campaign.rewards.forEach(rw => {
            const rwChip = document.createElement("span");
            const time = rw.time.split(" ").slice(1).join(" ");
            rwChip.textContent = rw.name + (rw.time ? ` (${time})` : '');
            Object.assign(rwChip.style, {
                padding: "1px 6px", backgroundColor: colors.surface,
                color: colors.gray, border: `1px solid ${colors.border}`,
                borderRadius: "6px", fontSize: "10px",
            });
            rwRow.appendChild(rwChip);
        });
        card.appendChild(rwRow);
    } else {
        // API fallback when DOM rewards are not available
        const apiDrops = _findDropNamesForTitle(campaign.title);
        if (apiDrops && apiDrops.length > 0) {
            _appendDropNamesTo(card, apiDrops);
        }
    }
}

Click to scroll to element on page
```

## Nota 64

Junto a: `` function _apiDateRange(drops) { ``

```text
=============================================
RENDER RESULTS IN PANEL
=============================================

---------------------------------------------
LAS CAMPAÑAS QUE NO ESTAN DELANTE
---------------------------------------------
El escaneo del DOM solo ve la pestaña abierta, y las de Kick recargan la
pagina, asi que no hay forma de tener las tres secciones leyendo la web. Lo
que falta se saca de la API, que las devuelve todas de una vez.

Se dedupla contra lo ya escaneado por TITULO: la campaña que si esta
delante se queda con su tarjeta del DOM, que es mejor —lleva imagen, el
rango de fechas tal y como lo escribe Kick, y sabe hacer scroll hasta ella—.
De la API vienen solo las que no tienen tarjeta propia.
```

## Nota 65

Junto a: `` if (seen.has(_claveApi(_fold(title.toLowerCase()), status))) continue; ``

```text
`seen` y `seenSubNames` llegan doblados desde renderResults (ver
_fold), asi que la entrada de la API se dobla tambien: si no, una
tilde de diferencia entre las dos fuentes saca la campaña dos veces.
TAPA LA QUE ESTA DELANTE, Y SOLO EN SU MISMA SOLAPA. La tarjeta del
DOM manda sobre su gemela de la API: lleva imagen, la fecha tal y como
la escribe Kick y sabe hacer scroll hasta si misma.

Pero una tarjeta del DOM en OTRO estado no es la gemela de nadie: un
juego reparte varias sub-campañas y pueden estar en estados distintos
—PUBG el 2026-09-20: dos jornadas cerradas y la del dia abierta—, y
cada pagina de Kick solo tiene delante las de su pestaña. Taparla por
compartir el nombre del juego era perder la otra mitad del juego por
estar mirando una pestaña, que es justo lo que el panel viene a evitar.

Lo que sigue cruzando solapas es la identidad de abajo.
```

## Nota 66

Junto a: `` const suyas = (entry.drops || []).map(d => _fold(_collapse(d.campaignName).toLowerCase())); ``

```text
Y LA MISMA PREGUNTA PARA LOS GRUPOS DE VARIAS: si TODAS las campañas de
las que habla esta entrada estan ya delante —con otro estado, porque si
no la habria tapado el titulo de arriba—, es que las dos fuentes
clasifican lo mismo distinto, y eso es una sola tarjeta. El caso que
estreno la deduplicacion el 2026-08-20 tenia una sola sub-campaña y lo
cubria la regla de arriba; con la entrada partida por estado hay que
cubrirlo tambien cuando el grupo trae doce, como Rust.

Es «TODAS» y no «alguna»: una entrada con una campaña que la pagina no
tiene es lo contrario de un duplicado —es lo que solo se ve aqui— y
taparla por el nombre de una hermana la perderia. Con `some`, la jornada
abierta de PUBG desapareceria en cuanto una cerrada del mismo juego
estuviera delante, que es el fallo del 2026-09-20 otra vez.

Y SOLO PARA LAS ENTRADAS QUE SON UN JUEGO (`keyIsCategory`). Una entrada
cuya clave es el nombre de la CAMPAÑA —las que la API sirve sin
`category`— no es la gemela del grupo sino una vista mas fina de una de
sus sub-campañas, con su ventana y sus recompensas, y al pulsarla enfoca
SU titulo y no el del juego: esas se quedan, que es lo que decidio la
regla de `seenSubNames` de aqui arriba. Sin este corte se iban todas las
sub-campañas de un grupo de varias —«Football Drop: Jungle Jersey» dentro
del grupo «KICK»—, que es exactamente lo contrario de lo que este cambio
viene a hacer.
```

## Nota 67

Junto a: `` if (status === 'expired' && _progressInventoryReady && ``

```text
Y una CERRADA que ya reclamaste tampoco entra, porque la pagina no
la tiene en cerradas: la tiene en Reclamados. Verificado el 2026-08-20
con los dos volcados del mismo rato —Rust con sus doce sub-campañas en
/drops/claimed, y /drops/expired con solo KICK y Old School RuneScape—.
Meterla aqui era inventar una seccion: una tarjeta que la pagina no
lista, que no se puede marcar porque no tiene fila, y a la que el clic
no lleva a ningun sitio.

Kick lo dice en el propio texto de esa pestaña: «Rewards you fully
unlocked before they closed are still claimable». O sea que lo que
sigue en cerradas es lo que aun te debe algo, y lo que ya cobraste se
muda. Por eso la condicion es que conste reclamado TODO: con una sola
recompensa sin reclamar la campaña se queda en cerradas —es el caso de
ED'S DROP— y su tarjeta vale.

Solo con el inventario cargado. Sin /drops/progress no se puede juzgar,
y lo que no se puede juzgar NO se esconde: es la misma regla que los
filtros de vista, y aqui evita que el panel se vacie durante el
arranque, cuando todavia no consta nada como reclamado.

Y solo en cerradas. Una abierta con todo reclamado sigue abierta y la
pagina la sigue listando, asi que esconderla seria perder una fila que
si esta delante.
```

## Nota 68

Junto a: `` const scanned = new Set( ``

```text
Lo escaneado manda y la API completa. Se hace aqui —y no al escanear—
porque las dos fuentes llegan por su cuenta: repintar por cualquiera de
las dos vuelve a pasar por este punto y el panel queda coherente.

La deduplicacion es CONTRA LAS TRES SECCIONES, no contra la propia: si una
campaña esta delante, la API no vuelve a meterla por otra solapa. Mirando
solo su seccion, un juego que la pagina lista como abierto y la API tiene
por cerrado salia en las dos a la vez.

Y la clave lleva el ESTADO, no solo el titulo, porque desde 1.3.18 un juego
puede tener dos entradas —una abierta y otra cerrada, con sus sub-campañas
cada una— y un titulo a secas las tapaba las dos con una sola tarjeta.

Reportado el 2026-09-20: «al pasar de caducadas a activas baja el numero de
caducadas». Al reproducirlo salio ademas el sintoma feo del mismo fallo:
estando en /drops/expired, la tarjeta cerrada de PUBG tapaba a la entrada
ABIERTA del mismo juego, y «Drops Abiertos» decia (0) con una campaña
corriendo y cinco horas para que cerrara.

Lo que sigue tapando de una solapa a otra es la IDENTIDAD —el conjunto de
nombres de sub-campaña de aqui abajo—, que es lo que distingue «la misma
campaña que las dos fuentes clasifican distinto» de «dos sub-campañas
distintas del mismo juego». Ver como se usan las dos en `_apiItemsFor`.
```

## Nota 69

Junto a: `` const scannedSubNames = new Set( ``

```text
Y contra las sub-campañas de esas mismas tarjetas, que es lo unico que
cruza cuando la campaña de la API no trae `category`: su clave es el
nombre de la campaña y la fila enseña el del juego, asi que por titulo
no se reconocen (ver _subCampaignNamesOf). Tambien contra las tres
secciones, y por el mismo motivo que el conjunto de arriba.

Y SOLO de los grupos con UNA sub-campaña. Ahi la entrada de la API es
la misma campaña que la tarjeta del DOM, nada mas: es el duplicado que
se vio el 2026-08-20 —«KICK / 1 expired drop» al lado de «ED'S DROP -
KICK», la misma cosa dos veces— y la del DOM es mejor, que lleva imagen,
la fecha tal y como la escribe Kick y sabe hacer scroll hasta ella.

Cuando el grupo tiene VARIAS, la entrada de la API no es un duplicado
sino una vista mas fina: el grupo agrupa por juego y esa tarjeta es una
sub-campaña concreta, con su ventana y sus recompensas, y al pulsarla
enfoca SU titulo y no el del juego. Esas se quedan.
```

## Nota 70

Junto a: `` if (accordionGroups.length === 0 && newGameGroups.length === 0) { ``

```text
If no accordion groups found, try a flat scan approach.
No corre cuando el DOM nuevo ya dio grupos (STEP 2a): seria repetir el
mismo trabajo por un selector mas ancho. Y ahora pasa tambien por el
filtro de pestaña oculta, porque `[data-state]` casa con los <a> de las
propias pestañas y `.bg-surface-base` con las tarjetas de las que estan
escondidas.

Este es el barrido que se llevaba la barra lateral por delante cuando la
pestaña estaba vacia: es el mas ancho de los tres y era el unico sin
acotar (ver _dropsRoot). Corre con los otros dos a cero, o sea justo
cuando no hay nada legitimo que encontrar.
```

## Nota 71

Junto a: `` let apiEntry = null; ``

```text
Si el texto de la fila no encuentra ninguna positiva, todavia puede casar
por algo que la fila no enseña —el nombre de la campaña—, y eso lo sabe la
API (ver _apiEntryForCard). Lo que NO admite segunda opinion es una
negativa sobre el texto de la fila: ahi se descarta aunque la entrada de la
API hubiera pasado el filtro, porque «no quiero esto» es una orden.

CONSECUENCIA CONOCIDA, y se deja asi a proposito (2026-09-08): preguntando
solo al fallar, una campaña que casa por las DOS vias se explica distinto
segun de donde salga su tarjeta. Rust es el caso —sus sub-campañas se
llaman «Kick + Rust Wallpaper Pack», asi que casa por `rust` y por `kick`,
pero la fila dice «Rust - Facepunch Studios» y ahi `kick` no esta—: dos
chips en la solapa que se llena de la API, uno solo en la pestaña que
tienes delante. Se noto en cerradas porque hasta que Kick estreno
/drops/expired solo podian venir de la API.

Preguntar siempre valdria —`apiEntry` solo alimenta `matchedKeywords`— pero
seria tocar los dos scripts para una etiqueta de mas. Lo que se hizo en su
lugar fue explicar los dos escenarios en el README, con una captura de cada
uno. Si algun dia se cambia, que sea en Twitch y en Kick a la vez.
```

## Nota 72

Junto a: `` const routeStatus = _routeStatus(); ``

```text
A que seccion pertenece la campaña ('active' | 'upcoming' | 'expired').

En el DOM nuevo lo dice la RUTA, porque cada seccion es una pestaña con
pagina propia y ya no hay <h1> que separe nada dentro de la pagina:
/drops/campaigns son abiertas y /drops/coming-soon son proximas. Es una
señal mas firme que la que habia —no depende de acertar el texto del
encabezado en 16 idiomas— pero solo llega hasta donde llega la pestaña
que se este mirando.

Se conserva debajo el recorrido de <h1> del DOM viejo, donde las tres
secciones convivian en /drops/all-campaigns, y se le deja ganar: si
algun dia vuelve a haber secciones dentro de una pagina, el encabezado
es mas preciso que la ruta.
```

## Nota 73

Junto a: `` const REPAINT_DEBOUNCE_MS = 400; ``

```text
=============================================
EL REPINTADO DE KICK SE LLEVA EL MARCADO
=============================================
Los chips de juego de Kick («All», «KICK», «Rust»…) no filtran con CSS: React
repinta la lista. Y el marcado no vive en el DOM de Kick sino ENCIMA de el —un
`id` en el nodo y un `style` con el borde en su padre—, asi que el repintado se
lo lleva y no queda nada que lo reponga: `highlightAndLinkDrops()` solo se
llamaba al llegar la API, en el barrido de arranque, y en un refresco acotado a
`_isCampaignsPage()`. Reportado el 2026-09-04 en /drops/expired: la campaña
seguia a la vista pero sin su borde rojo, y cambiar de filtro no lo devolvia.

Aplica a las TRES pestañas que marcan —campañas, proximas y cerradas—, no solo a
la que se reporto: los chips son los mismos en todas.

DOS CUIDADOS, y el segundo ya nos costo un rato una vez:

1. Solo `childList`, nunca `attributes`. El marcado ESCRIBE atributos (`id`,
   `style`), asi que observarlos seria mirarse al espejo: cada marca dispararia
   otro escaneo, para siempre.
2. Aun con childList nos vemos, porque las marcas de pagina (⏳, 🔔) SI son
   nodos que insertamos. Por eso se descartan las mutaciones que solo traen
   cosas nuestras, y despues de cada escaneo se tira lo que ese escaneo acaba de
   generar con `takeRecords()` —que es lo unico que corta el bucle de verdad,
   porque el callback es asincrono y nuestras propias mutaciones ya estan en la
   cola cuando volvemos—.
```

## Nota 74

Junto a: `` if (!_routeStatus() && !_isClaimedPage()) return; ``

```text
Y RECLAMADOS TAMBIEN, que es donde mas duele.

Esto decia «en reclamados el trabajo es otro y volver a escanear no
repondria nada», y la primera mitad es cierta —ahi no se marca, se pinta la
rejilla— pero la conclusion no: el trabajo es otro, no es ninguno. Y esa
pestaña es la que peor lo lleva, porque nuestra rejilla SUSTITUYE a la lista
de Kick: si un repintado se la lleva, no queda ni lo nuestro ni lo suyo.

El reintento de `_renderClaimedInventorySoon` no cubre esto: se para en
cuanto ve la rejilla puesta —y hace bien, si no seguiria sondeando para
siempre—, asi que un repintado POSTERIOR le llega cuando ya no hay nadie
mirando. Eso encaja con las dos mitades del reporte del 2026-09-04: si el
repintado llega antes de que la rejilla se pinte, solo se nota la espera;
si llega despues, la rejilla se va y no vuelve.
```

## Nota 75

Junto a: `` const DAILY_CHEST_IDLE_URL = 'https://static.kick.com/rewards/daily-rewards/idle'; ``

```text
EL COFRE DIARIO COMO UNA BALDOSA MAS (2026-08-22)

La recompensa diaria de Kick no es un drop y no sale en /drops: vive en el cofre
de la barra de arriba y en `/api/v1/gamification/challenges`. Asi que lo unico
que hablaba de ella era la fila de la pestaña 🔔, y ahi solo cabe una frase.
Aqui se le hace una tarjeta con la misma forma que las de la rejilla, para ver
de un vistazo lo que falta y —cuando ya se puede— cobrarla sin ir a buscar el
cofre de la barra.

Va SOLO con la casilla de reclamados marcada, que es la misma que enciende la
reclamacion automatica: sin ella el script no reclama nada, asi que una tarjeta
que promete "se reclama solo" o que ofrece un boton de reclamar seria mentira.

La imagen es EL VIDEO DEL COFRE que pinta Kick en su modal, el mismo que el de
los cofres de evento (ver _eventChestCards). Hasta el 2026-10-23 era un data:
URI incrustado —un fotograma del cofre a 288 px— porque entonces no se conocia
URL estable: el cofre solo se veia como <video> dentro del boton de la barra.
Ahora la API la da en `animations.idle_url`, y con ella, si Kick le cambia la
cara al cofre diario, la baldosa la cambia sola sin tocar el codigo.
`DAILY_CHEST_IDLE_URL` es la que traia la API ese dia, para el reto que no la
trajera.
```

## Nota 76

Junto a: `` function _dailyChestCard() { ``

```text
Los tres estados de la tarjeta son los tres de la API (el detalle de cada uno,
en _dailyReminderState):

  in_progress  lo que falta POR VER, que NO es una cuenta atras de reloj: el
               dato solo se mueve cuando se vuelve a pedir /challenges, asi que
               un reloj aqui iria inventando minutos. Debajo, que se reclama
               solo al llegar al final.
  claimable    boton. Abre el cofre y pulsa su primario, y —al contrario que el
               automatico— deja el modal abierto: el resultado de Kick es lo
               que se quiere ver cuando se ha pedido a mano.
  claimed      como las demas baldosas: la ✓ y el cuando. Y aqui el "cuando" si
               existe, que `claimed_at` lo trae —al contrario que los drops,
               donde esa linea sale vacia—; y la imagen pasa a ser lo que toco
               (`winner.card_url`, o `thumbnail_url` si no hay carta) cuando viene.

Un status desconocido no pinta nada, igual que no avisa: uno nuevo —un "perdido"
para el dia que se cierra sin cobrar— caeria por descarte en in_progress y la
tarjeta prometeria un reclamo automatico que no va a pasar.

Y NO depende de la casilla. Dependia, y con motivo: la cara de «en curso»
prometia que se reclamaria solo, y eso solo es verdad con la casilla puesta. Pero
atar la BALDOSA a esa promesa escondia ademas los minutos que faltan, el estado
del reto y el boton de cobrar a mano, que no tienen nada que ver con reclamar
automaticamente y valen igual con la casilla quitada. Ahora se condiciona solo la
frase, que es lo unico que la casilla puede desmentir (2026-08-27).
```

## Nota 77

Junto a: `` function _eventChestCards() { ``

```text
LOS COFRES DE EVENTO, UNA BALDOSA CADA UNO (2026-10-23).

El primero fue el «Trick or Treat» de Halloween: 180 minutos al dia en vez de
60, del 24 de octubre al 1 de noviembre, con su propio cofre en el modal. Es la
misma clase de reto que el diario (ver _eventWatchChallenges), asi que lleva la
misma baldosa con sus tres caras, y cambian tres cosas:

  · el NOMBRE es el que da Kick (`name`), que su propio modal tampoco traduce:
    en español dice «Trick or Treat» igual. Un evento no se puede traducir de
    antemano, y un «Cofre de evento» generico no diria cual es.
  · el id lleva el del reto, por si un dia coinciden dos eventos.

La IMAGEN no cambia respecto al diario: los dos llevan el video del cofre que
pinta Kick en su modal, sacado de la `animations.idle_url` de la API, y NO un
data: URI, a proposito: asi el cofre de Navidad —o cualquier otro que venga—
sale con su imagen sin tocar el codigo. Se probo a incrustar el de Halloween y
se descarto el mismo dia (2026-10-23) por eso: cada evento nuevo pediria un
bump. En el CDN no hay version en imagen fija (idle.png, .jpg y .webp dan 404,
y el .gif pesa 3 MB), asi que va como <video> mudo en bucle, igual que en Kick.
```

## Nota 78

Junto a: `` const ends = Date.parse((c.window && c.window.ends_at) || ''); ``

```text
VENTANA YA CERRADA: no se pinta nada, este cobrado o no.

La baldosa es la recompensa DE HOY, no un historial. Pasada la hora de
cierre, lo que queda en memoria es el reto de AYER, y en el estado
`claimed` eso significa enseñar su ✓ y la carta que tocó ayer dentro de la
pestaña de hoy: un dato viejo con aspecto de dato de hoy. Antes este corte
solo miraba los estados sin cobrar, y ahi el reto viejo se colaba.

Lo normal es que el hueco dure lo que tarda el relevo en traer el reto
nuevo —unos segundos—. Y si el servidor no ha rotado todavia, un hueco es
mejor que la carta de ayer: la de hoy la trae el propio relevo cuando
llegue, o la recarga de los 15 minutos.
```

## Nota 79

Junto a: `` if (!claimed && !claimable) { ``

```text
LA BALDOSA ABRE EL MODAL DEL COFRE SIEMPRE, este el reto como este.

El clic estuvo atado a `!claimed && !claimable` porque se penso como la
fila de progreso que es mientras acumulas: el aviso con lo que falta y un
modal que enseña la cuenta atras. Pero el modal de Kick no habla solo de
eso —con el dia ya cobrado dice cuando se reinicia y como va la racha— y
esa es informacion que se quiere mirar igual, o mas.

Una baldosa que respondia al clic hasta el minuto 60 y dejaba de hacerlo
justo despues no se lee como «ya no hay nada que ver»: se lee como que se
rompio. Pedido el 2026-09-12.

El clic NO reclama en ningun estado: solo abre. Cobrar es el boton del pie,
que solo existe cuando de verdad se puede, y el `closest('button, a')` de
aqui lo respeta.

`_openDailyRewardModal` no depende del estado —busca el boton del cofre y
lo pulsa, y si no lo encuentra abre el menu de la cuenta, que es donde vive
en movil—, asi que no hubo que tocarla.

El `title` si se queda solo en curso: es el unico estado en el que hay
tiempo restante que decir. Con el cobrado, la ✓ y el «hace N horas» ya
cuentan lo que hay.
```

## Nota 80

Junto a: `` function _cuadroDeImagen(ajuste) { ``

```text
EL RECUADRO CUADRADO DE UNA BALDOSA, con su imagen dentro y FUERA DEL FLUJO.

`aspect-square` por si sola NO basta, y por eso la baldosa del cofre salia con
otra altura que las de los drops. El recuadro es hijo de un flex en columna, asi
que lleva `min-height: auto`: no puede quedar mas bajo que su contenido. Y su
contenido era la propia <img> con `h-full`, que contra una altura indefinida se
resuelve en `auto` —o sea, la altura NATURAL de la imagen escalada al ancho—.

Con una imagen cuadrada las dos cuentas dan lo mismo y no se notaba. Con una que
no lo es, manda la imagen y la proporcion se pierde, y son justo las dos del
cofre: el cofre mide 288x231 (mas ancho que alto, medido sobre el data: URI) y
la carta que toca viene mas alta que ancha. Las de recompensa de Kick si son
cuadradas, que es por lo que esto solo se veia en una baldosa.

Sacando la <img> del flujo (`position: absolute`) el recuadro se queda sin
contenido que lo empuje, asi que manda la proporcion y TODAS las baldosas miden
lo mismo. Lo que no llena se queda centrado, que es lo que hace `object-fit` por
su cuenta: no hay que centrarlo a mano.

La geometria va en `style` ademas de en las clases, y no es cinturon y tirantes:
estas son utilidades de Tailwind y solo existen si el CSS de Kick las trae
compiladas —el fichero ya cuenta con eso en otros sitios, ver W_SURFACE—. El
aspecto puede depender de eso; que las baldosas midan lo mismo, no.
```

## Nota 81

Junto a: `` let reclamadoSection = null; ``

```text
Donde insertar nuestra rejilla. El DOM viejo tenia una seccion con un
<h1> "Reclamado"/"Claimed" y se colgaba de ahi.

En el DOM nuevo esa seccion no existe: la pestaña ENTERA es lo
reclamado y su unico <h1> dice "Drops". Asi que el ancla pasa a ser el
ultimo grupo de juego, y la rejilla entra detras de el —o sea, al final
de la lista, que es donde estaba antes—.

La comprobacion de pestaña oculta empieza en el PADRE del grupo, no en
el grupo: hay que dejar fuera los grupos del panel escondido de otra
pestaña, pero NO los que acabamos de esconder nosotros con la casilla de
"ocultar reclamados". Mirando el grupo tambien a si mismo, en cuanto se
ocultaba el ultimo se quedaba sin ancla y la rejilla no se re-pintaba.
```

## Nota 82

Junto a: `` _hideKickClaimedBlocks(); ``

```text
Y AHORA se esconde lo de Kick, no antes. El ocultado vivia en el barrido de
cleanInventory, que corre en su propio intervalo y decidia por su cuenta: si
la rejilla no llegaba a pintarse —sin token no hay /drops/progress, y sin
progress no se sabe que tienes— escondia la lista de Kick igual y la pestaña
se quedaba EN BLANCO, sin lo suyo y sin lo nuestro. Se ve al entrar desde
campañas o proximas.

Atarlo a este punto lo hace imposible por construccion: lo unico que puede
esconder la lista de Kick es haber terminado de pintar la nuestra, y esta
linea solo se alcanza con la seccion ya insertada.
```

## Nota 83

Junto a: `` function _hideKickClaimedBlocks() { ``

```text
Esconde los grupos de Kick de la pestaña de reclamados, dejando fuera lo nuestro.
Marca lo que esconde para poder devolverlo: si la rejilla desaparece en un
repintado posterior, hay que enseñar otra vez lo de Kick en vez de dejar la
pestaña vacia.
El barrido va por TODO el <main> a proposito, y lo que impide que apague la
pestaña equivocada es la guarda de arriba, no un acotado.

Se probo acotarlo al contenedor donde entra la rejilla y esta mal: en el DOM
nuevo cada grupo de juego vive en su propio envoltorio, asi que ahi dentro solo
hay UNO —la pestaña de reclamados trae dos— y los demas se quedarian a la vista
al lado de nuestra rejilla, que es la lista duplicada que esto viene a evitar.
El riesgo que se queria cubrir —apagar los bloques de la pestaña que este
delante, y dejarla en blanco— lo cierra `_claimedTabIsFront`: cuando la URL y
la barra dicen las dos «reclamados», lo que esta delante es esto.
```

## Nota 84

Junto a: `` function _hideKickClaimedFilters() { ``

```text
Y con ellos los filtros por juego de Kick (All / Rust / PUBG…). Aqui ya no
filtran nada: lo que recortaban eran los bloques que acabamos de esconder, asi
que pulsarlos no cambia nada de lo que se ve —y encima el que este marcado
sugiere que la rejilla esta filtrada, cuando la rejilla los ignora—.

Solo en reclamados: en cerradas los bloques de Kick se quedan, asi que alli sus
filtros siguen sirviendo y no se tocan. La guarda de arriba es la que lo asegura.

Se reconocen por su FORMA —un grupo de radios de Radix— y no por su texto, que
son nombres de juego: cambian con tu cuenta, y «All» esta traducido.
```

## Nota 85

Junto a: `` function _tearDownClaimedGrid() { ``

```text
RECOGER LO QUE DEJO PUESTO LA REJILLA. Se llama al cambiar de pestaña, antes
de ponerse con la nueva.

Hace falta porque nuestra seccion no la gestiona React: es un hijo mas del
contenedor que Kick reutiliza entre pestañas, y al cambiar de pestaña React
reemplaza SUS hijos y deja donde estaban los ajenos. Asi que la rejilla de
reclamados se quedaba colgando debajo del contenido de cerradas —reportado el
2026-08-22 haciendo reclamados → cerradas → reclamados—, y con ella el
`display:none` de los bloques que habiamos escondido, que es lo que dejaba la
pestaña siguiente en blanco.

No vale con esconderla: la pestaña de reclamados la vuelve a pintar entera en
cuanto se llega, asi que lo que se quede aqui solo puede duplicarse.
```

## Nota 86

Junto a: `` function _buildKickProgressMap() { ``

```text
El nombre tampoco distingue ediciones AQUI, y es el mismo punto ciego que en
`_claimedRewardNames`: una campaña que vuelve cada temporada se llama igual, y
como esto se llenaba en un bucle, ganaba la ULTIMA del array sin ningun
criterio. Si ganaba la vieja —completada, con sus minutos altos y todo
reclamado—, el error iba en la direccion mala: «no te falta tiempo» sobre una
campaña en la que no has visto nada.

Se descarta lo ambiguo en vez de elegir a ojo, y aqui eso no apaga nada: los
dos consumidores YA tienen a donde caer cuando no hay campaña, y caen a un
dato mas pobre pero honesto. `_resolveKickProgress` saca el total de la BARRA
del propio DOM —lo que el usuario tiene delante— y `_watchedMinutesFor`
devuelve 0, o sea «te faltan todos los minutos», que es el lado bueno del
error: hace ver de mas, no perder un drop.

La vigencia entra SOLO como desempate y no como filtro general: hoy el mapa
lleva tambien las cerradas y hay pestañas que las consultan, asi que un nombre
que no se repite se indexa como siempre, cerrada o no. Solo cambia lo que
estaba roto. Y no es una precaucion teorica: en la respuesta real del
2026-09-06 las catorce campañas del historial llegan `expired`, asi que la
vigencia como filtro general habria vaciado el mapa entero.
```

## Nota 87

Junto a: `` function _parseKickLiFraction(li) { ``

```text
Parse the visible percentage from "7% de 1 h" — used as a fallback when
the API hasn't been intercepted yet. Kick's progressbar element does not
expose `aria-valuenow` (it's always 0), so this text is the only DOM
source for the current percentage.
La FRACCION de la barra de Kick (0..1). Es dato nuevo: hasta que el progreso
se mudo a la pestaña de campañas la barra venia siempre a 0, y por eso el
script no la miraba. Desde el volcado del 2026-08-22 trae `data-value`
(0.26666668) y `aria-valuenow` con lo mismo, mas `aria-valuetext` ("27%").

Se lee `data-value` primero: `aria-valuetext` esta redondeado a enteros y con
tramos largos ese redondeo se paga caro (1% de 15 h son 9 minutos).
```

## Nota 88

Junto a: `` function _findCampaignNameForKickLi(li) { ``

```text
El nombre que hay que devolver es el de la SUB-CAMPAÑA, no el del juego:
`_kickCampaigns` se indexa por el `name` que da la API, y el tiempo visto
(`progress_units`) se cuenta por sub-campaña.

En el DOM nuevo la sub-campaña es `.border-outline-decorative` y va DENTRO
del grupo del juego, que tambien es `.bg-surface-base`: se pregunta por el
borde primero para no subir de mas y acabar leyendo "Rust". El respaldo
generico [class*="font-bold"] dentro de la tarjeta da su <h2>, que es el
nombre de la sub-campaña; `.text-base.font-bold` es el del DOM viejo.
Desde el 2026-11-24 ese nombre es un <h3> (ver _subCampaignNamesOf): va
detras del `h2` porque en la generacion anterior no existia ningun <h3>.
```

## Nota 89

Junto a: `` function _isClaimedRewardLi(li) { ``

```text
---------------------------------------------
LA BALDOSA PELADA: UNA RECOMPENSA YA RECLAMADA
---------------------------------------------
Reclamada una recompensa, Kick NO la quita de la pestaña de campañas: la deja
como una baldosa pelada —imagen, nombre y nada mas: ni barra, ni boton, ni
texto de estado— (verificado el 2026-08-22 en
docs/dom-campaigns-after-claim-2026-08.html, con PGS 9 Comic Boom ya cobrada
al lado de la de 67% que sigue viva).

Asi que la ausencia de barra NO significa reclamado, y creerlo esconderia
media pagina: en `dom-campaigns-2026-08.html` las DOS recompensas de PUBG
salen sin barra por tener el contador a cero, y en el volcado de progreso 15
de 17 estan igual. Sin barra solo quiere decir «sin progreso todavia».

La unica prueba de que algo esta reclamado es /drops/progress, que ademas es
la misma fuente que tacha el badge del panel: si el panel lo tacha, esto lo
esconde, y las dos cosas no pueden discrepar. Sin ese dato no se esconde nada
—la misma regla que los filtros de vista: lo que no se puede juzgar se deja—.
```

## Nota 90

Junto a: `` function _updateClaimedTilesHidden() { ``

```text
Esconde en la pestaña de CAMPAÑAS lo que ya esta reclamado, que es lo que la
casilla promete («ocultar completados») y hasta el 2026-08-22 no hacia aqui:
el barrido solo escondia en la pestaña de reclamados, asi que la baldosa de
arriba se quedaba a la vista aunque el badge del panel ya la enseñara tachada.

Lo que se esconde es la RECOMPENSA, y como mucho la tarjeta de sub-campaña que
se quede sin ninguna a la vista —un titulo «Available rewards» sobre una fila
vacia—. El GRUPO del juego no se toca nunca, y esa es una decision: lleva el
resaltado de color, la marca de ⏳/⏱ y la 🔔, y sobre todo es el ancla a la que
salta el clic de la tarjeta del panel. Escondiendolo, esa campaña seguiria
listada en el panel y pulsarla no llevaria a ningun sitio.

Se marcan con `data-kick-hidden` porque es lo que sabe deshacer
`_restoreKickClaimedBlocks`, que es por donde vuelven al quitar la casilla.
```

## Nota 91

Junto a: `` const list = tiles[0].closest('ul'); ``

```text
Sin ninguna baldosa a la vista queda un titulo «Available rewards»
encima de una fila vacia, y el marco de color alrededor de un hueco
del alto de las baldosas que ya no estan. Visto el 2026-08-22 con las
dos recompensas de PUBG reclamadas.

Se esconde SOLO ese bloque —el encabezado y su <ul>— y no la tarjeta
de sub-campaña: ahi siguen su nombre, su ventana de fechas y los
botones de Participate/Connect, que valen igual con todo cobrado. Y
el grupo del juego no se toca nunca, que lleva el resaltado, la marca
de ⏳/⏱ y la 🔔 y es a donde salta el clic de la tarjeta del panel.
```

## Nota 92

Junto a: `` const TIP_ID = 'kick-drops-tip'; ``

```text
=============================================
LOS AVISOS SON DEL SCRIPT, NO DEL SITIO
=============================================
Una caja propia para TODO lo que este script pinta: el panel, las marcas
que mete en la tarjeta de Kick y las filas de progreso. Antes solo la
llevaban las filas de progreso —siguiendo al raton— y el resto se quedaba
con el `title` del navegador, que sale con un segundo de retraso y con la
caja del sistema operativo en medio de un panel que no se parece en nada.

La regla que decide de quien es el aviso es DE QUIEN ES EL CONTROL, no si
el sitio tiene sistema propio. Todo lo de aqui lo dibuja el script, asi que
una caja con su misma paleta no imita a nadie: se lee como parte suya.

Y en Kick no habria nada que imitar aunque quisieramos: en los cuatro
volcados de docs/ no hay ni un rastro de sistema de tooltip (`radix-popper`,
`role="tooltip"`, `data-side`, `aria-describedby` a cero) y Kick pone
`title="Watch to redeem"` en sus propios botones, o sea que usa el del
navegador. Twitch SI tiene componente propio —su boton de "Mas opciones"
lleva `aria-label` y ningun `title`— y a proposito no se reutiliza: sus
clases (`ScCoreButton-sc-ocjdkq-0 eBQIRH`) son hashes de compilacion de
styled-components y cambian en cada build, asi que replicarlo seria firmar
una rotura futura para acabar con una caja que ademas no es la del widget.

El motor es el mismo que ya funciona en indiegala-bulk-join: caja colgada
del <body>, delegacion en `document` leyendo el `title` YA PUESTO, y el
`title` guardado en un atributo mientras la caja esta arriba y devuelto al
cerrarla —sigue siendo el respaldo y el nombre accesible—.
```

## Nota 93

Junto a: `` const LIVE_TTL_MS = 60000; ``

```text
=============================================
CANALES PARTICIPANTES: QUIEN ESTA EN VIVO
=============================================
El dialogo de canales de «Más detalles» es de Kick —React, con sus pestañas
«Canales participantes» / «Cómo conseguirlas»— y no dice quien esta emitiendo.
No se sustituye ni se rediseña: a cada fila se le añade una marca propia (verde
con los espectadores, gris si no emite, «?» si no se sabe) y la lista se
reordena —en vivo primero, de mas a menos espectadores; luego los demas por orden
alfabetico; al final lo que no se sabe—.

EL ORDEN VA POR CSS, NO MOVIENDO NODOS. Las filas son de React: si se mueven, el
siguiente render las devuelve a su sitio o, peor, reconcilia contra un arbol que
ya no es el suyo. Con `order` en cada fila (y el contenedor en flex columna si no
lo estaba) el arbol queda intacto y solo cambia lo que se ve. Lo que el
contenedor tuviera ademas de filas —una frase antes, algo despues— se queda
donde estaba: antes con `order: 0` y despues con uno mayor que cualquier fila.

LA FILA se reconoce por su enlace al canal (`<a href="/slug">`, el mismo que ya
abre en pestaña nueva el manejador de arriba): la lista es el ancestro comun de
los enlaces y cada fila, el hijo de esa lista que contiene el suyo. No se ata a
ninguna clase de Kick, que las renombra (ver la nota de las dos generaciones).

EL DATO sale de `kick.com/api/v2/channels/<slug>/livestream`, de mismo origen
—sin CORS, y Cloudflare lo acepta porque lo pide la propia pagina—: `data` es
null si no emite, y si emite trae `viewers` (ver estadoKick). No esta
documentado: si cambia de forma se cae al canal completo, y si tampoco cuadra,
la marca sale en «?» en vez de mentir «offline». Una peticion por canal —v2 no
tiene consulta por lotes—, con cache de un minuto y el freno de abajo.

LO QUE SE MIRO Y SE DESCARTO PARA CONSULTAR EN LOTE (2026-10-03):
  · la API oficial (`api.kick.com/public/v1/channels?slug=…`, 50 por llamada)
    pide OAuth, y Kick exige `client_secret` en todos sus flujos: un secreto en
    un script publicado deja de serlo;
  · la API de campañas trae los canales sin estado de directo;
  · la pagina de «Participar» (`/category/<juego>/drops`) lista quien emite,
    pero no lo pide por fetch/XHR —llega con la pagina—, asi que no hay
    endpoint que reutilizar;
  · el token de sesion de la web, el mismo que este script ya captura, NO vale
    para la oficial: `api.kick.com` contesta 401 (con CORS abierto, o sea que
    es el token y no el navegador);
  · `/api/v2/channels/followed` (con ese Bearer; sin el, 401) trae varios
    canales con `is_live` y `viewer_count`, pero solo los que SIGUES, e ignora
    cualquier parametro de filtro o pagina.

NO VERIFICADO EN NAVEGADOR (2026-10-03): no hay volcado de este dialogo en
docs/, asi que la forma de la fila sale de la captura y del enlace que ya
conocia el manejador de pestaña nueva. Si Kick virtualizara la lista —filas
posicionadas a mano, como en las listas muy largas—, `order` no las moveria.
```

## Nota 94

Junto a: `` const LIVE_ESPACIADO_MS = 150; ``

```text
EL FRENO, porque v2 no tiene consulta por lotes y hay campañas con cientos de
canales: sin el, 300 canales son 300 peticiones al abrir y otras 300 cada minuto,
que es justo lo que hace que Cloudflare limite la IP —tambien para la propia
pagina de Kick—. Tres topes, y los tres son de la direccion segura:
  · una peticion cada 150 ms como mucho (~6,7 por segundo), ademas de las cuatro
    en vuelo;
  · el refresco del minuto renueva 60 canales como mucho, los de dato mas viejo
    primero: con pocos canales es «todos cada minuto», con 300 es cada uno cada
    cinco minutos;
  · un 429 para TODO durante dos minutos, y lo que ya se sabia se queda como
    estaba en vez de pasar a «?».
Y con la pestaña oculta no se refresca nada.
```

## Nota 95

Junto a: `` const LIVE_LISTADO_URL = 'https://web.kick.com/api/v1/livestreams'; ``

```text
=============================================
EL LISTADO POR CATEGORIA: TODOS LOS DIRECTOS DEL JUEGO EN POCAS PETICIONES
=============================================
`web.kick.com/api/v1/livestreams?category_id=<id>&sort=viewer_count_desc&limit=100`
devuelve los directos de un juego, 100 por pagina, ordenados por espectadores,
con `channel.slug` y `viewer_count`; la pagina siguiente va con
`&after=<data.pagination.next_cursor>`. Medido en el navegador el 2026-10-03:
Minecraft entera eran 5 paginas, 474 directos y 583 KB en 0,8 s. Para los 119
canales de «DEDsafio 4 Minecraft» eso son 5 peticiones en vez de 119.

Lo que se sabe de el, porque no esta documentado:
  · `sort` es obligatorio (sin el, 400) y `limit` no pasa de 100 (250 → 400);
  · `page` y `offset` se ignoran; el cursor es `{"o":100}` en base64;
  · el filtro tiene que ser el id: `category_slug`, `category`, `subcategory`…
    se ignoran y devuelven todas las categorias mezcladas. El id sale de la
    campaña en la API de drops (`category.id`), que no siempre lo trae: sin
    el, la campaña sigue por la ruta de uno en uno;
  · la lista se mueve mientras se pagina y repite algun directo (5 de 474): se
    deduplica por canal;
  · no hay filtro de «solo con drops» (`has_drops`, `drops`, `tags`… se ignoran).

UN CANAL QUE NO SALE en el listado completo se marca «Desconectado», aunque
pudiera estar emitiendo OTRO juego: decidido por el usuario el 2026-10-03 —para
el drop es lo mismo, ahi no se gana—. Si el listado no se completa (fallo, 429,
o una categoria enorme que pasa del tope de paginas), los que no han salido NO
se dan por desconectados: siguen por la ruta de uno en uno, con su freno.

Y EL LISTADO SIRVE PARA DESCARTAR, NO PARA CONFIRMAR. Su categoria es la de
cuando EMPEZO el directo, no la de ahora. Visto el 2026-10-17 con «MOON
Trading» (categoria 320, Crypto & Trading): el listado de la 320 traia a
`doge` con 338 espectadores, y el script lo pintaba en verde, mientras su
`/livestream` —y su pagina— decian Overwatch (6). El directo se titulaba «TO
THE MOON»: habia empezado en la 320 y se cambio sin salir del listado. Asi que
lo que el listado da en vivo se confirma con `/livestream`, que si trae la
categoria actual (ver _estadoEnDialogo): una peticion por canal EN VIVO, no por
canal participante, que suelen ser una fraccion.

Lo que el listado NO trae sigue sin consultarse, y eso es seguro: el listado no
olvida la categoria NUEVA, sino que no borra la VIEJA. Medido ese mismo dia:
`doge` salia en los DOS listados con el mismo `start_time` —en el de Overwatch
con su titulo y espectadores al dia («dominating», 233), y en el de la 320
congelado en el momento del cambio («TO THE MOON», 338)—. O sea que quien se
pasa A la categoria de la campaña aparece en su listado como cualquier otro.
Y el listado tambien trae directos YA TERMINADOS: de una muestra de 15 canales
de la 320, dos daban `data: null` en su `/livestream`. La confirmacion los
deja en «Desconectado» igual.
```

## Nota 96

Junto a: `` function _kickTierFromBar(faltan, f) { ``

```text
El coste del tramo a partir de la barra (`f`) y de los minutos que faltan segun
el texto de Kick (`faltan`), para cuando no hay API.

Dividir a secas —`faltan / (1 - f)` redondeado a multiplos de 5, que es lo que
se hacia hasta la 1.3.21— falla con la barra alta, porque Kick escribe lo que
falta redondeado HACIA ARRIBA: en el volcado de Starseries (fixture
`campaigns-partial-claimed`) el ticket de 10 h va al 0.69666666, o sea
600 × 0.30333334 = 182.000004 min, y el texto dice «3 h y 3 min». Ese minuto de
mas, dividido por 0.30, son 3.3 minutos de total: 603.3, que el redondeo manda a
605. A partir de ~60 % de barra un solo minuto ya se sale del redondeo.

Asi que se hace al reves: se buscan los tramos que harian escribir a Kick
EXACTAMENTE ese texto, y de ellos el mas redondo, porque los tramos de Kick son
horas, medias horas o cuartos. «Exactamente» es literal: los seis textos del
volcado son `ceil(tramo × (1 − f))` con el MISMO `f` de la barra, ruido de coma
flotante incluido (182.000004 → 183), asi que esa es la condicion. El 1e-7 solo
absorbe el ruido de la resta en doble (1500 × 0.996 = 1494.0000000000002).
Con la barra alta caben varios (al 98 %, «3 min» admiten cualquier tramo entre
110 y 165), y ahi desempata lo visto: es un numero ENTERO de minutos
—`progress_units` lo es, y en el volcado 0.69666666 × 600 = 417.999996, o sea
418—, asi que se prefiere el tramo que deja lo visto entero. Luego lo redondo.
Barrido con todos los tramos multiplos de 5 min hasta 50 h y lo visto a saltos de
3 min (300.500 casos), con `f` en float32 como la manda Kick: acierta en todos.
La division de antes, en el mismo barrido con tramos de 15 min, fallaba uno de
cada cinco.

Si no cabe ninguno —un texto que solo dice horas, «5 h», no tiene precision de
minuto— se queda el redondeo de antes.
```

## Nota 97

Junto a: `` if (!campaign && !parsed.isTotal) { ``

```text
Sin campaña del API y con el formato nuevo (que solo dice lo que falta),
lo visto sale de la BARRA. Con la fraccion `f` y los minutos que faltan:

    faltan = total * (1 - f)   ->   total = faltan / (1 - f)

Comprobado con el volcado del 2026-08-22: 22 min al 0.26666668 dan 30, y
52 al 0.13333334 dan 60, que son los dos tramos reales de PUBG.

El total no sale de dividir a secas: el texto de Kick viene redondeado, y
con la barra alta ese redondeo se multiplica (ver `_kickTierFromBar`). Lo
que NO se toca es lo que falta: ese numero es el que Kick enseña y el que
el usuario va a comparar con el aviso.

Solo con fraccion ESTRICTAMENTE mayor que 0. Un 0 no se distingue de la
barra vieja —que venia siempre a 0 aunque llevaras media hora vista— y
resolver ahi daria el "0 / 49 min · 0%" de siempre, que es mentir con
aspecto de dato. Y con la barra al 1 tampoco hay nada que resolver: ese
drop ya esta listo para reclamar y ni siquiera lleva texto de tiempo.
```

## Nota 98

Junto a: `` let current = campaign ? campaign.progress_units : 0; ``

```text
`current` = `progress_units` de la campaña (minutos vistos
acumulados). El response confirma que se popula incluso para
campañas en progreso (ED'S DROP -> 4).

El `aria-valuenow` de la barra ya NO es siempre 0: eso valia cuando el
progreso solo se veia en el inventario. Desde que la pestaña de campañas
lo enseña (volcado del 2026-08-22) la barra trae la fraccion en
`aria-valuenow`/`data-value` (0.26666668) y el porcentaje en
`aria-valuetext` ("27%"). Se sigue sin usar, pero por otro motivo: con la
API delante el dato de ella es exacto y este viene redondeado. Lo que si
habilita —y todavia no se hace— es resolver el progreso SIN API: con la
fraccion `f` y los minutos que faltan del texto, el total sale de
`faltan / (1 - f)` y lo visto de la resta.
```

## Nota 99

Junto a: `` const CLAIM_BUTTON_TEXTS = ["pedir", "claim"]; ``

```text
=============================================
DETECCION DEL BOTON DE RECLAMAR (agnostica al idioma)
=============================================
El script traduce su UI a 16 idiomas, asi que el auto-claim no puede depender
de que la UI de Kick este en ingles o espanol.

AQUI DECIA QUE KICK NO TRADUCE EL `aria-label`, Y ERA FALSO. La nota venia del
desarrollo original —«el DOM estaba en español y el atributo seguia en ingles»—
y el 2026-09-13 se vio el DOM de verdad con Kick en español:

    aria-label="Reclamar recompensa de Slouched Emote"  ·  <div>Pedir</div>

O sea que la nota describia UN VOLCADO en ingles, no el comportamiento de Kick.
El fallo se vio en la pestaña de cerradas —donde el `aria-label` era la unica
puerta y no se reclamaba nada— pero afecta a las tres: en campañas el reclamo
seguia funcionando por el criterio 2, o sea de rebote.

La señal que manda pasa a ser ESTRUCTURAL: `bg-primary-base`, el boton primario
de Kick, que no depende del idioma. El `aria-label` se sigue mirando primero
porque cuando esta en ingles es mas especifico, pero ya no sostiene nada solo.

Todo esto se evalua dentro del <li> de un drop cuya barra ya esta en
[role="progressbar"][data-state="complete"], que es la senal de "listo para
reclamar" y tampoco se traduce.

RESPALDO por texto, ultimo recurso: solo se consulta cuando el <li> tiene mas de
un boton accionable y ninguno trae senal estructural. Mismo patron que
CLOSED_HEADER_TEXTS en twitch-drops-highlighter.user.js: minusculas, comparado
con includes() contra el textContent del boton.

Se rellena SOLO con lo visto en el sitio. Van los dos que hay verificados —«pedir»
del DOM en español del 2026-09-13 y «claim» del volcado en ingles— y los otros
catorce siguen sin inventar. Que la lista este a medias ya no deja a nadie sin
reclamar: lo que decide es `bg-primary-base`, y esto es el ultimo recurso.
Un texto por idioma, en minusculas, en el mismo orden que i18n y que
CLAIMED_TEXTS:
  es, en, de, fr, pt, ru, tr, ja, ko, pl, fi, vi, zh, ar, hi, id
```

## Nota 100

Junto a: `` const SEL_CLAIM_PRIMARY = SEL_BOTON_PRIMARIO; ``

```text
EL BOTON QUE SE DECLARA, SIN BARRA QUE LO RESPALDE.

En la pestaña de cerradas no hay ni una `[role="progressbar"]` —cero en el
volcado `docs/dom-expired-claimable-2026-09.html`—, asi que la señal que abre
el reclamo en las otras pestañas no existe ahi: el progreso se acabo con la
campaña. Lo que si queda es la recompensa que te ganaste y no cobraste, con su
boton delante y sin barra ninguna:

    en  <button class="… bg-primary-base …" dir="ltr"
                aria-label="Claim Slouched Emote reward"><div>Claim</div>
    es  <button class="… bg-primary-base …" dir="ltr"
                aria-label="Reclamar recompensa de Slouched Emote"><div>Pedir</div>

SON DOS SEÑALES Y LA QUE MANDA ES LA CLASE, no la etiqueta. Se probo primero con
el `aria-label` —esta seccion aseguraba que Kick no lo traduce— y el 2026-09-13
el usuario mando el boton de arriba, el de su propia pagina en español: la
etiqueta SI se traduce, asi que en español no se reclamaba nada.

`bg-primary-base` es el boton primario de Kick y en toda esa pagina aparece UNA
sola vez: justo aqui (contado sobre el volcado). Es estructural, asi que vale
en los 16 idiomas, y ademas es la misma marca por la que este script ya reconoce
el boton de cobrar del cofre diario (`dialog.querySelector('button.bg-primary-base')`).
La etiqueta se sigue mirando primero porque cuando esta es mas especifica.

Y la clase dejo de estar en el boton el 2026-11-17: ahora es
    <button … aria-label="Reclamar recompensa de …" data-slot="button"
            data-variant="primary" data-size="sm"><span …>Pedir</span>
con lo que en cerradas, en español, se volvia a no reclamar nada. Se aceptan las
dos generaciones (ver SEL_BOTON_PRIMARIO).

El ambito lo estrecha el `<li>` de la recompensa, y ahi no hay mas botones: el
otro con etiqueta —«Watch to redeem»— cuelga de la cabecera del grupo, y las
demas recompensas no traen boton ninguno (15 con el texto «Claimed» y 11 con
«This reward is no longer available»).

Aqui NO vale el criterio 2 de findClaimButtonInDropItem —«si la barra esta
completa y hay un solo boton accionable, es el de reclamar»—, porque lo que lo
sostiene es justo la barra que aqui falta: sin ella un boton solitario puede
ser participar, conectar o cualquier cosa que Kick añada, y el click errado es
peor que no reclamar. En cerradas se exige una señal de las dos y nada mas.

Un «Claimed» que algun dia viniera como boton en vez de como texto no se cuela:
vendria deshabilitado y `_actionableButtonsIn` ya lo descarta.
```

## Nota 101

Junto a: `` const PROGRESS_REFETCH_MS = 3000; ``

```text
Reclamado un drop, el dato que tenemos en memoria dice lo contrario de lo que
acaba de pasar: /drops/progress se pidio ANTES y ahi esa recompensa sigue por
cobrar. Y de ese dato cuelga todo lo que habla de reclamado —el ✓ del panel, el
🎁 de lo ganado sin recoger, el «te faltan» y el ocultar completados—, asi que
sin volver a pedirlo el drop recien reclamado se queda con su chip naranja y su
baldosa en la pagina hasta la recarga automatica, que son 15 minutos.

Se pide UNA vez y con margen: los clics de una tanda van escalonados de 200 ms
y cada uno reprograma esto, asi que la peticion sale una sola vez, despues del
ultimo. Los 3 s son para darle tiempo al servidor de Kick a apuntarlo; si aun
asi llegara pronto, la unica consecuencia es que el ✓ tarda un ciclo mas.
```

## Nota 102

Junto a: `` function _faltaVincularCuenta(li) { ``

```text
¿LE FALTA AL DROP LA CUENTA DEL JUEGO VINCULADA?

Visto el 2026-10-27 en cerradas con «VCT 26 Champs Shanghai - "Prepared"» de
VALORANT: Kick NO cambia el boton por un «Conectar», como hace Twitch. Deja el
«Pedir» activo, sin nada en la cabecera de la tarjeta, y solo al pulsarlo pinta
«Error al reclamar la recompensa … verifica que tus cuentas estan conectadas».
En la pagina no hay señal ninguna hasta el clic, y la marca de pulsado no
sobrevive a la recarga, asi que el reclamo automatico se comia ese error en
cada visita con la casilla puesta.

La señal esta en /drops/progress, y son DOS campos juntos, no uno:
`user_app_connected` llega a false tambien en las campañas que no piden
vincular nada —«ED'S DROP» en docs/api-drops-progress-expired-2026-09.json, sin
`connect_url`—, asi que a solas frenaria reclamos que si funcionan. Lo que dice
«falta vincular» es pedir conexion (`connect_url`) y no tenerla.

Se cruza por el NOMBRE de la campaña, que es lo unico que da el DOM (ver
_findCampaignNameForKickLi), y con un nombre repetido entre ediciones solo
frena si TODAS lo dicen. Sin el dato de progress todavia, no frena: el reclamo
sigue como siempre, que es la direccion en la que no se pierde un premio.
```

## Nota 103

Junto a: `` const tabAlArrancar = _kindOfPath(); ``

```text
LA PESTAÑA PARA LA QUE SE ARRANCO ESTE BARRIDO.

`type` se congela al llamar y este intervalo vive NUEVE SEGUNDOS (15 x 600 ms)
sin que nadie lo cancele, asi que si cambias de pestaña dentro de esa ventana
el barrido sigue corriendo con las ordenes de la pestaña anterior. Y no era
inocuo: `doHide` se calcula como

    isTrophyCase ? false : (type === "expired")

donde `isTrophyCase` se recalcula cada vuelta y exige `_isClaimedPage()`. En
reclamados sale true y por eso ahi no esconde nada; en cuanto te vas, pasa a
false, `doHide` se queda en true y en la pestaña NUEVA se ejecuta
`if (isClaimed && doHide) li.style.display = 'none'`. Reportado el 2026-09-04
en expiradas —«a veces oculta los drops reclamados»— y el «a veces» es la
ventana: tardando mas de nueve segundos en cambiar, el barrido ya habia muerto.
Pasa igual en proximas, que es la otra pestaña sin progreso ni reclamacion.

Asi que el barrido se muere al salir de su pestaña, que es la unica lectura
coherente: sus ordenes describian la pagina que ya no tienes delante.
```

## Nota 104

Junto a: `` const isTrophyCase = _isClaimedPage() && ``

```text
La pestaña /drops/claimed es, ENTERA, lo ya reclamado: no trae ni
barras de progreso ni boton de reclamar, asi que el estado no se
puede leer <li> a <li> como en el inventario viejo —donde lo en
curso y lo ya cobrado convivian—. Aqui no hay nada que distinguir:
se esconde el bloque entero de Kick y en su sitio queda nuestra
rejilla, que es la que ademas dice cuando conseguiste cada cosa. Se
detecta por la AUSENCIA de barras, no por texto, para no depender del
idioma.
Las barras que cuentan son las de KICK. La baldosa del cofre trae la
suya desde el 2026-08-22, y sin descontarla la pestaña de reclamados
dejaria de parecer el escaparate en cuanto el cofre estuviera a medias:
el barrido se pondria a leer estados <li> a <li> donde no hay ninguno
que leer, y a esconder por su cuenta lo que ya gestiona la rejilla.
```

## Nota 105

Junto a: `` const dropItems = container.querySelectorAll('li'); ``

```text
El ❌ ("eliminar del inventario") y el ocultado de lo ya descartado
vivian aqui, colgados de la cabecera de cada grupo de Kick. Ahora
esos grupos se esconden SIEMPRE en la pestaña de reclamados, asi que
el boton quedaba dentro de algo invisible: inalcanzable. Se movio a
las tarjetas de nuestra rejilla (ver _renderClaimedInventory), que es
lo unico que se ve ahi.

De paso cambia la unidad: antes se descartaba el JUEGO entero y
ahora la RECOMPENSA, que es lo que la rejilla enseña de una en una.
La clave guardada pasa de ser el nombre del grupo a ser el id (ULID)
de la reward, asi que lo que hubiera descartado de antes deja de
casar y reaparece una vez. (Hoy ya no queda ni el ❌ ni su lista:
en el script no hay descartados que guardar ni que restablecer.)

Find all drop items (li elements) inside this campaign
```

## Nota 106

Junto a: `` let _dailyRewardBusy = false; ``

```text
=============================================
RECOMPENSA DIARIA (cofre / daily reward)
=============================================
Kick agrega un "cofre" de recompensa diaria en la barra superior. El boton
del navbar tiene aria-haspopup="dialog" y, cuando la recompensa esta
DISPONIBLE, muestra un <video src=".../rewards/reward-available-CTA.webm">
en vez del icono estatico del cofre. Al pulsarlo abre un modal Radix con un
boton primario (SEL_BOTON_PRIMARIO) "Reclamar" que puede estar:
  - habilitado                     -> reclamar (click)
  - deshabilitado + cuenta regresiva ("Mira X minutos mas") -> aun no
  - deshabilitado + "Reclamado"    -> ya reclamado hoy
Solo abrimos el modal cuando el CTA "reward-available" esta presente, asi
evitamos abrir/cerrar el dialogo mientras el usuario navega. Todo el matching
es independiente del idioma (paths de SVG + clases utilitarias).
Gated por cleanExpiredInventoryFlag (la "reclamacion automatica").

ORDEN respecto a la revision de drops: el cofre se revisa SIEMPRE despues de
que termina la revision de drops, nunca en medio. Es decir:
  - En /inventory: primero se revisan campañas (para escanear) y se vuelve al
    inventario a auto-reclamar los drops; recien cuando eso termina, el cofre.
  - En /all-campaigns: se espera a que termine el escaneo de la campaña.
Esto evita que el modal del cofre robe foco o se solape con la navegacion
entre pestañas y el auto-claim del inventario. El flag _dropsReviewInProgress
marca ese periodo y _checkDailyReward() se abstiene mientras dure.
```

## Nota 107

Junto a: `` function _findDailyRewardButton() { ``

```text
El cofre esta en DOS sitios distintos segun el ancho, y no son el mismo nodo:
  - Escritorio: el boton del navbar, con aria-haspopup="dialog" y el <video>
    del CTA cuando la recompensa esta disponible.
  - Movil: una fila del menu de acciones ("Recompensas diarias"), que es un
    <button> pelado —sin aria-haspopup ni video— con el mismo icono en SVG.
Por eso el prefiltro por atributo se cayo: dejaba fuera al de movil, que es
el unico que hay ahi. Lo que reconoce es la FORMA —el path del cofre o el
video de Kick—, que es lo mismo que ya se hacia dentro del bucle y no depende
del idioma: la fila dice "Recompensas diarias" o "Daily rewards" segun toque.

Se busca por el icono y se sube al boton, en vez de recorrer los botones de
la pagina: en /drops hay mas de cien y esto se llama en cada ciclo.

Gana el que DE VERDAD se ve, no el primero del DOM: en escritorio el del
navbar —el menu de movil no se pinta— y en movil la fila del menu.

Y cuando no se ve ninguno hay un segundo desempate, que no sobra: el menu de
movil cerrado puede quedarse montado fuera de pantalla, y bajo jsdom —que no
hace layout— `getClientRects()` devuelve vacio SIEMPRE, tambien para lo que
en un navegador se ve perfectamente. Sin este desempate la funcion seria
indistinguible de "el primero del DOM" en los tests. Manda entonces el del
navbar, que es el unico que lleva `aria-haspopup="dialog"`, y si tampoco esta,
la fila del menu: pulsarla abre el modal igual, aunque no este a la vista.
```

## Nota 108

Junto a: `` function _dailyRewardAvailable(btn) { ``

```text
¿Se puede cobrar la recompensa de hoy?

En ESCRITORIO lo dice el propio boton: Kick le cambia el icono estatico por el
video `reward-available-CTA`, y esa es la señal mas fiable que hay porque es la
que usa el sitio para pintarlo. Mientras el boton traiga un video de Kick, se
le cree a el y a nadie mas.

En MOVIL no hay video que preguntar: la fila del menu lleva un SVG fijo, y con
el menu cerrado no hay ni fila. Ahi la señal sale de donde ya la saca la
baldosa, el reto del dia, y se exige el `claimable` de Kick y no "los minutos
ya estan": un falso positivo aqui abre y cierra el modal en las narices del
usuario, y esperar al siguiente ciclo no cuesta nada.

Vale cualquiera de los cofres, el diario o uno de evento: el modal los trae
todos y el automatico pulsa el que este listo (ver _botonesDeReclamar).
```

## Nota 109

Junto a: `` function _getOpenRewardDialog() { ``

```text
El dialogo Radix del cofre reusa el mismo icono (path M6 7.33301) en su header,
y desde los eventos lleva ademas el carrusel con el video de cada cofre.

Antes valia tambien «tiene un boton primario», y se quito el 2026-11-17: con la
clase `bg-primary-base` era casi exclusiva del cofre, pero la marca nueva
—`data-variant="primary"`— la lleva cualquier boton principal de cualquier
dialogo de Kick. Y lo que se hace con el dialogo que devuelve esta funcion es
pulsar su boton primario: con «Mas detalles» abierto, el automatico podria
acabar pulsando el «Participar» de una campaña. Se reconoce por lo que solo
tiene el cofre.
```

## Nota 110

Junto a: `` function _botonesDeReclamar(dialog) { ``

```text
EL MODAL YA NO TRAE UN SOLO COFRE (2026-10-23). Con el evento de Halloween
(«Trick or Treat») Kick lo convirtio en un carrusel: una diapositiva por reto
—la del evento primero— y debajo un pie por diapositiva con su propio
«Reclamar», en el mismo orden. Solo se ve el pie de la diapositiva activa; los
demas siguen montados dentro de un `<div hidden>`.

Asi que el primer `button.bg-primary-base` del dialogo ya no es «el» boton: es
el del evento, que pide 180 minutos y no 60. Con el diario listo, el
automatico abria el modal, encontraba el del evento deshabilitado, cerraba, y
vuelta a empezar en el siguiente ciclo, sin cobrar nunca el diario.

Cada pie va con su diapositiva por POSICION —el n-esimo boton es el de la
n-esima diapositiva; verificado en el volcado del 2026-10-23, donde el pie
visible decia 178 minutos (el evento, la primera) y el oculto 58 (el diario,
la segunda)—, y cada diapositiva con su reto por el VIDEO, que es la
`animations.idle_url` de la API mas `.webm` y no depende del idioma.

Los «Reclamar» son los botones primarios del dialogo, en cualquiera de las dos
marcas (ver SEL_BOTON_PRIMARIO): el 2026-11-17 dejaron de llevar la clase y el
automatico abria el modal, no encontraba ninguno y lo cerraba sin cobrar. En el
dialogo no hay otro primario —la X es `data-variant="transparent"` y las
flechas del carrusel no llevan variante—.
```

## Nota 111

Junto a: `` const CARRUSEL_ESPERA_MS = 450; ``

```text
PONE DELANTE LA DIAPOSITIVA DEL COFRE `i` (pedido el 2026-10-23: pulsar el
diario tiene que dejar a la vista el cofre diario, y la banda de un evento, el
de ese evento; Kick abre siempre el carrusel por la primera, que es la del
evento).

El carrusel es una <section> con scroll horizontal y `snap-x`, y Kick marca la
diapositiva que esta delante con `data-active="true"` (volcado del 2026-10-23).
Asi que primero se desplaza ESE contenedor —y no la pagina: scrollIntoView
podria mover tambien el scroll vertical del dialogo— hasta la diapositiva. Si
al rato Kick no la ha dado por activa, se pulsan sus flechas («Siguiente
recompensa» / anterior, que se reconocen por `aria-keyshortcuts` y no por el
texto, que va traducido), de una en una y contando, hasta llegar. Sin carrusel
—el modal de antes de los eventos— no hay nada que hacer.

Sin ver en el navegador: que Kick mueva `data-active` al desplazar a mano.
Por eso las flechas van de respaldo.
```

## Nota 112

Junto a: `` const COBRO_PASO_MS = 300; ``

```text
EL AUTOMATICO COBRA TODOS LOS COFRES LISTOS EN LA MISMA APERTURA (2026-11-17).

Hasta aqui cobraba UNO por vuelta —el primer «Reclamar» habilitado— y dejaba el
resto a la siguiente, confiando en que el cofre de la barra seguiria encendido.
Lo seguia, pero la siguiente vuelta son 3 minutos o un cambio de pestaña: con el
diario y el Sunset Reward Case listos a la vez, el usuario vio cobrarse el del
evento —el primero del carrusel— y el diario no, hasta que cambio de pestaña.
Pidio que se cobren los dos.

Ahora se cobran en fila y de uno en uno:
  · primero el que SE VE, y para el siguiente se trae su diapositiva y se espera
    a que su pie deje de estar oculto antes de pulsarlo. Es el unico camino que
    se ha visto cobrar en el navegador: el 2026-11-17 el automatico cobro el
    evento con su pie a la vista, Kick quito ese pie y dejo el del diario delante,
    y la vuelta siguiente lo cobro igual. Pulsar un pie OCULTO sigue sin verse, y
    si no funcionara, empezar por el diario —el que lleva la racha— habria parado
    la fila antes de cobrar nada. Si al cabo de COBRO_ENFOQUE_MAX_MS el pie sigue
    oculto, se pulsa igual: es lo que ya hacia el boton de la baldosa.
  · tras cada clic se espera a que Kick lo de por hecho —el boton desaparece o se
    deshabilita; visto ese dia: el pie del cofre cobrado se va del modal—, y un
    respiro para la animacion de apertura, antes de ir a por el siguiente.
  · si un clic no surte efecto en COBRO_ESPERA_MAX_MS, la fila se para: mejor
    dejarlo a la siguiente vuelta que pulsar en bucle algo que no responde.
  · cada nodo se pulsa una sola vez, y como mucho tantos clics como botones
    habilitados habia al abrir.
```

## Nota 113

Junto a: `` function _claimDailyRewardNow(reto) { ``

```text
Reclamar el cofre A MANO, desde el boton de su tarjeta en la rejilla.

Comparte los dos pasos con _checkDailyReward —abrir el cofre, pulsar su
primario— y se separa en las dos cosas que cambian cuando lo pide una persona:

  · no exige el video de "disponible". Ese video vive en el cofre de la barra,
    y el guard esta ahi para no abrir el modal en cada vuelta del intervalo. Un
    clic no se repite en bucle, y quien lo da ya ha visto en la tarjeta que se
    puede cobrar.
  · NO cierra el modal. El automatico lo cierra porque nadie lo esta mirando;
    este lo deja abierto porque el resultado de Kick —lo que te ha tocado— es
    justamente lo que se ha pedido al pulsar.

Devuelve si arranco la secuencia, para que el boton pueda volver a encenderse
cuando no habia cofre que abrir en la pagina.

`reto` es el cofre de la baldosa que se ha pulsado —el diario o uno de evento—,
y se pulsa SU boton del carrusel, no el primero (ver _botonDelReto).
```

## Nota 114

Junto a: `` const KICK_ACCOUNT_BTN = 'button[data-testid="navbar-account"]'; ``

```text
ABRIR EL MODAL DEL COFRE Y NADA MAS. Es lo que hace el boton del cofre de la
barra de arriba —el que Kick etiqueta «Claim Your Daily Reward»— y es lo unico
que hace: el modal ya decide por su cuenta si enseña la cuenta atras o el
boton de cobrar habilitado. Asi que no hay que reimplementar nada, solo
pulsarlo; _findDailyRewardButton lo reconoce por su icono, que es lo que no
depende del idioma de esa etiqueta.

Se separa de _claimDailyRewardNow porque son dos intenciones distintas: aquel
pulsa ademas el primario del dialogo, y aqui todavia no se puede cobrar.
El disparador del menu de la cuenta, que en movil es el unico camino al cofre.
Kick lo marca con un data-testid, asi que no hay que adivinarlo por el avatar
ni por el idioma.
```

## Nota 115

Junto a: `` function _openDailyRewardModal(reto) { ``

```text
Abre el modal del cofre y NO reclama nada.

En escritorio es un clic. En MOVIL son dos, porque la fila del cofre vive
dentro del menu de la cuenta y con el menu cerrado NO EXISTE en el DOM
—verificado en `docs/mobile-mode.mhtml`: con el menu cerrado no aparece ni el
icono ni el contenedor—. Asi que primero el avatar y, cuando la fila aparece,
la fila. Se sondea porque el menu lo monta React con animacion: preguntar en
el mismo turno del clic devuelve null siempre.

El menu se queda ABIERTO detras del modal a proposito, que es lo que hace
Kick por su cuenta: en ese mismo volcado el menu y el drawer estan abiertos a
la vez. Cerrarlo por debajo seria inventarse un comportamiento que el sitio no
tiene, y encima con el riesgo de que el Escape se llevara el modal.

EN MOVIL, POR EL MENU AUNQUE EL BOTON DE ESCRITORIO ESTE EN EL DOM. Reportado el
2026-10-15 con dos capturas en un Galaxy A55 simulado: Kick deja montado —y
oculto— el boton del cofre de la barra de escritorio, `_findDailyRewardButton`
lo devolvia por no verse ninguno, y al pulsarlo Kick abria su dialogo de
ESCRITORIO a pantalla completa —«Reclamar tus recompensas», con hueco negro
debajo— en vez del drawer de abajo que abre el menu, que es el del movil.

Asi que el boton directo solo se pulsa si SE VE. Si no se ve ninguno y el avatar
de la cuenta si, es el movil y se va por el menu, como lo haria el usuario. Si no
se ve ni eso —jsdom, que no hace layout—, se pulsa el que haya, que es lo de antes.

Con `reto` —el cofre de la baldosa o de la banda que se ha pulsado—, ademas pone
delante SU diapositiva del carrusel, que Kick abre siempre por la primera (ver
_enfocarDiapositiva). Sin `reto` se queda donde lo abra Kick.
```

## Nota 116

Junto a: `` const DESEMBALADOS_KEY = "kick_drops_unboxed_claims"; ``

```text
LO QUE SUELTA UN COFRE DE TEMPORADA, DADO POR VISTO (pedido el 2026-11-26).

Cobrar un cofre no termina en el modal: lo que toca queda «en caja» en Kick
(`/v1/rewards/boxed`) hasta que entras en /drops/rewards. Alli la pagina monta
su animacion de desembalaje —el «¡Reclamado!» a pantalla completa que
_cerrarRevelacionDeRecompensa ya cierra solo— y, en cuanto la tiene lista,
llama a `/v1/rewards/mark-unboxed` con los ids de esas cajas. Leido en su codigo
ese dia (`RewardsSection` → `useMarkRewardsUnboxed`, `POST { ids }`). Con el
cobro automatico el premio se quedaba en caja hasta la siguiente visita a esa
pestaña, y el usuario pidio que se mirara alli al cobrar para que quedara visto.

Se hace lo mismo que hace esa pestaña, pero sin ir a ella: se piden las cajas y
se marcan las del cofre. Ir de verdad a /drops/rewards cambiaria la pagina que
tienes delante, y con la pestaña en segundo plano la animacion puede no
cargar, y entonces Kick no marca nada («Unboxing takeover skipped because its
assets failed to load», en su propio codigo).

SOLO LO DEL COFRE DE TEMPORADA, no todo lo que haya en caja: lo que suelta un
drop tambien llega ahi y no es lo que se pidio. Una caja es del cofre si dice
venir de el (`source: "gamification_reward_chest"`, como lo dicen todas las de
la lista de recompensas: Sunset Reward Case y Trick or Treat) o si es lo que el
reto apunta como ganado: `winner.id` es el `reward_id` de lo concedido y su
miniatura es la misma (comprobado con «Palm Retro» del Sunset Reward Case). Las
tres señales por separado porque NO se ha visto ninguna caja llena: el dia que se
miro estaba vacia.

Atado a la casilla, como todo lo que escribe en tu cuenta: sin ella el premio
se queda en caja y lo desembalas tu en /drops/rewards. Y una vez por cobro: se
apunta `id|claimed_at` de cada reto ya resuelto, para no pedir las cajas cada
vez que lleguen los retos. Si el cobro es de hace un momento y la caja aun no
ha llegado, se reintenta una sola vez.
```

## Nota 117

Junto a: `` function _claimedPageWork() { ``

```text
=============================================
CICLO DE VIDA / INICIALIZACION
=============================================

AQUI NO HAY CARTEL QUE TAPE LA PAGINA (quitado el 2026-08-11).

Mientras escaneaba se levantaba un velo negro a pantalla completa con un
"Buscando drops..." en el centro. Sobraba: el panel ya lo dice —el cartel
naranja "Buscando..." y las cuentas de las solapas— y lo dice sin bloquear
nada, asi que el velo solo impedia usar la pagina durante unos segundos, y en
el peor caso los 10 intentos enteros.

Corria en campañas, proximas y cerradas. En reclamados no: esa pestaña va por
_claimedPageWork y nunca lo levantaba, asi que ahi no habia nada que quitar.

Con el se fue `_loadingOverlay`, que ademas de ser el nodo hacia de bandera en
la espera del cofre (`_dropsReviewInProgress || _loadingOverlay`). Ahi era
redundante y por eso la espera sigue igual de firme: `waitForDropsFunction`
pone `_dropsReviewInProgress` a true ANTES de arrancar el escaneo y solo lo
baja `_finishDropsReview`, o sea que la ventana del escaneo ya estaba dentro
de la de la revision, que dura mas.

El trabajo propio de la pestaña de reclamados: auto-claim de lo que quede y
nuestra rejilla. Se llama al final del recorrido y tambien cuando el recorrido
no se puede hacer, para no dejar la pagina sin nada.
```

## Nota 118

Junto a: `` const CLAIMED_GRID_TRIES = 12; ``

```text
La rejilla necesita DOS cosas que llegan cuando quieren: la respuesta de
/drops/progress y un grupo de Kick del que colgarse. Antes se intentaba UNA
vez a los 3 s: si al volver de campañas la SPA todavia no habia montado el
panel de reclamados —lo normal— _renderClaimedInventory no encontraba ancla,
se rendia en silencio y la rejilla no aparecia nunca. Ahora se reintenta
hasta que esta, que es la unica señal fiable de que se pudo pintar.
UN SEGUNDO POR VUELTA, y no se baja. Se probo afinarlo a 300 ms para que la
rejilla apareciera antes, y esta mal: cuando el dato todavia no ha llegado, cada
vuelta de este sondeo PIDE el inventario a Kick, asi que afinarlo sube de 12
peticiones posibles a 40 por cada vuelta a la pestaña. La espera se arregla por
el otro lado —el observer repone la rejilla en cuanto React repinta, ver
_startRepaintObserver— y no machacando su API.
```

## Nota 119

Junto a: `` if (!_isClaimedPage()) return; ``

```text
DOS MOTIVOS PARA NO PINTAR, Y SOLO UNO ES DEFINITIVO.

`_claimedTabIsFront()` dice `false` tanto porque te fuiste de reclamados
como porque la barra de Kick todavia no se ha puesto al dia —la URL cambia
y el `data-state="active"` la sigue un instante despues—. Trataba los dos
igual, con un `return` sin reintento, asi que caer en esa rendija dejaba la
rejilla sin pintar PARA SIEMPRE. Reportado el 2026-09-04 volviendo a
reclamados desde otra pestaña: «tarda en repintar o no lo hace», y son los
dos sintomas de esto —cuando la barra llega a tiempo solo se nota la
espera, y cuando no llega, no vuelve—.

Asi que la URL es la que cancela, que es la fuente que de verdad dice en
que pestaña estas; el desacuerdo de la barra solo pospone.
```

## Nota 120

Junto a: `` const tab = _isClaimedPage() ? 'claimed' ``

```text
---------------------------------------------
AQUI YA NO SE CAMBIA DE PESTAÑA
---------------------------------------------
Hubo un recorrido que saltaba a campañas y a proximas para llenar las
tres solapas del panel, y era imposible: las pestañas de Kick NO son
navegacion de SPA, recargan la pagina entera. Se vio en consola —un
"cargado (document-start)" nuevo despues de cada salto—, y lo que
provocaba era esto:

  · cada salto relanza el script, asi que el recorrido en memoria muere
    y la instancia nueva se cree que salio de donde acaba de llegar;
  · de ahi el ping-pong de recargas entre campañas y proximas, y que
    entrando por reclamados acabaras en campañas;
  · y aunque la vuelta funcionara no serviria de nada, porque la recarga
    borra lo escaneado: el panel llegaria igual de vacio.

Asi que el panel se llena de la API (ver _apiItemsFor), que devuelve las
tres secciones en una peticion y sin salir de la pagina. Lo que se lee
del DOM es solo lo de la pestaña que tienes delante, que es lo unico que
hace falta para el resaltado sobre las tarjetas.

El log de la pestaña se queda: es lo que dijo que la deteccion de ruta
si funcionaba y que el fallo estaba en la navegacion.
```

## Nota 121

Junto a: `` if (!tab) { ``

```text
UNA PESTAÑA QUE NO CONOCEMOS NO SE ESCANEA. El panel si se pinta —se llena
de la API y ahi sigue siendo util—, pero la pagina no se toca.

Kick estreno /drops/rewards en septiembre de 2026 (un escaparate de badges,
emotes y KICKs, sin campañas), y con ella se vio que las dos puertas de
entrada no hacian lo mismo: llegando por la barra de pestañas, onUrlChange
ya exigia `_kindOfPath(newPath)` y no hacia nada; llegando por la URL o
recargando, se caia por este `else` y se escaneaba igual.

Y escanear ahi no es inofensivo. Sin campañas, los dos selectores buenos
dan cero, eso activa el barrido de respaldo por `[data-state],
.bg-surface-base` —que dentro del <main> alcanza el bloque «Rewards» de
Kick— y en processCampaignNode `status = routeStatus || 'active'` convierte
una ruta sin reconocer en campaña ABIERTA. Comprobado sobre el volcado
`docs/dom-rewards-empty-2026-09.html` con una sola keyword `war`, que casa
por dentro de «Re-war-ds» igual que `rage` casaba dentro de «Ave-rage-Aden»:
salia una tarjeta fantasma «Rewards» en Drops Abiertos y el borde verde
sobre el bloque de Kick.

El corte va aqui —en el reparto— y no en `TAB_SEGMENT_HINTS`: meter
«rewards» en las pistas la clasificaria como una seccion de campañas, que
es justo lo que no es. Lo que se hace es que el arranque diga lo mismo que
ya decia la navegacion.

PERO NO SE ESCANEA NO ES NO SE HACE NADA, y ese `return` a secas dejaba
TRES cosas colgadas para siempre (reportado el 2026-09-08 en
/drops/rewards, con el panel enseñando las tres a la vez):

  1. `_dropsReviewInProgress` se pone a true al entrar aqui y solo lo baja
     `_finishDropsReview`. Sin bajarlo, `_checkDailyReward` se abstiene en
     todas sus vueltas y el COFRE DIARIO NO SE RECLAMA mientras estes en
     esta pestaña. Es lo mas caro de las tres: se pierde algo.
  2. `_dropsScanDone` se queda en false, asi que el cartel naranja del
     panel dice «Buscando...» eternamente sobre una pagina donde no se esta
     buscando nada. Es el mismo fallo que ya se arreglo el 2026-08-22 en
     reclamados, por el mismo motivo: solo el escaneo levanta esa bandera.
  3. `_ensureProgressData()` cuelga del escaneo, asi que aqui no se pedia
     NUNCA: de ahi el aviso de «sin inventario» fijo y las tarjetas de la
     API sin sus ✓. Y esa peticion no depende de la pagina —va con el token
     por su cuenta—, o sea que no habia ninguna razon para no hacerla.

Lo que hay que hacer en una pestaña desconocida no es callarse: es cerrar
la revision como la cierra cualquier otra, sin tocar la pagina.
```

## Nota 122

Junto a: `` function _finishReviewOutsideClaimed() { ``

```text
Cierre de la revision cuando NO hay que volver a la pestaña de reclamados.
En la vista de campañas quedan los drops listos para reclamar —desde el
rediseño es ahi donde estan las barras y el boton, no en reclamados—, asi que
se pasa el barrido en modo "claim" (reclama, no oculta) y el cofre espera a
que termine. En la de proximas no hay nada que reclamar: se cierra directo.

Y EN CERRADAS TAMBIEN SE RECLAMA, que es lo que cambio el 2026-09-13. El
barrido no pasaba por ahi porque una campaña cerrada se daba por perdida, y no
lo esta: lo que caduca es el PROGRESO, no lo que ya te ganaste. Lo dice la
propia pestaña, en la frase que Kick imprime encima de la lista —«These
campaigns have ended, so you can no longer earn progress on them. Rewards you
fully unlocked before they closed are still claimable»— y se comprobo dejando
una recompensa sin cobrar a proposito hasta que la campaña cerro: el boton
sigue ahi y sigue funcionando.

Va en modo "claim" y no "expired" por lo mismo que en campañas: esconder
campañas cerradas en la pestaña de cerradas no es lo que pide la casilla, y el
ocultado ademas se lleva por delante lo unico que hay que mirar ahi. Asi que
de las dos mitades de la casilla, en esta pestaña solo actua la de reclamar.
```

## Nota 123

Junto a: `` if (!_matchesKeywords(text)) { ``

```text
El mismo criterio que el escaneo, negativas incluidas. Una
campaña descartada no debe dar la pagina por lista: si es la
unica que hay, es mejor agotar los intentos y decir "no se
encontro nada, edita las keywords" que enseñar una pestaña
vacia sin explicar por que.

Y "el mismo criterio" incluye el rescate por la API: si no, una fila
que el escaneo SI va a marcar no contaba aqui, y con ella sola
delante la sonda agotaba los diez intentos —diez segundos de espera
para acabar marcandola igual—.
```

## Nota 124

Junto a: `` const SCROLL_SOSTENIDO_MS = 8000; ``

```text
=============================================
EL TITULO SE SOSTIENE MIENTRAS LA PAGINA SE ASIENTA
=============================================
Reportado el 2026-12-12: pulsar la tarjeta «Special Events - KICK» del panel
estando en otra pestaña te dejaba en «NaviGang Rey de la City», la segunda
sub-campaña del grupo, y no en el titulo del grupo. Pulsarla estando ya en
campañas si llegaba bien.

Medido en el navegador cada 20 ms desde el clic (la pestaña se cambia sin
recargar, asi que el registro sobrevive):
  · a los ~600 ms la pagina mide 7301 px y el titulo esta a 2854 px;
  · ahi se llama al scroll suave, que apunta a esa posicion;
  · a los ~850 ms la pagina mide 6781: ha encogido 520 px POR ENCIMA del
    titulo, y el titulo sube a 2312;
  · el scroll termina donde estaba el titulo antes —scrollTop 2760— y el
    titulo queda a -448, fuera de la pantalla por arriba.
Lo que encoge es lo nuestro: _updateClaimedTilesHidden esconde en campañas las
baldosas ya reclamadas, y no puede hacerlo hasta que llega /drops/progress,
que llega DESPUES del escaneo que cobra el destino. Kick tambien mueve el alto
al montar (7201 -> 7301 en el mismo registro). Estando ya en la pagina todo eso
ocurrio hace rato, y por eso el mismo clic alli si acertaba.

Por que no esperar a que la pagina «termine»: no hay un momento que lo diga. El
progreso puede llegar tarde o no llegar, y Kick repinta cuando quiere. Lo que
si se puede medir es el sintoma: la posicion del titulo DENTRO del contenido
(su top en pantalla menos el del contenedor, mas el scrollTop). Esa cifra no
cambia con el scroll, solo cuando cambia lo que hay encima; si se mueve, se
vuelve a llamar a scrollIntoView, que en Chrome reorienta el scroll suave en
marcha. Si no se mueve, no se hace nada: sin cambios de alto hay un unico
scroll, como antes.

El contenedor es el primer antepasado con overflow propio, no la ventana: en
Kick la que desplaza es el <main>, y la ventana mide lo que la pantalla.

LO SUELTA CUALQUIER GESTO TUYO —rueda, tecla, toque o clic—. Sin eso, mover la
rueda mientras Kick todavia repinta te devolveria al titulo a tirones. Ocho
segundos de ventana: el encogimiento medido llego a los 250 ms del scroll, y
el resto es margen para un /drops/progress lento. Pasado ese rato, si algo
cambia de alto, el anclaje de scroll del propio navegador mantiene lo que ves.

Vale para todo lo que llama a scrollToCampaignElement —la tarjeta, el 👁️ de
los avisos y la llegada desde otra pestaña—, no solo para la llegada: es el
mismo scroll y el mismo riesgo, aunque fuera de la llegada casi nunca haya
nada que corregir.
```

## Nota 125

Junto a: `` function _isKickUrl(url) { ``

```text
Solo tratamos como "de Kick" las URLs que resuelven a kick.com. Las
relativas se resuelven contra la pagina, que ya es kick.com. Sin esta
comprobacion capturariamos el Bearer de cualquier peticion que la pagina
hiciera a un tercero (y lo reenviariamos a la API de Kick), y bastaria un
path ajeno que contuviera /api/v1/drops/progress para colarnos datos.
Ojo con la cadena vacia: new URL('', location.href) resuelve a la propia
pagina (kick.com) y daria un falso positivo.
```

## Nota 126

Junto a: `` function _enDrops(path) { ``

```text
¿SEGUIMOS EN /drops? Kick navega sin recargar, asi que desde aqui se llega a un
canal —la barra lateral, el inicio— con el script vivo. Fuera de /drops no se pinta,
no suena, no se vigila y, sobre todo, no se recarga: la recarga de los 15 minutos
cortaba el directo que estabas viendo.
La llaman los observers en cada mutacion, asi que no puede lanzar: con la ventana
ya desmontada `location` no existe (jsdom al cerrarla), y sin pagina no hay /drops.
```

## Nota 127

Junto a: `` function _kindOfActiveTab() { ``

```text
QUE PESTAÑA DICE LA PAGINA QUE ESTA DELANTE, leida de su propia barra. No
sustituye a la URL —el subrayado de Kick lo lleva tambien el item "Drops" de la
barra lateral, por eso la URL manda—: se le pregunta ADEMAS, porque cambiar de
pestaña sin recargar mueve las dos cosas y no a la vez. En esa rendija, un
repintado tardio se cree todavia en reclamados y va a colgar la rejilla del panel
que ya esta delante, que es el de otra pestaña.

El ambito es `_dropsQuery`, o sea dentro del <main>, asi que la barra lateral
queda fuera; y `_dropsTabPath` descarta cualquier enlace que no sea de pestaña.
```

## Nota 128

Junto a: `` function _tabHref(kind) { ``

```text
La direccion de una pestaña. Se prefiere SIEMPRE el href del enlace vivo —asi el
destino es el que Kick sirve hoy, no una ruta adivinada— y solo cuando la barra
de pestañas todavia no esta en el DOM se arma con la primera ruta conocida de esa
pestaña. Sale de DROPS_ROUTES para que no haya una segunda lista de rutas que
mantener en sincronia.
```

## Nota 129

Junto a: `` function _isNewCampaignCard(node) { ``

```text
Una tarjeta de sub-campaña del DOM nuevo. No basta con la clase del borde
—el borde de tarjeta es un token de diseño generico que el DOM
viejo tambien podria llevar, y dar por sub-campaña un acordeon viejo
borraria campañas reales del panel—: se exige ademas colgar de un grupo
`.rounded-2xl`, que es la forma que SOLO tiene el DOM nuevo.
```

## Nota 130

Junto a: `` const candidate = (s) => { ``

```text
Un candidato solo vale si no esta vacio y NO es el nombre del juego. La
segunda mitad la pide el grupo KICK: cortada la via del contador, el
ultimo recurso encuentra `img.size-6[alt="KICK"]` —el logo de la
organizacion, que ahi se llama igual que el juego— y el titulo pasaria
de «KICK - 11 expired drops» a «KICK - KICK», que sigue sin casar con
nada. Cada via se intenta y se descarta por separado: un candidato malo
no cancela los siguientes.
```

## Nota 131

Junto a: `` function _dateRangeOf(node) { ``

```text
Ventana de fechas. `.text-neutral-300` (DOM viejo) se consulta primero y
es seguro: en el DOM nuevo ese parrafo esta fuera del grupo, asi que
preguntando DESDE el nodo no aparece. El selector nuevo es exacto a
proposito: los dos <p> de la cabecera del grupo traen `lg:text-sm`, no
`text-sm`, asi que solo casa la fecha.

Un grupo con varias sub-campañas puede tener varias ventanas distintas y
aqui se muestra la de la primera; la precision fina la pone la linea de
urgencia, que sale de la API y va por reward.
```

## Nota 132

Junto a: `` function _splitKeywords(list) { ``

```text
---------------------------------------------
Keywords positivas y negativas
---------------------------------------------
Las negativas viven en la MISMA lista, con un `-` delante, para que se
editen, se borren y se guarden por los caminos que ya existen: chips,
edicion en bloque, reinicio. Se separan al usarlas, nunca al guardarlas,
asi que el almacenamiento sigue siendo un array de cadenas y una version
vieja del script leeria "-fortnite" como una keyword que no casa con
nada, que es el fallo inofensivo.
```

## Nota 133

Junto a: `` const NOTIF_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; ``

```text
---------------------------------------------
Poda del almacenamiento local
---------------------------------------------
Ni el historial de notificaciones ni la lista de inventario descartado
tenian tope. Una campaña que expiraba dejaba su entrada para siempre
(el chequeo de cambios solo hace "continue" cuando ya no quedan drops),
y las claves descartadas solo se borraban con los botones de reinicio.
Lo unico que vaciaba las notificaciones era el reset por cambio de
@version: de golpe y solo si habia release. Ahora se acotan al leer y
al escribir, asi que el limite se aplica siempre.
```

## Nota 134

Junto a: `` if (_dropsScanDone || (_isClaimedPage() && (_apiDataReady || _apiFallo))) { ``

```text
En RECLAMADOS no hay escaneo de pagina que esperar: esa pestaña no se
escanea (va por _claimedPageWork), su panel se llena entero de la API y la
rejilla se pinta por su cuenta. Como `_dropsScanDone` solo lo levanta el
escaneo, ahi se quedaba en false para siempre y el cartel naranja no se
iba nunca: «Buscando...» eterno con el inventario ya pintado detras.
Reportado el 2026-08-22. Aqui lo que decide es la API, que es lo unico
que de verdad falta por llegar.
Y si la API se dio por perdida tampoco: ya no va a llegar, y lo dice su aviso.
```

## Nota 135

Junto a: `` const _STATUS_RANK = { expired: 1, upcoming: 2, active: 3 }; ``

```text
De aqui salen las secciones del panel que NO estan delante. Hace falta
porque las pestañas de Kick recargan la pagina entera —cada salto relanza
el script y borra lo escaneado—, asi que leyendo el DOM solo se puede saber
de la pestaña en la que estas. La API las devuelve todas en una peticion.

El estado se toma de `status` cuando la palabra se reconoce, y si no se
deduce de las fechas. Las fechas son el criterio que no depende de que Kick
mantenga su vocabulario, asi que son el respaldo y no al contrario.
```

## Nota 136

Junto a: `` const _masViva = (entradas) => entradas.reduce((mejor, e) => ``

```text
LA MAS VIVA de varias entradas. Un juego tiene ahora una entrada por estado, y
todo lo que no es el panel —cruzar con la fila del DOM, marcar la pagina, avisar—
pregunta por el JUEGO y espera UNA. Se le da la mas viva, que es exactamente el
objeto unico que existia antes de partirlas: lo abierto es lo que tiene plazo,
progreso y algo que hacer, y es de lo que hablaban esos tres sitios.
```

## Nota 137

Junto a: `` function _cdnUrl(u) { ``

```text
La imagen de la tarjeta del panel. Antes salia del <img> del DOM y ahora hace
falta sacarla de aqui: la seccion que no tienes delante no tiene DOM del que
leerla, asi que las tarjetas de cerrados y de proximos se quedaban sin imagen.

Se prueban varios nombres de campo porque NO consta cual trae la imagen de la
categoria —la API da 403 desde fuera del navegador, asi que su forma solo se
puede ver desde dentro— y de ahi tambien el log de mas abajo. El ultimo
recurso es la imagen de la primera recompensa: no es el banner del juego, pero
identifica la campaña, que es para lo que esta la imagen en la tarjeta.
```

## Nota 138

Junto a: `` const API_REINTENTOS_MS = [2000, 5000, 12000]; ``

```text
LA API DE CAMPAÑAS, CON REINTENTOS. Se pide una vez por carga —las pestañas ya no
recargan—, asi que un fallo dejaba el panel sin proximas, sin cerradas y sin
tiempos hasta la recarga de los 15 minutos, y sin decir nada. Ahora se reintenta
con espera creciente, y si no contesta queda `_apiFallo` y su aviso en el panel.
`_apiDataReady` NO se pone sin datos: con un error de red se ponia igual, y las
solapas que salen de la API decian «no hay nada» cuando no se sabia.
```

## Nota 139

Junto a: `` starts_at: reward.starts_at || campaign.starts_at || '', ``

```text
Las fechas caen a las de la campaña porque es donde
viven de verdad: /drops/campaigns las pone en la
campaña y sus `rewards[]` solo traen id, name,
required_units e image_url. Se intenta antes la de la
reward por si algun dia la trae —un tramo con su
propio cierre seria mas preciso que el de la campaña—,
pero hoy el valor que llega es siempre el de abajo.
```

## Nota 140

Junto a: `` rewardId: reward.id || '', ``

```text
Identidad del drop. /drops/campaigns y /drops/progress
describen las mismas rewards con el MISMO id, asi que es
lo que permite saber cual esta reclamada. Sin id, dos
rewards que comparten tramo de minutos son
indistinguibles y el subrayado tendria que adivinar.
```

## Nota 141

Junto a: `` campaignName: campaignName ``

```text
A que sub-campaña pertenece. Kick cuenta el tiempo
visto por campaña (`progress_units`), no por reward, y
una tarjeta del panel agrupa TODAS las sub-campañas de
un juego: sin este nombre no hay forma de saber cuanto
llevas visto de la que reparte esta reward concreta.
```

## Nota 142

Junto a: `` }); ``

```text
Aqui iba tambien `campaignStatus`, el estado de la
sub-campaña, porque la entrada era una por juego y podia
acumular tramos de varios estados: servia para filtrarlos
(1.3.17). Con la entrada partida por juego Y estado
(1.3.18) un tramo no puede caer ya en una entrada de otro
estado, asi que el campo se quedo sin nada que decir.
```

## Nota 143

Junto a: `` keyIsCategory: !!categoryName, ``

```text
Si la clave es el nombre del JUEGO o el de la campaña.
`category` es opcional —13 de 24 el 2026-08-05— y cuando
falta, la clave pasa a ser el nombre de la campaña.
Importa para el cruce con la pagina: la fila enseña el
juego, asi que solo una clave que SEA el juego puede
casar con ella (ver _apiEntryForCard).
```

## Nota 144

Junto a: `` _apiDataReady = true; ``

```text
CADA TARJETA ENSEÑA SOLO LAS RECOMPENSAS DE SU PROPIO ESTADO, y ya no
hace falta filtrarlo aqui: lo garantiza la clave de la entrada, que lleva el
estado dentro (ver el comentario de `_claveApi` arriba). Entre 1.3.17 y
1.3.18 esto fue un filtro sobre `drops` —la entrada era una por juego y
acumulaba tramos de sub-campañas en otros estados—, y tirarlos quitaba la
mentira pero perdia lo cerrado de un juego abierto.
```

## Nota 145

Junto a: `` function _findEntryForTitle(cardTitle, status) { ``

```text
Find full API entry for a card title — returns {drops}
El `status` es OPCIONAL y es el de quien pregunta —una tarjeta del panel, una
fila de la pagina—. Desde 1.3.18 un juego tiene una entrada por estado y las dos
se llaman igual, asi que sin el, la tarjeta CERRADA de PUBG sacaria sus tramos
de la entrada abierta: el «⏳ cierra en 5 h» de una campaña que ya cerro. Cuando
no se sabe —un aviso guardado, una fila sin estado— se sigue devolviendo la mas
viva, que es el objeto unico que existia antes de partirlas.
```

## Nota 146

Junto a: `` const grouped = {}; ``

```text
Group by minutes (same UX as the Twitch script): one chip per watch-time
bucket. Dentro del chip va un span POR REWARD, no un texto unico: el
estado de reclamado es por reward y un game card agrega los drops de
todas las sub-campañas, asi que un mismo tramo puede mezclar rewards de
campañas distintas con estados distintos.
```

## Nota 147

Junto a: `` if (grouped[key].some(x => x.name === name && x.claimed === claimed && x.earned === earned)) return; ``

```text
Se deduplica por (nombre + estado) y no solo por nombre: dos
sub-campañas que reparten una reward homonima en el mismo tramo se
siguen viendo como una sola mientras compartan estado, pero se
separan en cuanto una esta reclamada y la otra no — que es justo lo
que este badge viene a decir. Deduplicar solo por nombre haria que
el subrayado de una tapara la que falta por conseguir.
```

## Nota 148

Junto a: `` const required = Number(r.required_units) || 0; ``

```text
Dos fuentes para lo mismo, en OR: el `progress` (0..1) que da la
propia API por reward, y la comparacion de los minutos vistos de
la campaña contra los que pide el tramo. La segunda cubre que
`progress` falte o venga redondeado por debajo; la primera, que
el tramo se diera por cumplido con otro criterio del servidor.
```

## Nota 149

Junto a: `` function _formatCountdown(totalMinutes) { ``

```text
Cuenta atras gruesa: para un cierre no importan los minutos salvo en la
ultima hora. formatHoursMinutes() sigue siendo la de los tiempos de
visualizacion, donde el minuto si cuenta.

Desde 24 h tambien con dias, por la misma razon que formatHoursMinutes() y
porque van en la misma linea: «cierra en 63 h · te faltan 1d 11h» obligaba a
pasar una de las dos a la unidad de la otra para compararlas.
```

## Nota 150

Junto a: `` if (u.minNeeded !== null && u.minNeeded < u.needed && ``

```text
El minimo solo cuando aporta, que es un caso concreto: llevarselo todo
ya no entra en el plazo, pero el tramo mas barato si. Ahi —y solo ahi—
"te faltan 5h" con un cierre en 4h se leeria como que no hay nada que
hacer, y todavia se puede salvar algo. Si el total entra, el minimo no
aporta; si no entra ni el minimo, ya lo dice "no da tiempo".
```

## Nota 151

Junto a: `` function _cheapestSortKey(item) { ``

```text
Lo mas barato primero, y barato es el tramo pendiente MINIMO: responde a
"¿que saco con el rato que tengo?", no a "¿que me cuesta terminarla?" —eso
lo dice la ⏱ de la tarjeta—. Por eso una campaña puede subir del todo
enseñando un ⏱ de 5 h: son dos cuentas distintas a proposito.

Un tramo ya ganado vale 0 y sube del todo: no le falta tiempo, le falta un
clic. Lo que no se puede juzgar se va al final con Infinity y conserva el
orden de la pagina, porque sort() es estable —la misma regla que usa el
orden por urgencia—.
```

## Nota 152

Junto a: `` function setInventoryExpiredFlag(value) { ``

```text
Aqui vivia checkAndHandleScriptVersion(), que al detectar un @version distinto
del guardado hacia lo mismo que hoy hace «Restablecer alertas»: vaciar la lista de
notificaciones. Se quito el 2026-08-08 porque no compraba nada y costaba algo
real — cada actualizacion del script, que no las pides tu, borraba el historial
de campañas vistas y hacia que todas volvieran a sonar como nuevas—. Si algun
dia hace falta migrar el formato de lo guardado, esto vuelve pero migrando, no
borrando.
```

## Nota 153

Junto a: `` function updateNotificationTitleAndSound() { ``

```text
El pitido de la racha ya no es un caso aparte. Sonaba UNA vez —no en bucle como
el de los drops— con el argumento de que se apagaba solo al cumplir los 60
minutos y un bucle seria un castigo de una hora. Pero ahora la alerta se marca
vista con su 👁️ como cualquier otra, asi que el bucle se apaga con un clic y no
con una hora de stream: pedido asi el 2026-08-27, para que suene y se comporte
igual que la de campaña nueva.
```

## Nota 154

Junto a: `` if (_pendientesDeCampaña() > 0) startNotificationSound(); ``

```text
EL BUCLE ES DE LAS CAMPAÑAS, NO DE LA RACHA. Un aviso que se calla con
un clic puede permitirse repetir cada 5 s; el de la racha ya no se
apaga solo al verlo —el medidor se queda hasta salvarla— asi que un
bucle serian horas de pitidos por algo que solo se arregla viendo
stream. La racha suena UNA vez por episodio (ver _avisarRachaUnaVez).
```

## Nota 155

Junto a: `` if (prefix) { ``

```text
Los dos plazos son los de siempre: rapido para poner la marca —hay que
ganarle al titulo que escribe Kick al montar la pagina— y lento para
quitarla, para no borrar un titulo que la SPA acabe de cambiar. Y solo se
limpia lo que hemos escrito nosotros: si el titulo ya no empieza por
nuestra marca es que manda otro y no se toca.
```

## Nota 156

Junto a: `` function removeNotificationsNotInKeywords(list) { ``

```text
Deja solo las notificaciones que siguen casando con la lista dada. Se
llama tambien al AÑADIR una keyword, no solo al editarlas en bloque:
añadir una negativa tiene que llevarse por delante las notificaciones de
lo que acaba de quedar descartado. Para una positiva es inofensivo, no
hay nada guardado que deje de casar.
```

## Nota 157

Junto a: `` const entry = _apiEntryForNotifTitle(n.title); ``

```text
El aviso puede existir por algo que su TITULO no dice: el filtro de la
API mira tambien el nombre de la campaña. Juzgandolo solo por el titulo,
tocar la lista de keywords —incluso añadir una que no tiene nada que ver—
se llevaba por delante esos avisos, y volvian a nacer al siguiente
escaneo: un parpadeo sin explicacion.
```

## Nota 158

Junto a: `` const foco = document.activeElement; ``

```text
El foco se suelta ANTES de ocultar: si se queda en un boton del panel
—el que abrio este modal—, Chrome bloquea el `aria-hidden` del panel
(«Blocked aria-hidden on an element because its descendant retained
focus»). Visto en la consola el 2026-10-15. El modal enfoca su propio
boton un instante despues.
```

## Nota 159

Junto a: `` function createModalContainer() { ``

```text
El overlay centra la caja con flex. Sin techo de altura, una caja mas alta que
la ventana se recorta por ARRIBA y por abajo a la vez (el centrado reparte el
desbordamiento en los dos lados) y el boton de cerrar queda fuera de alcance:
es lo que pasaba con el modal de informacion, cuya descripcion es un parrafo
largo que ademas cambia de longitud con el idioma. De ahi el padding del
overlay + maxHeight/overflow de la caja, en vez de una altura fija que en un
idioma sobra y en otro falta.
```

## Nota 160

Junto a: `` function createReloadButton(inline = false) { ``

```text
«Recargar drops» recarga y NADA MAS. Antes vaciaba de paso la lista de avisos, y
eso no era inocuo: con la lista vacia, el siguiente escaneo da por nueva cada
campaña que case con tus keywords, asi que recargar volvia a poner un 🔔 en
todas. Lo que borra va ahora en su propio boton, con nombre propio y
confirmacion (createResetAlertsButton). Mismo cambio que en el script de Twitch,
que alli ademas devuelve los descartados con la ✕; aqui no hay lista de
descartados que devolver.
```

## Nota 161

Junto a: `` function _refreshPanelAfterLateData() { ``

```text
Los datos llegan tarde y por DOS vias independientes —las campañas por la API
y el progreso del inventario por la suya—, asi que el primer pintado del panel
se hace casi siempre a ciegas. Repintar solo las tarjetas NO basta: el orden,
los filtros y la cuenta de la pestaña se DECIDEN en renderResults, y sin volver
a pasar por ahi se quedan congelados —badges y ✓ recien puestos conviviendo con
el orden de la pagina y una cuenta de filtro que ya no corresponde—. En Kick la
data suele llegar antes de que haya panel, asi que se ve menos que en Twitch,
pero la carrera es la misma y basta con que la API tarde una vez.
```

## Nota 162

Junto a: `` _rerenderPanes(); ``

```text
Se repinta SIEMPRE, tambien cuando no hay nada escaneado. Antes se salia
por ahi para no pintar un "no hay resultados" de un instante, y el efecto
era que en cualquier pestaña que no fuera campañas el panel se quedaba en
blanco: sin tarjetas, sin el mensaje y sin las cuentas de las solapas.
Un panel vacio no se distingue de uno roto, y ademas ya no es cierto que
no haya nada que pintar: la API llena las tres secciones por su cuenta.
```

## Nota 163

Junto a: `` const defs = [ ``

```text
El tooltip va solo en "lo mas barato" porque es la unica de las dos
que sorprende: ordena por el tramo pendiente MINIMO mientras la ⏱ de
la tarjeta enseña el MAXIMO, asi que la primera de la lista puede
llevar un ⏱ de 5 h y parecer un error. La de urgencia ordena por
fecha y nadie espera que coincida con un tiempo, no necesita nota.
```

## Nota 164

Junto a: `` function _rachaASalvo(c) { ``

```text
A SALVO ES «YA RECLAMADO», y nada mas. Con el tiempo hecho pero sin cobrar la
racha todavia se puede perder —`ends_at` es el plazo de RECLAMO, no el de ver—,
asi que ese estado cuenta como riesgo. Y un `status` que no conozcamos tampoco
se presume a favor: es la direccion en la que equivocarse solo cuesta un aviso
de mas, nunca una racha.
```

## Nota 165

Junto a: `` const RECHARGE_BOLT_URL = 'https://static.kick.com/gamification/streaks/recharge-bolt.svg'; ``

```text
EL RAYO AZUL, junto a «Racha xN», como en el menu de la cuenta de Kick (pedido el
2026-12-01). El icono es el SUYO —`recharge-bolt.svg`, el mismo <img> que pinta
Kick— y el color el de su cifra (rgb(50, 220, 255), medido ese dia), para que se
reconozca de un vistazo como lo mismo. Si el SVG no carga, cae al ⚡ de texto.

Con saldo 0 se pinta igual, apagado: «no te queda ninguna» es justo lo que
conviene saber antes de jugarte la racha. Sin dato —la ruta vieja no lo trae— no
se pinta nada, que no es lo mismo que cero.
```

## Nota 166

Junto a: `` function _bateriaRacha(dias) { ``

```text
LA BATERIA VERDE, en lugar de los galones (pedido el 2026-12-08). Es la SUYA: el
mismo <video> que Kick pinta junto a «xN» en el menu de la cuenta, con su misma
caja de 19×16 y el mismo recorte, para que se reconozca de un vistazo como lo
mismo, igual que el rayo de al lado. Sin numero —o con la racha a cero— va
apagada en gris: una bateria verde ahi afirmaria una racha que no se sabe o que
no hay. Si el video no carga, cae al 🔋 de texto.
```

## Nota 167

Junto a: `` if (!yaAbierto) _closeRewardDialog(_getOpenRewardDialog()); ``

```text
Guardar y repintar NO se hace aqui: lo hace `_onStreakReady`, que es
por donde entra tambien la racha que llega cuando abres el cofre tu.
Dos sitios haciendo lo mismo acabarian divergiendo.

Se cierra lo que hayamos abierto NOSOTROS. Si el modal ya estaba
abierto cuando llegamos, es que lo abriste tu y no se toca.
```

## Nota 168

Junto a: `` let _rachaEnfocada = ''; ``

```text
Y EL FOCO VA POR SU CUENTA, con su propia marca y EN MEMORIA. Son dos reglas
distintas y mezclarlas se notaria en los dos sentidos:
  · el sonido no puede repetirse al recargar, porque es intrusivo;
  · el foco SI tiene que volver a ponerse en cada carga mientras la racha siga
    sin salvarse, silenciada o no, porque eso es lo que se pidio: que el panel
    se plante ahi hasta que la salves. Lo que no hace es robar la solapa en
    cada repintado —ahi las otras tres dejarian de poder usarse—, y por eso la
    marca existe: una vez por carga y otra cuando la racha vuelve a estar en
    juego (el relevo de las 18:00 con la pestaña abierta).
```

## Nota 169

Junto a: `` if (!_enDrops()) return; ``

```text
EN RIESGO NO ES LO MISMO QUE SONANDO. `_dailyReminderState()` dice si la
racha sigue en juego —silenciada o no—, y es eso lo que manda el foco; el
sonido lo manda la alerta sin silenciar. Confundirlos dejaba de plantar el
panel en cuanto pulsabas el 👁️, que es justo lo contrario de «el aviso
sigue activo hasta que se salve».
Fuera de /drops no se gasta la marca: el aviso sonara al volver.
```

## Nota 170

Junto a: `` const enJuego = _dailyReminderState(); ``

```text
LOS MINUTOS VISTOS, que es lo unico que decia la fila y el medidor no. Al
quitar la fila habrian desaparecido, y son el dato accionable: dicen cuanto
te queda de stream para salvar el dia. Va en crudo —«14/60 min»— y no con la
frase de `dailyStreakReminder`, que es una oracion entera y aqui convive con
otras tres cosas en la misma linea.

Solo cuando la racha esta en juego: `_dailyReminderState()` contesta null en
cuanto el reto esta hecho o cobrado, y entonces un «60/60» no añadiria nada
que no diga ya «a salvo hoy».
```

## Nota 171

Junto a: `` if (dias === null) { ``

```text
SIN NUMERO, LA FILA ES UN BOTON. La racha solo viaja cuando la pagina abre
el modal del cofre, asi que si hoy no lo has abierto no hay nada que
interceptar y hay que provocarlo. Eso ABRE ALGO, o sea que lo pides tu: la
fila lo dice con el cursor y con su aviso, y una vez leido se guarda con el
dia y no vuelve a hacer falta hasta mañana.
```

## Nota 172

Junto a: `` row.setAttribute('data-streak-open', '1'); ``

```text
CON NUMERO, LA FILA ABRE EL MODAL DEL COFRE, igual que su baldosa en el
inventario. Pedido el 2026-09-23: el medidor habla del cofre —cuando se
reinicia, si esta a salvo— y el sitio donde Kick cuenta eso mismo es su
modal, asi que una fila que lo resume y no lleva a el se lee como rota.
Es el mismo camino que la baldosa (`_openDailyRewardModal`), que NO
reclama en ningun estado: solo abre, y en movil pasa por el menu de la
cuenta. Aqui no se cierra solo, al reves que en `_pedirRacha`: lo has
abierto para mirarlo.
```

## Nota 173

Junto a: `` if (!ya.seenDay) ya.seenDay = _diaLocal(Number(ya.updatedAt) || Date.now()); ``

```text
`updatedAt` es el instante en que se marco vista (es lo que
escribe markNotificationSeen, y el refresco del texto de arriba no
lo toca). Se apunta el dia la primera vez que se ve marcada, para
que las alertas que ya estaban guardadas antes de esto entren sin
dispararse de golpe.
```

## Nota 174

Junto a: `` _scheduleWindowRollover(_dailyWatchChallenge()); ``

```text
Ya no hay una tira propia que encender y apagar: la racha es una fila de la
pestaña 🔔, asi que actualizarla es repintar esa pestaña. Y el repintado se
encarga tambien del titulo del navegador y del pitido, que se piden SIEMPRE
—tanto si hay aviso como si no— porque es el mismo sitio el que los pone y
los quita: saliendo antes, la marca 🔥 se quedaria puesta despues de la ×.

El relevo se (re)arma con el reto que haya EN MEMORIA y no con el estado:
ese viene a null tambien cuando lo silenciaste con la ×, y entonces el dia
siguiente se quedaria sin despertador.
```

## Nota 175

Junto a: `` _renderClaimedInventorySoon(); ``

```text
Y se repinta la rejilla YA. El barrido de arriba no enseña
nada por si mismo —en esta pestaña `doHide` va a false, que es
lo que la deja ser un escaparate— y lo unico que esconde los
bloques de Kick es haber terminado de pintar la nuestra, que
sin esto no vuelve a pasar hasta que el barrido agota sus 15
intentos (9 s) o hasta recargar. Reportado el 2026-08-22:
marcar la casilla aqui no cambiaba nada hasta refrescar.
```

## Nota 176

Junto a: `` _restoreCheckboxHidden(); ``

```text
Quitarla ya no recarga, igual que en campañas y en el inventario
de Twitch. Vuelve lo que el barrido escondio —solo cuando la
pestaña traia barras: con el escaparate de hoy no esconde nada—,
un barrido en marcha deja de reclamar en su siguiente vuelta
(ver `modo` en cleanInventory), y la rejilla se repinta para
quitar del cofre el «se reclama solo», que ya no es verdad.
```

## Nota 177

Junto a: `` _dropsReviewInProgress = true; ``

```text
Y en cerradas, por lo mismo: ahi tambien quedan botones de reclamar
(ver _finishReviewOutsideClaimed). Sin esto, marcar la casilla
estando en esa pestaña guardaba el ajuste y nada mas, y la
recompensa se quedaba sin cobrar hasta recargar.

Apagarla no lleva recarga ni devuelve nada: en cerradas el barrido
no esconde, solo reclama.
```

## Nota 178

Junto a: `` if (perPara > 1 && out.length > 1 && sentences.length % perPara === 1) { ``

```text
Una frase sola al final se va con el parrafo anterior. Con un numero impar
de frases el agrupado la dejaba suelta, y desde la 1.3.0 la suelta era
«16 idiomas.» —en 15 de los 16 idiomas de Twitch—, un parrafo de dos
palabras que parecia un resto. Cada frase que se añade cambia la paridad,
asi que no vale con cuadrar el texto: lo arregla el agrupado.
```

## Nota 179

Junto a: `` if (!negative) removeNotificationsNotInKeywords(updated); ``

```text
Quitar una negativa solo puede AÑADIR coincidencias,
asi que no hay nada que purgar.
Una positiva se purga con la lista que QUEDA, como la
edicion en bloque: borrar todo aviso cuyo titulo contiene
la quitada se llevaba los que otra keyword sigue cubriendo
("rust" y "rust console"), y volvian como nuevos con pitido.
```

## Nota 180

Junto a: `` _onStreakReady = () => { ``

```text
La racha, venga de donde venga. Son DOS caminos y los dos acaban aqui: el
nuestro —pulsar la fila del medidor, que abre y cierra el cofre— y el tuyo,
abrir el cofre a mano. Sin este enganche el segundo se veria en la sesion y
no se guardaria, asi que mañana volveriamos a abrir el modal teniendo el
dato leido hoy.
```

## Nota 181

Junto a: `` if (Number.isFinite(_kickStreakDays)) setTimeout(() => _onStreakReady(), 0); ``

```text
Y LA QUE YA LLEGO. Desde que la pagina pide la racha al cargar (ver
_kickStreakDays), la respuesta puede pasar por el interceptor antes de que
exista el panel, y entonces no habia callback que la guardara: se pintaba
en esta pagina —`_rachaDias` lee la variable— pero no quedaba guardada
para las que no la piden. Se hace por el mismo camino, sin duplicarlo.
```

## Nota 182

Junto a: `` const abiertos = document.querySelectorAll( ``

```text
Y los MENUS, que van aun mas arriba: el de la cuenta y el de «Obtén KICKs» son
poppers de Radix colgados de <body> con `z-dropdown` = 701 (medido el
2026-10-15), por encima de los dialogos. Se exige el contenido en
`data-state="open"`: los tooltips de Radix usan el mismo popper con
`delayed-open`, y por un tooltip no hay que mover nada.
```

## Nota 183

Junto a: `` setInterval(_cerrarRevelacionDeRecompensa, 1000); ``

```text
Y el «¡Reclamado!» ademas por reloj. Reportado el 2026-10-15 en movil: no se
cerraba. El dialogo es el mismo que en escritorio, pero Kick lo monta con su
portal de pantalla completa (`data-fullscreen-portal-owner`), y si lo mete en
un contenedor que ya estaba, a <body> no se le añade nada y este observer —que
no mira el subarbol, a proposito— no se entera. Una consulta por segundo, y
solo hace algo en /drops/rewards con la casilla puesta: fuera de ahi sale en
la primera linea.
```

## Nota 184

Junto a: `` const header = node.querySelector('button[data-radix-collection-item]') || ``

```text
DOM viejo: la cabecera del acordeon de Radix, que ya lleva el titulo dentro.

`button[aria-expanded]` hay que acotarlo: en el DOM nuevo no hay acordeon y
ese atributo lo llevan los 18 botones "More details" de la pagina, que abren
un dialogo. Sin el descarte, enfocar una campaña te dejaba mirando un boton
de dentro de su tarjeta. Se distinguen por aria-haspopup, que es lo que dice
que abren otra cosa en vez de desplegar la suya.
```

## Nota 185

Junto a: `` let card = tarjetas.find(c => tituloDe(c) === wanted); ``

```text
El titulo exacto primero. Y si no, el JUEGO —lo de antes del « - »—, porque la
misma campaña no se titula igual en las dos paginas: la tarjeta que pulsaste
pudo salir de la API («KICK - 11 expired drops») y al llegar la pinta el DOM
(«KICK»). Solo si en esa solapa hay UNA tarjeta de ese juego: con dos, marcar
la primera seria adivinar.
```

## Nota 186

Junto a: `` const wanted = _fold(String(target.title).toLowerCase()); ``

```text
Se busca entre lo escaneado para recuperar el NODO —el destino guardado
solo lleva el titulo, porque los ids se reparten de nuevo en cada
escaneo— y a partir de ahi se enfoca con la misma regla que un clic
estando ya en la pagina. Si no esta ni escaneado ni como encabezado
suelto, no se hace nada: mejor quedarse arriba que saltar a la campaña
equivocada.
```

## Nota 187

Junto a: `` function _findPageNodeByCampaignName(name) { ``

```text
Busca en la pagina el encabezado que se llama EXACTAMENTE asi. Sirve para las
sub-campañas, que no tienen entrada propia en lo escaneado.

Devuelve el encabezado y no la tarjeta que lo contiene: es lo que hay que dejar
a la vista, y una tarjeta puede medir varias pantallas.
```

## Nota 188

Junto a: `` const drops = (entry && entry.drops) || []; ``

```text
Los tramos salen de _apiDropNames, que va indexado por CATEGORIA (juego) Y
ESTADO, y ACUMULA las sub-campañas de ese juego que esten en ese estado. Asi
que esta lista puede mezclar recompensas de varias sub-campañas bajo un solo
titulo: es lo mismo que enseña el badge de la tarjeta, no una lista de una
sub-campaña concreta. Lo que ya no mezcla son las de OTRO estado.
```

## Nota 189

Junto a: `` const seen = new Set(); ``

```text
Los tramos van SIN las marcas de reclamado ni de ganado: eso es tuyo, no
de la campaña, y a quien se lo mandas no le dice nada —o peor, le dice que
ya lo tiene—. Se comparte lo que reparte, no como vas tu.

Se reutiliza `label`, que ya trae el coste formateado desde
fetchDropsFromAPI, en vez de volver a dividir los minutos por 60 aqui: es
una sola forma de escribir el coste, y ademas hace que el texto copiado
diga exactamente lo mismo que el badge que tienes delante. Deduplicar por
`label` cubre nombre y coste de una vez.
```

## Nota 190

Junto a: `` function _createShareButton(campaign) { ``

```text
Se copia TEXTO y no una imagen de la tarjeta. Se intento con html2canvas y no
puede ser: las imagenes de las recompensas vienen de otro origen
(ext.cdn.kick.com), asi que el lienzo queda contaminado y toDataURL lanza
SecurityError. Y el texto es mejor de todas formas: se busca, se cita y el
enlace se pulsa.
```

## Nota 191

Junto a: `` _goToCampaignTab(campaign, true); ``

```text
Y si no esta en esta pagina, vive en otra pestaña: se va alli y se
enfoca al llegar. El destino se guarda en GM_setValue y no en una
variable porque las pestañas de Kick RECARGAN la pagina: nada de esta
ejecucion sobrevive al clic (ver _focusPendingCampaign).

Y con la marca de que salio de una TARJETA DEL PANEL: al recargar, el
panel se construye de cero y su lista vuelve arriba del todo, asi que la
tarjeta que acabas de pulsar se perderia de vista (ver _aplicarFocoPanel).
```

## Nota 192

Junto a: `` if (seenSubNames && seenSubNames.size && ``

```text
Segunda clave, para las campañas que el titulo no puede cruzar: si
esta entrada ES la unica sub-campaña de un grupo que YA esta delante
como tarjeta del DOM, no vuelve a entrar. Es identidad y no parecido
—el nombre completo de la campaña, tal cual, en las dos fuentes— asi
que no afloja la comparacion exacta de titulos: le añade otra
igualdad. Que el conjunto traiga solo los grupos de una sola
sub-campaña se decide al componerlo, en renderResults, que es donde
esta explicado el porque.
```

## Nota 193

Junto a: `` const scannedSubNamesTodos = new Set( ``

```text
Y TODOS los nombres de sub-campaña que hay delante, sin el corte de arriba.
Este conjunto contesta a otra pregunta: no «¿es esta entrada la misma cosa
que esa tarjeta?» sino «¿estan ya delante las campañas de las que habla esta
entrada?». Hace falta desde que la entrada se parte por estado, porque el
titulo ya no puede contestarla: un juego con dos entradas y una sola tarjeta
en la pagina puede ser dos cosas distintas —la misma campaña que las dos
fuentes clasifican distinto, o una sub-campaña mas que la pestaña no enseña—
y lo unico que las separa es si la pagina tiene ya esos nombres.
```

## Nota 194

Junto a: `` const pending = notifs.filter(n => !n.seen && n.changed && n.kind !== 'daily'); ``

```text
LA RACHA YA NO ES UNA FILA. Sigue siendo una notificacion del mismo almacen
—de ahi salen la cuenta de la solapa, la del titulo y su «visto»— pero lo que
se PINTA es el medidor, que dice lo mismo y ademas dice cuanto llevas
encadenado y cuando se reinicia. Dos maneras de contar lo mismo, una encima
de la otra, era la peor de las dos.

Y el medidor NO se puede descartar: se queda en «en riesgo» hasta que la
racha este a salvo (decidido el 2026-09-22). Lo que si se descarta es el
ruido —el pitido y la cuenta—, con el 👁️ que lleva el propio medidor.
```

## Nota 195

Junto a: `` const medidor = _streakMeterRow(); ``

```text
EL MEDIDOR VA ANTES DEL CORTE, y eso es deliberado: cuando la racha esta
a salvo NO hay aviso pendiente —el aviso es justo lo que se apaga al
reclamar— asi que puesto debajo del corte no se veria nunca en el unico
estado en el que dice algo bueno.

Aqui NO se pide el dato. Pedirlo abre el modal del cofre, y este render
corre solo al cargar y cada vez que cambia cualquier notificacion: una
pagina que abre y cierra ventanas por su cuenta no es lo que se pidio. Lo
dispara un clic tuyo sobre la propia fila (ver _pedirRacha).
```

## Nota 196

Junto a: `` if (pending.length === 0) { ``

```text
El corte va por las FILAS y no por la cuenta: con la racha pendiente pero
sin ninguna campaña que avisar, `alertas` vale 1 y filas hay cero, asi que
por la cuenta se pintaba la cabecera de «marcar todas» sobre una lista
vacia. Lo que se dice aqui es que no hay campañas nuevas, y eso es cierto
tenga o no la racha pendiente: el medidor ya esta pintado arriba.
```

## Nota 197

Junto a: `` function _snapshotFieldsOf(drop) { ``

```text
Los campos que entran en el snapshot son los que definen "la campaña
cambio". Se proyectan de forma explicita en vez de serializar el drop
entero: los objetos de _apiDropNames llevan ademas identidad (rewardId) y,
sobre todo, NO puede entrar aqui nada que dependa del usuario. Si el
estado de reclamado formara parte del snapshot, reclamar un drop marcaria
su campaña como cambiada y levantaria un 🔔 falso cada vez.
```

## Nota 198

Junto a: `` const rs = _routeStatus(); ``

```text
QUE secciones rehace este escaneo. En el DOM viejo las tres convivian en
/drops/all-campaigns y se rehacia todo de una vez. En el nuevo cada una
tiene su pestaña y el recorrido las visita de una en una: si el escaneo de
/coming-soon vaciara tambien las abiertas —sus tarjetas, sus ids y sus
marcas—, el panel se quedaria a medias en cuanto cambiaramos de pestaña.
```

## Nota 199

Junto a: `` document.querySelectorAll('.kick-drop-page-mark').forEach(el => { ``

```text
Las marcas de la pagina (⏳ y 🔔) se borran enteras y se vuelven a
poner: asi se van solas las de campañas que dejaron de correr prisa
—la reclamaste, o cruzo el umbral— sin llevar la cuenta de cual habia
en cada nodo. Se filtran por el mismo sufijo, que la marca guarda en
data-notif-id.
```

## Nota 200

Junto a: `` const newGameGroups = _dropsQuery(SEL_GAME_GROUP) ``

```text
STEP 2a: DOM nuevo — grupos planos, un div por juego. Van primero y por
su propio selector en vez de caer al barrido generico del final: ese
barrido pasa por CADA `.bg-surface-base`, o sea tambien por las
tarjetas de sub-campaña, y aunque processCampaignNode las descarta, es
mejor no depender de ese descarte para no duplicar tarjetas del panel.
```

## Nota 201

Junto a: `` if (_isClaimedPage()) return; ``

```text
Y nada de la pestaña de reclamados. Ahi no hay campañas que clasificar
—todo lo que se ve es lo ya conseguido— pero SI hay tarjetas con la
misma forma que las de campañas. Si el escaneo llega hasta aqui es
porque el salto a la pestaña de campañas no se completo: la navegacion
de la SPA puede tardar mas que los 2 s que espera _startDropsPolling.
Sin este corte, esas campañas ya cerradas se pintan de verde como
ABIERTAS y encima levantan la alarma de "campaña nueva".
```

## Nota 202

Junto a: `` if (_isNewCampaignCard(node)) return; ``

```text
Kick anida las sub-campañas dentro del bloque del juego. Se pinta UNA
tarjeta por juego y las sub-campañas salen como badges de la API, asi
que hay que saltarse el nodo de la sub-campaña; si no, se duplica como
tarjeta propia (p. ej. "Kick + Rust Wallpaper Pack" al lado de "Rust -
Facepunch Studios", que casan las dos con la keyword "rust").

Son dos formas distintas del mismo nodo:
  DOM nuevo: la tarjeta .border-outline-decorative.
  DOM viejo: el titulo era un <div class="break-words text-base font-bold">.
```

## Nota 203

Junto a: `` if (!routeStatus && status === 'active') { ``

```text
Fallback: Y-position approach if DOM walk didn't find a classifying h1.
Section order on the page is: open (top) -> upcoming -> closed (bottom).
Solo aplica al DOM viejo: se apoya en que las secciones esten apiladas en
una misma pagina, y en el nuevo la ruta ya dio la respuesta. Ademas
getBoundingClientRect() devuelve ceros dentro de una pestaña oculta, asi
que ahi el orden vertical no significa nada.
```

## Nota 204

Junto a: `` const innerCard = _isNewGameGroup(node) ``

```text
Apply highlight styles to the individual campaign node (not the parent container)
On Kick, each campaign is a div[data-state] inside a shared div[data-orientation="vertical"]
If node has .bg-surface-base inside, style that; otherwise style the node itself

El grupo del DOM nuevo se resalta ENTERO y por eso se excluye de ese
rebusque: el grupo ya es `.bg-surface-base`, asi que buscar la clase
hacia dentro devolveria la primera tarjeta de sub-campaña y el borde
verde acabaria alrededor de una sola sub-campaña en vez del juego.
```

## Nota 205

Junto a: `` const matchedKeywords = _matchedPositiveKeywords( ``

```text
Matched keywords. Cuando la fila entro por la API, las etiquetas salen del
texto con el que ESA entrada paso el filtro: sobre el texto de la fila no
saldria ninguna —«rage» no esta en «Slots & Casino - Stake.com»— y una
tarjeta sin etiqueta es una tarjeta que no explica por que esta ahi. Es el
mismo criterio que ya usan las tarjetas que vienen solo de la API.
```

## Nota 206

Junto a: `` const viva = _apiDataReady ? _findEntryForTitle(displayTitle, 'active') : null; ``

```text
PERO EL AVISO ES DEL JUEGO, NO DE LA CAMPAÑA: un juego con una abierta y
una proxima a la vez escribe el mismo titulo en las dos pestañas, y
borrar aqui su aviso ya visto lo hacia volver como nuevo —con pitido— al
pasar otra vez por abiertas. Se queda si la API dice que el juego tiene
una abierta; y sin API, si ya estaba visto, que no alerta y no se sabe.
```

## Nota 207

Junto a: `` if (gameNameEl && gameNameEl.parentElement) { ``

```text
Marcas sobre la propia tarjeta de Kick, para que la prisa y el cambio
se vean haciendo scroll y no solo dentro del panel. Van como HERMANAS
del titulo y nunca dentro: el titulo se relee con textContent en cada
pasada, asi que un hijo acabaria colandose en el texto que se compara
con las keywords y en el nombre de la campaña. Se insertan en orden
inverso al que se leen, porque cada una entra pegada al titulo y
empuja a la anterior.
```

## Nota 208

Junto a: `` const PROGRESS_TIMEOUT_MS = 20000; ``

```text
Fetch claimed inventory — uses intercepted data if available, else GM_xmlhttpRequest with captured auth token
UNA PETICION A /drops/progress EN VUELO, COMO MUCHO. La rejilla de reclamados la
reintenta cada segundo (ver _renderClaimedInventorySoon), y cada repintado de
Kick arranca otra cadena: sin esta guarda, una respuesta lenta o un error
apilaban peticiones repetidas. Una forzada (tras reclamar) que llega con otra en
vuelo no se pierde: se lanza al volver la que habia, que puede ser de antes.
```

## Nota 209

Junto a: `` if (!force && _claimedInventoryReady) { ``

```text
If interceptor already captured the data, just render.
`force` se salta este atajo: despues de reclamar, lo que tenemos guardado
dice justo lo contrario de lo que acaba de pasar (ver _scheduleProgressRefetch).
Basta con que el dato haya llegado: cero reclamados es una respuesta
valida, no un dato que falte (ver el corte de _renderClaimedInventory).
Exigiendo ademas que hubiera alguno, una cuenta sin nada cobrado repetia
la peticion en cada vuelta del reintento.
```

## Nota 210

Junto a: `` function _ensureProgressData(attempt = 0) { ``

```text
Asegura que la data de /drops/progress este cargada estando en la vista de
campañas, donde la propia pagina no la pide (solo la pide el inventario) y
sin ella no se puede saber que drops estan ya reclamados. El token lo captura
el interceptor de la primera peticion autenticada de Kick, que puede no haber
ocurrido todavia: por eso reintenta unas cuantas veces antes de rendirse. Si
nunca llega, no pasa nada visible — los badges se quedan sin marcas.
```

## Nota 211

Junto a: `` const won = (claimed && c.winner && (c.winner.card_url || c.winner.thumbnail_url)) || ''; ``

```text
La carta, o la miniatura si no hay carta. El cofre diario reparte emotes con
su carta (`card_url`) y su escudo (`thumbnail_url`), y se prefiere la carta,
que es lo que enseña Kick. El de evento no: el «Trick or Treat» cobrado el
2026-10-23 traia `card_url: ""` y la imagen solo en `thumbnail_url`
(content.kick.com/public/rewards/thumbnails/…), y sin este respaldo la baldosa
seguia enseñando el cofre despues de cobrarlo.
```

## Nota 212

Junto a: `` const { caja: imgWrapper, img } = _cuadroDeImagen('contain'); ``

```text
LAS DOS VAN ENTERAS (`contain`), y desde el 2026-09-17 tambien la carta que
toca. El cofre ya iba asi porque lleva su propio margen negro; la carta iba
recortada (`cover`) por parecerse a las de recompensa, y no se parece: las
de Kick son cuadradas de origen y la carta viene mas alta que ancha, asi que
recortarla en un cuadro le corta arriba y abajo justo el marco y el nombre,
que es lo unico que dice cual te toco.
```

## Nota 213

Junto a: `` if (!claimed && !claimable) { ``

```text
LA BARRA DE PROGRESO, con el marcado exacto de Kick (verificado en
docs/dom-campaigns-progress-2026-08.html): al fondo del recuadro de la
imagen y a caballo de su borde con `translate-y-1/2`, que es donde la pone
el en sus baldosas de drop. Se copia su forma en vez de inventar una para
que la baldosa del cofre se lea como una mas de la pagina y no como un
parche encima.

Solo mientras se acumula. Cumplido el tiempo, lo que hay que mirar es el
boton de cobrar, y una barra al 100% al lado solo le quita sitio.
```

## Nota 214

Junto a: `` const existing = document.getElementById('kick-claimed-inventory'); ``

```text
NO se sale por «cero drops reclamados»: desde que el cofre diario es una
baldosa mas, la rejilla puede tener algo que enseñar sin un solo drop
cobrado —una cuenta nueva, o cualquiera antes de su primer reclamo—.
Quien decide si hay contenido es el corte de mas abajo, que cuenta las dos
cosas. Reportado el 2026-08-22: con la pestaña vacia el cofre no aparecia.
```

## Nota 215

Junto a: `` const chestCards = [_dailyChestCard(), ..._eventChestCards()].filter(Boolean); ``

```text
La tarjeta del cofre diario, si toca. Se pide ANTES del corte de "no hay
nada reclamado" porque cuenta como contenido: con la casilla marcada lo de
Kick se esconde, y salir aqui dejaria la pestaña en blanco teniendo algo
que enseñar.
Detras, los de evento: el diario se queda donde estaba, a la cabeza.
```

## Nota 216

Junto a: `` if (!reclamadoSection) { ``

```text
Y con CERO reclamados no hay ningun grupo del que colgarse: la pestaña
trae solo el estado vacio de Kick («No claimed campaigns yet»). Ese pasa a
ser el ancla, y se reconoce por `data-testid`, que es la unica marca
estable de ese bloque —no depende de ninguna clase de Tailwind ni del
idioma del cartel—.
```

## Nota 217

Junto a: `` const header = document.createElement('h1'); ``

```text
Encabezado de la seccion. En el DOM viejo iba comentado a proposito
porque el <h1> "Reclamado" de Kick quedaba justo encima y lo repetia.
Ahora ese encabezado no existe —y con la casilla marcada, los bloques de
Kick se esconden—, asi que sin esto la rejilla aparece sin decir que es:
una parrilla de imagenes colgando de la nada.
```

## Nota 218

Junto a: `` _dropsQuery('[data-testid="empty-state-root"]').forEach(vacio => { ``

```text
Y el estado vacio de Kick, que solo esta ahi cuando no tienes ni un drop
reclamado. Si hemos llegado hasta aqui es que la rejilla SI tiene algo que
enseñar —el cofre—, asi que dejarlo pondria un «No claimed campaigns yet»
a pantalla completa encima de algo que hay, y empujaria la baldosa fuera
de la vista. Vuelve solo, como todo lo demas, por `data-kick-hidden`.
```

## Nota 219

Junto a: `` function _restoreKickClaimedBlocks() { ``

```text
Este SI pregunta al documento entero, y no es un descuido: deshace lo nuestro.
Lo que se escondio hay que poder devolverlo aunque hoy caiga fuera del area
de drops —una version anterior pudo esconderlo desde otro sitio—; acotarlo
seria dejar escondido para siempre lo que quedara fuera. Vale igual para el
borrado de ids drop-match-* y de las marcas de pagina al empezar el escaneo.
```

## Nota 220

Junto a: `` let _kickCampaigns = {}; ``

```text
campaignName -> { progress_units, rewards: [...] }
Indexar por reward.name colisiona: una sola campaña tiene varias rewards
con el mismo `name` y distinto `required_units` (e.g. "x1 entry" / "x10
entries" repetidos en ED'S DROP). Por eso indexamos por campaña; la
reward concreta se busca por (name + required_units) al resolver.
```

## Nota 221

Junto a: `` function formatHoursMinutes(totalMinutes) { ``

```text
Desde 24 h, con DIAS: «157h 22m» obligaba a dividir de cabeza, y pasa a
«6d 13h 22m». Pedido el 2026-11-29 para el modal del drop en curso; va aqui y
no solo alli porque el tooltip, el «te faltan» y la ⏱ dicen la misma cifra, y
un dato escrito de dos formas acaba pareciendo dos datos.

Solo `d`, sin semanas ni años, y es a proposito: d/h/m se leen igual en los 16
idiomas —h y m ya iban sin traducir a ninguno—, mientras que una semana pediria
su letra en cada idioma (w, sem, Wo., нед…). Y un año de visualizacion no lo
pide ningun drop. Las partes a cero se callan: «1d», «2d 5m».
```

## Nota 222

Junto a: `` function _parseKickLiTime(li) { ``

```text
Lee el tiempo que muestra el LI y dice QUE tiempo es. Kick usa dos formatos
para el mismo dato y significan cosas opuestas:
  - "7% de 1 h"       -> el tiempo es el TOTAL requerido del tier.
  - "49 min to unlock"-> el tiempo es lo que FALTA (total - visto).
El discriminante es el "%": solo el formato viejo lo trae. Tomar el segundo
como total daba "550 / 49 min · 1122%" y "restante 0m" en una campaña con
550 min vistos de 600. Combina horas+minutos cuando vienen los dos.
```

## Nota 223

Junto a: `` function _rewardNameOfLi(li) { ``

```text
El nombre de la recompensa de un `<li>`. Se lee con `_collapse` y no con
`.trim()` porque Kick lo parte en varias lineas dentro del span («PGS\n 9
Comic Boom (Spray)») y la API lo devuelve con un espacio: recortado nada mas,
las dos cadenas son el mismo texto y no se reconocen.

Los tres selectores son las tres formas que ha tenido: `span.line-clamp-3` es
la de agosto de 2026 —y la unica que aparece en los cinco volcados nuevos—, y
las dos de `font-bold` son del DOM viejo. Ojo con leerlo como una prioridad:
una lista de selectores NO la tiene, gana el primero en orden de documento.
```

## Nota 224

Junto a: `` const parent = list.parentElement; ``

```text
El bloque es el padre del <ul> SOLO si de verdad lleva el encabezado
dentro: asi, si Kick cambia el anidamiento, se esconde la fila a secas
en vez de subir un nivel a ciegas y llevarse media tarjeta.

Ese encabezado era un <h2> y desde el 2026-11-24 es un <h4> (ver
_subCampaignNamesOf). Sin el `h4` se escondia solo la fila y
«Recompensas disponibles» se quedaba encima de un hueco. El <h3>
NO entra: es el nombre de la sub-campaña, que se queda a la vista.
```

## Nota 225

Junto a: `` const TIP_SCOPE = '#kick-drops-panel, #kick-claimed-inventory, .kick-drop-page-mark, [data-drop-tooltip-attached], .kick-live-badge'; ``

```text
Donde vive un aviso nuestro. El panel es un contenedor; las marcas de
pagina y las filas de progreso viven dentro del DOM de Kick, asi que van
por su propia marca. Fuera de esto no se toca nada: un `title` de Kick
sigue saliendo con la caja del navegador, como hasta ahora.
`#kick-claimed-inventory` es la rejilla de reclamados: la pintamos nosotros
entera, asi que sus avisos son nuestros igual que los del panel.
```

## Nota 226

Junto a: `` function _positionTip(anchor) { ``

```text
Coloca la caja. Dos reglas segun donde viva el control, porque el sitio
libre no esta en el mismo lado:
  - En el PANEL, al lado del panel entero y centrada en el control. El
    panel es estrecho y sus controles van apilados, asi que una caja encima
    del control taparia al de arriba; anclando al panel todos los avisos
    salen alineados en la misma columna en vez de bailar. Si a la izquierda
    no cabe (el panel se puede arrastrar), al otro lado.
  - En la pagina, encima del control y centrada en el, como cualquier
    tooltip. Si arriba no cabe, debajo.
```

## Nota 227

Junto a: `` const ligera = await pedir(base + '/livestream'); ``

```text
LA RUTA LIGERA, `/livestream`: solo el directo. Medida en el navegador el
2026-10-03: `{"data":null}` (13 bytes) sin directo, y con directo
`{"data":{id, slug, session_title, created_at, language, is_mature,
viewers, category, playback_url, thumbnail}}` (~2,2 KB). El canal entero
de la ruta de abajo son ~10,5 KB, y ademas trae un `playback_url` con
token que aqui no hace falta. OJO: aqui los espectadores son `viewers`,
y en la completa `livestream.viewer_count`.
```

## Nota 228

Junto a: `` const previo = _estadoCanalKick[slug]; ``

```text
Un fallo pasajero (429, 5xx, red) conserva lo que ya se sabia, con su
hora vieja, para que el refresco lo vuelva a intentar el primero. Solo si
no habia nada pasa a «?».
Ojo: `null` NO sirve de señal aqui, que es lo que entrega `_conCupo` cuando
la peticion lanza —un 404— y ese SI se guarda como «?»; confundirlos
dejaba el 404 sin guardar y pidiendose en bucle.
```

## Nota 229

Junto a: `` function _estadoEnDialogo(slug, categoriaId) { ``

```text
EL ESTADO DE UN CANAL PARA LA CAMPAÑA DE ESTE DIALOGO. En vivo con OTRA
categoria no gana el drop, asi que para el dialogo es «Desconectado», que es lo
que su aviso ya dice («No esta transmitiendo el juego de esta campaña»). Sin la
categoria de la campaña, o sin la del directo, no se puede comparar y vale el
dato tal cual. Ver la nota de LIVE_LISTADO_URL.
```

## Nota 230

Junto a: `` function _directoAplica() { ``

```text
SOLO EN CAMPAÑAS ABIERTAS (pedido el 2026-10-05). En proximas y cerradas el
directo no sirve para nada —ver a un canal no da nada fuera de la ventana de la
campaña— y cada canal es una peticion. El dialogo no dice de que campaña es,
pero no hace falta: se abre desde una tarjeta de la pestaña que esta delante, y
cada pestaña es un solo estado. Se pregunta a la barra y luego a la URL, como
en `_claimedTabIsFront`, por la rendija de cambiar de pestaña sin recargar.
Ahi el dialogo se queda como lo pinta Kick: sin marcas —una «…» que nunca
resuelve diria que algo esta pendiente— y sin reordenar.
```

## Nota 231

Junto a: `` let candidates = campaign ``

```text
El total bueno es el `required_units` del API; el estimado del DOM solo
sirve para elegir CUAL de los tiers es este LI. Hace falta el redondeo
porque Kick trunca lo que falta ("5 h" por 5 h 50 min), asi que se toma
el tier mas cercano al estimado en vez de exigir igualdad: con 550 vistos,
"5 h" -> 850 -> cae en el tier de 900 (15 h) y no en el de 600 (10 h).
Filtrar por nombre primero acota cuando la campaña repite nombres con
distinto `required_units` (e.g. "x1 entry" en ED'S DROP).
```

## Nota 232

Junto a: `` try { setInertOnBodyChildrenExcept(overlay, true); } catch (e) { /* noop */ } ``

```text
Este modal solo enfoca el boton de cerrar y no tiene bucle de Tab propio
(a diferencia de los de input y confirmacion): la contencion del foco la da
el inert, que deja sin foco todo lo que hay detras. Lo deshace
closeOverlayAnimated, y por eso este modal cierra por ahi y no por una
funcion propia. Mismo tratamiento que los otros cuatro modales.
```

## Nota 233

Junto a: `` if (rewardName) li.dataset.dropRewardName = rewardName; ``

```text
El aviso ya no se engancha aqui: lo pinta el motor por delegacion
leyendo el `title`, igual que los del panel (ver _initOwnTooltips).
Aqui solo se deja PUESTO ese `title`, y eso añade algo que antes no
habia: si la caja fallara, sale el aviso del navegador en su lugar. El
nombre de la recompensa viaja en el dataset porque el texto se
recalcula al apuntar —los minutos que faltan cambian mientras ves— y
ahi ya no hay closure donde leerlo (ver _tipDynamicText).
```

## Nota 234

Junto a: `` const modo = () => ((type === "expired" || type === "claim") && !cleanExpiredInventoryFlag) ? "" : type; ``

```text
EL MODO SE LEE EN CADA VUELTA, no se fija al arrancar, por lo mismo que la
pestaña de abajo: el intervalo vive 9 s y la casilla se puede quitar dentro
de esa ventana. Con el modo congelado, un barrido lanzado con la casilla
puesta seguia reclamando —y en reclamados, escondiendo— despues de quitarla.
Degrada a '' y no se para, porque el barrido tambien engancha el tooltip y
el modal de progreso, que no dependen de la casilla.
```

## Nota 235

Junto a: `` if (_kindOfPath() !== tabAlArrancar) { ``

```text
Y se comprueba ANTES de tocar nada: el cambio de pestaña ocurre entre dos
vueltas, asi que la primera vuelta de despues tiene que salirse sin haber
escondido ni reclamado. `finish()` se llama igual para no dejar la revision
marcada como en curso para siempre —de eso cuelga el cofre, que espera a
que termine—.
```

## Nota 236

Junto a: `` const gridPainted = !!document.getElementById('kick-claimed-inventory'); ``

```text
En el escaparate, esconder lo de Kick NO se decide aqui. Se decide al
pintar la rejilla (ver _hideKickClaimedBlocks), que es lo unico que sabe
si de verdad hay algo con lo que sustituirlo. Aqui se hacia por libre y
por eso la pestaña se quedaba en blanco cuando la rejilla no llegaba.

Lo que si se hace aqui es lo contrario: si la rejilla ya no esta —un
repintado que se rindio a mitad—, se devuelve lo de Kick. Este barrido
corre en un intervalo, asi que es el sitio natural para vigilarlo.
```

## Nota 237

Junto a: `` if (doHide) { ``

```text
Hide the whole "Expiró" section (heading + all campaigns under it).
Kick groups already-expired campaigns under a localized <h1> sibling of the campaigns list.
Solo existe en el DOM viejo: en el nuevo no hay seccion de expirados
(el unico <h1> de la pestaña dice "Drops"), asi que esto no encuentra
nada y se queda como compatibilidad.
```

## Nota 238

Junto a: `` if (_isNewCampaignCard(container)) return; ``

```text
La unidad de este barrido es el JUEGO, igual que la tarjeta del
panel. En el DOM nuevo la sub-campaña tambien es
`.bg-surface-base`, asi que sin este descarte cada juego se
procesaria una vez por si mismo y otra por cada sub-campaña: doce
botones ❌ en la pagina de Rust, y un "ocultar" con la granularidad
equivocada. Sus <li> ya entran por el grupo, que los contiene todos.
```

## Nota 239

Junto a: `` if (!claimBtn || _faltaVincularCuenta(li)) allClaimedOrComplete = false; ``

```text
Cuenta como completo para esconder SOLO si se puede
cobrar. Una barra llena sin boton, o con el boton de una
campaña sin la cuenta vinculada (ver _faltaVincularCuenta),
es un premio ganado que la casilla no puede cobrar, y
esconderlo es esconder lo unico que dice que espera.
Pedido el 2026-10-27 junto con el de Twitch. Uno ya
pulsado sigue encontrandose (_actionableButtonsIn no mira
la marca), asi que esto no frena lo de siempre.
```

## Nota 240

Junto a: `` const rewardName = _rewardNameOfLi(li); ``

```text
Attach hover-tooltip + click-modal showing remaining time

El nombre del tier desempata cuando la campaña
repite minutos entre tramos; sin el,
`_resolveKickProgress` elige solo por cercania. El
como se lee esta en _rewardNameOfLi.
```

## Nota 241

Junto a: `` if (!isClaimed && doClaim && enCerradas) { ``

```text
Y EN CERRADAS, SIN BARRA, EL BOTON DECIDE SOLO. Una campaña
cerrada no se da por perdida: lo que caduca es el progreso y
no lo que ya te ganaste, que sigue cobrandose desde ahi (ver
_finishReviewOutsideClaimed). La señal es el `aria-label`, y
solo esa (ver findClaimButtonNoBar).
```

## Nota 242

Junto a: `` function _indiceDiapositiva(dialog, c) { ``

```text
El boton del reto `c`. Si no hay carrusel —el modal de antes— o ninguna
diapositiva lleva su video, el primero habilitado, y si no hay ninguno, el
primero: es lo que se hacia antes del carrusel.
La diapositiva del reto `c`, por su video: la `animations.idle_url` de la API
es el `src` del video del cofre sin el `.webm`. Se mira entre TODOS los videos
de la diapositiva y no el primero: la del diario lleva antes el de la bateria de
la racha (`streaks-battery.webm`). -1 si no hay carrusel o no casa ninguna.
```

## Nota 243

Junto a: `` function _pulsarReclamar(dialog, boton) { ``

```text
Pulsa un «Reclamar» del carrusel. Si su pie esta oculto, antes trae a la vista
su diapositiva, para que lo que toca se vea en la diapositiva del cofre que se
ha cobrado y no en la de otro. El clic no espera a que Kick cambie de pie: cada
pie es de SU reto —lleva su propia cuenta atras—, asi que el boton oculto cobra
lo suyo igual. Eso ultimo, pulsar un pie oculto, esta sin ver en el navegador.
```

## Nota 244

Junto a: `` function _dismissDailyRewardToast() { ``

```text
Aparte del modal, Kick lanza un toast de sonner ("Daily Reward Unlocked! /
Claim your Daily Reward") arriba a la derecha, con un boton "Reclamar" y una X.
Es un <li data-sonner-toast> fuera del dialogo, asi que _closeRewardDialog()
no lo toca y se queda tapando la UI hasta que el usuario lo cierra a mano.
Lo cerramos SIEMPRE por la X, nunca por "Reclamar": ese boton abre el modal
del cofre por su cuenta y se pisaria con nuestro propio flujo.
El matching es por el icono del cofre (mismo path que el navbar y el dialogo),
no por texto, para no cerrar toasts ajenos ni depender del idioma.
```

## Nota 245

Junto a: `` const CHALLENGES_REFETCH_MS = 3000; ``

```text
Volver a pedir /challenges despues de un reclamo, para que la tarjeta pase a
"reclamado" —con la ✓ y lo que toco— sin recargar la pagina. Es el mismo apaño
que la relectura de /drops/progress tras reclamar un drop, y por lo mismo: el
dato que tenemos en memoria es de ANTES, asi que sin esto la tarjeta seguiria
ofreciendo un boton de reclamar lo que ya esta cobrado.
```

## Nota 246

Junto a: `` function collapseAllCampaignAccordions() { ``

```text
Colapsa todos los acordeones de campaña que esten abiertos para que la
lista de /all-campaigns arranque compacta. Los acordeones son de Radix UI:
un click en el <button data-radix-collection-item> togglea data-state entre
"open"/"closed", asi que solo clickeamos los que esten en "open" (clickear
uno cerrado lo abriria). Se ejecuta UNA sola vez tras el primer escaneo;
a proposito no re-colapsamos despues para no pelear con el usuario cuando
expande una categoria manualmente. Los acordeones que cargan de forma
diferida (lazy) ya nacen "closed" por default, asi que no hace falta vigilarlos.
```

## Nota 247

Junto a: `` if (_isInHiddenPanel(node)) return; ``

```text
Sin el filtro de pestaña oculta esta cuenta se falsea sola: en
/drops/campaigns sin campañas abiertas, las tarjetas de la pestaña
de reclamados —que estan en el DOM, escondidas— darian found >= 1 y
el escaneo se declararia terminado sin haber encontrado nada,
tapando el aviso de "no hay resultados, edita las keywords".
```

## Nota 248

Junto a: `` const resultsContainer = document.getElementById("kick-drops-results"); ``

```text
Este contador de puntos se escribe en el contenedor de resultados,
que es display:none, asi que NO SE VE. Es como se ha comportado
siempre, aqui y en el de Twitch, y sigue siendo lo correcto aunque
el motivo haya cambiado: antes habria quedado un "Buscando........."
encima del velo del centro —lo probe y repetia lo mismo dos veces—,
y ahora que el velo no existe repetiria al cartel naranja del panel,
que es el que dice que se esta buscando. Sacarlo de aqui pide antes
decidir cual de los dos se va.
```

## Nota 249

Junto a: `` _rerenderPanes(); ``

```text
Al RENDIRSE si hay que pintar el panel, y eso es otra cosa que
el contador de arriba: aqui cada solapa dice lo suyo —"no se
encontro nada" donde no hay, y las tarjetas de la API donde si—
y las cuentas de las pestañas quedan puestas. Antes se colgaba
un mensaje a mano en el contenedor escondido, o sea que no se
veia, y el panel se quedaba en blanco.
```

## Nota 250

Junto a: `` if (_isClaimedPage(newPath)) { ``

```text
Este camino SI corre: cambiar de pestaña en Kick no siempre recarga la
pagina, y cuando no lo hace es esto lo unico que vuelve a escanear.

El reparto va por lo que ES la ruta y no por descarte. Antes el `else`
significaba "reclamados", asi que al estrenarse /drops/expired las
cerradas entraban por ahi: llegabas a la pestaña y se ejecutaba el
trabajo del escaparate en vez del escaneo, o sea que no se marcaba
NADA. Y solo pasaba cambiando de pestaña; entrando por la URL directa
el arranque hace lo correcto y el fallo no se ve.
```

## Nota 251

Junto a: `` setInterval(_checkDailyReward, 3 * 60 * 1000); ``

```text
Recompensa diaria (cofre): el chequeo al cargar NO se agenda con un timeout
ciego, sino que lo dispara _finishDropsReview() cuando termina la revision de
drops (ver waitForDropsFunction / _startDropsPolling).
El interval periodico cubre la recompensa que se habilita mientras la pagina
sigue abierta; _checkDailyReward() igual se abstiene si hay una revision en curso.
```
