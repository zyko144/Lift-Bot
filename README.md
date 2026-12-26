# The Last Descent — Discord bot

Ouvre un fil sous chaque nouvelle publication dans **#leaks**.

## Render

Créez un **Web Service** Node et laissez **Root Directory** vide.

- **Build Command** — `npm ci`
- **Start Command** — `npm start`
- **Environment variable** — `DISCORD_BOT_TOKEN`, à renseigner dans Render
- **Health Check Path** — `/health`

La route `/health` renvoie HTTP 200 quand le bot est connecté à Discord. Utilisez l’URL publique du service suivie de `/health` dans un moniteur HTTP(S) UptimeRobot. Définissez `LEAKS_CHANNEL_ID` si vous changez de salon.

## Candidatures bêta

Le panneau `#candidatures-beta` ouvre un formulaire. Chaque candidature crée un ticket visible par le candidat et l’équipe, avec un récapitulatif et des boutons de suivi. L’équipe peut poser une question et le propriétaire du serveur décide de l’acceptation ou du refus. Le bot attribue **Testeur** à l’acceptation et verrouille les réponses après décision.
