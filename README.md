# Sora

**Una mascota para Windows que vive en el borde de tu pantalla, te escucha y te ayuda.**

![Sora saluda con la mano](docs/animaciones/saludo.gif)

Sora es una pequeña isla negra con un personaje animado. Le hablas o le escribes, y ella conversa contigo, pone tu música, abre programas y lee los archivos que le das. Cuando no la necesitas, juega sola.

Piensa con [Claude](https://www.anthropic.com/claude) y convierte tu voz a texto en tu propia PC.

## Qué hace

### Te escucha

Di «Oye Sora» y pídele algo. Las órdenes simples se cumplen al momento.

![Sora escucha «Abre Spotify» y lo abre](docs/animaciones/voz-orden.gif)

Si es una pregunta, responde ahí mismo, sin abrir el chat.

![Sora responde una pregunta hecha por voz](docs/animaciones/voz-pregunta.gif)

### Se come tus archivos

Arrastra un PDF, Word, Excel, PowerPoint, imagen o texto hasta la isla.

![Sora se come un archivo y lo prepara](docs/animaciones/archivo.gif)

Después, pregúntale sobre él.

![Chat sobre un presupuesto](docs/animaciones/chat.gif)

### Mira tu pantalla, solo con permiso

Pregunta cada vez, y es una sola captura.

![Sora pide permiso para ver la pantalla](docs/capturas/13-permiso-pantalla.png)

### Tiene vida propia

| | |
|---|---|
| **Juega a la pelota** | ![Sora persigue su pelota](docs/animaciones/pelota.gif) |
| **Corre y frena echando humo** | ![Sora corre por la isla](docs/animaciones/carrera.gif) |
| **A veces no frena a tiempo** | ![Sora choca con los accesos](docs/animaciones/choque.gif) |
| **Duerme y sueña** | ![Sora duerme con su gorro](docs/animaciones/siesta.gif) |
| **Se marea si le haces muchos clics** | ![Sora mareada](docs/animaciones/mareada.gif) |

Se queda quieta cuando tienes un juego o un video a pantalla completa.

## Qué puedes pedirle

| Tema | Ejemplos |
|---|---|
| Música | «Pon Blinding Lights de The Weeknd», «siguiente canción», «pausa» |
| Volumen | «Sube el volumen», «volumen al 40» |
| Programas y webs | «Abre Word», «cierra Discord», «abre YouTube» |
| Tu pantalla | «Mira mi pantalla, ¿qué opinas?» |
| Fecha y hora | «¿Cuánto falta para año nuevo?» |
| Monitores | «Pásate a la otra pantalla» |
| Apagar la PC | «Sora, apaga la laptop» (espera 30 segundos; «Sora, cancela» lo detiene) |

## Instalación

Necesitas:

- Windows 11
- [Node.js](https://nodejs.org) 22 o posterior
- Una [clave de la API de Claude](https://platform.claude.com). Las preguntas a Claude se cobran por uso.
- Opcional: Spotify Premium, para manejar la música

Descarga este repositorio, abre una terminal en su carpeta y ejecuta:

```powershell
npm install
Copy-Item .env.example .env
```

Abre el archivo `.env`, pon tu clave en `ANTHROPIC_API_KEY` y arranca Sora:

```powershell
npm run dev
```

Para hablarle, abre los ajustes con el engranaje y activa **Escuchar "Oye Sora"**. La primera vez se descarga el modelo de voz (unos 240 MB).

### Instalarla como programa

Para que Sora se abra sin terminal, crea su instalador:

```powershell
npm run instalador
```

Queda en la carpeta `release`. También puedes mirar si hay uno ya hecho en [Releases](https://github.com/ChristianJLC/Sora/releases). Windows puede avisar de "editor desconocido", porque el instalador no está firmado.

La versión instalada busca tu archivo `.env` en `%APPDATA%\isla`: copia ahí el tuyo. Para que se abra al prender la PC, activa **Iniciar con Windows** en sus ajustes.

### Spotify (opcional)

1. Crea una app en el [panel de Spotify](https://developer.spotify.com/dashboard).
2. Agrega `http://127.0.0.1:8000/callback` como *Redirect URI*.
3. Copia el *Client ID* en `SPOTIFY_CLIENT_ID`, dentro de `.env`.
4. En los ajustes de Sora, pulsa **Conectar**.

## Privacidad

- **Voz:** el audio se procesa en tu PC y no se guarda. Las órdenes simples no pasan por Claude.
- **Preguntas, archivos y capturas:** se envían a Claude para poder responderte. Las capturas no se guardan en tu PC.
- **Conversaciones:** se guardan en tu PC. Puedes borrarlas o desactivar el historial en los ajustes.
- **Tus claves:** van en `.env`, que Git ignora. No lo compartas ni lo subas.

![Ajustes de Sora](docs/capturas/14-ajustes.png)

## Hecho con

Electron, React, TypeScript, Vite, [Motion](https://motion.dev), Claude, [Whisper](https://github.com/openai/whisper) y [Silero VAD](https://github.com/snakers4/silero-vad).
