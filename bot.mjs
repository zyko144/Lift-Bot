import { createServer } from 'node:http';
import { Client, DiscordAPIError, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { handleBetaInteraction } from './beta-tickets.mjs';

const token = process.env.DISCORD_BOT_TOKEN;
const channelId = process.env.LEAKS_CHANNEL_ID ?? '1586391890826362920';
const checkConnection = process.argv.includes('--check-connection');

if (!token) throw new Error('DISCORD_BOT_TOKEN est requis.');
if (!/^\d{17,20}$/.test(channelId)) throw new Error('LEAKS_CHANNEL_ID est invalide.');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
});

const healthServer = !checkConnection && process.env.PORT ? createServer((request, response) => {
  if (request.url !== '/health' || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }
  const ready = client.isReady();
  const headers = { 'Content-Type': 'text/plain; charset=utf-8' };
  if (process.env.RENDER_GIT_COMMIT) headers['X-Deploy-Commit'] = process.env.RENDER_GIT_COMMIT;
  response.writeHead(ready ? 200 : 503, headers);
  response.end(ready ? 'Discord connecté' : 'Discord déconnecté');
}) : null;
healthServer?.listen(Number(process.env.PORT), '0.0.0.0');

function stop() {
  clearTimeout(startupTimeout);
  healthServer?.close();
  client.destroy();
}

const startupTimeout = setTimeout(() => {
  console.error('Discord n’a pas confirmé la connexion dans le délai prévu.');
  stop();
  process.exitCode = 1;
}, 30_000);

client.once(Events.ClientReady, (session) => {
  clearTimeout(startupTimeout);
  console.log(`Connecté à Discord en tant que ${session.user.username}.`);
  if (checkConnection) client.destroy();
});

if (!checkConnection) {
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await handleBetaInteraction(interaction);
    } catch (error) {
      console.error('Erreur de candidature bêta.', error.name, error.code ?? '');
      if (!interaction.isRepliable()) return;
      const content = 'Le bot n’a pas pu terminer cette action. Réessaie ou préviens l’équipe.';
      if (interaction.deferred) await interaction.editReply(content).catch(() => {});
      else if (!interaction.replied) await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    if (message.channelId !== channelId || !message.inGuild() || message.hasThread || message.system) return;
    if (message.webhookId || (message.author.bot && message.author.id !== client.user?.id)) return;

    try {
      await message.startThread({
        name: 'Discuter de cet aperçu',
        autoArchiveDuration: 1440,
        reason: 'Discussion sous une nouvelle publication de The Last Descent',
      });
    } catch (error) {
      if (error instanceof DiscordAPIError && error.code === 160004) return;
      console.error('Création du fil impossible.', error.name, error.code ?? '');
    }
  });
}

client.on(Events.Error, (error) => console.error('Erreur de connexion Discord.', error.name));
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

try {
  await client.login(token);
} catch (error) {
  stop();
  console.error('Connexion Discord impossible.', error.name, error.code ?? '');
  process.exitCode = 1;
}
