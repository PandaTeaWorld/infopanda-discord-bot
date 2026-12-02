const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits, Partials, ActivityType, } = require('discord.js');
const { DefaultWebSocketManagerOptions } = require('@discordjs/ws');
const { token } = require('./config.json');

DefaultWebSocketManagerOptions.identifyProperties.browser = 'Discord Android';

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError(`Invalid PORT value: ${process.env.PORT}`);
}

const webServer = http.createServer((request, response) => {
    if (request.method === 'GET' && (request.url === '/' || request.url === '/health')) {
        response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('InfoPanda is running');
        return;
    }

    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
});
function listenWebServer() {
    return new Promise((resolve, reject) => {
        const onError = error => {
            webServer.removeListener('listening', onListening);
            reject(error);
        };
        const onListening = () => {
            webServer.removeListener('error', onError);
            console.log(`Health server listening on port ${port}.`);
            resolve();
        };

        webServer.once('error', onError);
        webServer.once('listening', onListening);
        webServer.listen(port, '0.0.0.0');
    });
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel],
});


// commands
client.commands = new Collection();
const commandFoldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(commandFoldersPath);

for (const commandFolder of commandFolders) {
    const commandsPath = path.join(commandFoldersPath, commandFolder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
            client.commands.set(command.data.name, command);
        } else {
            console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
        }
    }
}


// events
const eventFoldersPath = path.join(__dirname, 'events');
const eventEntries = fs.readdirSync(eventFoldersPath, { withFileTypes: true });
const eventFiles = [];

for (const entry of eventEntries) {
    const entryPath = path.join(eventFoldersPath, entry.name);
    if (entry.isFile() && entry.name.endsWith('.js')) {
        eventFiles.push(entryPath);
    } else if (entry.isDirectory()) {
        for (const file of fs.readdirSync(entryPath).filter(file => file.endsWith('.js'))) {
            eventFiles.push(path.join(entryPath, file));
        }
    }
}

for (const filePath of eventFiles) {
    const event = require(filePath);
    if (event.once) {
        client.once(event.name, (...args) => event.execute(...args));
    } else {
        client.on(event.name, (...args) => event.execute(...args));
    }
}

const autorespondersPath = path.join(__dirname, 'autoresponders');
const autoresponderFiles = fs.readdirSync(autorespondersPath).filter(file => file.endsWith('.js'));

for (const file of autoresponderFiles) {
    const filePath = path.join(autorespondersPath, file);
    const autoresponder = require(filePath);
    if ('name' in autoresponder && 'execute' in autoresponder) {
        client.on(autoresponder.name, (...args) => autoresponder.execute(...args));
    } else {
        console.log(`[WARNING] The autoresponder at ${filePath} is missing a required "name" or "execute" property.`);
    }
}

async function start() {
    await listenWebServer();
    const { sequelize } = require('./models');
    await sequelize.authenticate();
    await sequelize.sync();
    await client.login(token);
}

start().catch(error => {
    if (webServer.listening) {
        webServer.close();
    }

    if (error.code === 'EADDRINUSE') {
        console.error(`Port ${port} is already in use. Stop the process using it or set PORT to a free port.`);
    } else {
        console.error('Failed to initialize the database or start the bot:', error);
    }
    process.exitCode = 1;
});
