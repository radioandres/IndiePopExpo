# indiepopradio — Expo para Android y iOS

Proyecto Expo nuevo, con identificadores independientes de la app Android anterior. Conserva la radio, la API, el historial y la interfaz solicitados, pero inicia con versión 1.0.0 y código 1. El proyecto Android anterior no se modifica.

## Funciones trasladadas

- Reproducción en vivo desde `https://indiepopradio.com.uy/stream`.
- Canción actual, estilo musical, carátula y últimos cinco temas desde la API LibreTime `https://radio.indiepopradio.com.uy/api/live-info/`.
- Historial local persistente (cinco pistas visibles) y filtro para no repetir la canción actual.
- Selector ES/EN: sigue el idioma del dispositivo hasta una elección manual, que prevalece durante la sesión; tema automático según el sistema con cambio manual claro/oscuro.
- Audio en segundo plano y controles de reproducción de pantalla bloqueada mediante `expo-audio`.
- Volumen, correo, Instagram y política de privacidad integrada.
- Nombre visible de la app `Indie Pop`; slug interno `indiepopradio`; paquete Android y bundle iOS `uy.indiepopradio.app`.

## Abrir y ejecutar

Requiere Node.js 22.13 o posterior y npm. En Android se puede compilar en Windows, macOS o Linux. Para crear y firmar una app iOS se necesita macOS/Xcode localmente o un servicio de compilación como EAS Build.

1. Extrae el ZIP completo y abre la carpeta `indiepopradio` en el editor.
2. En una terminal dentro de esa carpeta ejecuta:

   ```sh
   npm install
   npx expo install --fix
   ```

3. Para probar la interfaz y el reproductor básico, ejecuta `npx expo start` y abre el proyecto con Expo Go. Para probar la reproducción cuando la app queda en segundo plano, crea un development build para instalarlo en el dispositivo.
4. Para compilar Android localmente, instala Android Studio/SDK y ejecuta:

   ```sh
   npx expo prebuild --platform android
   npx expo run:android
   ```

5. Para publicar mediante EAS, instala/configura EAS CLI, ejecuta `eas init` para asociar tu proyecto y luego:

   ```sh
   eas build --platform android --profile production
   eas build --platform ios --profile production
   ```

## Publicación y credenciales

- Este paquete es distinto de `uy.radioindiepop.app`; Play Console lo tratará como una app nueva. No podrá actualizar la ficha de la app anterior. Los identificadores de paquete no se pueden cambiar después de publicar esta nueva ficha.
- El código de versión inicial se configura en 1 y la versión en 1.0.0. Antes de subirlo, confirma que no hayas creado ya una ficha de Play Console con ese paquete.
- Si Shiptavio no permite importar dependencias nativas/config plugins ni generar development builds, no podrá compilar este proyecto completo desde su vista previa; usa EAS Build o Android Studio/Xcode con los proyectos nativos generados.
- La app necesita una ficha iOS de App Store Connect y firma/provisioning de Apple para distribuirla en iOS.

## Alcance del audio en segundo plano

El audio y los controles estándar de pantalla bloqueada/centro de control se habilitan en Android e iOS. La pantalla consulta los metadatos cada 15 segundos mientras el proceso JavaScript del sistema está activo y actualiza esos controles. iOS y Android pueden suspender tareas JavaScript en segundo plano; una sincronización garantizada y continua de la carátula mientras la app está suspendida requiere una extensión nativa específica para cada plataforma. Esta configuración no implementa una Live Activity de Dynamic Island en iPhone ni una cápsula flotante de fabricante en Android.

## Archivos principales

- `App.tsx`: pantalla, reproductor, idioma, temas e historial.
- `src/radio.ts`: stream, API, normalización de texto, carátulas y calidad de audio.
- `app.json`: nombre, identificadores nuevos y configuración nativa Expo para audio y apariencias.
- `radio-logo.png`: logo exportado del ZIP original.
