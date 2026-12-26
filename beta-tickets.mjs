import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, LabelBuilder,
  MessageFlags, ModalBuilder, OverwriteType, PermissionFlagsBits, TextInputBuilder, TextInputStyle, escapeMarkdown,
} from 'discord.js';

const guildId = '1586390997577900134';
const panelId = '1586412678258237612';
const categoryId = '1586412676244971592';
const teamId = '1586391882676572302';
const modId = '1586391883603771453';
const testerId = '1586409486166392874';
const playtestChannelId = '1586409496731848886';

const topicPattern = /^lift-beta:(\d{17,20}):(pending|accepted|declined)$/u;
const allowedMentions = { parse: [] };
const memberPermissions = [
  PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
];
const openRequests = new Set();
const ticketActions = new Set();

const fields = [
  { id: 'pc', label: 'PC et système', detail: 'Windows, processeur, carte graphique et RAM si tu les connais.', max: 180 },
  { id: 'availability', label: 'Disponibilités', detail: 'Indique tes créneaux habituels et ton fuseau horaire.', max: 180 },
  { id: 'motivation', label: 'Pourquoi veux-tu tester le jeu ?', detail: 'Parle des jeux d’horreur que tu connais ou de ce que tu veux tester.', max: 600, long: true },
  { id: 'report', label: 'Comment signalerais-tu un bug ?', detail: 'Donne un exemple court avec l’étage, les étapes et le résultat.', max: 600, long: true },
  { id: 'agreement', label: 'Conditions du playtest', detail: 'Écris OUI si tu acceptes les trois conditions du salon.', max: 10 },
];

function button(id, label, style) {
  return new ButtonBuilder().setCustomId('beta:' + id).setLabel(label).setStyle(style);
}

function modal(id, title, inputs) {
  return new ModalBuilder().setCustomId('beta:' + id).setTitle(title).addLabelComponents(
    ...inputs.map(({ id: inputId, label, detail, max, long }) =>
      new LabelBuilder().setLabel(label).setDescription(detail).setTextInputComponent(
        new TextInputBuilder().setCustomId(inputId).setMaxLength(max).setRequired(true)
          .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short),
      ),
    ),
  );
}

function privateReply(interaction, content) {
  return interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions });
}

function ticketFor(channel) {
  if (channel?.type !== ChannelType.GuildText || channel.parentId !== categoryId) return null;
  const match = topicPattern.exec(channel.topic ?? '');
  return match && { applicant: match[1], status: match[2] };
}

function canAsk(interaction) {
  return interaction.user.id === interaction.guild.ownerId ||
    interaction.member.roles.cache.has(teamId) || interaction.member.roles.cache.has(modId);
}

async function submitApplication(interaction) {
  const values = Object.fromEntries(fields.map(({ id }) =>
    [id, interaction.fields.getTextInputValue(id).trim()]));
  if (Object.values(values).some(value => !value)) {
    return privateReply(interaction, 'Remplis chaque champ avant d’envoyer ta candidature.');
  }
  if (values.agreement.toUpperCase() !== 'OUI') {
    return privateReply(interaction, 'Lis les trois conditions et inscris **OUI** dans le dernier champ si tu les acceptes.');
  }
  const applicant = interaction.user.id;
  if (interaction.member.roles.cache.has(testerId)) {
    return privateReply(interaction, `Tu as déjà le rôle Testeur. Retrouve les consignes dans <#${playtestChannelId}>.`);
  }
  if (openRequests.has(applicant)) {
    return privateReply(interaction, 'Ta demande est déjà en cours de création.');
  }
  openRequests.add(applicant);
  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const guild = interaction.guild;
    const pending = guild.channels.cache.find(channel => {
      const ticket = ticketFor(channel);
      return ticket?.applicant === applicant && ticket.status === 'pending';
    });
    if (pending) return await interaction.editReply(`Tu as déjà une demande en cours dans <#${pending.id}>.`);

    const channel = await guild.channels.create({
      type: ChannelType.GuildText,
      parent: categoryId,
      topic: `lift-beta:${applicant}:pending`,
      name: `beta-${applicant}`,
      permissionOverwrites: [
        { id: guild.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
        { id: applicant, type: OverwriteType.Member, allow: memberPermissions },
        { id: teamId, type: OverwriteType.Role, allow: memberPermissions },
        { id: modId, type: OverwriteType.Role, allow: memberPermissions },
        { id: interaction.client.user.id, type: OverwriteType.Member, allow: memberPermissions },
      ],
      reason: 'Candidature au bêta test de The Last Descent',
    });
    try {
      const ownerNotice = guild.ownerId === applicant ? '' : `<@${guild.ownerId}> Une candidature est prête à être lue.\n`;
      await channel.send({
        content: `${ownerNotice}<@${applicant}>, ta demande a été reçue. Le bot te préviendra ici si l’équipe pose une question ou prend une décision.`,
        allowedMentions: { parse: [], users: [...new Set([guild.ownerId, applicant])] },
        embeds: [new EmbedBuilder().setTitle('Candidature au bêta test').setColor(0xB82029)
          .addFields(...fields.slice(0, -1).map(({ id, label }) => ({ name: label, value: escapeMarkdown(values[id]).slice(0, 900) })),
            { name: 'Conditions', value: 'Acceptées' })],
        components: [new ActionRowBuilder().addComponents(
          button('question', 'Poser une question', ButtonStyle.Secondary),
          button('accept', 'Accepter', ButtonStyle.Success),
          button('decline', 'Refuser', ButtonStyle.Danger),
        )],
      });
    } catch (error) {
      await channel.delete('Échec de la création du récapitulatif').catch(() => {});
      throw error;
    }
    await interaction.editReply(`Candidature envoyée. Tu peux suivre la réponse dans <#${channel.id}>.`);
  } finally {
    openRequests.delete(applicant);
  }
}

async function decide(interaction, ticket, accepted) {
  if (interaction.user.id !== interaction.guild.ownerId) {
    return privateReply(interaction, 'Seul le propriétaire du serveur peut prendre la décision finale.');
  }
  if (ticketActions.has(interaction.channelId)) {
    return privateReply(interaction, 'Une action est déjà en cours sur ce ticket.');
  }
  ticketActions.add(interaction.channelId);
  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = await interaction.channel.fetch(true);
    const current = ticketFor(channel);
    if (current?.applicant !== ticket.applicant || current.status !== 'pending') {
      return await interaction.editReply('Cette candidature a déjà été traitée.');
    }
    if (accepted) {
      const member = await interaction.guild.members.fetch(ticket.applicant).catch(error => {
        if (error.code !== 10007) throw error;
        return null;
      });
      if (!member) return await interaction.editReply('Le candidat a quitté le serveur. Tu peux refuser la demande pour la clôturer.');
      const role = await interaction.guild.roles.fetch(testerId);
      if (!role?.editable) return await interaction.editReply('Le bot ne peut pas attribuer Testeur. Remonte son rôle au-dessus de Testeur.');
      await member.roles.add(role, 'Candidature approuvée par le propriétaire du serveur');
    }
    await channel.setTopic(`lift-beta:${ticket.applicant}:${accepted ? 'accepted' : 'declined'}`);
    const effects = await Promise.allSettled([
      channel.send({
        content: accepted
          ? `<@${ticket.applicant}>, ta candidature est **acceptée**. Ton rôle **Testeur** est actif. Les consignes se trouvent dans <#${playtestChannelId}>.`
          : `<@${ticket.applicant}>, merci pour ta demande. Ta candidature n’a pas été retenue pour cette session.`,
        allowedMentions: { users: [ticket.applicant] },
      }),
      channel.permissionOverwrites.edit(ticket.applicant, { SendMessages: false }),
      interaction.message.edit({ components: [] }),
    ]);
    const incomplete = effects.some(result => result.status === 'rejected');
    if (incomplete) console.error('Échec partiel de la clôture du ticket.', channel.id);
    await interaction.editReply(incomplete
      ? 'Décision enregistrée. La notification ou le verrouillage du ticket a échoué.'
      : (accepted ? 'Candidature acceptée et rôle Testeur attribué.' : 'Candidature refusée et ticket verrouillé.'));
  } finally {
    ticketActions.delete(interaction.channelId);
  }
}

export async function handleBetaInteraction(interaction) {
  if ((!interaction.isButton() && !interaction.isModalSubmit()) ||
      !interaction.customId.startsWith('beta:') || interaction.guildId !== guildId || !interaction.inCachedGuild()) return;
  const action = interaction.customId.slice(5);
  if (interaction.channelId === panelId) {
    if (action === 'apply' && interaction.isButton()) {
      if (interaction.member.roles.cache.has(testerId)) {
        return privateReply(interaction, `Tu as déjà accès à <#${playtestChannelId}>.`);
      }
      return interaction.showModal(modal('application', 'Candidature bêta · The Last Descent', fields));
    }
    if (action === 'application' && interaction.isModalSubmit()) return submitApplication(interaction);
    if (action === 'faq' && interaction.isButton()) {
      return privateReply(interaction,
        '**Comment ça se passe ?** Le bot ouvre un ticket privé et l’équipe peut te demander des précisions. Le propriétaire tranche.\n' +
        '**Quand est-ce que je pourrai jouer ?** Les dates et les consignes sont annoncées aux testeurs retenus.\n' +
        '**Comment remonter un bug ?** Note l’étage, la version, les étapes et le résultat observé.');
    }
    return;
  }

  const ticket = ticketFor(interaction.channel);
  if (!ticket) return;
  if (!canAsk(interaction)) return privateReply(interaction, 'Ce bouton est réservé à l’équipe.');
  if (ticket.status !== 'pending') return privateReply(interaction, 'Cette candidature a déjà été traitée.');
  if (action === 'accept' && interaction.isButton()) return decide(interaction, ticket, true);
  if (action === 'decline' && interaction.isButton()) return decide(interaction, ticket, false);
  if (action === 'question' && interaction.isButton()) {
    return interaction.showModal(modal('followup', 'Question au candidat', [
      { id: 'text', label: 'Quelle précision te manque ?', detail: 'Le bot publiera ta question dans ce ticket.', max: 700, long: true },
    ]));
  }
  if (action === 'followup' && interaction.isModalSubmit()) {
    const question = interaction.fields.getTextInputValue('text').trim();
    if (!question) return privateReply(interaction, 'Écris une question avant d’envoyer le formulaire.');
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = await interaction.channel.fetch(true);
    if (ticketFor(channel)?.status !== 'pending') return interaction.editReply('Ce ticket est déjà clos.');
    await channel.send({
      content: `<@${ticket.applicant}>, l’équipe a une question :\n\n${escapeMarkdown(question).slice(0, 1400)}\n\nRéponds directement dans ce salon.`,
      allowedMentions: { users: [ticket.applicant] },
    });
    await interaction.editReply('Question envoyée au candidat.');
  }
}
