require("dotenv").config();
const {
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType
} = require("discord.js");

const commands = [
  new SlashCommandBuilder()
    .setName("setup-recensioni")
    .setDescription("Configura i canali del sistema recensioni")
    .addChannelOption(option =>
      option
        .setName("canale_recensioni")
        .setDescription("Canale pubblico dove pubblicare le recensioni approvate")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .addChannelOption(option =>
      option
        .setName("canale_approvazione")
        .setDescription("Canale staff dove approvare o rifiutare le recensioni")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName("pannello-recensioni")
    .setDescription("Pubblica il pannello per lasciare una recensione")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName("media-recensioni")
    .setDescription("Mostra la media delle recensioni approvate"),

  new SlashCommandBuilder()
    .setName("setup-serverstats")
    .setDescription("Crea i canali statistiche del server")
    .addChannelOption(option =>
      option
        .setName("categoria")
        .setDescription("Categoria dove creare i canali statistiche")
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName("aggiorna-serverstats")
    .setDescription("Aggiorna manualmente i canali statistiche")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
].map(command => command.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log("Registrazione comandi in corso...");

    await rest.put(
      Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
      { body: commands }
    );

    console.log("Comandi registrati con successo.");
  } catch (error) {
    console.error(error);
  }
})();