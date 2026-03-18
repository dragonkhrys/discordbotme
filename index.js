require("dotenv").config();

const fs = require("fs");
const path = require("path");
const {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  PermissionsBitField
} = require("discord.js");

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const configPath = path.join(__dirname, "data", "config.json");
const reviewsPath = path.join(__dirname, "data", "reviews.json");

const BRAND_LOGO_URL = process.env.BRAND_LOGO_URL || null;
const DISPLAY_TIMEZONE = "Europe/Rome";
const SERVER_STATS_UPDATE_INTERVAL_MS = 5 * 60 * 1000;

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
      return fallback;
    }

    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw || JSON.stringify(fallback));
  } catch (error) {
    console.error(`Errore lettura ${filePath}:`, error);
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function getConfig() {
  return readJson(configPath, {
    reviewChannelId: "",
    approvalChannelId: "",
    serverStats: {
      enabled: false,
      categoryId: "",
      totalChannelId: "",
      onlineChannelId: "",
      boostsChannelId: ""
    }
  });
}

function saveConfig(config) {
  writeJson(configPath, config);
}

function getReviews() {
  return readJson(reviewsPath, []);
}

function saveReviews(reviews) {
  writeJson(reviewsPath, reviews);
}

function generateReviewId() {
  return `rev_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

function starString(vote) {
  const safeVote = Math.max(1, Math.min(5, Number(vote)));
  return "⭐".repeat(safeVote);
}

function formatReviewDate(date) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: DISPLAY_TIMEZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function getPublicThumbnailUrl() {
  if (BRAND_LOGO_URL) {
    return BRAND_LOGO_URL;
  }

  return client.user?.displayAvatarURL({ size: 256 }) || null;
}

async function safeSetChannelName(channel, newName) {
  if (!channel) return;
  if (channel.name === newName) return;

  try {
    await channel.setName(newName);
  } catch (error) {
    console.error(`Errore rinomina canale ${channel.id}:`, error);
  }
}

async function updateServerStats(guild) {
  const config = getConfig();

  if (!config.serverStats?.enabled) {
    return;
  }

  const {
    totalChannelId,
    onlineChannelId,
    boostsChannelId
  } = config.serverStats;

  if (!totalChannelId || !onlineChannelId || !boostsChannelId) {
    return;
  }

  const freshGuild = await guild.fetch().catch(() => null);
  if (!freshGuild) return;

  const totalMembers = freshGuild.memberCount ?? 0;
  const onlineMembers = freshGuild.approximatePresenceCount ?? 0;
  const boosts = freshGuild.premiumSubscriptionCount ?? 0;

  const totalChannel = await guild.channels.fetch(totalChannelId).catch(() => null);
  const onlineChannel = await guild.channels.fetch(onlineChannelId).catch(() => null);
  const boostsChannel = await guild.channels.fetch(boostsChannelId).catch(() => null);

  await safeSetChannelName(totalChannel, `👥 Membri Totali: ${totalMembers}`);
  await safeSetChannelName(onlineChannel, `🟢 Membri Online: ${onlineMembers}`);
  await safeSetChannelName(boostsChannel, `🚀 Boost: ${boosts}`);
}

async function startServerStatsLoop() {
  for (const guild of client.guilds.cache.values()) {
    await updateServerStats(guild).catch(error => {
      console.error("Errore aggiornamento iniziale server stats:", error);
    });
  }

  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      await updateServerStats(guild).catch(error => {
        console.error("Errore aggiornamento periodico server stats:", error);
      });
    }
  }, SERVER_STATS_UPDATE_INTERVAL_MS);
}

client.once(Events.ClientReady, async () => {
  console.log(`Bot online come ${client.user.tag}`);
  await startServerStatsLoop();
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "setup-recensioni") {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({
            content: "Non hai i permessi per usare questo comando.",
            ephemeral: true
          });
        }

        const reviewChannel = interaction.options.getChannel("canale_recensioni");
        const approvalChannel = interaction.options.getChannel("canale_approvazione");

        const config = getConfig();
        config.reviewChannelId = reviewChannel.id;
        config.approvalChannelId = approvalChannel.id;
        saveConfig(config);

        return interaction.reply({
          content:
            `Configurazione salvata.\n` +
            `Canale recensioni: <#${reviewChannel.id}>\n` +
            `Canale approvazione: <#${approvalChannel.id}>`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "pannello-recensioni") {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({
            content: "Non hai i permessi per usare questo comando.",
            ephemeral: true
          });
        }

        const config = getConfig();

        if (!config.reviewChannelId || !config.approvalChannelId) {
          return interaction.reply({
            content: "Prima esegui `/setup-recensioni`.",
            ephemeral: true
          });
        }

        const reviewChannel = await interaction.guild.channels.fetch(config.reviewChannelId).catch(() => null);

        if (!reviewChannel) {
          return interaction.reply({
            content: "Il canale recensioni configurato non esiste più.",
            ephemeral: true
          });
        }

        const embed = new EmbedBuilder()
          .setColor(0x8B1E1E)
          .setTitle("Lascia una recensione")
          .setDescription(
            "Hai acquistato un servizio o collaborato con noi?\n\n" +
            "Premi il pulsante qui sotto per inviare la tua recensione.\n" +
            "La recensione verrà controllata dallo staff prima della pubblicazione."
          )
          .setFooter({ text: "Dragos Nexus • Sistema recensioni" });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("open_review_modal")
            .setLabel("Lascia una recensione")
            .setStyle(ButtonStyle.Primary)
        );

        await reviewChannel.send({
          embeds: [embed],
          components: [row]
        });

        return interaction.reply({
          content: `Pannello pubblicato in <#${reviewChannel.id}>.`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "media-recensioni") {
        const reviews = getReviews().filter(r => r.status === "approved");

        if (reviews.length === 0) {
          return interaction.reply({
            content: "Non ci sono ancora recensioni approvate.",
            ephemeral: true
          });
        }

        const total = reviews.reduce((sum, r) => sum + Number(r.vote), 0);
        const average = (total / reviews.length).toFixed(2);

        return interaction.reply({
          content: `Media recensioni: **${average}/5** su **${reviews.length}** recensioni approvate.`
        });
      }

      if (interaction.commandName === "setup-serverstats") {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({
            content: "Non hai i permessi per usare questo comando.",
            ephemeral: true
          });
        }

        const me = await interaction.guild.members.fetchMe().catch(() => null);
        if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
          return interaction.reply({
            content: "Mi serve il permesso **Gestisci canali** per creare e aggiornare le statistiche.",
            ephemeral: true
          });
        }

        const selectedCategory = interaction.options.getChannel("categoria");
        const parentId = selectedCategory?.id ?? null;

        const denyConnectOverwrite = {
          id: interaction.guild.roles.everyone.id,
          deny: [
            PermissionsBitField.Flags.Connect,
            PermissionsBitField.Flags.Speak,
            PermissionsBitField.Flags.Stream,
            PermissionsBitField.Flags.UseVAD
          ]
        };

        const totalChannel = await interaction.guild.channels.create({
          name: "👥 Membri Totali: 0",
          type: ChannelType.GuildVoice,
          parent: parentId,
          permissionOverwrites: [denyConnectOverwrite]
        });

        const onlineChannel = await interaction.guild.channels.create({
          name: "🟢 Membri Online: 0",
          type: ChannelType.GuildVoice,
          parent: parentId,
          permissionOverwrites: [denyConnectOverwrite]
        });

        const boostsChannel = await interaction.guild.channels.create({
          name: "🚀 Boost: 0",
          type: ChannelType.GuildVoice,
          parent: parentId,
          permissionOverwrites: [denyConnectOverwrite]
        });

        const config = getConfig();
        config.serverStats = {
          enabled: true,
          categoryId: parentId || "",
          totalChannelId: totalChannel.id,
          onlineChannelId: onlineChannel.id,
          boostsChannelId: boostsChannel.id
        };
        saveConfig(config);

        await updateServerStats(interaction.guild);

        return interaction.reply({
          content:
            "Server Stats configurate correttamente.\n" +
            `Totali: <#${totalChannel.id}>\n` +
            `Online: <#${onlineChannel.id}>\n` +
            `Boost: <#${boostsChannel.id}>`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "aggiorna-serverstats") {
        if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({
            content: "Non hai i permessi per usare questo comando.",
            ephemeral: true
          });
        }

        await updateServerStats(interaction.guild);

        return interaction.reply({
          content: "Server Stats aggiornate.",
          ephemeral: true
        });
      }
    }

    if (interaction.isButton()) {
      if (interaction.customId === "open_review_modal") {
        const modal = new ModalBuilder()
          .setCustomId("submit_review_modal")
          .setTitle("Invia una recensione");

        const serviceInput = new TextInputBuilder()
          .setCustomId("service_name")
          .setLabel("Servizio / Prodotto")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder("Es: Sito web RP, Logo, Configurazione Discord")
          .setRequired(true)
          .setMaxLength(100);

        const voteInput = new TextInputBuilder()
          .setCustomId("review_vote")
          .setLabel("Voto da 1 a 5")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder("Inserisci un numero da 1 a 5")
          .setRequired(true)
          .setMaxLength(1);

        const reviewTextInput = new TextInputBuilder()
          .setCustomId("review_text")
          .setLabel("La tua recensione")
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder("Scrivi qui la tua esperienza")
          .setRequired(true)
          .setMaxLength(1000);

        modal.addComponents(
          new ActionRowBuilder().addComponents(serviceInput),
          new ActionRowBuilder().addComponents(voteInput),
          new ActionRowBuilder().addComponents(reviewTextInput)
        );

        return interaction.showModal(modal);
      }

      if (interaction.customId.startsWith("approve_review_")) {
        if (
          !interaction.memberPermissions.has(PermissionFlagsBits.ManageMessages) &&
          !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)
        ) {
          return interaction.reply({
            content: "Non hai i permessi per approvare recensioni.",
            ephemeral: true
          });
        }

        const reviewId = interaction.customId.replace("approve_review_", "");
        const reviews = getReviews();
        const review = reviews.find(r => r.id === reviewId);

        if (!review) {
          return interaction.reply({
            content: "Recensione non trovata.",
            ephemeral: true
          });
        }

        if (review.status !== "pending") {
          return interaction.reply({
            content: `Questa recensione è già stata gestita. Stato attuale: ${review.status}`,
            ephemeral: true
          });
        }

        const config = getConfig();
        const reviewChannel = await interaction.guild.channels.fetch(config.reviewChannelId).catch(() => null);

        if (!reviewChannel) {
          return interaction.reply({
            content: "Canale recensioni non trovato. Controlla la configurazione.",
            ephemeral: true
          });
        }

        const reviewDate = new Date(review.createdAt || Date.now());
        const approverName =
          interaction.member?.displayName ||
          interaction.user.globalName ||
          interaction.user.username;

        const publicEmbed = new EmbedBuilder()
          .setColor(0x7A0C0C)
          .setAuthor({
            name: review.displayName || review.username || "Utente",
            iconURL: review.avatarURL || undefined
          })
          .setTitle("Nuova recensione")
          .addFields(
            {
              name: "Servizio",
              value: review.serviceName || "Non specificato",
              inline: true
            },
            {
              name: "Voto",
              value: starString(review.vote),
              inline: true
            },
            {
              name: "Data",
              value: formatReviewDate(reviewDate),
              inline: true
            },
            {
              name: "Recensione",
              value: review.reviewText || "Nessun testo inserito.",
              inline: false
            }
          )
          .setFooter({
            text: `Approvata da ${approverName}`
          });

        const thumbnailUrl = getPublicThumbnailUrl();
        if (thumbnailUrl) {
          publicEmbed.setThumbnail(thumbnailUrl);
        }

        await reviewChannel.send({ embeds: [publicEmbed] });

        review.status = "approved";
        review.approvedBy = interaction.user.id;
        review.approvedByName = approverName;
        review.approvedAt = new Date().toISOString();
        saveReviews(reviews);

        const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
          .setColor(0x57F287)
          .addFields({ name: "Esito", value: `✅ Approvata da <@${interaction.user.id}>` });

        return interaction.update({
          embeds: [updatedEmbed],
          components: []
        });
      }

      if (interaction.customId.startsWith("reject_review_")) {
        if (
          !interaction.memberPermissions.has(PermissionFlagsBits.ManageMessages) &&
          !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)
        ) {
          return interaction.reply({
            content: "Non hai i permessi per rifiutare recensioni.",
            ephemeral: true
          });
        }

        const reviewId = interaction.customId.replace("reject_review_", "");
        const reviews = getReviews();
        const review = reviews.find(r => r.id === reviewId);

        if (!review) {
          return interaction.reply({
            content: "Recensione non trovata.",
            ephemeral: true
          });
        }

        if (review.status !== "pending") {
          return interaction.reply({
            content: `Questa recensione è già stata gestita. Stato attuale: ${review.status}`,
            ephemeral: true
          });
        }

        review.status = "rejected";
        review.rejectedBy = interaction.user.id;
        review.rejectedAt = new Date().toISOString();
        saveReviews(reviews);

        const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
          .setColor(0xED4245)
          .addFields({ name: "Esito", value: `❌ Rifiutata da <@${interaction.user.id}>` });

        return interaction.update({
          embeds: [updatedEmbed],
          components: []
        });
      }
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId === "submit_review_modal") {
        const config = getConfig();

        if (!config.approvalChannelId) {
          return interaction.reply({
            content: "Sistema recensioni non configurato. Avvisa lo staff.",
            ephemeral: true
          });
        }

        const serviceName = interaction.fields.getTextInputValue("service_name").trim();
        const voteRaw = interaction.fields.getTextInputValue("review_vote").trim();
        const reviewText = interaction.fields.getTextInputValue("review_text").trim();

        const vote = Number(voteRaw);

        if (!Number.isInteger(vote) || vote < 1 || vote > 5) {
          return interaction.reply({
            content: "Il voto deve essere un numero intero da 1 a 5.",
            ephemeral: true
          });
        }

        const reviews = getReviews();

        const reviewEntry = {
          id: generateReviewId(),
          userId: interaction.user.id,
          username: interaction.user.tag,
          displayName: interaction.member?.displayName || interaction.user.username,
          avatarURL: interaction.user.displayAvatarURL({ size: 256 }),
          serviceName,
          vote,
          reviewText,
          status: "pending",
          createdAt: new Date().toISOString()
        };

        reviews.push(reviewEntry);
        saveReviews(reviews);

        const approvalChannel = await interaction.guild.channels.fetch(config.approvalChannelId).catch(() => null);

        if (!approvalChannel) {
          return interaction.reply({
            content: "Canale approvazione non trovato. Avvisa lo staff.",
            ephemeral: true
          });
        }

        const approvalEmbed = new EmbedBuilder()
          .setColor(0xFEE75C)
          .setTitle("Nuova recensione da approvare")
          .addFields(
            { name: "ID", value: reviewEntry.id, inline: false },
            { name: "Utente", value: `<@${reviewEntry.userId}>`, inline: true },
            { name: "Servizio", value: reviewEntry.serviceName, inline: true },
            { name: "Valutazione", value: starString(reviewEntry.vote), inline: false },
            { name: "Recensione", value: reviewEntry.reviewText, inline: false }
          )
          .setFooter({ text: "Staff review panel" });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`approve_review_${reviewEntry.id}`)
            .setLabel("Approva")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`reject_review_${reviewEntry.id}`)
            .setLabel("Rifiuta")
            .setStyle(ButtonStyle.Danger)
        );

        await approvalChannel.send({
          embeds: [approvalEmbed],
          components: [row]
        });

        return interaction.reply({
          content: "La tua recensione è stata inviata allo staff per l'approvazione.",
          ephemeral: true
        });
      }
    }
  } catch (error) {
    console.error("Errore InteractionCreate:", error);

    if (interaction.deferred || interaction.replied) {
      return interaction.followUp({
        content: "Si è verificato un errore durante l'esecuzione del comando.",
        ephemeral: true
      }).catch(() => null);
    }

    return interaction.reply({
      content: "Si è verificato un errore durante l'esecuzione del comando.",
      ephemeral: true
    }).catch(() => null);
  }
});

client.login(process.env.DISCORD_TOKEN);