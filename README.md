# Primer Jaque

App en español para aprender ajedrez: lecciones, ejercicios, rivales con ELO, reloj, Nova (una rival que te habla mientras juegan), partidas en línea por enlace o contra quien esté buscando, tableros para elegir y revisión de cada partida.

## Créditos

- Piezas: Cburnett y Rfc1394 (versión de cm-chessboard), licencia [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Partidas en línea: las jugadas pasan cifradas por los servidores MQTT públicos de [EMQX](https://www.emqx.com), [HiveMQ](https://www.hivemq.com) y [shiftr.io](https://www.shiftr.io). La búsqueda de rival usa una sala común sin nombres ni chat.
- La voz de Nova es la que trae cada celular o computador. Sus frases están escritas de antemano y responden a lo que ve el motor de la app.

## Instalarla como app

- **Android:** abre la página en Chrome y toca «Instalar».
- **iPhone o iPad:** ábrela en Safari, toca Compartir y luego «Agregar a inicio».
- **Computador:** en Chrome o Edge, toca «Instalar».

Las lecciones, los ejercicios y las partidas contra la app o Nova funcionan sin internet. Para jugar con otra persona hace falta conexión.
Si agregas un archivo nuevo, súmalo a la lista de `sw.js` para que también quede guardado.

## Gambitos y jaques mates

En **Aprender** hay dos partes además de las lecciones: 8 gambitos y 10 mates típicos. Cada uno se mira jugada por jugada y después se practica. Desde un gambito se puede empezar una partida contra Nova. Las líneas están en `theory.js`.
