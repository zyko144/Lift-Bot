# Lift Unknown — Discord bot

Ouvre un fil sous chaque nouvelle publication dans **#leaks**.

## Render

Créez un **Web Service** Node et laissez **Root Directory** vide.

- **Build Command** — `npm ci`
- **Start Command** — `npm start`
- **Environment variable** — `DISCORD_BOT_TOKEN`, à renseigner dans Render
- **Health Check Path** — `/health`

La route `/health` renvoie HTTP 200 quand le bot est connecté à Discord. Utilisez l’URL publique du service suivie de `/health` dans un moniteur HTTP(S) UptimeRobot. Définissez `LEAKS_CHANNEL_ID` si vous changez de salon.
